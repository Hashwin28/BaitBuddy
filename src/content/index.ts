import type {
  BrowserTranscriptResponse,
  ExtensionMessage,
  VideoMetadata,
  VideoMetadataResponse,
} from '../shared/types';
import { BaitBuddyOverlay } from './overlay';
import { extractBrowserTranscript } from './transcriptFallback';

const LOG_PREFIX = '[BaitBuddy]';
const MAX_WAIT_MS = 15000;
const POLL_INTERVAL_MS = 300;

interface StaleSnapshot {
  videoId: string;
  title: string;
  channelName: string;
}

let currentMetadata: VideoMetadata | null = null;
let lastEmittedKey: string | null = null;
let lastAnalyzedVideoId: string | null = null;
let staleSnapshot: StaleSnapshot | null = null;

let activeObserver: MutationObserver | null = null;
let activePlayerObserver: MutationObserver | null = null;
let activeVideoEl: HTMLVideoElement | null = null;
let activeVideoListener: (() => void) | null = null;
let activePlayTriggerEl: HTMLVideoElement | null = null;
let activePlayTriggerListener: (() => void) | null = null;
let activePollTimer: number | null = null;
let activeTimeoutTimer: number | null = null;
let navigationGeneration = 0;

function seekMainVideo(timestamp: number): boolean {
  const videoEl = getMainVideoElement();
  if (!videoEl) {
    return false;
  }
  videoEl.currentTime = Math.max(0, timestamp);
  if (videoEl.paused) {
    void videoEl.play().catch(() => {});
  }
  return true;
}

const overlay = new BaitBuddyOverlay((timestamp) => {
  seekMainVideo(timestamp);
});

function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '';
  }

  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

function getWatchVideoId(): string | null {
  if (window.location.pathname !== '/watch') {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const videoId = params.get('v')?.trim();
  return videoId || null;
}

function isDomSyncedToVideo(videoId: string): boolean {
  const watchFlexy = document.querySelector('ytd-watch-flexy');
  const flexyVideoId = watchFlexy?.getAttribute('video-id');
  if (flexyVideoId && flexyVideoId !== videoId) {
    return false;
  }

  const watchMetadata = document.querySelector('ytd-watch-metadata');
  const metadataVideoId = watchMetadata?.getAttribute('video-id');
  if (metadataVideoId && metadataVideoId !== videoId) {
    return false;
  }

  return true;
}

function hasExplicitMatchingMetadataId(videoId: string): boolean {
  const watchMetadata = document.querySelector('ytd-watch-metadata');
  return watchMetadata?.getAttribute('video-id') === videoId;
}

function isAdCurrentlyPlaying(): boolean {
  const player = document.querySelector('#movie_player');
  return player?.classList.contains('ad-showing') ?? false;
}

function getMainVideoElement(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video');
}

function isMainVideoPlaying(): boolean {
  if (isAdCurrentlyPlaying()) {
    return false;
  }
  const videoEl = getMainVideoElement();
  return Boolean(videoEl && !videoEl.paused && !videoEl.ended && videoEl.readyState >= 2);
}

function extractTitle(): string {
  const selectors = [
    'ytd-watch-metadata h1 yt-formatted-string',
    '#title h1 yt-formatted-string',
    'h1.ytd-watch-metadata yt-formatted-string',
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text) {
      return text;
    }
  }

  return '';
}

function extractChannelName(): string {
  const selectors = [
    'ytd-watch-metadata ytd-channel-name yt-formatted-string a',
    'ytd-watch-metadata #channel-name yt-formatted-string a',
    '#owner ytd-channel-name a',
    'ytd-watch-metadata ytd-channel-name yt-formatted-string',
  ];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text) {
      return text;
    }
  }

  return '';
}

function extractDuration(): string {
  if (isAdCurrentlyPlaying()) {
    return '';
  }

  const durationEl = document.querySelector('#movie_player .ytp-time-duration');
  const durationText = durationEl?.textContent?.trim();
  if (durationText && durationText !== '0:00') {
    return durationText;
  }

  const videoEl = getMainVideoElement();
  if (videoEl && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
    return formatDuration(videoEl.duration);
  }

  return '';
}

function tryExtractMetadata(videoId: string): VideoMetadata | null {
  if (!isDomSyncedToVideo(videoId)) {
    return null;
  }

  const title = extractTitle();
  const channelName = extractChannelName();
  const duration = extractDuration();

  if (!title || !channelName || !duration) {
    return null;
  }

  if (
    staleSnapshot &&
    staleSnapshot.videoId !== videoId &&
    !hasExplicitMatchingMetadataId(videoId) &&
    title === staleSnapshot.title &&
    channelName === staleSnapshot.channelName
  ) {
    return null;
  }

  return {
    videoId,
    title,
    channelName,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    duration,
  };
}

