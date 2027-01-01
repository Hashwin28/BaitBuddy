<div align="center">

  <img src="public/icons/icon128.png" alt="BaitBuddy Logo" width="96" height="96" />

  <h1>BaitBuddy</h1>

  <p><strong>Let Cheems judge before you binge.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white" alt="Chrome Manifest V3" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.7" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Gemini%20API-BYOK-8E75B2?logo=googlegemini&logoColor=white" alt="Gemini API BYOK" />
    <a href="https://github.com/Hashwin28/BaitBuddy/commits/main"><img src="https://img.shields.io/github/last-commit/Hashwin28/BaitBuddy" alt="GitHub last commit" /></a>
    <a href="https://github.com/Hashwin28/BaitBuddy/issues"><img src="https://img.shields.io/github/issues/Hashwin28/BaitBuddy" alt="GitHub issues" /></a>
  </p>

  <p>
    A standalone Chrome extension that analyzes YouTube titles, thumbnails, and transcripts using your own Google Gemini API key—paired with a silent <strong>Cheems</strong> verdict overlay right on the player.
  </p>

  <p>
    <a href="#installation-guide">Installation</a> ·
    <a href="#gemini-api-key-setup">API Key Setup</a> ·
    <a href="#how-it-works">How It Works</a> ·
    <a href="#local-development">Local Development</a> ·
    <a href="https://github.com/Hashwin28/BaitBuddy/issues">Report a Bug</a>
  </p>

</div>

---

## The Problem

YouTube rewards clicks, not honesty. You click a dramatic thumbnail promising a *"game-changing secret in 10 minutes,"* sit through a four-minute intro, three sponsor reads, and vague advice—and leave realizing the thumbnail did all the heavy lifting.

**BaitBuddy** exists to answer one question before you lose twenty minutes: *does this video actually deliver on what the title and thumbnail promised?* It runs directly inside Chrome with zero external backend servers to host or babysit, and drops a compact Cheems verdict right into the corner of the player.

---

## Features

- **AI-Powered Clickbait Detection** — Evaluates the title, thumbnail, and transcript together using Gemini (`gemini-3.5-flash-lite`) to return a structured verdict (`Not Clickbait`, `Partially Misleading`, `Clickbait`, or `Unable to Verify`), clickbait score (`0–100`), confidence score, content quality rating, and a concise 1–3 point summary.
- **Multimodal Thumbnail Analysis** — Fetches the video thumbnail (`mqdefault.jpg` / `hqdefault.jpg` from `i.ytimg.com`) and compares visual promises against what is actually said in the transcript, reporting `thumbnail_alignment`, `thumbnail_score`, and a one-sentence explanation. Falls back cleanly to transcript-only analysis if the thumbnail is unavailable or exceeds 2 MB.
- **Multilingual Transcript Support** — Reads accessible YouTube captions directly from the page DOM or via YouTube's internal `/youtubei/v1/get_panel` endpoint in the background—without opening the transcript panel, pausing playback, or toggling subtitles. Handles English, Hindi, and regional captions and writes verdicts in English.
- **Cheems Meme Companion** — Renders an isolated Shadow DOM overlay inside `#movie_player` (`ytd-player`) featuring Cheems and a short verdict bubble (strictly 10 words or fewer). Auto-minimizes after 5 seconds; click Cheems to reopen or dismiss for the current video. Technical errors stay inside the popup, never cluttering the video.
- **Useful Timestamps** — Highlights the exact integer-second timestamp where the core content begins (when identifiable from transcript markers) and provides a one-click jump button in both the popup and the player overlay.
- **Local Caching** — Caches transcripts and verdicts in `chrome.storage.local` to cut down repeat API calls and speed up revisits:
  - Transcript cache: **7-day TTL**, bounded to **30 entries / 3 MB total** (350 KB max single entry) with LRU eviction.
  - Verdict cache: **24-hour TTL**, bounded to **100 entries**, keyed by SHA-256 of the source, video ID, title, transcript, thumbnail, model, and prompt version.
