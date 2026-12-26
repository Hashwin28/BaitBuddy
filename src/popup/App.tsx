import { useEffect, useState } from 'react';
import type {
  ApiKeyStatusResponse,
  ExtensionMessage,
  TabAnalysisState,
  TabStateResponse,
  ThumbnailAlignmentType,
  ValidateKeyResponse,
  VerdictType,
  VideoMetadata,
  VideoMetadataResponse,
} from '../shared/types';

function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

const VERDICT_STYLES: Record<
  VerdictType,
  { label: string; badgeClass: string; dotClass: string }
> = {
  worth_watching: {
    label: 'Not Clickbait',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    dotClass: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]',
  },
  partially_misleading: {
    label: 'Partially Misleading',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    dotClass: 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]',
  },
  clickbait: {
    label: 'Clickbait',
    badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    dotClass: 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]',
  },
  insufficient_evidence: {
    label: 'Unable to Verify',
    badgeClass: 'border-zinc-500/40 bg-zinc-500/15 text-zinc-300',
    dotClass: 'bg-zinc-400',
  },
};

const THUMBNAIL_ALIGNMENT_STYLES: Record<
  ThumbnailAlignmentType,
  { label: string; className: string }
> = {
  aligned: {
    label: 'Aligned',
    className: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
  partially_aligned: {
    label: 'Partially Aligned',
    className: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  misleading: {
    label: 'Misleading',
    className: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
  },
  unknown: {
    label: 'Unknown',
    className: 'border-zinc-600/40 bg-zinc-800/70 text-zinc-300',
  },
};

export function App() {
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [video, setVideo] = useState<VideoMetadata | null>(null);
  const [tabState, setTabState] = useState<TabAnalysisState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [summaryOpen, setSummaryOpen] = useState<boolean>(false);

  // BYOK state
  const [keyStatusLoading, setKeyStatusLoading] = useState<boolean>(true);
  const [hasKey, setHasKey] = useState<boolean>(false);
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [showKeyForm, setShowKeyForm] = useState<boolean>(false);
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [showRawKey, setShowRawKey] = useState<boolean>(false);
  const [validatingKey, setValidatingKey] = useState<boolean>(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let currentTabId: number | undefined;

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      const keyReq: ExtensionMessage = { type: 'GET_API_KEY_STATUS' };
      chrome.runtime.sendMessage(keyReq, (res?: ApiKeyStatusResponse) => {
        if (!isMounted) return;
        if (!chrome.runtime.lastError && res) {
          setHasKey(res.hasKey);
          setMaskedKey(res.maskedKey);
          setShowKeyForm(!res.hasKey);
        } else {
          setShowKeyForm(true);
        }
        setKeyStatusLoading(false);
      });
    } else {
      setKeyStatusLoading(false);
      setShowKeyForm(true);
    }

    const loadTabContext = () => {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        if (isMounted) setLoading(false);
        return;
      }

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        currentTabId = activeTab?.id;
        if (isMounted) {
          setActiveTabId(currentTabId ?? null);
        }

        if (!currentTabId) {
          if (isMounted) {
            setVideo(null);
            setTabState(null);
            setLoading(false);
          }
          return;
        }

        const targetTabId = currentTabId;

        const stateReq: ExtensionMessage = {
          type: 'GET_TAB_STATE',
          tabId: targetTabId,
        };
        chrome.runtime.sendMessage(stateReq, (stateRes?: TabStateResponse) => {
          if (!isMounted || currentTabId !== targetTabId) return;
          if (!chrome.runtime.lastError && stateRes?.state) {
            setTabState(stateRes.state);
            if (stateRes.state.metadata) {
              setVideo(stateRes.state.metadata);
            }
          }
        });

        const metaReq: ExtensionMessage = { type: 'GET_VIDEO_METADATA' };
        chrome.tabs.sendMessage(
          targetTabId,
          metaReq,
          (metaRes?: VideoMetadataResponse) => {
            if (!isMounted || currentTabId !== targetTabId) return;

            if (chrome.runtime.lastError) {
              setVideo(null);
              setTabState(null);
              setLoading(false);
              return;
            }

            const metadata = metaRes?.metadata ?? null;
            setVideo(metadata);
            if (!metadata) {
              setTabState(null);
            }
            setLoading(false);
          }
        );
      });
    };

    loadTabContext();

    const handleRuntimeMessage = (
      message: ExtensionMessage,
      sender: chrome.runtime.MessageSender
    ) => {
      if (!isMounted || currentTabId === undefined) return;

      if (
        message.type === 'TAB_STATE_UPDATED' &&
        message.tabId === currentTabId
      ) {
        setTabState(message.state);
        if (message.state.metadata) {
          setVideo(message.state.metadata);
        } else if (message.state.videoId === null) {
          setVideo(null);
        }
        setSummaryOpen(false);
        setLoading(false);
        return;
      }

      if (
        message.type === 'VIDEO_METADATA_UPDATED' &&
        sender.tab?.id === currentTabId
      ) {
        setVideo(message.payload);
        if (!message.payload) {
          setTabState(null);
          setSummaryOpen(false);
        }
        setLoading(false);
      }
    };

    const handleTabActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      currentTabId = activeInfo.tabId;
      setSummaryOpen(false);
      setLoading(true);
      loadTabContext();
    };

    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    }
    if (typeof chrome !== 'undefined' && chrome.tabs?.onActivated) {
      chrome.tabs.onActivated.addListener(handleTabActivated);
    }

    return () => {
      isMounted = false;
      if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      }
      if (typeof chrome !== 'undefined' && chrome.tabs?.onActivated) {
        chrome.tabs.onActivated.removeListener(handleTabActivated);
      }
    };
  }, []);

  const handleValidateAndSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    setValidatingKey(true);
    setKeyError(null);

    const msg: ExtensionMessage = {
      type: 'VALIDATE_AND_SAVE_API_KEY',
      apiKey: apiKeyInput,
    };
    chrome.runtime.sendMessage(msg, (res?: ValidateKeyResponse) => {
      setValidatingKey(false);
      if (chrome.runtime.lastError || !res) {
        setKeyError('Unable to reach extension background service.');
        return;
      }
      if (!res.ok) {
        setKeyError(res.error || 'Invalid Gemini API key.');
        return;
      }

      setHasKey(true);
      setMaskedKey(res.maskedKey ?? null);
      setApiKeyInput('');
      setShowRawKey(false);
      setShowKeyForm(false);

      if (activeTabId !== null && tabState?.status === 'error') {
        chrome.runtime.sendMessage(
          { type: 'RETRY_ANALYSIS', tabId: activeTabId } as ExtensionMessage,
          () => {
            void chrome.runtime.lastError;
          }
        );
      }
    });
  };

  const handleDeleteKey = () => {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;
    chrome.runtime.sendMessage(
      { type: 'DELETE_API_KEY' } as ExtensionMessage,
      () => {
        setHasKey(false);
        setMaskedKey(null);
        setApiKeyInput('');
        setKeyError(null);
        setShowKeyForm(true);
      }
    );
  };

  const handleSeekTimestamp = (timestamp: number) => {
    if (activeTabId === null || typeof chrome === 'undefined' || !chrome.tabs) {
      return;
    }
    const seekMsg: ExtensionMessage = { type: 'SEEK_VIDEO', timestamp };
    chrome.tabs.sendMessage(activeTabId, seekMsg, () => {
      void chrome.runtime.lastError;
    });
  };

  const handleRetryAnalysis = () => {
    if (
      activeTabId === null ||
      typeof chrome === 'undefined' ||
      !chrome.runtime
    ) {
      return;
    }
    const retryMsg: ExtensionMessage = {
      type: 'RETRY_ANALYSIS',
      tabId: activeTabId,
    };
    chrome.runtime.sendMessage(retryMsg, () => {
      void chrome.runtime.lastError;
    });
  };

  const analysis =
    tabState && video && tabState.videoId === video.videoId
      ? tabState.analysis
      : null;
  const status =
    tabState && video && tabState.videoId === video.videoId
      ? tabState.status
      : 'idle';
  const errorMessage =
    tabState && video && tabState.videoId === video.videoId
      ? tabState.error
      : null;

  return (
    <div className="relative overflow-hidden bg-zinc-950 p-5 text-zinc-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-purple-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-16 h-36 w-36 rounded-full bg-violet-500/15 blur-3xl"
      />

      <div className="relative flex flex-col gap-3.5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-500/30 bg-gradient-to-br from-purple-600/30 to-violet-900/40 shadow-lg shadow-purple-950/50">
              <span className="text-lg font-bold tracking-tight text-purple-300">
                B
              </span>
            </div>
            <div>
              <h1 className="bg-gradient-to-r from-white via-purple-100 to-purple-300 bg-clip-text text-xl font-bold tracking-tight text-transparent">
                BaitBuddy
              </h1>
              <p className="text-xs text-zinc-400">
                Watch smarter. Waste less time.
              </p>
            </div>
          </div>
        </header>

        {/* Divider */}
        <div className="h-px w-full bg-gradient-to-r from-transparent via-purple-500/30 to-transparent" />

        {/* Extension Status Bar */}
        <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 px-3.5 py-2.5 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
              </span>
              <span className="text-xs font-medium text-emerald-400">
                Extension Active
              </span>
            </div>
            <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300">
              v0.1.0
            </span>
          </div>
        </section>

        {/* BYOK Onboarding / Key Management */}
        {keyStatusLoading ? (
          <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 text-center">
            <p className="text-xs text-zinc-400">Checking API key setup...</p>
          </section>
        ) : showKeyForm || !hasKey ? (
          <section className="flex flex-col gap-3 rounded-xl border border-purple-500/30 bg-zinc-900/85 p-3.5 shadow-lg shadow-purple-950/20 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-purple-200">
                  {hasKey ? 'Replace Gemini API Key' : 'Connect Your Gemini API Key'}
                </h2>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                  Required for direct AI video analysis from your browser.
                </p>
              </div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-[11px] font-medium text-purple-200 transition hover:bg-purple-500/30"
              >
                Get API Key ↗
              </a>
            </div>

            <form onSubmit={handleValidateAndSaveKey} className="flex flex-col gap-2.5">
              <div className="relative flex items-center">
                <input
                  type={showRawKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Gemini API Key"
                  className="w-full rounded-lg border border-zinc-700/90 bg-zinc-950/90 py-2 pr-14 pl-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowRawKey((prev) => !prev)}
                  className="absolute right-2 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 transition hover:bg-zinc-800 hover:text-purple-200"
                >
                  {showRawKey ? 'Hide' : 'Show'}
                </button>
              </div>

              {keyError && (
                <p className="text-[11px] leading-snug text-rose-300">
                  {keyError}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={validatingKey || !apiKeyInput.trim()}
                  className="flex-1 rounded-lg bg-gradient-to-r from-purple-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-purple-950/40 transition hover:from-purple-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {validatingKey ? 'Validating...' : 'Validate & Save'}
                </button>
                {hasKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowKeyForm(false);
                      setKeyError(null);
                      setApiKeyInput('');
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <p className="text-[10px] leading-snug text-zinc-500">
              API keys are stored locally via <code className="text-zinc-400">chrome.storage.local</code> (not encrypted) and sent only to Google Gemini.
            </p>
          </section>
        ) : (
          <>
            {/* Compact Saved Key Bar */}
            <section className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/60 px-3 py-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400">Gemini Key:</span>
                <code className="font-mono text-purple-300">
                  {maskedKey ?? 'Saved'}
                </code>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setKeyError(null);
                    setShowKeyForm(true);
                  }}
                  className="rounded border border-zinc-700/80 bg-zinc-800/70 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-purple-500/40 hover:text-purple-200"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={handleDeleteKey}
                  className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300 transition hover:bg-rose-500/20"
                >
                  Delete
                </button>
              </div>
            </section>

            {/* Video Detection & AI Analysis */}
            {loading ? (
              <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 text-center">
                <p className="text-xs text-zinc-400">Checking current tab...</p>
              </section>
            ) : video ? (
              <div className="flex flex-col gap-3">
                {/* Detected Video Card */}
                <section className="flex flex-col gap-2.5 rounded-xl border border-purple-500/25 bg-zinc-900/80 p-3 shadow-lg shadow-purple-950/20 backdrop-blur-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
                      <span className="text-xs font-semibold text-emerald-400">
                        Video Detected
                      </span>
                    </div>
                    <span className="rounded-md border border-purple-500/20 bg-purple-500/10 px-1.5 py-0.5 font-mono text-[10px] text-purple-300">
                      {video.duration}
                    </span>
                  </div>

                  <div className="flex gap-2.5">
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-zinc-800">
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                      <h2 className="line-clamp-2 text-xs leading-snug font-semibold text-zinc-100">
                        {video.title}
                      </h2>
                      <p className="truncate text-[11px] font-medium text-purple-300/90">
                        {video.channelName}
                      </p>
                    </div>
                  </div>
                </section>

                {status === 'analyzing' && (
                  <section className="flex flex-col gap-2.5 rounded-xl border border-purple-500/30 bg-zinc-900/80 p-3.5 backdrop-blur-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
                      <span className="text-xs font-medium text-purple-200">
                        Analyzing transcript with AI...
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-purple-600 via-violet-400 to-purple-500" />
                    </div>
                  </section>
                )}

                {status === 'idle' && (
                  <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3 text-center">
                    <p className="text-xs text-zinc-400">
                      Press play on the video to start AI analysis.
                    </p>
                  </section>
                )}

                {status === 'error' && errorMessage && (
                  <section className="flex flex-col gap-2.5 rounded-xl border border-rose-500/30 bg-rose-950/20 p-3.5">
                    <p className="text-xs leading-relaxed text-rose-200">
                      {errorMessage}
                    </p>
                    <button
                      type="button"
                      onClick={handleRetryAnalysis}
                      className="self-start rounded-lg border border-purple-500/40 bg-purple-600/20 px-3 py-1 text-xs font-medium text-purple-200 transition hover:bg-purple-600/35"
                    >
                      Retry Analysis
                    </button>
                  </section>
                )}

                {status === 'completed' && analysis && (
                  <section className="flex flex-col gap-3 rounded-xl border border-purple-500/30 bg-zinc-900/85 p-3.5 shadow-lg shadow-purple-950/30 backdrop-blur-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLES[analysis.verdict].badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${VERDICT_STYLES[analysis.verdict].dotClass}`}
                        />
                        {VERDICT_STYLES[analysis.verdict].label}
                      </span>

                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="rounded-md border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5 text-zinc-300">
                          Bait:{' '}
                          <strong className="text-purple-300">
                            {analysis.clickbait_score}
                          </strong>
                        </span>
                        <span className="rounded-md border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5 text-zinc-300">
                          Conf:{' '}
                          <strong className="text-zinc-100">
                            {analysis.confidence}%
                          </strong>
                        </span>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-zinc-200">
                      {analysis.reason}
                    </p>

                    <div className="flex flex-col gap-1.5 rounded-lg border border-zinc-800/90 bg-zinc-950/60 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-zinc-400">
                          Thumbnail Check
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${THUMBNAIL_ALIGNMENT_STYLES[analysis.thumbnail_alignment].className}`}
                          >
                            {THUMBNAIL_ALIGNMENT_STYLES[analysis.thumbnail_alignment].label}
                          </span>
                          <span className="font-mono text-[10px] text-purple-300">
                            {analysis.thumbnail_alignment === 'unknown'
                              ? 'N/A'
                              : `${analysis.thumbnail_score}/100`}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] leading-snug text-zinc-300">
                        {analysis.thumbnail_reason}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {analysis.useful_timestamp !== null ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleSeekTimestamp(analysis.useful_timestamp!)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1 text-[11px] font-medium text-purple-200 transition hover:bg-purple-600/35"
                        >
                          <span>▶</span>
                          <span>
                            Jump to {formatTimestamp(analysis.useful_timestamp)}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          No skip timestamp
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setSummaryOpen((prev) => !prev)}
                        className="rounded-lg border border-zinc-700/80 bg-zinc-800/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-purple-500/40 hover:text-purple-200"
                      >
                        {summaryOpen
                          ? 'Hide Summary ▲'
                          : `Summary (${analysis.summary.length}) ▼`}
                      </button>
                    </div>

                    {summaryOpen && (
                      <ul className="flex flex-col gap-1.5 border-t border-zinc-800/90 pt-2.5 text-[11px] leading-relaxed text-zinc-300">
                        {analysis.summary.map((point, idx) => (
                          <li key={idx} className="flex gap-1.5">
                            <span className="text-purple-400">•</span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </div>
            ) : (
              <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 text-center backdrop-blur-sm">
                <p className="text-sm font-medium text-zinc-300">
                  Open a YouTube video to get started.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default App;