function sendRuntimeMessageSafe(message: ExtensionMessage): void {
  try {
    chrome.runtime.sendMessage(message, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Extension context invalidated
  }
}

function notifyMetadataUpdated(metadata: VideoMetadata | null): void {
  sendRuntimeMessageSafe({
    type: 'VIDEO_METADATA_UPDATED',
    payload: metadata,
  });
}

function triggerAnalysisIfPlaying(metadata: VideoMetadata): void {
  if (lastAnalyzedVideoId === metadata.videoId) {
    return;
  }
  if (!isMainVideoPlaying()) {
    return;
  }
  if (getWatchVideoId() !== metadata.videoId) {
    return;
  }

  lastAnalyzedVideoId = metadata.videoId;
  console.log(`${LOG_PREFIX} Video started playing, requesting analysis:`, metadata.videoId);
  sendRuntimeMessageSafe({
    type: 'ANALYZE_VIDEO',
    payload: metadata,
  });
}

function detachPlayTriggerListener(): void {
  if (activePlayTriggerEl && activePlayTriggerListener) {
    activePlayTriggerEl.removeEventListener('playing', activePlayTriggerListener);
  }
  activePlayTriggerEl = null;
  activePlayTriggerListener = null;
}

function ensurePlayTriggerAttached(metadata: VideoMetadata): void {
  if (lastAnalyzedVideoId === metadata.videoId) {
    return;
  }

  if (isMainVideoPlaying()) {
    triggerAnalysisIfPlaying(metadata);
    return;
  }

  const videoEl = getMainVideoElement();
  if (!videoEl) {
    return;
  }

  detachPlayTriggerListener();
  activePlayTriggerEl = videoEl;
  activePlayTriggerListener = () => {
    if (!currentMetadata || currentMetadata.videoId !== metadata.videoId) {
      detachPlayTriggerListener();
      return;
    }
    if (!isAdCurrentlyPlaying()) {
      triggerAnalysisIfPlaying(currentMetadata);
      if (lastAnalyzedVideoId === metadata.videoId) {
        detachPlayTriggerListener();
      }
    }
  };
  videoEl.addEventListener('playing', activePlayTriggerListener);
}

function cleanupPendingDetection(): void {
  if (activeObserver) {
    activeObserver.disconnect();
    activeObserver = null;
  }
  if (activePlayerObserver) {
    activePlayerObserver.disconnect();
    activePlayerObserver = null;
  }
  if (activeVideoEl && activeVideoListener) {
    activeVideoEl.removeEventListener('loadedmetadata', activeVideoListener);
    activeVideoEl.removeEventListener('playing', activeVideoListener);
    activeVideoEl.removeEventListener('durationchange', activeVideoListener);
  }
  activeVideoEl = null;
  activeVideoListener = null;

  if (activePollTimer !== null) {
    window.clearInterval(activePollTimer);
    activePollTimer = null;
  }
  if (activeTimeoutTimer !== null) {
    window.clearTimeout(activeTimeoutTimer);
    activeTimeoutTimer = null;
  }
}

function commitMetadata(metadata: VideoMetadata): void {
  const key = `${metadata.videoId}|${metadata.title}|${metadata.channelName}|${metadata.duration}`;
  if (key !== lastEmittedKey) {
    staleSnapshot = null;
    lastEmittedKey = key;
    currentMetadata = metadata;
    console.log(`${LOG_PREFIX} Video detected:`, metadata);
    notifyMetadataUpdated(metadata);
  }

  ensurePlayTriggerAttached(metadata);
}

function clearMetadataIfNeeded(): void {
  detachPlayTriggerListener();
  overlay.resetForVideo(null);
  if (currentMetadata !== null || lastEmittedKey !== null || lastAnalyzedVideoId !== null) {
    currentMetadata = null;
    lastEmittedKey = null;
    lastAnalyzedVideoId = null;
    staleSnapshot = null;
    console.log(`${LOG_PREFIX} Left YouTube watch page.`);
    notifyMetadataUpdated(null);
  }
}

function watchAdAndPlaybackCompletion(
  generation: number,
  onReadyToRetry: () => void
): void {
  const player = document.querySelector('#movie_player');
  if (player && !activePlayerObserver) {
    activePlayerObserver = new MutationObserver(() => {
      if (generation !== navigationGeneration) return;
      if (!isAdCurrentlyPlaying()) {
        onReadyToRetry();
      }
    });
    activePlayerObserver.observe(player, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  const videoEl = getMainVideoElement();
  if (videoEl && videoEl !== activeVideoEl) {
    if (activeVideoEl && activeVideoListener) {
      activeVideoEl.removeEventListener('loadedmetadata', activeVideoListener);
      activeVideoEl.removeEventListener('playing', activeVideoListener);
      activeVideoEl.removeEventListener('durationchange', activeVideoListener);
    }
    activeVideoEl = videoEl;
    activeVideoListener = () => {
      if (generation !== navigationGeneration) return;
      if (!isAdCurrentlyPlaying()) {
        onReadyToRetry();
      }
    };
    videoEl.addEventListener('loadedmetadata', activeVideoListener);
    videoEl.addEventListener('playing', activeVideoListener);
    videoEl.addEventListener('durationchange', activeVideoListener);
  }
}

function detectVideo(): void {
  cleanupPendingDetection();
  const generation = ++navigationGeneration;
  const videoId = getWatchVideoId();
  overlay.resetForVideo(videoId);

  if (!videoId) {
    clearMetadataIfNeeded();
    return;
  }

  if (currentMetadata && currentMetadata.videoId !== videoId) {
    detachPlayTriggerListener();
    staleSnapshot = {
      videoId: currentMetadata.videoId,
      title: currentMetadata.title,
      channelName: currentMetadata.channelName,
    };
    currentMetadata = null;
    lastEmittedKey = null;
    lastAnalyzedVideoId = null;
    notifyMetadataUpdated(null);
  }

  const attemptExtraction = (): boolean => {
    if (generation !== navigationGeneration) {
      return true;
    }

    const activeVideoId = getWatchVideoId();
    if (activeVideoId !== videoId) {
      return true;
    }

    watchAdAndPlaybackCompletion(generation, () => {
      attemptExtraction();
    });

    const metadata = tryExtractMetadata(videoId);
    if (metadata) {
      commitMetadata(metadata);
      cleanupPendingDetection();
      return true;
    }

    return false;
  };

  if (attemptExtraction()) {
    return;
  }

  activeObserver = new MutationObserver(() => {
    attemptExtraction();
  });

  if (document.body) {
    activeObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  activePollTimer = window.setInterval(() => {
    attemptExtraction();
  }, POLL_INTERVAL_MS);

  activeTimeoutTimer = window.setTimeout(() => {
    if (generation !== navigationGeneration) return;

    if (isAdCurrentlyPlaying()) {
      if (activePollTimer !== null) {
        window.clearInterval(activePollTimer);
        activePollTimer = null;
      }
      if (activeObserver) {
        activeObserver.disconnect();
        activeObserver = null;
      }
      return;
    }

    cleanupPendingDetection();
  }, MAX_WAIT_MS);
}

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (
      response: VideoMetadataResponse | BrowserTranscriptResponse | { ok: boolean }
    ) => void
  ) => {
    if (message.type === 'GET_VIDEO_METADATA') {
      const videoId = getWatchVideoId();
      if (!videoId) {
        sendResponse({ metadata: null });
        return false;
      }

      if (currentMetadata && currentMetadata.videoId === videoId) {
        sendResponse({ metadata: currentMetadata });
        return false;
      }

      const fresh = tryExtractMetadata(videoId);
      if (fresh) {
        commitMetadata(fresh);
        sendResponse({ metadata: fresh });
      } else {
        sendResponse({ metadata: null });
      }
      return false;
    }

    if (message.type === 'EXTRACT_BROWSER_TRANSCRIPT') {
      void extractBrowserTranscript(message.videoId, getWatchVideoId).then(
        (transcript) => {
          sendResponse({ videoId: message.videoId, transcript });
        }
      );
      return true;
    }

    if (message.type === 'SEEK_VIDEO') {
      const ok = seekMainVideo(message.timestamp);
      sendResponse({ ok });
      return false;
    }

    if (message.type === 'TAB_STATE_UPDATED') {
      const activeVideoId = getWatchVideoId();
      const state = message.state;
      if (!activeVideoId || state.videoId !== activeVideoId) {
        return false;
      }

      if (state.status === 'analyzing') {
        overlay.showAnalyzing(activeVideoId);
      } else if (state.status === 'completed' && state.analysis) {
        overlay.showResult(activeVideoId, state.analysis);
      } else if (state.status === 'error' && state.error) {
        overlay.showError(activeVideoId, state.error);
      }
      return false;
    }

    return false;
  }
);

window.addEventListener('yt-navigate-finish', detectVideo);
window.addEventListener('yt-page-data-updated', detectVideo);
window.addEventListener('popstate', detectVideo);

detectVideo();
