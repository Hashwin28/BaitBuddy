import type {
  AnalysisResult,
  ApiKeyStatusResponse,
  BrowserTranscriptPayload,
  BrowserTranscriptResponse,
  ExtensionMessage,
  TabAnalysisState,
  TabStateResponse,
  ValidateKeyResponse,
  VideoMetadata,
} from '../shared/types';
import {
  analyzeWithGeminiByok,
  fetchThumbnailData,
  maskApiKey,
  type TranscriptForAnalysis,
  validateGeminiApiKey,
} from './geminiService';

const API_TRANSCRIPT_URL = 'http://127.0.0.1:8000/api/transcript';
const REQUEST_TIMEOUT_MS = 45000;
const COOLDOWN_FALLBACK_MS = 60000;
const STORAGE_KEY_API = 'bb_gemini_api_key';

let youtubeCooldownUntil = 0;

if (chrome.storage?.local?.setAccessLevel) {
  void chrome.storage.local
    .setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    .catch(() => {});
}

interface BackendTranscriptPayload {
  video_id: string;
  language: string;
  language_code: string;
  caption_type: string;
  full_text: string;
  segments: Array<{ start: number; duration: number; text: string }>;
}

interface InternalTabEntry {
  state: TabAnalysisState;
  requestId: number;
  abortController: AbortController | null;
}

const tabStates = new Map<number, InternalTabEntry>();

function createEmptyState(): TabAnalysisState {
  return {
    videoId: null,
    metadata: null,
    status: 'idle',
    analysis: null,
    error: null,
  };
}

function getOrCreateEntry(tabId: number): InternalTabEntry {
  let entry = tabStates.get(tabId);
  if (!entry) {
    entry = {
      state: createEmptyState(),
      requestId: 0,
      abortController: null,
    };
    tabStates.set(tabId, entry);
  }
  return entry;
}

