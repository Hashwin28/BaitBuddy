import { useEffect, useState } from 'react';
import type {
  ExtensionMessage,
  VideoMetadata,
  VideoMetadataResponse,
} from '../shared/types';

export function App() {
  const [video, setVideo] = useState<VideoMetadata | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;
    let activeTabId: number | undefined;

    const fetchActiveVideo = () => {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        if (isMounted) setLoading(false);
        return;
      }

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        activeTabId = activeTab?.id;

        if (!activeTabId) {
          if (isMounted) {
            setVideo(null);
            setLoading(false);
          }
          return;
        }

        const request: ExtensionMessage = { type: 'GET_VIDEO_METADATA' };
        chrome.tabs.sendMessage(
          activeTabId,
          request,
          (response?: VideoMetadataResponse) => {
            if (!isMounted) return;

            if (chrome.runtime.lastError) {
              setVideo(null);
              setLoading(false);
              return;
            }

            setVideo(response?.metadata ?? null);
            setLoading(false);
          }
        );
      });
    };

    fetchActiveVideo();

    const handleRuntimeMessage = (
      message: ExtensionMessage,
      sender: chrome.runtime.MessageSender
    ) => {
      if (message.type !== 'VIDEO_METADATA_UPDATED') return;
      if (activeTabId === undefined || sender.tab?.id !== activeTabId) return;

      if (isMounted) {
        setVideo(message.payload);
        setLoading(false);
      }
    };

    const handleTabActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      activeTabId = activeInfo.tabId;
      fetchActiveVideo();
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

  return (
    <div className="relative overflow-hidden bg-zinc-950 p-5 text-zinc-100">
      {/* Subtle purple ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-purple-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-16 h-36 w-36 rounded-full bg-violet-500/15 blur-3xl"
      />

      <div className="relative flex flex-col gap-4">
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

        {/* Video Detection Card */}
        {loading ? (
          <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 text-center">
            <p className="text-xs text-zinc-400">Checking current tab...</p>
          </section>
        ) : video ? (
          <section className="flex flex-col gap-3 rounded-xl border border-purple-500/25 bg-zinc-900/80 p-3.5 shadow-lg shadow-purple-950/20 backdrop-blur-sm">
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

            <div className="relative overflow-hidden rounded-lg border border-zinc-800">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                className="aspect-video w-full object-cover"
              />
              <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-100">
                {video.duration}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <h2 className="line-clamp-2 text-sm leading-snug font-semibold text-zinc-100">
                {video.title}
              </h2>
              <p className="truncate text-xs font-medium text-purple-300/90">
                {video.channelName}
              </p>
            </div>
          </section>
        ) : (
          <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 text-center backdrop-blur-sm">
            <p className="text-sm font-medium text-zinc-300">
              Open a YouTube video to get started.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

export default App;
