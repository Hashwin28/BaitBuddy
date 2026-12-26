import type {
  AnalysisResult,
  ExtensionMessage,
  TabAnalysisState,
  TabStateResponse,
  VideoMetadata,
} from '../shared/types';

const API_ANALYZE_URL = 'http://127.0.0.1:8000/api/analyze';
const REQUEST_TIMEOUT_MS = 45000;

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

async function runAnalysis(tabId: number, metadata: VideoMetadata): Promise<void> {
  const entry = getOrCreateEntry(tabId);

  // Prevent duplicate requests for the same video if already analyzing or completed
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

  try {
    const response = await fetch(API_ANALYZE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        video_id: metadata.videoId,
        title: metadata.title,
        channel_name: metadata.channelName,
      }),
      signal: controller.signal,
    });

    self.clearTimeout(timeoutId);

    // Ignore stale response if tab navigated or closed while waiting
    if (
      entry.requestId !== currentRequestId ||
      entry.state.videoId !== metadata.videoId
    ) {
      return;
    }

    if (!response.ok) {
      let errorDetail = `Server returned HTTP ${response.status}.`;
      try {
        const errBody = (await response.json()) as { detail?: string };
        if (errBody?.detail) {
          errorDetail = errBody.detail;
        }
      } catch {
        // Keep default HTTP status message
      }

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

    if (
      entry.requestId !== currentRequestId ||
      entry.state.videoId !== metadata.videoId
    ) {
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

    if (
      entry.requestId !== currentRequestId ||
      entry.state.videoId !== metadata.videoId
    ) {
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