async function getStoredApiKey(): Promise<string | null> {
  const data = await chrome.storage.local.get(STORAGE_KEY_API);
  const raw = data[STORAGE_KEY_API];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

function broadcastTabState(tabId: number, state: TabAnalysisState): void {
  const message: ExtensionMessage = {
    type: 'TAB_STATE_UPDATED',
    tabId,
    state,
  };

  try {
    chrome.runtime.sendMessage(message, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Popup is closed
  }

  try {
    chrome.tabs.sendMessage(tabId, message, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Tab closed or content script not attached
  }
}

function cancelInFlightRequest(entry: InternalTabEntry): void {
  if (entry.abortController) {
    entry.abortController.abort();
    entry.abortController = null;
  }
  entry.requestId += 1;
}

function requestBrowserTranscript(
  tabId: number,
  videoId: string
): Promise<BrowserTranscriptPayload | null> {
  return new Promise((resolve) => {
    try {
      const msg: ExtensionMessage = {
        type: 'EXTRACT_BROWSER_TRANSCRIPT',
        videoId,
      };
      chrome.tabs.sendMessage(
        tabId,
        msg,
        (response?: BrowserTranscriptResponse) => {
          if (chrome.runtime.lastError || !response) {
            resolve(null);
            return;
          }
          if (response.videoId !== videoId) {
            resolve(null);
            return;
          }
          resolve(response.transcript);
        }
      );
    } catch {
      resolve(null);
    }
  });
}

function buildInsufficientEvidenceResult(reason: string): AnalysisResult {
  return {
    verdict: 'insufficient_evidence',
    clickbait_score: 0,
    confidence: 20,
    reason,
    summary: [
      'Transcript could not be retrieved from the backend or YouTube UI.',
      'Captions may be disabled, unavailable, or temporarily rate-limited.',
    ],
    useful_timestamp: null,
    content_quality: 'low',
    thumbnail_score: 0,
    thumbnail_reason: 'Thumbnail not evaluated due to missing transcript.',
    thumbnail_alignment: 'unknown',
  };
}

async function fetchBackendTranscript(
  videoId: string,
  signal: AbortSignal
): Promise<{
  transcript: TranscriptForAnalysis | null;
  status: number;
  offline: boolean;
}> {
  try {
    const resp = await fetch(
      `${API_TRANSCRIPT_URL}/${encodeURIComponent(videoId)}`,
      { method: 'GET', signal }
    );
    if (resp.status === 429) {
      youtubeCooldownUntil = Date.now() + COOLDOWN_FALLBACK_MS;
      return { transcript: null, status: 429, offline: false };
    }
    if (!resp.ok) {
      return { transcript: null, status: resp.status, offline: false };
    }
    const data = (await resp.json()) as BackendTranscriptPayload;
    return {
      status: 200,
      offline: false,
      transcript: {
        videoId: data.video_id,
        language: data.language,
        languageCode: data.language_code,
        captionType: data.caption_type,
        sourceScope: 'backend',
        fullText: data.full_text,
        segments: data.segments,
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return { transcript: null, status: 0, offline: true };
  }
}

function toBrowserTranscriptForAnalysis(
  videoId: string,
  bt: BrowserTranscriptPayload
): TranscriptForAnalysis {
  return {
    videoId,
    language: bt.language,
    languageCode: bt.language_code,
    captionType: bt.is_generated ? 'auto-generated' : 'manual',
    sourceScope: 'browser',
    fullText: bt.segments.map((s) => s.text).join(' ').trim(),
    segments: bt.segments,
  };
}

async function resolveTranscript(
  tabId: number,
  videoId: string,
  signal: AbortSignal
): Promise<TranscriptForAnalysis | null> {
  if (Date.now() < youtubeCooldownUntil) {
    const browserFirst = await requestBrowserTranscript(tabId, videoId);
    if (browserFirst && browserFirst.segments.length > 0) {
      return toBrowserTranscriptForAnalysis(videoId, browserFirst);
    }
  }

  const backendRes = await fetchBackendTranscript(videoId, signal);
  if (backendRes.transcript) {
    return backendRes.transcript;
  }

  const browserFallback = await requestBrowserTranscript(tabId, videoId);
  if (browserFallback && browserFallback.segments.length > 0) {
    return toBrowserTranscriptForAnalysis(videoId, browserFallback);
  }

  return null;
}

async function runAnalysis(tabId: number, metadata: VideoMetadata): Promise<void> {
  const entry = getOrCreateEntry(tabId);

  if (
    entry.state.videoId === metadata.videoId &&
    (entry.state.status === 'analyzing' || entry.state.status === 'completed')
  ) {
    return;
  }

  const apiKey = await getStoredApiKey();
  if (!apiKey) {
    entry.state = {
      videoId: metadata.videoId,
      metadata,
      status: 'error',
      analysis: null,
      error: 'Gemini API key not configured. Add your key in the BaitBuddy popup.',
    };
    broadcastTabState(tabId, entry.state);
    return;
  }

  cancelInFlightRequest(entry);
  const currentRequestId = entry.requestId;
  const controller = new AbortController();
  entry.abortController = controller;

  entry.state = {
    videoId: metadata.videoId,
    metadata,
    status: 'analyzing',
    analysis: null,
    error: null,
  };
  broadcastTabState(tabId, entry.state);

  const timeoutId = self.setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const isStale = () =>
    entry.requestId !== currentRequestId ||
    entry.state.videoId !== metadata.videoId;

  try {
    const [transcript, thumbnail] = await Promise.all([
      resolveTranscript(tabId, metadata.videoId, controller.signal),
      fetchThumbnailData(metadata.videoId),
    ]);

    if (isStale()) {
      self.clearTimeout(timeoutId);
      return;
    }

    if (!transcript) {
      self.clearTimeout(timeoutId);
      entry.abortController = null;
      entry.state = {
        ...entry.state,
        status: 'completed',
        analysis: buildInsufficientEvidenceResult(
          "Can't judge this one, chief."
        ),
        error: null,
      };
      broadcastTabState(tabId, entry.state);
      return;
    }

    const analysis = await analyzeWithGeminiByok(
      apiKey,
      metadata,
      transcript,
      thumbnail,
      controller.signal
    );

    self.clearTimeout(timeoutId);

    if (isStale()) {
      return;
    }

    entry.abortController = null;
    entry.state = {
      ...entry.state,
      status: 'completed',
      analysis,
      error: null,
    };
    broadcastTabState(tabId, entry.state);
  } catch (err) {
    self.clearTimeout(timeoutId);

    if (isStale()) {
      return;
    }

    entry.abortController = null;
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    let message = 'Analysis failed. Please try again.';
    if (isAbort) {
      message = 'Analysis timed out. Please try again.';
    } else if (err instanceof Error) {
      const idx = err.message.indexOf(':');
      message = idx !== -1 ? err.message.slice(idx + 1) : err.message;
    }

    entry.state = {
      ...entry.state,
      status: 'error',
      analysis: null,
      error: message,
    };
    broadcastTabState(tabId, entry.state);
  }
}

function handleMetadataUpdate(
  tabId: number,
  metadata: VideoMetadata | null
): void {
  const entry = getOrCreateEntry(tabId);

  if (!metadata) {
    if (entry.state.videoId !== null || entry.state.status !== 'idle') {
      cancelInFlightRequest(entry);
      entry.state = createEmptyState();
      broadcastTabState(tabId, entry.state);
    }
    return;
  }

  if (entry.state.videoId !== metadata.videoId) {
    cancelInFlightRequest(entry);
    entry.state = {
      videoId: metadata.videoId,
      metadata,
      status: 'idle',
      analysis: null,
      error: null,
    };
    broadcastTabState(tabId, entry.state);
  } else {
    entry.state = {
      ...entry.state,
      metadata,
    };
  }
}

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (
      response: TabStateResponse | ApiKeyStatusResponse | ValidateKeyResponse
    ) => void
  ) => {
    const senderTabId = sender.tab?.id;

    if (message.type === 'VIDEO_METADATA_UPDATED' && senderTabId !== undefined) {
      handleMetadataUpdate(senderTabId, message.payload);
      return false;
    }

    if (message.type === 'ANALYZE_VIDEO' && senderTabId !== undefined) {
      void runAnalysis(senderTabId, message.payload);
      return false;
    }

    if (message.type === 'GET_TAB_STATE') {
      const entry = tabStates.get(message.tabId);
      sendResponse({ state: entry ? entry.state : createEmptyState() });
      return false;
    }

    if (message.type === 'RETRY_ANALYSIS') {
      const entry = tabStates.get(message.tabId);
      const retryMetadata = entry?.state.metadata;
      if (entry && retryMetadata) {
        entry.state = {
          ...entry.state,
          status: 'idle',
          error: null,
        };
        void runAnalysis(message.tabId, retryMetadata);
      }
      sendResponse({ state: entry ? entry.state : createEmptyState() });
      return false;
    }

    if (message.type === 'GET_API_KEY_STATUS') {
      void getStoredApiKey().then((key) => {
        sendResponse({
          hasKey: Boolean(key),
          maskedKey: key ? maskApiKey(key) : null,
        });
      });
      return true;
    }

    if (message.type === 'VALIDATE_AND_SAVE_API_KEY') {
      const cleanKey = message.apiKey.trim();
      void validateGeminiApiKey(cleanKey).then(async (result) => {
        if (!result.ok) {
          sendResponse({ ok: false, error: result.error });
          return;
        }
        await chrome.storage.local.set({ [STORAGE_KEY_API]: cleanKey });
        sendResponse({ ok: true, maskedKey: maskApiKey(cleanKey) });
      });
      return true;
    }

    if (message.type === 'DELETE_API_KEY') {
      void chrome.storage.local.remove(STORAGE_KEY_API).then(() => {
        sendResponse({ hasKey: false, maskedKey: null });
      });
      return true;
    }

    return false;
  }
);

chrome.tabs.onRemoved.addListener((tabId) => {
  const entry = tabStates.get(tabId);
  if (entry) {
    cancelInFlightRequest(entry);
    tabStates.delete(tabId);
  }
});
