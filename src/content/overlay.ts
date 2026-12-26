import {
  AVATAR_SHADOW_CSS,
  analysisToAvatarState,
  buildOverlayMarkup,
  type AvatarMood,
} from '../shared/avatarConfig';
import type { AnalysisResult } from '../shared/types';

const HOST_ID = 'baitbuddy-player-overlay';
const AUTO_MINIMIZE_MS = 5_000;
const ANALYZING_LINES = [
  'Hold up, let me cook...',
  'Hold up, lemme check.',
] as const;

export class BaitBuddyOverlay {
  private hostEl: HTMLDivElement | null = null;
  private rootEl: HTMLDivElement | null = null;

  private currentVideoId: string | null = null;
  private dismissedVideoId: string | null = null;
  private minimized = false;
  private minimizeTimer: number | null = null;
  private exitTimer: number | null = null;
  private onSeek: (timestamp: number) => void;

  private lastMood: AvatarMood = 'analyzing';
  private lastReason = 'Analyzing transcript...';
  private lastTimestamp: number | null = null;

  constructor(onSeek: (timestamp: number) => void) {
    this.onSeek = onSeek;
  }

  public resetForVideo(videoId: string | null): void {
    if (videoId !== this.currentVideoId) {
      this.currentVideoId = videoId;
      this.dismissedVideoId = null;
      this.minimized = false;
      this.clearMinimizeTimer();
      this.hide();
    }
  }

  public showAnalyzing(videoId: string): void {
    if (this.dismissedVideoId === videoId) return;
    this.currentVideoId = videoId;
    this.minimized = false;
    this.clearMinimizeTimer();
    const line =
      ANALYZING_LINES[Math.floor(Math.random() * ANALYZING_LINES.length)];
    this.renderState('analyzing', line, null);
  }

  public showResult(videoId: string, analysis: AnalysisResult): void {
    if (this.dismissedVideoId === videoId) return;
    this.currentVideoId = videoId;
    this.minimized = false;
    const mapped = analysisToAvatarState(analysis);
    this.renderState(mapped.mood, mapped.reason, mapped.usefulTimestamp);
    this.scheduleAutoMinimize();
  }

  public showError(videoId: string, _errorMessage: string): void {
    if (this.dismissedVideoId === videoId) return;
    this.currentVideoId = videoId;
    this.minimized = false;
    // Never display technical errors on the video; detailed errors remain in the popup
    this.renderState('error', "Can't judge this one, chief.", null);
    this.scheduleAutoMinimize();
  }

  public hide(): void {
    this.clearMinimizeTimer();
    if (!this.rootEl || !this.hostEl) return;

    this.rootEl.classList.remove('bb-entering');
    this.rootEl.classList.add('bb-exiting');

    if (this.exitTimer !== null) {
      window.clearTimeout(this.exitTimer);
    }

    const hostRef = this.hostEl;
    this.exitTimer = window.setTimeout(() => {
      if (hostRef.parentElement) {
        hostRef.remove();
      }
      if (this.hostEl === hostRef) {
        this.hostEl = null;
        this.rootEl = null;
      }
    }, 280);
  }

  private ensureMounted(): boolean {
    const player =
      document.querySelector('#movie_player') ||
      document.querySelector('ytd-player');
    if (!player) {
      return false;
    }

    if (this.exitTimer !== null) {
      window.clearTimeout(this.exitTimer);
      this.exitTimer = null;
    }

    if (this.hostEl && this.hostEl.parentElement === player) {
      this.rootEl?.classList.remove('bb-exiting');
      return true;
    }

    // Clean up any stale host in another container
    document.getElementById(HOST_ID)?.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = AVATAR_SHADOW_CSS;

    const root = document.createElement('div');
    root.className = 'bb-root bb-entering';

    shadow.appendChild(style);
    shadow.appendChild(root);
    player.appendChild(host);

    this.hostEl = host;
    this.rootEl = root;
    return true;
  }

  private renderState(
    mood: AvatarMood,
    reason: string,
    usefulTimestamp: number | null
  ): void {
    if (!this.ensureMounted() || !this.rootEl) {
      return;
    }

    this.lastMood = mood;
    this.lastReason = reason;
    this.lastTimestamp = usefulTimestamp;

    const { markup, theme } = buildOverlayMarkup({
      mood,
      reason,
      usefulTimestamp,
      minimized: this.minimized,
    });

    this.rootEl.style.setProperty('--bb-accent', theme.accent);
    this.rootEl.style.setProperty('--bb-glow', theme.glow);
    this.rootEl.style.setProperty('--bb-badge-bg', theme.badgeBg);
    this.rootEl.style.setProperty('--bb-badge-border', theme.badgeBorder);
    this.rootEl.style.setProperty('--bb-badge-text', theme.badgeText);

    this.rootEl.innerHTML = markup;
    this.bindEvents();
  }

  private bindEvents(): void {
    if (!this.rootEl) return;

    const dismissBtn = this.rootEl.querySelector('[data-bb-dismiss]');
    dismissBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismissedVideoId = this.currentVideoId;
      this.hide();
    });

    const toggleBtn = this.rootEl.querySelector('[data-bb-toggle]');
    toggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearMinimizeTimer();
      this.minimized = !this.minimized;
      this.renderState(this.lastMood, this.lastReason, this.lastTimestamp);
    });

    const seekBtn = this.rootEl.querySelector<HTMLButtonElement>('[data-bb-seek]');
    seekBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = seekBtn.getAttribute('data-bb-seek');
      const ts = raw ? Number(raw) : NaN;
      if (Number.isFinite(ts) && ts >= 0) {
        this.onSeek(ts);
      }
    });
  }

  private scheduleAutoMinimize(): void {
    this.clearMinimizeTimer();
    this.minimizeTimer = window.setTimeout(() => {
      if (!this.rootEl || this.minimized) return;
      this.minimized = true;
      this.renderState(this.lastMood, this.lastReason, this.lastTimestamp);
    }, AUTO_MINIMIZE_MS);
  }

  private clearMinimizeTimer(): void {
    if (this.minimizeTimer !== null) {
      window.clearTimeout(this.minimizeTimer);
      this.minimizeTimer = null;
    }
  }
}
