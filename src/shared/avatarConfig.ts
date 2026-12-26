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
    label: 'Worth Watching',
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
    label: 'Insufficient Evidence',
    accent: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.45)',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
    badgeBorder: 'rgba(148, 163, 184, 0.4)',
    badgeText: '#cbd5e1',
  },
  error: {
    label: 'Unavailable',
    accent: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.4)',
    badgeBg: 'rgba(244, 63, 94, 0.14)',
    badgeBorder: 'rgba(244, 63, 94, 0.35)',
    badgeText: '#fda4af',
  },
};

export function verdictToMood(verdict: VerdictType): AvatarMood {
  return verdict;
}

export function formatAvatarTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function renderRobotSvg(mood: AvatarMood): string {
  const theme = MOOD_THEMES[mood];

  let faceMarkup = '';
  if (mood === 'analyzing') {
    faceMarkup = `
      <g class="bb-eyes-blink">
        <circle class="bb-eye-thinking" cx="27" cy="34" r="3.4" fill="${theme.accent}" />
        <circle class="bb-eye-thinking" cx="41" cy="34" r="3.4" fill="${theme.accent}" />
      </g>
      <circle class="bb-think-dot bb-dot-1" cx="29" cy="43" r="1.4" fill="#c084fc" />
      <circle class="bb-think-dot bb-dot-2" cx="34" cy="43" r="1.4" fill="#c084fc" />
      <circle class="bb-think-dot bb-dot-3" cx="39" cy="43" r="1.4" fill="#c084fc" />
    `;
  } else if (mood === 'worth_watching') {
    faceMarkup = `
      <path d="M23 35 Q27 29 31 35" stroke="${theme.accent}" stroke-width="2.6" stroke-linecap="round" fill="none" />
      <path d="M37 35 Q41 29 45 35" stroke="${theme.accent}" stroke-width="2.6" stroke-linecap="round" fill="none" />
      <path d="M28 41 Q34 46 40 41" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" fill="none" />
    `;
  } else if (mood === 'partially_misleading') {
    faceMarkup = `
      <g class="bb-eyes-suspicious">
        <line x1="23" y1="32" x2="31" y2="33.5" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" />
        <circle cx="28.5" cy="36" r="2.2" fill="${theme.accent}" />
        <line x1="37" y1="33.5" x2="45" y2="32" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" />
        <circle cx="42.5" cy="36" r="2.2" fill="${theme.accent}" />
      </g>
      <path d="M28 42.5 Q34 41 40 43.5" stroke="${theme.accent}" stroke-width="2.2" stroke-linecap="round" fill="none" />
    `;
  } else if (mood === 'clickbait') {
    faceMarkup = `
      <path d="M23 32 L30 35 L23 38" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <path d="M45 32 L38 35 L45 38" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <path d="M28 44.5 Q34 39.5 40 44.5" stroke="${theme.accent}" stroke-width="2.4" stroke-linecap="round" fill="none" />
    `;
  } else {
    // insufficient_evidence or error
    faceMarkup = `
      <circle cx="27" cy="34.5" r="3.4" stroke="${theme.accent}" stroke-width="2.2" fill="none" />
      <circle cx="27" cy="34.5" r="1.2" fill="${theme.accent}" />
      <circle cx="41" cy="35" r="2.2" fill="${theme.accent}" />
      <path d="M28 43 Q31 41 34 43 T40 43" stroke="${theme.accent}" stroke-width="2.1" stroke-linecap="round" fill="none" />
    `;
  }

  return `
    <svg class="bb-robot-svg" viewBox="0 0 68 74" width="56" height="60" aria-hidden="true">
      <defs>
        <linearGradient id="bb-head-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2e1f4d" />
          <stop offset="100%" stop-color="#141122" />
        </linearGradient>
        <linearGradient id="bb-body-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#251a3d" />
          <stop offset="100%" stop-color="#110e1c" />
        </linearGradient>
      </defs>

      <!-- Antenna -->
      <line x1="34" y1="15" x2="34" y2="7" stroke="#8b5cf6" stroke-width="2.4" stroke-linecap="round" />
      <circle class="bb-antenna-orb" cx="34" cy="5.5" r="3.6" fill="${theme.accent}" />

      <!-- Side Ear Pods -->
      <rect x="7" y="29" width="5" height="14" rx="2.5" fill="#6d28d9" />
      <rect x="56" y="29" width="5" height="14" rx="2.5" fill="#6d28d9" />

      <!-- Head -->
      <rect x="12" y="15" width="44" height="36" rx="14" fill="url(#bb-head-grad)" stroke="#7c3aed" stroke-width="1.8" />

      <!-- Visor -->
      <rect x="17" y="22" width="34" height="24" rx="9" fill="#090714" stroke="rgba(167,139,250,0.28)" stroke-width="1" />

      <!-- Facial Expression -->
      ${faceMarkup}

      <!-- Torso -->
      <rect x="21" y="53" width="26" height="15" rx="7.5" fill="url(#bb-body-grad)" stroke="#6d28d9" stroke-width="1.5" />
      <circle class="bb-core-led" cx="34" cy="60.5" r="3.2" fill="${theme.accent}" />
    </svg>
  `;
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
    right: 16px;
    z-index: 60;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    pointer-events: none;
    transform-origin: top right;
    transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .bb-root.bb-entering {
    animation: bb-enter 0.38s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  .bb-root.bb-exiting {
    opacity: 0;
    transform: translateY(-8px) scale(0.92);
  }

  @keyframes bb-enter {
    from {
      opacity: 0;
      transform: translateY(-10px) scale(0.9);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes bb-float {
    0%, 100% {
      transform: translateY(0px);
    }
    50% {
      transform: translateY(-5px);
    }
  }

  @keyframes bb-blink {
    0%, 42%, 48%, 100% {
      transform: scaleY(1);
    }
    45% {
      transform: scaleY(0.12);
    }
  }

  @keyframes bb-think-pulse {
    0%, 100% {
      opacity: 0.35;
      transform: translateY(0);
    }
    50% {
      opacity: 1;
      transform: translateY(-1.5px);
    }
  }

  @keyframes bb-orb-pulse {
    0%, 100% {
      opacity: 0.75;
    }
    50% {
      opacity: 1;
    }
  }

  @keyframes bb-suspicious-glance {
    0%, 100% {
      transform: translateX(0);
    }
    50% {
      transform: translateX(1.5px);
    }
  }

  .bb-bubble {
    pointer-events: auto;
    width: 268px;
    max-width: calc(100vw - 110px);
    background: rgba(15, 12, 26, 0.94);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(139, 92, 246, 0.38);
    border-radius: 14px;
    padding: 11px 12px;
    color: #f4f4f5;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55), 0 0 18px rgba(139, 92, 246, 0.2);
    transform-origin: right center;
    transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .bb-bubble.bb-minimized {
    opacity: 0;
    transform: translateX(12px) scale(0.92);
    pointer-events: none;
    position: absolute;
    right: 68px;
  }

  .bb-bubble-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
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
    background: rgba(255, 255, 255, 0.06);
    color: #a1a1aa;
    width: 22px;
    height: 22px;
    border-radius: 999px;
    font-size: 13px;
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
    line-height: 1.45;
    color: #e4e4e7;
  }

  .bb-footer {
    margin-top: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .bb-timestamp-btn {
    appearance: none;
    border: 1px solid rgba(168, 85, 247, 0.45);
    background: rgba(168, 85, 247, 0.18);
    color: #e9d5ff;
    border-radius: 8px;
    padding: 4px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: background 0.18s ease, transform 0.15s ease;
  }

  .bb-timestamp-btn:hover {
    background: rgba(168, 85, 247, 0.34);
    transform: translateY(-1px);
  }

  .bb-avatar-btn {
    pointer-events: auto;
    appearance: none;
    border: 1px solid rgba(168, 85, 247, 0.4);
    background: radial-gradient(circle at 30% 30%, rgba(46, 31, 77, 0.96), rgba(15, 12, 26, 0.96));
    border-radius: 16px;
    padding: 5px 6px 3px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5), 0 0 18px var(--bb-glow, rgba(168, 85, 247, 0.5));
    animation: bb-float 3.2s ease-in-out infinite;
    transition: transform 0.2s ease, box-shadow 0.25s ease;
  }

  .bb-avatar-btn:hover {
    transform: scale(1.06);
  }

  .bb-eyes-blink {
    transform-origin: 34px 34px;
    animation: bb-blink 3.4s infinite;
  }

  .bb-eyes-suspicious {
    animation: bb-suspicious-glance 2.6s ease-in-out infinite;
  }

  .bb-think-dot {
    animation: bb-think-pulse 1.2s ease-in-out infinite;
  }
  .bb-dot-2 { animation-delay: 0.2s; }
  .bb-dot-3 { animation-delay: 0.4s; }

  .bb-antenna-orb,
  .bb-core-led {
    animation: bb-orb-pulse 1.8s ease-in-out infinite;
  }

  @media (max-width: 640px) {
    .bb-root {
      top: 44px;
      right: 10px;
      transform: scale(0.86);
    }
  }
`;

export function buildOverlayMarkup(options: {
  mood: AvatarMood;
  reason: string;
  usefulTimestamp: number | null;
  minimized: boolean;
}): { markup: string; theme: MoodTheme } {
  const theme = MOOD_THEMES[options.mood];
  const timestampHtml =
    options.usefulTimestamp !== null
      ? `<button type="button" class="bb-timestamp-btn" data-bb-seek="${options.usefulTimestamp}">▶ Jump to ${formatAvatarTimestamp(options.usefulTimestamp)}</button>`
      : '';

  const markup = `
    <div class="bb-bubble ${options.minimized ? 'bb-minimized' : ''}" role="dialog" aria-label="BaitBuddy verdict">
      <div class="bb-bubble-header">
        <span class="bb-verdict-badge">
          <span class="bb-verdict-dot"></span>
          <span>${theme.label}</span>
        </span>
        <button type="button" class="bb-dismiss-btn" data-bb-dismiss aria-label="Dismiss BaitBuddy">✕</button>
      </div>
      <p class="bb-reason">${escapeHtml(options.reason)}</p>
      ${timestampHtml ? `<div class="bb-footer">${timestampHtml}</div>` : ''}
    </div>
    <button type="button" class="bb-avatar-btn" data-bb-toggle aria-label="Toggle BaitBuddy analysis">
      ${renderRobotSvg(options.mood)}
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
