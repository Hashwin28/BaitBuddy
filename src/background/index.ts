import type {
  AnalysisResult,
  BrowserTranscriptPayload,
  BrowserTranscriptResponse,
  ExtensionMessage,
  TabAnalysisState,
  TabStateResponse,
  VideoMetadata,
} from '../shared/types';

const API_ANALYZE_URL = 'http://127.0.0.1:8000/api/analyze';
const REQUEST_TIMEOUT_MS = 45000;
const COOLDOWN_FALLBACK_MS = 60000;

let youtubeCooldownUntil = 0;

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

async function postAnalyze(
  metadata: VideoMetadata,
  signal: AbortSignal,
  browserTranscript?: BrowserTranscriptPayload
): Promise<Response> {
  return fetch(API_ANALYZE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      video_id: metadata.videoId,
      title: metadata.title,
      channel_name: metadata.channelName,
      ...(browserTranscript ? { browser_transcript: browserTranscript } : {}),
    }),
    signal,
  });
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const errBody = (await response.json()) as { detail?: string };
    if (errBody?.detail) {
      return errBody.detail;
    }
  } catch {
    // Ignore JSON parse failure
  }
  return `Server returned HTTP ${response.status}.`;
}

async function runAnalysis(tabId: number, metadata: VideoMetadata): Promise<void> {
  const entry = getOrCreateEntry(tabId);

  if (
    entry.state.videoId === metadata.videoId &&
    (entry.state.status === 'analyzing' || entry.state.status === 'completed')
  ) {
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
    let response: Response;
    if (Date.now() < youtubeCooldownUntil) {
      const preExtracted = await requestBrowserTranscript(tabId, metadata.videoId);
      if (isStale()) {
        self.clearTimeout(timeoutId);
        return;
      }
      response = await postAnalyze(
        metadata,
        controller.signal,
        preExtracted && preExtracted.segments.length > 0 ? preExtracted : undefined
      );
    } else {
      response = await postAnalyze(metadata, controller.signal);
    }

    if (isStale()) {
      self.clearTimeout(timeoutId);
      return;
    }

    // Attempt browser-side UI transcript fallback when backend transcript fails (429 / 404 / 502)
    if (!response.ok && (response.status === 429 || response.status === 404 || response.status === 502)) {
      if (response.status === 429) {
        youtubeCooldownUntil = Date.now() + COOLDOWN_FALLBACK_MS;
      }
      const backendDetail = await readErrorDetail(response);
      const browserTranscript = await requestBrowserTranscript(
        tabId,
        metadata.videoId
      );

      if (isStale()) {
        self.clearTimeout(timeoutId);
        return;
      }

      if (browserTranscript && browserTranscript.segments.length > 0) {
        response = await postAnalyze(
          metadata,
          controller.signal,
          browserTranscript
        );
        if (isStale()) {
          self.clearTimeout(timeoutId);
          return;
        }
      } else {
        self.clearTimeout(timeoutId);
        entry.abortController = null;
        entry.state = {
          ...entry.state,
          status: 'completed',
          analysis: buildInsufficientEvidenceResult(
            response.status === 429
              ? 'Transcript unavailable due to YouTube rate limit and no UI captions found.'
              : backendDetail
          ),
          error: null,
        };
        broadcastTabState(tabId, entry.state);
        return;
      }
    }

    self.clearTimeout(timeoutId);

    if (!response.ok) {
      const errorDetail = await readErrorDetail(response);
      entry.abortController = null;
      entry.state = {
        ...entry.state,
        status: 'error',
        analysis: null,
        error: errorDetail,
      };
      broadcastTabState(tabId, entry.state);
      return;
    }

    const analysis = (await response.json()) as AnalysisResult;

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
    const message = isAbort
      ? 'Analysis timed out. Please try again.'
      : 'Cannot reach BaitBuddy backend at http://127.0.0.1:8000.';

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
    sendResponse: (response: TabStateResponse) => void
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