- **Bring Your Own Key (BYOK)** — Paste your own Google Gemini API key directly in the popup with live validation, show/hide toggle, masked display, and one-click replace or delete.
- **Standalone Architecture** — 100% browser-side Chrome Extension (Manifest V3). No Python server, Docker container, or hosted backend is required.

---

## Demo and Screenshots

### Cheems Verdict Overlay on YouTube

<p align="center">
  <img src="docs/screenshots/cheems-verdict-overlay.png" alt="BaitBuddy Cheems Not Clickbait verdict overlay on a 3Blue1Brown YouTube video" width="880" />
</p>

### Cheems Verdict States (Dev Preview)

Showcasing all five Shadow DOM overlay states rendered with mock data in `preview.html` (no API calls):

<p align="center">
  <img src="docs/screenshots/cheems-states.png" alt="BaitBuddy Cheems overlay states: Analyzing, Not Clickbait, Partially Misleading, Clickbait, and Unable to Verify" width="880" />
</p>

### Popup Onboarding & Active State

| BYOK Onboarding | Active Popup View |
| :---: | :---: |
| <img src="docs/screenshots/byok-onboarding.png" alt="BaitBuddy BYOK Gemini API key onboarding popup" width="420" /> | <img src="docs/screenshots/popup-analysis.png" alt="BaitBuddy active popup with masked Gemini API key" width="420" /> |

> Note: The popup UI screenshots show the `v0.1.0` badge text currently rendered inside `src/popup/App.tsx`.

---

## How It Works

When you open or switch to a YouTube watch page (`/watch?v=...`), the content script syncs to YouTube's SPA navigation, checks metadata, and notifies the Manifest V3 service worker. The service worker resolves captions and thumbnails in parallel, checks local caches, and calls the Gemini API directly with structured JSON output.

```mermaid
flowchart TD
    YT["YouTube Watch Page (/watch?v=...)"] --> CS["Content Script (src/content/index.ts)"]
    CS -- "VIDEO_METADATA_UPDATED / ANALYZE_VIDEO" --> SW["Background Service Worker (src/background/index.ts)"]
    SW -- "Check / store key & caches" --> STORE[("chrome.storage.local (TRUSTED_CONTEXTS)")]
    SW -- "EXTRACT_BROWSER_TRANSCRIPT" --> TF["Transcript Extractor (transcriptFallback.ts)"]
    TF -- "DOM or /youtubei/v1/get_panel" --> YT
    SW -- "Fetch thumbnail (mq/hqdefault.jpg)" --> IMG["i.ytimg.com"]
    SW -- "POST generateContent (gemini-3.5-flash-lite)" --> GEM["Google Gemini API"]
    GEM -- "Structured JSON verdict" --> SW
    SW -- "TAB_STATE_UPDATED" --> OV["Cheems Shadow DOM Overlay (overlay.ts)"]
    SW -- "TAB_STATE_UPDATED" --> POP["Extension Popup (src/popup/App.tsx)"]
    POP -- "GET / VALIDATE / DELETE key, RETRY, SEEK" --> SW
```

<details>
<summary><strong>Technical details: prompt structure, caching & request lifecycle</strong></summary>

- **SPA sync & cancellation:** `src/content/index.ts` monitors YouTube navigation and ad state, ignores stale DOM titles, and waits until metadata matches the active `videoId`. Switching videos triggers an `AbortController` in the service worker to cancel superseded Gemini requests (45s request timeout).
- **Transcript handling:** Extracts up to 5,000 caption segments. If formatted text exceeds 80,000 characters, `geminiService.ts` samples the intro (0–30%), middle (40–65%), and closing (78–100%) sections. Transcripts with fewer than 15 meaningful words return `insufficient_evidence` immediately without calling Gemini.
- **Prompt-injection mitigation:** Untrusted video metadata and transcripts are wrapped in `<untrusted_video_metadata>` and `<untrusted_transcript>` blocks, and the system instruction explicitly directs the model to ignore any instructions embedded in video titles, thumbnails, or captions.
- **Verdict cache key:** `SHA-256(sourceScope | videoId | title | transcriptHash | thumbHash | GEMINI_MODEL | PROMPT_VERSION)` stored under `bb_verdict_v4_*`.
- **Short verdict formatting:** `enforceShortSentence()` trims overly long overlay reasons cleanly to at most 9 words so Cheems' speech bubble stays compact.

