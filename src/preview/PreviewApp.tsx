import { useEffect, useRef, useState } from 'react';
import {
  AVATAR_SHADOW_CSS,
  buildOverlayMarkup,
  type AvatarMood,
} from '../shared/avatarConfig';

interface MockScenario {
  mood: AvatarMood;
  title: string;
  reason: string;
  usefulTimestamp: number | null;
}

const MOCK_SCENARIOS: MockScenario[] = [
  {
    mood: 'analyzing',
    title: 'Analyzing',
    reason: 'Checking video transcript...',
    usefulTimestamp: null,
  },
  {
    mood: 'worth_watching',
    title: 'Not Clickbait',
    reason: 'Clear explanation with practical examples.',
    usefulTimestamp: 163,
  },
  {
    mood: 'partially_misleading',
    title: 'Partially Misleading',
    reason: 'Useful comparison starts at 6:32.',
    usefulTimestamp: 392,
  },
  {
    mood: 'clickbait',
    title: 'Clickbait',
    reason: 'Promises internships but provides generic advice.',
    usefulTimestamp: null,
  },
  {
    mood: 'insufficient_evidence',
    title: 'Unable to Verify',
    reason: 'Insufficient information.',
    usefulTimestamp: null,
  },
];

function ShadowAvatarMockPlayer({
  scenario,
  minimized,
  onToggleMinimize,
}: {
  scenario: MockScenario;
  minimized: boolean;
  onToggleMinimize: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';

    const style = document.createElement('style');
    style.textContent = AVATAR_SHADOW_CSS;

    const root = document.createElement('div');
    root.className = 'bb-root bb-entering';

    const { markup, theme } = buildOverlayMarkup({
      mood: scenario.mood,
      reason: scenario.reason,
      usefulTimestamp: scenario.usefulTimestamp,
      minimized,
      avatarUrl: '/assets/cheems.png',
    });

    root.style.setProperty('--bb-accent', theme.accent);
    root.style.setProperty('--bb-glow', theme.glow);
    root.style.setProperty('--bb-badge-bg', theme.badgeBg);
    root.style.setProperty('--bb-badge-border', theme.badgeBorder);
    root.style.setProperty('--bb-badge-text', theme.badgeText);
    root.innerHTML = markup;

    root.querySelector('[data-bb-toggle]')?.addEventListener('click', () => {
      onToggleMinimize();
    });

    shadow.appendChild(style);
    shadow.appendChild(root);
  }, [scenario, minimized, onToggleMinimize]);

  return (
    <div className="relative h-56 w-full overflow-hidden rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-950 to-purple-950/30 shadow-xl">
      {/* Simulated YouTube player bar */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-white/10 bg-black/60 px-4 py-2 text-[11px] text-zinc-400">
        <span>▶ 02:43 / 19:13</span>
        <span>YouTube Player Preview</span>
      </div>
      <div ref={hostRef} />
    </div>
  );
}

export default function PreviewApp() {
  const [minimizedMap, setMinimizedMap] = useState<Record<string, boolean>>({});

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <header className="mb-8 flex items-center justify-between border-b border-purple-500/20 pb-5">
        <div>
          <h1 className="bg-gradient-to-r from-white via-purple-200 to-purple-400 bg-clip-text text-2xl font-bold text-transparent">
            BaitBuddy Cheems Avatar Preview
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Development-only showcase of all 5 Shadow DOM Cheems mascot states using mock data.
          </p>
        </div>
        <span className="rounded-full border border-purple-500/40 bg-purple-500/15 px-3 py-1 text-xs font-semibold text-purple-300">
          Dev Preview • No API Calls
        </span>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {MOCK_SCENARIOS.map((scenario) => (
          <section
            key={scenario.mood}
            className="flex flex-col gap-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-200">
                {scenario.title}
              </h2>
              <code className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-purple-300">
                {scenario.mood}
              </code>
            </div>

            <ShadowAvatarMockPlayer
              scenario={scenario}
              minimized={Boolean(minimizedMap[scenario.mood])}
              onToggleMinimize={() =>
                setMinimizedMap((prev) => ({
                  ...prev,
                  [scenario.mood]: !prev[scenario.mood],
                }))
              }
            />
          </section>
        ))}
      </div>
    </main>
  );
}
