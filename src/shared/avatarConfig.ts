import type { AnalysisResult, VerdictType } from './types';

export type AvatarMood =
  | 'analyzing'
  | 'worth_watching'
  | 'partially_misleading'
  | 'clickbait'
  | 'insufficient_evidence'
  | 'error';

export interface MoodTheme {
  label: string;
  accent: string;
  glow: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export const MOOD_THEMES: Record<AvatarMood, MoodTheme> = {
  analyzing: {
    label: 'Analyzing...',
    accent: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.55)',
    badgeBg: 'rgba(168, 85, 247, 0.16)',
    badgeBorder: 'rgba(168, 85, 247, 0.45)',
    badgeText: '#d8b4fe',
  },
  worth_watching: {
    label: 'Not Clickbait',
    accent: '#10b981',
    glow: 'rgba(16, 185, 129, 0.55)',
    badgeBg: 'rgba(16, 185, 129, 0.16)',
    badgeBorder: 'rgba(16, 185, 129, 0.45)',
    badgeText: '#6ee7b7',
  },
  partially_misleading: {
    label: 'Partially Misleading',
    accent: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.55)',
    badgeBg: 'rgba(245, 158, 11, 0.16)',
    badgeBorder: 'rgba(245, 158, 11, 0.45)',
    badgeText: '#fcd34d',
  },
  clickbait: {
    label: 'Clickbait',
    accent: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.55)',
    badgeBg: 'rgba(244, 63, 94, 0.16)',
    badgeBorder: 'rgba(244, 63, 94, 0.45)',
    badgeText: '#fda4af',
  },
  insufficient_evidence: {
    label: 'Unable to Verify',
    accent: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.45)',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
    badgeBorder: 'rgba(148, 163, 184, 0.4)',
    badgeText: '#cbd5e1',
  },
  error: {
    label: 'Unable to Verify',
    accent: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.45)',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
    badgeBorder: 'rgba(148, 163, 184, 0.4)',
    badgeText: '#cbd5e1',
  },
};

export function verdictToMood(verdict: VerdictType): AvatarMood {
  return verdict;
}

export function resolveCheemsUrl(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL('assets/cheems.png');
  }
  return '/assets/cheems.png';
}

export const AVATAR_SHADOW_CSS = `
  :host {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  }

  * {
    box-sizing: border-box;
  }

  .bb-root {
    position: absolute;
    top: 52px;
    right: 14px;
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
    transform-origin: top right;
    transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .bb-root.bb-entering {
    animation: bb-enter 0.42s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .bb-root.bb-exiting {
    opacity: 0;
    transform: translateY(-8px) scale(0.92);
  }

  @keyframes bb-enter {
    0% {
      opacity: 0;
      transform: translateY(-10px) scale(0.88);
    }
    70% {
      opacity: 1;
      transform: translateY(2px) scale(1.03);
    }
    100% {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes bb-bounce {
    0%, 100% {
      transform: translateY(0px);
    }
    50% {
      transform: translateY(-5px);
    }
  }

  .bb-bubble {
    pointer-events: auto;
    width: 230px;
    max-width: calc(100vw - 105px);
    background: rgba(15, 12, 26, 0.92);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(139, 92, 246, 0.36);
    border-radius: 16px;
    padding: 9px 11px;
    color: #f4f4f5;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
    transform-origin: right center;
    transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .bb-bubble.bb-minimized {
    opacity: 0;
    transform: translateX(12px) scale(0.92);
    pointer-events: none;
    position: absolute;
    right: 72px;
  }

  .bb-bubble-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 5px;
  }

  .bb-verdict-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.01em;
    border: 1px solid var(--bb-badge-border, rgba(168, 85, 247, 0.45));
    background: var(--bb-badge-bg, rgba(168, 85, 247, 0.16));
    color: var(--bb-badge-text, #d8b4fe);
  }

  .bb-verdict-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--bb-accent, #a855f7);
    box-shadow: 0 0 6px var(--bb-glow, rgba(168, 85, 247, 0.6));
  }

  .bb-dismiss-btn {
    appearance: none;
    border: none;
    background: rgba(255, 255, 255, 0.08);
    color: #a1a1aa;
    width: 20px;
    height: 20px;
    border-radius: 999px;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background 0.18s ease, color 0.18s ease;
  }

  .bb-dismiss-btn:hover {
    background: rgba(168, 85, 247, 0.25);
    color: #ffffff;
  }

  .bb-reason {
    margin: 0;
    font-size: 12px;
    line-height: 1.4;
    color: #e4e4e7;
  }

  .bb-avatar-btn {
    pointer-events: auto;
    appearance: none;
    border: none;
    background: transparent;
    box-shadow: none;
    padding: 0;
    margin: 0;
    cursor: pointer;
    display: block;
    line-height: 0;
    animation: bb-bounce 2.8s ease-in-out infinite;
    transition: transform 0.2s ease;
  }

  .bb-avatar-btn:hover {
    transform: scale(1.07);
  }

  .bb-cheems-img {
    width: 65px;
    height: auto;
    display: block;
    background: transparent;
    border: none;
    user-select: none;
    pointer-events: none;
  }

  @media (max-width: 640px) {
    .bb-root {
      top: 44px;
      right: 10px;
      transform: scale(0.86);
    }
  }
`;

function truncateUnderTenWords(text: string, maxWords = 9): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return words.join(' ');
  }
  return `${words.slice(0, maxWords).join(' ').replace(/[,:;]+$/, '')}.`;
}

export function buildOverlayMarkup(options: {
  mood: AvatarMood;
  reason: string;
  usefulTimestamp: number | null;
  minimized: boolean;
  avatarUrl?: string;
}): { markup: string; theme: MoodTheme } {
  const theme = MOOD_THEMES[options.mood];
  const safeReason =
    options.mood === 'error' || options.mood === 'insufficient_evidence'
      ? 'Insufficient information to verify this video.'
      : truncateUnderTenWords(options.reason, 9);
  const imgSrc = options.avatarUrl ?? resolveCheemsUrl();

  const markup = `
    <div class="bb-bubble ${options.minimized ? 'bb-minimized' : ''}" role="dialog" aria-label="BaitBuddy verdict">
      <div class="bb-bubble-header">
        <span class="bb-verdict-badge">
          <span class="bb-verdict-dot"></span>
          <span>${theme.label}</span>
        </span>
        <button type="button" class="bb-dismiss-btn" data-bb-dismiss aria-label="Dismiss BaitBuddy">✕</button>
      </div>
      <p class="bb-reason">${escapeHtml(safeReason)}</p>
    </div>
    <button type="button" class="bb-avatar-btn" data-bb-toggle aria-label="Toggle BaitBuddy analysis">
      <img class="bb-cheems-img" src="${escapeHtml(imgSrc)}" alt="BaitBuddy mascot" width="65" draggable="false" />
    </button>
  `;

  return { markup, theme };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function analysisToAvatarState(analysis: AnalysisResult): {
  mood: AvatarMood;
  reason: string;
  usefulTimestamp: number | null;
} {
  return {
    mood: verdictToMood(analysis.verdict),
    reason: analysis.reason,
    usefulTimestamp: analysis.useful_timestamp,
  };
}
