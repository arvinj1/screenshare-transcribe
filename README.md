<div align="center">

<img src="public/deckjot.svg" alt="DeckJot logo" width="96" height="96" />

# DeckJot

### Capture what's shown. Remember what's said.

**DeckJot turns any screen share (slides, demos, video calls) into notes. It reads the slides, transcribes what's said, connects the two, and writes a summary, right in your browser.**

[![Live app](https://img.shields.io/badge/live%20app-deckjot.vercel.app-000000?logo=vercel&logoColor=white)](https://deckjot.vercel.app)
[![CI](https://github.com/arvinj1/screenshare-transcribe/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/arvinj1/screenshare-transcribe/actions/workflows/ci.yml)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Farvinj1%2Fscreenshare-transcribe)

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Tesseract.js](https://img.shields.io/badge/OCR-Tesseract.js%205-4B8BBE)
![Claude](https://img.shields.io/badge/AI%20summaries-Claude%2C%20your%20own%20key-D97757)
![Local first](https://img.shields.io/badge/capture-local%20first-2EA44F)
![Version](https://img.shields.io/badge/version-0.1.0-646CFF)

**[▶ Open the app](https://deckjot.vercel.app)** · [Why DeckJot](#-why-deckjot) · [Quick start](#-quick-start) · [How it works](#-how-it-works) · [History](#-session-history) · [Privacy](#-privacy) · [Deploy](#-deploy-to-vercel) · [Whose Claude account?](#-whose-claude-account-is-used) · [Tuning](#-tuning-reference) · [FAQ](#-troubleshooting--faq)

</div>

---

## 💡 Why DeckJot

Most meeting note-takers only *hear* the meeting. DeckJot also *sees* it: it lines up what was on screen with what was said while it was there, slide by slide. That's how it can fix a misheard word from the slide text, or tell you which slide got the most discussion.

- **No bot joins your call.** You share a tab; DeckJot works from that.
- **Your screen never leaves your browser.** Slide text is read on your computer.
- **Your key, your data.** Claude-written notes are optional and use your own Anthropic API key, sent straight from your browser to Anthropic.

**Where it's going:** today DeckJot gives you great notes for each session. Next, it becomes a searchable **memory** of everything you've been shown and told, so you can ask *"what did they say about pricing in last month's roadmap review?"* See the [roadmap](#-roadmap).

---

## ✨ Features

| | |
|---|---|
| 🖥️ **Live slide OCR** | Reads the text on screen every few seconds with [Tesseract.js](https://github.com/naptha/tesseract.js), running locally in a Web Worker. |
| ⚡ **Change detection** | Compares tiny thumbnails first and only runs OCR when the screen actually changed — static slides cost almost nothing. |
| 🎙️ **Speech, aligned to slides** | Transcribes the microphone, the shared tab’s audio, or both, and attaches each sentence to the slide that was on screen. Tab audio is transcribed on-device with Whisper. |
| 🧠 **Instant + Claude notes** | An on-device summary appears the moment you stop. Add your own Anthropic API key in **Settings** and Claude writes **detailed, threaded notes**: an overview of how the session unfolded, notes for every slide pairing what was shown with what was said, themes, decisions, action items with owners, open questions and key numbers. |
| 🗂️ **Session history** | Every session auto-saves in your browser, with no expiry. Search, rename, reopen, export, delete. [More](#-session-history) |
| 📤 **Export** | Markdown, JSON, or copy to clipboard — with a per-slide timeline and the full transcript. |
| ⏱️ **Long-session safe** | Keeps every capture and segment for the whole session; the live panel stays fast by showing only recent slides. |
| 🎧 **Audio-only mode** | No screen? Just record and summarize a conversation. |

---

## 🚀 Quick start

### Use it

1. Open **[deckjot.vercel.app](https://deckjot.vercel.app)** in **Chrome or Edge** (best speech-recognition support). Nothing to install.
2. Pick a mode in the header: **Screen+OCR** or **Audio Only**.
3. In **Screen+OCR**, choose **Mic**, **Tab audio**, or **Both**. Use **Tab audio** or **Both** when the speaker is in another tab (Zoom, Meet, Teams, a recorded lecture).
4. Click **Start Sharing** (or **Start Recording** in Audio Only). The share picker opens on **Chrome Tab** — pick the tab with your slides or call.
   *Sharing a tab gives the cleanest text: there are no browser toolbars or menu bars for OCR to misread.*
   *For tab audio, tick **Also share tab audio** in the picker. The first tab-audio session downloads a Whisper model (~80 MB) and caches it.*
5. Allow the microphone when asked (Mic or Both), then present or watch as usual. Text and speech appear live, grouped by slide.
   *Optional:* open **Settings** first and add your Anthropic API key for Claude-written summaries.
6. Click **Stop Sharing** (or the browser's own *Stop sharing* bar). Your summary appears, and the session saves to **History**.

<details>
<summary><b>💡 Tips for the best results</b></summary>

- **Share a tab, not a window.** Window and screen capture include the tab strip, address bar and bookmarks, which OCR reads as noise.
- **Bigger is better.** Present full screen or zoom in; small, low-contrast text is where OCR struggles.
- **Remote presenter?** Choose **Tab audio** or **Both**, then tick **Also share tab audio**. Headphones are fine.
- **Use Claude** (Settings → *Claude, with my API key*) for a much more readable summary of noisy OCR and speech.

</details>

### Run it locally

```bash
git clone https://github.com/arvinj1/screenshare-transcribe.git
cd screenshare-transcribe
npm install
npm run dev          # http://localhost:5173
```

Requires **Node 18+**. Everything, including Claude summaries, works with `npm run dev`: there's no server to run.

---

## 🔍 How it works

### The capture pipeline

Everything to the left of the dashed line runs in your browser.

```mermaid
flowchart LR
    subgraph Browser["🖥️ Your browser"]
        direction LR
        A[getDisplayMedia<br/>tab / window / screen] --> B[Grab a frame<br/>every 3 s]
        B --> C{Screen changed?<br/>320×180 thumbnail diff}
        C -- "no change, under 30 s" --> B
        C -- yes --> D[Tesseract.js OCR<br/>Web Worker]
        D --> E[Drop lines below<br/>60% confidence]
        E --> F[Clean noise<br/>keep words + numbers]
        F --> G{New slide?<br/>similarity below 0.4}
        G --> H[(Slide timeline)]

        M[🎙️ Microphone] --> N[Web Speech API]
        T[🔊 Tab / screen audio] --> W[Whisper<br/>on-device]
        N --> O[Final segments<br/>timestamped]
        W --> O
        O --> H

        H --> P[Local summary<br/>heuristics]
        P --> Q[(IndexedDB<br/>history)]
    end

    P -. "Claude on: text only, once,<br/>with the user's own key" .-> S[Claude API<br/>api.anthropic.com]
    S -.-> P

    classDef remote fill:#fdf1ec,stroke:#D97757,color:#333;
    class S remote;
```

### A session, step by step

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant App as App (browser)
    participant OCR as Tesseract worker
    participant SR as Speech recognition
    participant DB as IndexedDB
    participant API as Claude API (your key)

    U->>App: Start Sharing → choose a tab
    App->>SR: start (continuous)
    loop every 3 s while sharing
        App->>App: thumbnail diff vs last OCR'd frame
        alt screen changed (or 30 s since last OCR)
            App->>OCR: recognize(frame)
            OCR-->>App: lines + confidence
            App->>App: filter → clean → detect slide
        end
    end
    SR-->>App: final speech segments (timestamped)
    U->>App: Stop Sharing
    App->>App: build slides, align speech, local summary
    App-->>U: summary shown instantly
    opt Claude summaries on (Settings)
        App->>API: slide text + transcript (once, directly from the browser)
        API-->>App: title, narrative, key points, actions, topics
        App-->>U: summary upgraded
    end
    App->>DB: auto-save session
```

<details>
<summary><b>🔬 Stage-by-stage details</b> — click to expand</summary>

#### 1. Capture
[`useScreenCapture`](src/hooks/useScreenCapture.ts) calls `getDisplayMedia` with `displaySurface: 'browser'` (the picker opens on tabs) and `selfBrowserSurface: 'exclude'` (you can't accidentally share the app itself). Window and full-screen sharing are still available in the picker. When **Tab audio** or **Both** is selected, the same call also asks for display audio (`systemAudio: 'include'`). If the user does not tick share-audio, the stream has video only and the app shows a banner.

#### 2. Frame sampling and change detection
[`useFrameExtractor`](src/hooks/useFrameExtractor.ts) samples the video every 3 s. Before doing any expensive work it draws a **320×180 grayscale thumbnail** and compares it with the last frame that was sent to OCR ([`frameDiff`](src/services/frameDiff.ts)):

| Change on screen (1080p) | Pixels changed | Result |
|---|---|---|
| Mouse cursor moves | ~0.02% | skipped |
| One new word, 44 px text | ~0.08% | OCR |
| One new bullet, 24 px text | ~0.26% | OCR |
| New slide | ~1.5% | OCR |

Frames are also skipped while a previous OCR is still running, and OCR re-runs at least every 30 s as a safety net for very small edits. OCR'd frames are downscaled to at most 1920 px wide.

#### 3. OCR
[`ocrService`](src/services/ocrService.ts) runs Tesseract.js (English) in a Web Worker. It keeps only lines with **≥ 60% line confidence** — this removes most garbled UI text and misreads — and reports the frame's confidence as the average of the kept lines.

#### 4. Cleaning
[`textCleaner`](src/services/textCleaner.ts) drops tokens that look like OCR noise (no letters, repeated characters, `||||`-style misreads) while **keeping numbers** — slide numbers, years, percentages, prices, times and dates (`7:`, `2025`, `45%`, `$1,200`, `10:30`, `1/15/24`).

#### 5. Slide detection
[`useOCR`](src/hooks/useOCR.ts) compares each capture's words with the previous capture (Jaccard similarity). Below **0.4** it's a new slide. URLs, language and entities (emails, phones, dates, numbers, proper nouns) are extracted per capture.

#### 6. Speech
[`useAudioCapture`](src/hooks/useAudioCapture.ts) runs the Web Speech API continuously (`en-US`) for the microphone and restarts it automatically when the browser ends a recognition run. Only *final* segments are kept.

Tab and screen audio cannot go through the Web Speech API, which only listens to the default microphone. [`useTabAudioCapture`](src/hooks/useTabAudioCapture.ts) reads PCM from the display stream, resamples it to 16 kHz, splits it into utterances, and transcribes each chunk in a worker with Whisper. Segment timestamps are the capture time of the chunk, so [`useSummary`](src/hooks/useSummary.ts) can still attach speech to the slide that was on screen.

#### 7. Alignment and summary
[`useSummary`](src/hooks/useSummary.ts) groups captures by slide, picks the longest capture as each slide's text, and attaches every speech segment whose timestamp falls inside that slide's time window (speech before the first capture goes to slide 1). [`textInference`](src/services/textInference.ts) then classifies the content (presentation, code, terminal, article, chat, spreadsheet, email, documentation) and extracts headings, key sentences, action items and topic clusters for the instant local summary.

#### 8. Claude notes (optional)
With Claude chosen in **Settings**, [`aiSummarizer`](src/services/aiSummarizer.ts) sends the session **from the browser straight to the Claude API**, using the user's own key and model choice (Opus 5.5, Sonnet 5.5 or Haiku 5.5). The Claude SDK is only downloaded when someone uses it.

- **Detailed notes** (default) thread the session slide by slide: each slide's text is paired with what was said while it was on screen, so Claude can use the slide to fix speech errors ("windows" → "vendors"). [`sessionSignals`](src/services/sessionSignals.ts) adds measured facts: time on screen and words spoken per slide, terms that recur across slides, terms repeated on one slide, and numbers mentioned. Claude grounds the overview's claims about emphasis in that data. The result is a threaded overview, key points, themes (with the slides they span), slide-by-slide notes (*shown / said / takeaway*; long decks are grouped), decisions, action items with owner and due date, open questions and risks, and key numbers. Length scales with the session.
- **Brief recap** returns a short overview, key points, action items and topics.

Both use structured output, and Opus and Sonnet can fall back to another model if a safety check declines. On any failure the on-device summary stays, and the summary shows why (for example, a rejected key or a spend limit).

#### 9. Storage and export
[`sessionStorage`](src/services/sessionStorage.ts) saves the full summary to IndexedDB once it settles. [`exportService`](src/services/exportService.ts) produces Markdown (stats, narrative, insights, per-slide timeline with *what was said*, URLs, transcript) and JSON.

</details>

---

## 📚 Session history

Every session is **saved automatically when you stop**: the summary, every slide, and the full transcript. Open **History** in the header to:

| Action | What it does |
|---|---|
| **Open** | Click a title to see that session's summary again. |
| **Search** | Looks through titles, slide text, transcripts, keywords, summaries, topics and Claude's notes. |
| **Rename** | Give a session a clearer title. Claude summaries suggest one automatically. |
| **Export MD** | A readable Markdown file: the summary and, with Claude's detailed notes, themes, decisions, action items with owners, open questions, key numbers and slide-by-slide notes; plus the raw slide timeline with *what was said*, URLs and transcript. |
| **Export JSON** | All the session data, for backups or other tools. |
| **Delete** | Removes the session from this browser permanently (asks to confirm). |

### Where it's kept, and for how long

- **Only in your browser, on this device** (IndexedDB). Nothing is uploaded or synced, and other people using the site can't see it. Another browser or computer has its own, separate history.
- **No expiry.** Sessions stay until you delete them or clear this site's data in your browser.
- **Exceptions:** private/incognito windows lose history when they close, and **Safari may remove a site's data after 7 days without a visit**. Chrome and Edge keep it unless the disk is nearly full.
- **Export anything you want to keep long-term.** There's no backup other than your exports.

Space isn't a concern: a 2-hour session takes well under 1 MB.

---

## 🔒 Privacy

| Data | Where it goes |
|---|---|
| Screen video and frames | **Never leaves your browser.** OCR runs locally. |
| OCR text, summaries, history | Stored only in this browser's IndexedDB, until you delete them ([details](#-session-history)). |
| Microphone audio | Processed by the browser's speech recognition. **In Chrome and Edge this runs on the browser vendor's servers**, not on your device. |
| Tab / screen audio | Captured from the share and transcribed **on this device** with Whisper. The first use downloads `onnx-community/whisper-base.en` from the Hugging Face Hub (`huggingface.co`, which may redirect to `hf.co` / Xet hosts) and caches it. The ONNX Runtime WASM files are served from this site, not a third-party CDN. The audio itself is not uploaded. |
| Slide text and transcript (Claude on) | Sent **directly from your browser to Anthropic** with your own API key: during the session, only the new slide text and transcript are sent to update the live mind map, and the session text is sent again at the end for the summary ([details](#-whose-claude-account-is-used)). Never images, video or audio. Choose *On this device only* in Settings to keep the mind map and summary on your device (speech recognition itself still uses your browser's service, see above). The on-device mind map is rougher. |
| Your API key | Stored only in this browser: session storage by default (gone when the tab closes), or local storage if you tick *Remember on this device*. Sent only to `api.anthropic.com`. |

There is no app server: Vercel only serves static files, so nothing you capture passes through it.

---

## 🚢 Deploy to Vercel

The app is a fully static Vite build: no server code, no environment variables.

1. Click **Deploy with Vercel** above, or import the repo at [vercel.com/new](https://vercel.com/new).
2. Deploy. That's it. Pushes to `main` redeploy production automatically.

Any static host works too: run `npm run build` and serve `dist/`.

### 🔑 Whose Claude account is used?

**Each user's own.** Claude summaries are *bring your own key*:

- **Users who want Claude summaries** paste their own Anthropic API key in **Settings**. Their browser calls Anthropic directly, so **they are billed**, by Anthropic, for their own summaries.
- **Everyone else** gets the on-device summary, free, with no account needed.
- **You, the deployer, pay nothing** for anyone's summaries, and no key ever passes through your deployment.
- Keys come from [console.anthropic.com](https://console.anthropic.com/settings/keys) and are billed per token. A Claude.ai Pro/Max/Team subscription does not include API usage.

Rough cost of one typical (~10-minute) session at list prices, shown in Settings next to each model. Longer sessions cost more:

| Model | Best for | Detailed notes | Brief recap |
|---|---|---|---|
| Claude Opus 5.5 (default) | Reading through noisy OCR and speech | ~15¢ | ~7¢ |
| Claude Sonnet 5.5 | Balance of quality and speed | ~8¢ | ~3¢ |
| Claude Haiku 5.5 | Speed and lowest cost | ~0.4¢ | ~0.2¢ |

> [!TIP]
> Create a **dedicated key with a spend limit** for this app. A key you choose to remember is kept in this browser's local storage, where anyone with access to the browser profile (or a malicious extension) could read it.

---

## 🎯 Tuning reference

All the knobs, with where to change them:

| Setting | Value | File |
|---|---|---|
| Frame sampling interval | 3 s | [`App.tsx`](src/App.tsx) |
| Max OCR frame width | 1920 px | [`useFrameExtractor.ts`](src/hooks/useFrameExtractor.ts) |
| Change-detection thumbnail | 320×180 | [`frameDiff.ts`](src/services/frameDiff.ts) |
| Pixel brightness change that counts | > 24 / 255 | [`frameDiff.ts`](src/services/frameDiff.ts) |
| Changed pixels needed to re-OCR | > 0.05% | [`frameDiff.ts`](src/services/frameDiff.ts) |
| Forced re-OCR on unchanged screen | every 30 s | [`frameDiff.ts`](src/services/frameDiff.ts) |
| Min OCR line confidence | 60% | [`ocrService.ts`](src/services/ocrService.ts) |
| Min frame confidence to keep | 20% | [`useOCR.ts`](src/hooks/useOCR.ts) |
| New-slide similarity threshold | < 0.4 | [`useOCR.ts`](src/hooks/useOCR.ts) |
| Slides rendered in the live panel | 50 most recent | [`OCRResultList.tsx`](src/components/OCRResultList.tsx) |
| Long-session warning | 30 min | [`App.tsx`](src/App.tsx) |
| Claude request timeout | 240 s | [`aiSummarizer.ts`](src/services/aiSummarizer.ts) |
| Claude input cap | ~120,000 chars detailed / ~24,000 brief | [`aiSummarizer.ts`](src/services/aiSummarizer.ts) |
| Default Claude model | Opus 5.5 | [`aiSettings.ts`](src/services/aiSettings.ts) |

---

## 🌐 Browser support

| | Screen capture + OCR | Speech transcription |
|---|:---:|:---:|
| Chrome / Edge (desktop) | ✅ | ✅ mic and tab audio |
| Safari | ✅ | ⚠️ limited mic; tab audio usually unavailable |
| Firefox | ✅ | ❌ mic; tab audio is unreliable |
| Mobile browsers | ❌ (no screen capture) | — |

Without speech recognition the app still works — you just get slides without the transcript. Tab-audio transcription needs a desktop Chromium browser and a one-time model download. WebGPU is used when the browser exposes it; otherwise Whisper runs on WASM, which is slower.

---

## 📁 Project structure

```text
src/
  App.tsx                 Session orchestration: modes, start/stop, auto-save
  hooks/
    useScreenCapture.ts   getDisplayMedia (tab-first picker, optional display audio)
    useFrameExtractor.ts  3 s sampling, change detection, downscaling
    useOCR.ts             OCR → cleaning → slide detection → entities
    useAudioCapture.ts    Web Speech API with auto-restart
    useTabAudioCapture.ts Display-audio PCM → Whisper chunks
    useSummary.ts         Slide building, speech alignment, local + AI summary
    useSessionHistory.ts  History state over IndexedDB
  services/
    frameDiff.ts          Thumbnail comparison
    ocrService.ts         Tesseract worker + line-confidence filter
    textCleaner.ts        Noise removal, similarity, keywords
    textInference.ts      Content type, key points, action items, topics
    entityExtractor.ts    Emails, phones, dates, numbers, proper nouns
    aiSettings.ts         Summary mode, user's API key (browser storage), model choice
    aiSummarizer.ts       Browser → Claude API with the user's key (loaded on demand)
    audioSource.ts        Mic / Tab audio / Both, display-media constraints
    pcmAudio.ts           Mono mix, resample to 16 kHz, RMS
    speechChunker.ts      Utterance splitting for Whisper
    whisperClient.ts      Worker client for on-device transcription
    sessionSignals.ts     Measured facts for Claude: time per slide, recurring terms, numbers
    sessionStorage.ts     IndexedDB persistence and search
    exportService.ts      Markdown / JSON export
  components/             UI (header, on-page intro, settings, live panel, summary, history)
```

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Unit tests for audio chunking, resampling and transcript merge |

CI runs `npm ci`, `npm test` and `npm run build` on every push to `main` and every pull request.

---

## 🧰 Troubleshooting & FAQ

<details>
<summary><b>The summary has garbled text like browser tabs or bookmarks</b></summary>

You shared a window or the whole screen, so OCR also read Chrome's tab strip, address bar and bookmarks bar. Share the **Chrome Tab** instead (the picker opens there by default), or run your slides full screen.

</details>

<details>
<summary><b>The share picker shows a blank or black preview (macOS)</b></summary>

Give your browser screen-recording permission: **System Settings → Privacy & Security → Screen & System Audio Recording**, enable your browser, then restart it.

</details>

<details>
<summary><b>"No audio" appears in the header</b></summary>

Speech recognition isn't available (Firefox, some Safari versions), microphone permission was denied, or the share had no tab audio. Use Chrome or Edge, allow the microphone for **Mic** / **Both**, and tick **Also share tab audio** for **Tab audio** / **Both**. Screen OCR keeps working either way.

</details>

<details>
<summary><b>The speaker on my call isn't transcribed</b></summary>

Choose **Tab audio** or **Both**, share the call tab, and tick **Also share tab audio**. If the banner says the share has no audio, stop and start again with that box ticked. Window and entire-screen shares can capture system audio on some platforms (best on Windows); a browser tab is the most reliable source.

</details>

<details>
<summary><b>Claude summaries never appear</b></summary>

- Open **Settings**, choose *Claude, with my API key*, add your key and press **Test key**.
- If the summary says *Anthropic rejected this API key*, create a new key; if it mentions a rate or spend limit, check your [Anthropic Console](https://console.anthropic.com) limits and billing.
- An unticked *Remember on this device* means the key is gone after you close the tab; add it again or tick the box.

</details>

<details>
<summary><b>Is my API key safe?</b></summary>

It's sent only to `api.anthropic.com`, never to this site's server (there isn't one). Unless you tick *Remember on this device* it lives in session storage and disappears when the tab closes. A remembered key sits in local storage, readable by anyone who can use that browser profile, so use a dedicated key with a spend limit and press **Forget key** on shared computers.

</details>

<details>
<summary><b>Does a long session slow things down?</b></summary>

Static slides are skipped by change detection, and the live panel only renders the 50 most recent slides. The full session is still kept for the summary, export and history. After 30 minutes the app suggests splitting the session, because OCR on frequently changing content is CPU-heavy.

</details>

---

## 🧭 Roadmap

**v0.1.0 (now): notes for every session.** Screen and speech capture, slide-change detection, slide-aligned transcripts, on-device summaries, and detailed Claude notes with your own key. See the [changelog](CHANGELOG.md).

**Next: better capture**
- [x] Transcribe the shared tab's own audio on-device (Whisper), so background noise and the microphone don't matter, and remote speakers don't need speakers
- [ ] Chrome extension: one-click capture on Meet, Teams and other browser calls
- [ ] Ignore website clutter (sidebars, recommendations, ads) and offer time-based chapters for videos
- [ ] Speech language selection (currently `en-US`)

**Then: a memory of everything presented**
- [ ] *Ask your sessions*: Claude answers questions across your saved sessions, with your own key
- [ ] Keep an image of each slide, so diagrams and demos are remembered, not just their text
- [ ] Durable storage and one-click backup and restore
- [ ] Track action items and decisions across sessions

**Later**
- [ ] Optional Claude vision for charts and small text on changed slides
- [ ] Decide on optional sync between devices
- [x] Unit tests for tab-audio chunking, resampling and transcript merge
- [ ] Unit tests for cleaning, slide alignment and export

## 🤝 Contributing

Pull requests are welcome. Please make sure `npm run build` passes and fill in the [pull request template](.github/pull_request_template.md).
