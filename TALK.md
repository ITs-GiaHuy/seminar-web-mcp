# Recorded Talk & Slide Blueprint (TALK.md)

**Course**: CSC13114 · Advanced Web Application Development (23KTPM1)  
**Topic**: A1 — WebMCP: A page exposes its functions to in-browser agents (W3C community draft, in trial in Chrome)  
**Team**: [Member 1 Name – MSSV], [Member 2 Name – MSSV], [Member 3 Name – MSSV]  

---

## 1. Recorded Talk Video Link

- **Video URL**: `[TODO: Paste unlisted YouTube or public Google Drive link here]`
- **Target Duration**: **07:30** (strictly within the 8-minute recorded limit / 10-minute live limit)
- **Language**: Spoken in Vietnamese · Slides in English (`slides.pdf`)

---

## 2. Speaker Breakdown & Timing (Every Member Presents)

| Part | Time | Speaker | Slides | Focus |
| :--- | :---: | :--- | :---: | :--- |
| **Part 1** | 00:00 – 02:15 (2m15s) | **Member 1** | Slides 1–4 | Question, Why DOM agents struggle, WebMCP API, Controlled Setup |
| **Part 2** | 02:15 – 05:15 (3m00s) | **Member 2** | Slides 5–7 | Live demo (`npm run measure` / `demo/index.html`), Headline numbers & spread, Banner-overlay failure analysis |
| **Part 3** | 05:15 – 07:30 (2m15s) | **Member 3** | Slides 8–9 | Costs, Security (`consequentialHint`), Browser coverage, When NOT to use, Final Recommendation |

---

## 3. Slide-by-Slide Content Draft (`slides.pdf` — English)

> **Note**: Every number below is verified directly against `results/run_1.json`–`results/run_5.json` and `results/summary.json` (`npm run measure`).

---

### Slide 1 — Title Slide
- **Title**: WebMCP vs. DOM Actuation Agents
- **Subtitle**: A Measured Study of Exposing Client-Side Page Functions via `document.modelContext`
- **Metadata**:
  - CSC13114 · Advanced Web Application Development (23KTPM1) · Topic A1
  - Team: `[Member 1 Name – MSSV]` · `[Member 2 Name – MSSV]` · `[Member 3 Name – MSSV]`
  - Repo: `github.com/ITs-GiaHuy/seminar-web-mcp`

---

### Slide 2 — The Research Question *(Open with the Question!)*
- **Headline Question** *(large, centered)*:
  > *"On the same 5-task e-commerce app and the same LLM (`upstage/solar-mini-4-5`, `temp=0`), how much does exposing functions via **WebMCP (`document.modelContext`)** cut **steps**, **tokens**, **API cost (USD)**, and **wall latency (ms)** compared to a **DOM-reading agent**—and what costs does it impose?"*
- **Why It Matters**:
  - Today's browser agents scrape full HTML/DOM trees every turn and simulate clicks/keystrokes.
  - Result: high token bills, slow multi-turn loops, and brittle CSS selectors when UIs change.

---

### Slide 3 — What Is WebMCP?
- **Definition**: W3C Web Machine Learning Community Group draft allowing a web page to register typed JS tools directly on `document.modelContext`.
- **Current Status (Verified Dec 16, 2026)**:
  - **Chrome Origin Trial** starting **Chrome 149** (`chrome://flags/#enable-webmcp-testing`).
  - Updated entry point: `document.modelContext` (replacing early `navigator.modelContext` previews).
  - Firefox & Safari: no native support yet.
- **Minimal Code Snippet** *(readable 8-line block)*:
  ```js
  document.modelContext.registerTool({
    name: "searchProducts",
    description: "Search catalog by keyword and max price",
    inputSchema: { type: "object", properties: { query: { type: "string" }, maxPrice: { type: "number" } }, required: ["query"] },
    annotations: { readOnlyHint: true },
    execute: async ({ query, maxPrice }) => store.searchProducts(query, maxPrice)
  });
  ```

---

### Slide 4 — Controlled Experimental Setup (What Was Held Fixed)
- **Strictly Held Fixed**:
  - Same 10-item storefront state, business rules, and ground-truth validators (`src/app/catalog.js`).
  - Same 5 tasks: (1) Search + Max Price, (2) Category Filter + Sort, (3) Cart + Coupon, (4) Shipping Form, (5) Full Checkout.
  - Same LLM: OpenRouter API · `upstage/solar-mini-4-5` · `temperature = 0`.
  - Exact API-reported `usage` tokens & USD cost (zero hardcoded fallbacks, zero artificial failures).
- **The Only Variable Changed**:
  - **Baseline (DOM Agent)**: Receives ~10.1 KB HTML every turn; outputs 1 UI action (`type`/`select`/`click`).
  - **Change (WebMCP Agent)**: Receives ~2.9 KB JSON tool schemas; calls `document.modelContext.executeTool()`.
