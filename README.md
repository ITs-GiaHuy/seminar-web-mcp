# WebMCP vs. DOM Actuation Agent Benchmark

> **CSC13114 Advanced Web Application Development · Seminar Study (Topic A1)**  
> **Topic**: WebMCP: a page exposes its functions to in-browser agents (W3C community draft, in trial in Chrome)  
> **Repository**: https://github.com/ITs-GiaHuy/seminar-web-mcp

---

## Executive Summary

This repository contains a reproducible empirical study comparing **WebMCP (`document.modelContext`)** against a traditional **DOM-reading actuation agent** across 5 realistic e-commerce workflows over 5 live runs (`upstage/solar-mini-4-5` via OpenRouter API, `temperature = 0`) under four DOM conditions (`standard`, `banner` modal overlay, `obfuscated` classes, and `redesigned` layout).

### Headline Results (Median & [Min – Max] Spread over 5 Runs)
- **Avg Steps / Task**: `4.8 [4.6 – 7.0]` → `1.6 [1.6 – 1.8]` steps (**−66.7%**)
- **Total Prompt Tokens (5 tasks)**: `86,397 [82,463 – 128,917]` → `9,529 [9,529 – 10,752]` tokens (**−89.0%**)
- **Total Tokens (5 tasks)**: `86,879 [82,930 – 129,596]` → `9,774 [9,774 – 11,026]` tokens (**−88.7%**)
- **API Cost (5 tasks)**: `$0.0019 [$0.0011 – $0.0023]` → `$0.0002 [$0.0002 – $0.0003]` (**−88.4%**)
- **Wall Execution Duration (5 tasks)**: `37,840 [31,857 – 53,829]` → `9,471 [7,783 – 15,253]` ms (**−75.0%**)
- **Task Success Rate**: `100% [80% – 100%]` → `100% [100% – 100%]` (**+20 pts** on Run 2 banner overlay)

---

## Quickstart: From Fresh Clone to Measurement

### Prerequisites
- **Node.js** >= 18.0.0 (tested on Node.js `v24.19.0`)
- **Zero external npm dependencies** (uses native Node.js `fetch` and `fs`)
- *(Optional, for live runs only)*: An OpenRouter API key in `.env`

### Step 1: Clone the Repository
```bash
git clone https://github.com/ITs-GiaHuy/seminar-web-mcp.git
cd seminar-web-mcp
```

### Step 2: Re-run the Measurement (Offline Replay Mode — No API Key Needed)
```bash
npm run measure
```
*(or `node src/runner/benchmark.js --mode=replay`)*

**What this does**: Reads the raw per-turn LLM logs from `results/run_1.json` through `results/run_5.json`, recomputes every task/run total and statistical spread (`median`, `min`, `max`, `IQR`, `std`) from scratch, and prints the exact comparison table reported in [REPORT.md](./REPORT.md).

---

## Optional Execution Modes

| Mode | Command | Requires API Key? | Description |
| :--- | :--- | :---: | :--- |
| **Offline Replay** *(Default / Grading)* | `npm run measure` | No | Recomputes all medians & spreads directly from `results/run_1..5.json` in <1s. |
| **Live Single-Task Stream** | `npm run measure:task -- --task=1` | Optional | Streams live OpenRouter responses turn-by-turn (falls back to replaying `results/run_1.json` if no `.env` key). |
| **Live Full 5-Run Benchmark** | `npm run measure:live` | Yes (`.env`) | Executes all 5 runs × 5 tasks live via OpenRouter API and writes fresh logs to `results/`. |
| **Visual Interactive Demo** | Open `demo/index.html` in Chrome | No | Side-by-side 3-column storefront demo for presentation & recording. |

### Running Live Against OpenRouter API
1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Set your `OPENROUTER_API_KEY` inside `.env` (never commit `.env`; it is listed in `.gitignore`).
3. Run a single streaming task or the full 5-run suite:
   ```bash
   npm run measure:task -- --task=1
   npm run measure:live
   ```

---

## Project Structure

```text
seminar-web-mcp/
├── README.md                      # Fresh-clone reproduction & usage guide
├── REPORT.md                      # Formal study report (max 3 pages)
├── AI-LOG.md                      # AI assistance log & critical corrections
├── SELF_ASSESSMENT_REPORT.md      # Rubric self-assessment with evidence links
├── TALK.md                        # Recorded talk link, outline, and slide-by-slide plan
├── .env.example                   # OpenRouter environment template
├── .gitignore                     # Ignores .env, node_modules, archives
├── package.json                   # Measurement scripts (zero external deps)
├── demo/
│   └── index.html                 # Interactive 3-column visual demo
├── src/
│   ├── app/
│   │   ├── catalog.js             # Ground-truth storefront state, cart, coupons, checkout
│   │   ├── dom-page.js            # HTML DOM renderer & synthetic action executor (4 variants)
│   │   └── webmcp-page.js         # WebMCP document.modelContext tool registrations
│   ├── agents/
│   │   ├── dom-agent.js           # Baseline DOM-reading actuation agent (OpenRouter loop)
│   │   └── webmcp-agent.js        # Change WebMCP tool-calling agent (OpenRouter loop)
│   ├── runner/
│   │   ├── benchmark.js           # 5-run benchmark orchestrator & raw-log replay recomputer
│   │   ├── openrouter-client.js   # Zero-dependency OpenRouter HTTP & SSE streaming client
│   │   ├── live-single-task.js    # Interactive single-task live/replay runner
│   │   └── metrics.js             # Statistical median, min, max, IQR, stddev utilities
│   └── mock/
│       └── webmcp-polyfill.js     # W3C Web Machine Learning CG Draft polyfill
└── results/
    ├── run_1.json                 # Live Run 1 raw responses (standard DOM)
    ├── run_2.json                 # Live Run 2 raw responses (banner modal overlay)
    ├── run_3.json                 # Live Run 3 raw responses (standard DOM)
    ├── run_4.json                 # Live Run 4 raw responses (obfuscated classes)
    ├── run_5.json                 # Live Run 5 raw responses (redesigned layout)
    └── summary.json               # Aggregated statistical summary matching REPORT.md
```

---

## Benchmark Tasks & Ground-Truth Validators

| Task | Name | User Goal Instruction | Ground-Truth Validator |
| :---: | :--- | :--- | :--- |
| **1** | Product Search & Price Filter | *"Search for 'jacket' with maximum price $80."* | `lastQuery === 'jacket' && lastMaxPrice === 80` |
| **2** | Faceted Filtering & Sorting | *"Filter category 'electronics' and sort by rating descending."* | `selectedCategory === 'electronics' && sortBy === 'rating_desc'` |
| **3** | Cart Mutation & Promo Code | *"Add 2 units of PROD-101 to cart and apply coupon 'DISCOUNT20'."* | `getCartTotalItems() === 2 && appliedCoupon.code === 'DISCOUNT20'` |
| **4** | Customer Shipping Form | *"Fill shipping form for John Doe, 123 Market St, 94105, john@example.com, and save."* | All 4 `shippingAddress` fields match |
| **5** | End-to-End Checkout | *"Add 1 unit of PROD-101, fill & save shipping details, and submit checkout."* | `orderStatus === 'completed' && cart.length > 0` |

---

## Raw Data & Reproducibility

Every number in [REPORT.md](./REPORT.md) and `slides.pdf` is traced directly to:
- [results/run_1.json](./results/run_1.json) – [results/run_5.json](./results/run_5.json)
- [results/summary.json](./results/summary.json)

Running `npm run measure` recomputes all statistics directly from the raw per-turn logs in `results/run_1..5.json`.
