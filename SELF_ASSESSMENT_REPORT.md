# Self-Assessment Report (SELF_ASSESSMENT_REPORT.md)

**Course**: CSC13114 · Advanced Web Application Development (23KTPM1)  
**Topic**: A1 — WebMCP: a page exposes its functions to in-browser agents (W3C community draft, in trial in Chrome)  
**Authors**: [Member 1 Name – MSSV], [Member 2 Name – MSSV], [Member 3 Name – MSSV]  
**Total Self-Assessed Score**: **91 / 100** *(Update after recording talk & generating `slides.pdf`)*

---

## Criterion-by-Criterion Evaluation

| # | Criterion | Max | Claimed | Evidence & Citations |
| :-: | :--- | :-: | :-: | :--- |
| **1** | **The question and the baseline** | 15 | **15** | • **Question**: [REPORT.md §1](./REPORT.md) names the change (`document.modelContext`), metrics (steps, tokens, USD cost, wall latency in ms, success rate in %), and trade-offs.<br>• **Controlled Baseline**: [REPORT.md §3](./REPORT.md) states everything held fixed (same store/catalog/validators in `src/app/catalog.js`, same model `upstage/solar-mini-4-5`, `temperature=0`, same OpenRouter API, zero hardcoded fallbacks or fake failures). |
| **2** | **The measurement re-runs** | 30 | **29** | • **One-Command Re-run**: From a fresh clone, `npm run measure` runs offline in <1s with zero dependencies and zero API keys.<br>• **True Replay Recomputation**: `replayBenchmark()` in [src/runner/benchmark.js](./src/runner/benchmark.js) reads raw per-turn LLM responses from [results/run_1.json](./results/run_1.json)–[results/run_5.json](./results/run_5.json) and recomputes all totals, medians, and spreads (`min`, `max`, `IQR`, `std`) matching [results/summary.json](./results/summary.json) and [REPORT.md §4](./REPORT.md). |
| **3** | **Findings and recommendation** | 20 | **19** | • **Quantified Deltas & Spreads**: [REPORT.md §4](./REPORT.md) reports steps (−66.7%), prompt tokens (−89.0%), API cost (−88.4%), wall latency (−75.0%), and natural DOM failure on Run 2 banner overlay (80% vs 100%).<br>• **Costs, Case Against & Limits**: [REPORT.md §5](./REPORT.md) covers schema maintenance LOC, Chrome-only Origin Trial coverage, indirect prompt-injection risk (`consequentialHint: true`), 3 concrete "When NOT to use" cases, and measurement limits. |
| **4** | **The talk** | 15 | **10** | • **TODO before final submission**: Update claimed points and add exact video URL & timestamps after recording the ≤8-minute talk and exporting `slides.pdf`. Outline & slide script prepared in [TALK.md](./TALK.md). |
| **5** | **Sources and facts** | 10 | **9** | • **Official Primary Sources**: [REPORT.md §6](./REPORT.md) cites W3C Web Machine Learning CG draft (`webmachinelearning/webmcp`), Chrome Developers WebMCP & Origin Trials docs (Chrome 149+, `chrome://flags/#enable-webmcp-testing`), Chrome Platform Status, and MCP spec, all verified December 16, 2026. |
| **6** | **AI-LOG.md** | 10 | **9** | • **Authentic Log & Real Corrections**: [AI-LOG.md](./AI-LOG.md) lists tools/models and documents 5 concrete corrections caught during auditing (updating `navigator.modelContext` → `document.modelContext`, removing hardcoded `simulateFailure`/`plannedFallback`, migrating off `opencode` to direct OpenRouter API, fixing replay recomputation & USD rounding, and removing broken local links). |
| **TOTAL** | | **100** | **91** | *(Adjust Criterion 4 and filename `<MSSV1>-<MSSV2>-<MSSV3>_<total>.zip` once `slides.pdf` & recording link are finalized.)* |

---

## What We Did Not Manage

1. **Native Chrome 149+ Blink IPC Testing**: Because our automated headless 5-run benchmark runs in Node.js with a W3C-compliant JS polyfill (`src/mock/webmcp-polyfill.js`), we did not measure native Chrome UI permission-prompt latency or cross-browser behavior in Firefox/Safari (which do not yet ship `document.modelContext`).
2. **Multi-Model Comparison**: We evaluated one cost-efficient model (`upstage/solar-mini-4-5`) at `temperature = 0` across 5 runs; benchmarking frontier models (e.g., Gemini Pro / Claude / GPT) was left out to keep API costs capped and focus on isolating the DOM-vs-WebMCP variable.
