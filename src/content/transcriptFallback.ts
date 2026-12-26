import type {
  BrowserTranscriptPayload,
  BrowserTranscriptSegment,
} from '../shared/types';

const TRANSCRIPT_PANEL_SELECTOR =
  'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]';

export function parseTimestampToSeconds(raw: string): number | null {
  const parts = raw
    .trim()
    .split(':')
    .map((p) => Number(p.trim()));
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((n) => !Number.isFinite(n) || n < 0)
  ) {
    return null;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function readTranscriptSegmentsFromDom(): BrowserTranscriptSegment[] {
  const rawItems: Array<{ start: number; text: string }> = [];

  // Current YouTube DOM: <transcript-segment-view-model>
  const modernNodes = document.querySelectorAll('transcript-segment-view-model');
  if (modernNodes.length > 0) {
    modernNodes.forEach((node) => {
      const timeText =
        node
          .querySelector('.ytwTranscriptSegmentViewModelTimestamp')
          ?.textContent?.trim() ?? '';
      const text =
        node
          .querySelector('span.ytAttributedStringHost[role="text"], span[role="text"]')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim() ?? '';
      const start = parseTimestampToSeconds(timeText);
      if (start !== null && text) {
        rawItems.push({ start, text });
      }
    });
  } else {
    // Legacy YouTube DOM fallback: <ytd-transcript-segment-renderer>
    const legacyNodes = document.querySelectorAll('ytd-transcript-segment-renderer');
    legacyNodes.forEach((node) => {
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
  }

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

function readTranscriptLanguage(): string {
  const langEl = document.querySelector(
    `${TRANSCRIPT_PANEL_SELECTOR} #footer yt-dropdown-menu tp-yt-paper-button, ytd-transcript-renderer #footer yt-sort-filter-sub-menu-renderer`
  );
  const text = langEl?.textContent?.replace(/\s+/g, ' ').trim();
  return text && text.length <= 64 ? text : 'YouTube UI';
}

function hasCompleteTranscript(segments: BrowserTranscriptSegment[]): boolean {
  if (segments.length === 0) {
    return false;
  }
  const totalWords = segments
    .map((s) => s.text.split(/\s+/).filter(Boolean).length)
    .reduce((a, b) => a + b, 0);
  return totalWords >= 5;
}

/**
 * Reads transcript segments only if already accessible in YouTube's DOM.
 * Never automatically opens YouTube's transcript panel.
 */
export async function extractBrowserTranscript(
  expectedVideoId: string,
  getCurrentVideoId: () => string | null
): Promise<BrowserTranscriptPayload | null> {
  if (getCurrentVideoId() !== expectedVideoId) {
    return null;
  }

  const segments = readTranscriptSegmentsFromDom();
  if (!hasCompleteTranscript(segments)) {
    return null;
  }

  return {
    language: readTranscriptLanguage(),
    language_code: document.documentElement.lang?.slice(0, 8) || 'und',
    is_generated: true,
    segments: segments.slice(0, 5000),
  };
}
