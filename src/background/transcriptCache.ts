import type { TranscriptForAnalysis } from './geminiService';

const TRANSCRIPT_CACHE_PREFIX = 'bb_transcript_v1_';
const TRANSCRIPT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TRANSCRIPT_ENTRIES = 30;
const MAX_TRANSCRIPT_CACHE_BYTES = 3 * 1024 * 1024;
const MAX_SINGLE_ENTRY_BYTES = 350 * 1024;

interface CachedTranscriptEntry {
  transcript: TranscriptForAnalysis;
  expiresAt: number;
  lastAccessedAt: number;
  byteSize: number;
}

function estimateBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return 0;
  }
}

function storageKeyFor(videoId: string): string {
  return `${TRANSCRIPT_CACHE_PREFIX}${videoId}`;
}

export async function getCachedTranscript(
  videoId: string
): Promise<TranscriptForAnalysis | null> {
  const key = storageKeyFor(videoId);
  try {
    const stored = await chrome.storage.local.get(key);
    const entry = stored[key] as CachedTranscriptEntry | undefined;
    if (!entry) return null;

    const now = Date.now();
    if (!entry.expiresAt || entry.expiresAt <= now) {
      await chrome.storage.local.remove(key);
      return null;
    }

    // Refresh LRU timestamp opportunistically without blocking return
    const updated: CachedTranscriptEntry = {
      ...entry,
      lastAccessedAt: now,
    };
    void chrome.storage.local.set({ [key]: updated }).catch(() => {});
    return entry.transcript;
  } catch {
    return null;
  }
}

async function pruneAndMakeRoom(
  incomingKey: string,
  incomingBytes: number
): Promise<void> {
  const all = await chrome.storage.local.get(null);
  const now = Date.now();
  const expiredKeys: string[] = [];
  const active: Array<{ key: string; lastAccessedAt: number; byteSize: number }> = [];

  for (const [key, val] of Object.entries(all)) {
    if (!key.startsWith(TRANSCRIPT_CACHE_PREFIX) || key === incomingKey) {
      continue;
    }
    const entry = val as Partial<CachedTranscriptEntry> | undefined;
    if (!entry || !entry.expiresAt || entry.expiresAt <= now || !entry.transcript) {
      expiredKeys.push(key);
      continue;
    }
    const size =
      typeof entry.byteSize === 'number' && entry.byteSize > 0
        ? entry.byteSize
        : estimateBytes(entry);
    active.push({
      key,
      lastAccessedAt: entry.lastAccessedAt ?? entry.expiresAt - TRANSCRIPT_CACHE_TTL_MS,
      byteSize: size,
    });
  }

  if (expiredKeys.length > 0) {
    await chrome.storage.local.remove(expiredKeys);
  }

  // Sort oldest-accessed first for LRU eviction
  active.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  let totalBytes = active.reduce((sum, item) => sum + item.byteSize, 0) + incomingBytes;
  let totalCount = active.length + 1;
  const evictKeys: string[] = [];

  while (
    active.length > 0 &&
    (totalCount > MAX_TRANSCRIPT_ENTRIES || totalBytes > MAX_TRANSCRIPT_CACHE_BYTES)
  ) {
    const oldest = active.shift();
    if (!oldest) break;
    evictKeys.push(oldest.key);
    totalBytes -= oldest.byteSize;
    totalCount -= 1;
  }

  if (evictKeys.length > 0) {
    await chrome.storage.local.remove(evictKeys);
  }
}

export async function setCachedTranscript(
  videoId: string,
  transcript: TranscriptForAnalysis
): Promise<void> {
  const key = storageKeyFor(videoId);
  const now = Date.now();
  const entry: CachedTranscriptEntry = {
    transcript,
    expiresAt: now + TRANSCRIPT_CACHE_TTL_MS,
    lastAccessedAt: now,
    byteSize: 0,
  };
  entry.byteSize = estimateBytes(entry);

  if (entry.byteSize === 0 || entry.byteSize > MAX_SINGLE_ENTRY_BYTES) {
    return;
  }

  try {
    await pruneAndMakeRoom(key, entry.byteSize);
    await chrome.storage.local.set({ [key]: entry });
  } catch {
    // Quota fallback: clear all transcript cache entries and retry once
    try {
      const all = await chrome.storage.local.get(null);
      const keysToRemove = Object.keys(all).filter((k) =>
        k.startsWith(TRANSCRIPT_CACHE_PREFIX)
      );
      if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
      }
      await chrome.storage.local.set({ [key]: entry });
    } catch {
      // Never fail analysis because of local cache write issues
    }
  }
}
