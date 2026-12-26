import type {
  BrowserTranscriptPayload,
  BrowserTranscriptSegment,
} from '../shared/types';

const PANEL_WAIT_MS = 3500;
const PANEL_POLL_MS = 200;

export function parseTimestampToSeconds(raw: string): number | null {
  const parts = raw
    .trim()
    .split(':')
    .map((p) => Number(p.trim()));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function readTranscriptSegmentsFromDom(): BrowserTranscriptSegment[] {
  const nodes = document.querySelectorAll('ytd-transcript-segment-renderer');
  if (!nodes.length) {
    return [];
  }

  const rawItems: Array<{ start: number; text: string }> = [];
  nodes.forEach((node) => {
    const timeText =
      node.querySelector('.segment-timestamp')?.textContent?.trim() ?? '';
    const text =
      node
        .querySelector('.segment-text')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? '';
    const start = parseTimestampToSeconds(timeText);
    if (start !== null && text) {
      rawItems.push({ start, text });
    }
  });

  return rawItems.map((item, idx) => {
    const nextStart = rawItems[idx + 1]?.start;
    const duration =
      nextStart !== undefined && nextStart > item.start
        ? Math.min(300, nextStart - item.start)
        : 5;
    return {
      start: item.start,
      duration,
      text: item.text,
    };
  });
}

function findShowTranscriptButton(): HTMLButtonElement | null {
  const direct = document.querySelector<HTMLButtonElement>(
    'ytd-video-description-transcript-section-renderer button:not([disabled])'
  );
  if (direct) return direct;

  const ariaBtn = document.querySelector<HTMLButtonElement>(
    'button[aria-label*="Show transcript" i]:not([disabled])'
  );
  if (ariaBtn) return ariaBtn;

  return null;
}

function readTranscriptLanguage(): string {
  const langEl = document.querySelector(
    'ytd-transcript-search-panel-renderer #footer yt-dropdown-menu tp-yt-paper-button, ytd-transcript-renderer #footer yt-sort-filter-sub-menu-renderer'
  );
  const text = langEl?.textContent?.replace(/\s+/g, ' ').trim();
  return text && text.length <= 64 ? text : 'YouTube UI';
}

export async function extractBrowserTranscript(
  expectedVideoId: string,
  getCurrentVideoId: () => string | null
): Promise<BrowserTranscriptPayload | null> {
  if (getCurrentVideoId() !== expectedVideoId) {
    return null;
  }

  let segments = readTranscriptSegmentsFromDom();
  if (segments.length === 0) {
    const showBtn = findShowTranscriptButton();
    if (!showBtn) {
      return null;
    }

    showBtn.click();

    segments = await new Promise<BrowserTranscriptSegment[]>((resolve) => {
      let settled = false;
      let observer: MutationObserver | null = null;
      let pollId: number | null = null;
      let timeoutId: number | null = null;

      const finish = (result: BrowserTranscriptSegment[]) => {
        if (settled) return;
        settled = true;
        observer?.disconnect();
        if (pollId !== null) window.clearInterval(pollId);
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        resolve(result);
      };

      const check = () => {
        if (getCurrentVideoId() !== expectedVideoId) {
          finish([]);
          return;
        }
        const found = readTranscriptSegmentsFromDom();
        if (found.length > 0) {
          finish(found);
        }
      };

      observer = new MutationObserver(check);
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
      pollId = window.setInterval(check, PANEL_POLL_MS);
      timeoutId = window.setTimeout(() => finish([]), PANEL_WAIT_MS);
    });
  }

  if (getCurrentVideoId() !== expectedVideoId || segments.length === 0) {
    return null;
  }

  return {
    language: readTranscriptLanguage(),
    language_code: document.documentElement.lang?.slice(0, 8) || 'und',
    is_generated: true,
    segments: segments.slice(0, 5000),
  };
}