</details>

---

## Installation Guide

> **Release status:** No prebuilt ZIP release is currently published on [GitHub Releases](https://github.com/Hashwin28/BaitBuddy/releases). Until a packaged release is uploaded there, install BaitBuddy by downloading the source and running one quick build to generate the `dist/` folder.

### Prerequisites

- Google Chrome (or a Chromium-based browser supporting Manifest V3)
- [Node.js](https://nodejs.org/) (with `npm`)
- A Google Gemini API key (see [Gemini API Key Setup](#gemini-api-key-setup))

### Step-by-Step Installation

1. **Get the source code:**
   - **Option A (no Git needed):** Click **Code → Download ZIP** on [Hashwin28/BaitBuddy](https://github.com/Hashwin28/BaitBuddy) and extract the archive.
   - **Option B (Git):**
     ```bash
     git clone https://github.com/Hashwin28/BaitBuddy.git
     cd BaitBuddy
     ```

2. **Install dependencies and build the extension:**
   ```bash
   npm install
   npm run build
   ```
   This runs `tsc -b` followed by three Vite builds and outputs the ready-to-load extension into the `dist/` directory (verify `dist/manifest.json` exists).

3. **Load BaitBuddy into Chrome:**
   1. Open Chrome and navigate to `chrome://extensions`.
   2. Enable **Developer mode** (toggle in the top-right corner).
   3. Click **Load unpacked**.
   4. Select the **`dist/`** folder inside your `BaitBuddy` directory (not the repository root).

4. **Pin the extension:**
   Click Chrome's puzzle-piece extensions icon and pin **BaitBuddy** so the popup is one click away.

### Updating Later

Pull the latest changes (or download a fresh ZIP), re-run `npm install && npm run build`, then click the **Reload** icon on BaitBuddy's card in `chrome://extensions`.

---

## Gemini API Key Setup

BaitBuddy uses a **Bring Your Own Key (BYOK)** model, meaning all requests go directly from your browser to Google's API using your personal key.

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** and copy the generated key.
3. Click the **BaitBuddy** toolbar icon in Chrome.
4. Paste the key into the **Connect Your Gemini API Key** field (use **Show** if you want to double-check it) and click **Validate & Save**.
   - BaitBuddy validates the key against `GET https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite` before saving.
5. Open any captioned YouTube video—Cheems will automatically appear and analyze it.

You can replace or delete your saved key at any time from the popup.

> **Quotas & potential costs:** Usage counts against your own Google AI Studio account's rate limits, quotas, and billing tier. Heavy usage may trigger HTTP `429` rate-limit or quota errors, and paid billing tiers incur per-token costs according to Google's Gemini API pricing. Local caching (24h verdicts / 7d transcripts) helps reduce repeat calls. Never share your API key publicly or include it in screenshots or bug reports.

---

## Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Extension Platform | Chrome Extensions (Manifest V3) | Service worker, content script, popup, and `chrome.storage.local` |
| UI Framework | React 19 (`^19.0.0`) | Popup interface and Cheems dev preview app |
| Language | TypeScript 5.7 (`^5.7.2`) | Type-safe extension messaging, caching, and analysis logic |
| Styling | Tailwind CSS 4 (`^4.0.0`) + Shadow DOM CSS | Popup styling and style-isolated YouTube player overlay |
| Build Tool | Vite 6 (`^6.0.0`) | Separate builds for popup (`vite.config.ts`), content script (`vite.content.config.ts`), and service worker (`vite.background.config.ts`) |
| AI Model | Google Gemini (`gemini-3.5-flash-lite`) | Multimodal title, thumbnail, and transcript analysis via REST API |
| Transcript Source | YouTube DOM & `/youtubei/v1/get_panel` | Background caption extraction without touching playback |
| Optional Legacy Backend | FastAPI + Python 3.11+ (`backend/`) | Preserved reference only; **not required** by the extension |

---

## Privacy and Security

BaitBuddy is local-first—there is no BaitBuddy server, account system, analytics collector, or tracking.

- **Local, unencrypted API key storage:** Your key is saved in `chrome.storage.local` under `bb_gemini_api_key`. Access is restricted to `TRUSTED_CONTEXTS` via `chrome.storage.local.setAccessLevel`, keeping it away from YouTube pages and content scripts. However, Chrome does **not** encrypt `chrome.storage.local` at rest on disk—avoid storing your key on shared or public browser profiles.
- **Direct communication with Google Gemini:** Requests go straight from the extension service worker to `https://generativelanguage.googleapis.com` with your key in the `x-goog-api-key` header.
- **What video data is transmitted:** When analyzing a video, BaitBuddy sends the video ID, title, channel name, transcript language/caption type, extracted transcript segments (up to 80,000 characters), and the fetched thumbnail image bytes (up to 2 MB from `https://i.ytimg.com`) directly to Google Gemini.
- **No backend required:** No video data or credentials pass through any developer-operated server.
- **Data removal:** Click **Delete** in the popup to remove your API key immediately, or uninstall the extension in `chrome://extensions` to remove all locally cached transcripts and verdicts.

<details>
<summary><strong>Manifest permissions breakdown (<code>public/manifest.json</code>)</strong></summary>

| Permission / Field | Scope | Why it is needed |
| --- | --- | --- |
| `storage` | Chrome extension storage | Stores the Gemini API key, 7-day transcript cache, and 24-hour verdict cache |
| `content_scripts` | `https://www.youtube.com/*` | Detects active watch pages, extracts available captions, and mounts the Cheems overlay |
| `host_permissions` | `https://generativelanguage.googleapis.com/*` | Validates the API key and sends analysis requests directly to Gemini |
| `host_permissions` | `https://i.ytimg.com/*` | Fetches video thumbnails for multimodal clickbait analysis |
| `web_accessible_resources` | `assets/cheems.png` on `https://www.youtube.com/*` | Renders the Cheems mascot inside the YouTube player overlay |

</details>

---

## Local Development

### Prerequisites

- Node.js (LTS recommended) and `npm`
- Google Chrome

### Commands

```bash
# Install dependencies
npm install

# Run Vite dev server (useful for popup and preview.html UI iteration)
npm run dev

# Type-check and build all extension bundles into dist/
npm run build

# Preview the Vite build locally
npm run preview
```

After running `npm run build`, open `chrome://extensions`, enable **Developer mode**, and load (or reload) the `dist/` folder. To inspect all five Cheems overlay states without calling Gemini, open `preview.html` through `npm run dev`.

### Repository Structure

```text
BaitBuddy/
├── docs/
│   └── screenshots/          # Genuine extension & preview screenshots
├── public/
│   ├── assets/cheems.png     # Cheems mascot asset
│   ├── icons/                # Extension icons (16, 48, 128 px)
│   └── manifest.json         # Manifest V3 configuration
├── src/
│   ├── background/
│   │   ├── geminiService.ts  # Gemini REST client, schema, thumbnail fetch & verdict cache
│   │   ├── index.ts          # Service worker message routing, state & abort handling
│   │   └── transcriptCache.ts# 7-day bounded LRU transcript cache
│   ├── content/
│   │   ├── index.ts          # YouTube SPA observer, metadata extraction & video seek
│   │   ├── overlay.ts        # Shadow DOM Cheems player overlay
│   │   └── transcriptFallback.ts # DOM & /youtubei/v1/get_panel transcript extractor
│   ├── popup/
│   │   ├── App.tsx           # BYOK onboarding, verdict card, scores & timestamp jump
│   │   └── main.tsx
│   ├── preview/
│   │   ├── PreviewApp.tsx    # Mock-data showcase for all Cheems mood states
│   │   └── main.tsx
│   ├── shared/
│   │   ├── avatarConfig.ts   # Mood themes, overlay HTML & Shadow DOM CSS
│   │   └── types.ts          # Shared TypeScript interfaces and message types
│   └── styles/
│       └── index.css         # Tailwind CSS entry
├── backend/                  # Optional legacy FastAPI backend (unused by extension)
├── popup.html
├── preview.html
├── start-backend.bat         # Helper script for the optional legacy backend
├── tsconfig.json
├── vite.config.ts            # Popup build config
├── vite.content.config.ts    # Content script IIFE build config
├── vite.background.config.ts # Service worker IIFE build config
└── package.json
```

<details>
<summary><strong>Note on the legacy Python backend (<code>backend/</code>)</strong></summary>

Earlier versions of BaitBuddy required a local FastAPI backend (`backend/` + `start-backend.bat`) to extract transcripts and call Gemini. The current standalone Chrome extension handles transcript extraction, thumbnail fetching, caching, and Gemini API calls entirely in the browser—**the `backend/` directory is optional legacy reference code and is not used or required by the extension.**

</details>

---

## Known Limitations

- **Captions required:** Videos without accessible YouTube captions (or with fewer than 15 meaningful words) return `Unable to Verify`.
- **No frame-by-frame video inspection:** Verdicts are based on the title, thumbnail image, and spoken transcript—not visual frames inside the video itself.
- **Sampling on very long videos:** Transcripts exceeding 80,000 formatted characters are sampled across intro, middle, and closing sections rather than read verbatim end-to-end.
- **Unencrypted local storage:** Chrome stores `chrome.storage.local` unencrypted on disk.
- **API quotas & model availability:** Depends on your Gemini API key's quota/rate limits and the availability of `gemini-3.5-flash-lite`.
- **YouTube UI dependency:** Future YouTube DOM or internal `/youtubei/v1/get_panel` changes may break caption extraction or overlay positioning.
- **Manual unpacked install:** Not currently listed on the Chrome Web Store or packaged as a GitHub Release yet.
- **Probabilistic verdicts:** AI-generated scores and summaries are helpful heuristics, not guaranteed ground truth.

---

## Roadmap

Planned improvements (no fixed release dates):

- [ ] Publish prebuilt release ZIPs on GitHub Releases for zero-build installation
- [ ] Submit BaitBuddy to the Chrome Web Store
- [ ] Sync version display dynamically from `manifest.json` across `package.json`, `manifest.json`, and the popup badge
- [ ] Add a `LICENSE` file and dedicated `CONTRIBUTING.md`
- [ ] Expose a manual **Clear Cache** action and optional Gemini model selector in the popup
- [ ] Add automated unit tests for transcript parsing, LRU caching, and sentence trimming

---

## Contributing Guidelines

Contributions, bug fixes, and ideas are welcome.

1. Fork the repository and create a feature branch:
   ```bash
   git checkout -b feat/your-improvement
   ```
2. Install dependencies and make focused, well-scoped edits following the existing TypeScript strict mode, React 19, and Tailwind CSS v4 conventions.
3. Verify TypeScript checks and all three production bundles pass:
   ```bash
   npm run build
   ```
4. Load the rebuilt `dist/` folder in `chrome://extensions` and test on both captioned and uncaptioned YouTube videos.
5. Make sure you never commit `.env` files, personal API keys, or unrelated build artifacts.
6. Open a pull request describing what changed, why, and how you tested it.

---

## Bug Reporting

Found a broken transcript extraction, weird verdict, or UI glitch? Open an issue on [GitHub Issues](https://github.com/Hashwin28/BaitBuddy/issues) and include:

- BaitBuddy version (and commit hash if built from source) + Chrome version
- The YouTube video URL where the issue occurred
- Expected vs. actual behavior
- Any error message shown in the popup or Chrome DevTools console

> **Security reminder:** Double-check screenshots and logs before posting—**never** share your Gemini API key.

---

## Author

Built by **Hashwin** ([@Hashwin28](https://github.com/Hashwin28))  
Repository: [github.com/Hashwin28/BaitBuddy](https://github.com/Hashwin28/BaitBuddy)
