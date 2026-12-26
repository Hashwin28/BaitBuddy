import type {
  BrowserTranscriptPayload,
  BrowserTranscriptSegment,
} from '../shared/types';

const TRANSCRIPT_PANEL_SELECTOR =
  'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]';

interface PanelConfig {
  params: string;
  clientVersion: string;
  visitorData?: string;
}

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

  return normalizeRawItems(rawItems);
}

function normalizeRawItems(
  rawItems: Array<{ start: number; text: string }>
): BrowserTranscriptSegment[] {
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

function paramsMatchesVideoId(params: string, videoId: string): boolean {
  try {
    return atob(params).includes(videoId);
  } catch {
    return false;
  }
}

function extractPanelConfigFromText(
  sourceText: string,
  expectedVideoId: string
): PanelConfig | null {
  let searchFrom = 0;
  let matchedParams: string | null = null;

  while (searchFrom < sourceText.length) {
    const pIdx = sourceText.indexOf('PAmodern_transcript_view', searchFrom);
    if (pIdx === -1) break;
    const snippet = sourceText.slice(Math.max(0, pIdx - 280), pIdx + 420);
    const pm = snippet.match(/"params"\s*:\s*"([^"]+)"/);
    if (pm?.[1] && paramsMatchesVideoId(pm[1], expectedVideoId)) {
      matchedParams = pm[1];
      break;
    }
    searchFrom = pIdx + 24;
  }

  if (!matchedParams) {
    return null;
  }

  const verM = sourceText.match(/"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/);
  const visM = sourceText.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/);
  return {
    params: matchedParams,
    clientVersion: verM?.[1] || '2.20261222.00.00',
    visitorData: visM?.[1],
  };
}

async function resolvePanelConfig(
  expectedVideoId: string
): Promise<PanelConfig | null> {
  const inlineText = Array.from(document.scripts)
    .map((s) => s.textContent || '')
    .join('\n');
  const inlineConfig = extractPanelConfigFromText(inlineText, expectedVideoId);
  if (inlineConfig) {
    return inlineConfig;
  }

  // After SPA navigation, fetch the watch page HTML same-origin to get the new video's panel params
  try {
    const resp = await fetch(
      `https://www.youtube.com/watch?v=${encodeURIComponent(expectedVideoId)}`,
      { credentials: 'include' }
    );
    if (!resp.ok) {
      return null;
    }
    const html = await resp.text();
    return extractPanelConfigFromText(html, expectedVideoId);
  } catch {
    return null;
  }
}

function parseSegmentsFromPanelJson(data: unknown): BrowserTranscriptSegment[] {
  const rawItems: Array<{ start: number; text: string }> = [];

  function walk(node: unknown): void {
    if (!node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item);
      }
      return;
    }

    const record = node as Record<string, unknown>;

    // Modern YouTube get_panel structure: transcriptSegmentViewModel
    const modern = record.transcriptSegmentViewModel as
      | Record<string, unknown>
      | undefined;
    if (modern && typeof modern === 'object') {
      const tsRaw = typeof modern.timestamp === 'string' ? modern.timestamp : '';
      const start = parseTimestampToSeconds(tsRaw);
      const rawText =
        typeof modern.simpleText === 'string'
          ? modern.simpleText
          : typeof (modern.text as Record<string, unknown> | undefined)?.content ===
              'string'
            ? String((modern.text as Record<string, unknown>).content)
            : '';
      const cleaned = rawText.replace(/\s+/g, ' ').trim();
      if (start !== null && cleaned) {
        rawItems.push({ start, text: cleaned });
      }
      return;
    }

    // Legacy transcriptSegmentRenderer fallback
    const legacy = record.transcriptSegmentRenderer as
      | Record<string, unknown>
      | undefined;
    if (legacy && typeof legacy === 'object') {
      const startMs = Number(legacy.startMs);
      const snippet = legacy.snippet as
        | { runs?: Array<{ text?: string }> }
        | undefined;
      const text = (snippet?.runs ?? [])
        .map((r) => r.text || '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (Number.isFinite(startMs) && startMs >= 0 && text) {
        rawItems.push({ start: startMs / 1000, text });
      }
      return;
    }

    for (const key of Object.keys(record)) {
      walk(record[key]);
    }
  }

  walk(data);
  return normalizeRawItems(rawItems);
}

async function fetchSegmentsViaGetPanel(
  expectedVideoId: string,
  getCurrentVideoId: () => string | null
): Promise<BrowserTranscriptSegment[]> {
  const config = await resolvePanelConfig(expectedVideoId);
  if (!config || getCurrentVideoId() !== expectedVideoId) {
    return [];
  }

  try {
    const resp = await fetch('/youtubei/v1/get_panel?prettyPrint=false', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-YouTube-Client-Name': '1',
        'X-YouTube-Client-Version': config.clientVersion,
      },
      body: JSON.stringify({
        context: {
          client: {
            hl: document.documentElement.lang || 'en',
            clientName: 'WEB',
            clientVersion: config.clientVersion,
            ...(config.visitorData ? { visitorData: config.visitorData } : {}),
          },
        },
        panelId: 'PAmodern_transcript_view',
        params: config.params,
      }),
    });

    if (!resp.ok || getCurrentVideoId() !== expectedVideoId) {
      return [];
    }

    const data: unknown = await resp.json();
    if (getCurrentVideoId() !== expectedVideoId) {
      return [];
    }

    return parseSegmentsFromPanelJson(data);
  } catch {
    return [];
  }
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
 * Extracts legitimately available caption data in the background without
 * opening YouTube's transcript panel, altering playback, or enabling subtitles.
 */
export async function extractBrowserTranscript(
  expectedVideoId: string,
  getCurrentVideoId: () => string | null
): Promise<BrowserTranscriptPayload | null> {
  if (getCurrentVideoId() !== expectedVideoId) {
    return null;
  }

  let segments = readTranscriptSegmentsFromDom();
  if (!hasCompleteTranscript(segments)) {
    segments = await fetchSegmentsViaGetPanel(
      expectedVideoId,
      getCurrentVideoId
    );
  }

  if (
    getCurrentVideoId() !== expectedVideoId ||
    !hasCompleteTranscript(segments)
  ) {
    return null;
  }

  return {
    language: readTranscriptLanguage(),
    language_code: document.documentElement.lang?.slice(0, 8) || 'und',
    is_generated: true,
    segments: segments.slice(0, 5000),
  };
}