- **5 Runs × 4 DOM Conditions**: `standard` (Runs 1, 3), `banner` modal overlay (Run 2), `obfuscated` CSS classes (Run 4), `redesigned` layout (Run 5).

---

### Slide 5 — Live Measurement & Demo *(Show Running!)*
- **What Member 2 Shows on Screen (~60–90s)**:
  1. Run `npm run measure` in terminal → shows offline replay recomputing all 5 runs from `results/run_1..5.json` in <1 second.
  2. Show `npm run measure:task -- --task=1` (or `demo/index.html` side-by-side):
     - **DOM Agent**: 3–5 turns, re-sending ~10 KB HTML each turn.
     - **WebMCP Agent**: 1 turn (`searchProducts`), ~1.1 KB total tokens.
- **Slide Visual**: Clean side-by-side diagram:
  - Left: `HTML (10 KB) → LLM → type → HTML → LLM → type → HTML → LLM → click` (4.8 steps/task)
  - Right: `Tool Schemas (2.9 KB) → LLM → executeTool()` (1.6 steps/task)

---

### Slide 6 — Headline Results (Median & [Min – Max] Over 5 Live Runs)
- **Big KPI Callout Cards** *(readable from back of room)*:
  - **−66.7%** Steps / Task (`4.8 → 1.6`)
  - **−89.0%** Prompt Tokens (`86,397 → 9,529`)
  - **−75.0%** Wall Latency (`37.8 s → 9.5 s`)
  - **−88.4%** API Cost (`$0.0019 → $0.0002`)
- **Full Summary Table** *(exact match with `results/summary.json`)*:

| Metric (5 Tasks / Run) | Baseline (DOM) | Change (WebMCP) | Delta |
| :--- | :--- | :--- | :---: |
| **Avg Steps / Task** | **4.8** [4.6 – 7.0] steps | **1.6** [1.6 – 1.8] steps | **−66.7%** |
| **Prompt Tokens** | **86,397** [82,463 – 128,917] tok | **9,529** [9,529 – 10,752] tok | **−89.0%** |
| **Total Tokens** | **86,879** [82,930 – 129,596] tok | **9,774** [9,774 – 11,026] tok | **−88.7%** |
| **API Cost (USD)** | **$0.0019** [$0.0011 – $0.0023] | **$0.0002** [$0.0002 – $0.0003] | **−88.4%** |
| **Wall Duration** | **37,840** [31,857 – 53,829] ms | **9,471** [7,783 – 15,253] ms | **−75.0%** |
| **Success Rate** | **100%** [80% – 100%] | **100%** [100% – 100%] | **+20 pts (Run 2)** |

---

### Slide 7 — Resilience Under DOM Changes (Run 2 Case Study)
- **What Happened in Run 2 (`banner` modal overlay)** *(from `results/run_2.json`)*:
  - **DOM Agent**: Modal intercepted clicks → steps jumped from `4.8` to **`7.0` steps/task**, tokens spiked to **`129,596` tok** (+50%), latency hit **`53.8 s`**, and `task-5-checkout` **failed** (hit 12-step cap → **`80%` success**).
  - **WebMCP Agent**: Completely decoupled from visual DOM → **`1.6` steps/task**, **`9,774` tok**, **`100%` success**.
- **Per-Task Breakdown (Run 1)**:
  - Simple tasks (Search, Filter, Shipping): DOM `3–5` turns vs WebMCP **`1` turn**.
  - Multi-step Checkout (Task 5): DOM `8` turns vs WebMCP **`3` turns**.

---

### Slide 8 — Costs, Security, and When NOT to Use WebMCP
- **3 Real Costs**:
  1. **Developer Overhead**: Must write & maintain JSON Schemas + `execute` handlers alongside UI (~140 LOC for 6 tools in our app).
  2. **Browser Coverage**: Chrome Origin Trial only (Chrome 149+); no native Firefox/Safari yet → requires polyfill or fallback.
  3. **Security Surface**: Tools inherit the user's logged-in session → indirect prompt injection risk. Requires `consequentialHint: true` (human confirmation) + backend authorization checks.
- **When NOT to Use WebMCP**:
  - Static / read-only content sites (blogs, docs, news).
  - Untrusted third-party iframes / embeds.
  - Visual QA / layout / CSS regression testing.

---

### Slide 9 — Limits & Final Recommendation
- **Limits of This Measurement**:
  - Used a W3C JS polyfill in Node.js (native Chrome Blink IPC permission-prompt latency not measured).
  - Small 10 KB DOM (production sites with 100+ KB DOMs would widen the token gap further).
  - Single model (`upstage/solar-mini-4-5`); frontier models may batch calls even more aggressively.
- **Final Recommendation**:
  - **Use WebMCP** for transactional web apps (e-commerce, SaaS, booking) where agents repeat structured workflows → **~9× fewer tokens, 4× faster, immune to UI churn**.
  - **Keep a DOM fallback** until Firefox & Safari adopt the standard.
- **Re-run Yourself**: `git clone` → `npm run measure` (100% offline replay from raw logs).
