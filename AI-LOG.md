# AI Assistance Log (AI-LOG.md)

**Course**: CSC13114 · Advanced Web Application Development (23KTPM1)  
**Topic**: A1 — WebMCP: a page exposes its functions to in-browser agents (W3C community draft, in trial in Chrome)  

---

## 1. Tools and Models Used

| Tool / Model | Provider / Role | Used For |
| :--- | :--- | :--- |
| **Antigravity Assistant (Gemini)** | Google | Researching W3C WebMCP draft & Chrome Origin Trial status, scaffolding storefront & benchmark harness, refactoring to OpenRouter API, auditing red-team flaws, drafting `REPORT.md` & slide outline |
| **OpenRouter API (`upstage/solar-mini-4-5`)** | OpenRouter | Live LLM inference engine executed inside both Baseline (DOM Agent) and Change (WebMCP Agent) during the 5-run benchmark |

---

## 2. Key Prompts & Workflow Iterations

1. **Spec & Origin Trial Verification**: Asked the assistant to verify WebMCP's current W3C Community Group draft namespace (`document.modelContext` vs legacy `navigator.modelContext`), tool hints (`readOnlyHint`, `consequentialHint`), and Chrome Origin Trial status against official docs.
2. **Benchmark & Storefront Scaffolding**: Built a self-contained 5-task e-commerce testbed (`src/app/`) with both a DOM representation (`dom-page.js`) and WebMCP tool registrations (`webmcp-page.js`) sharing identical state (`catalog.js`).
3. **Red-Team Self-Audit & OpenRouter Migration**: Audited the repository against the seminar rubric, identified methodological flaws in the initial draft (mocked logs, hardcoded failure, non-recomputing replay), migrated to direct OpenRouter API calls (`temperature = 0`), and re-ran all 5 live benchmark runs.

---

## 3. Real Changed and Rejected Entries (Critical Corrections)

### Correction 1: Rejected Deprecated `navigator.modelContext` in Favor of `document.modelContext`
- **What the Assistant Got Wrong**: In an early draft, the assistant attached the WebMCP registry to `navigator.modelContext`, reflecting older 2025/early-2026 blog previews.
- **How We Caught It**: Cross-checked the official W3C Web Machine Learning Community Group draft (`github.com/webmachinelearning/webmcp`) and Chrome Platform Status (`document-modelcontext`), which updated the entry point to `document.modelContext` for document-scoped lifecycle management.
- **Action Taken**: Updated `src/mock/webmcp-polyfill.js` and `src/app/webmcp-page.js` to register on `document.modelContext` (keeping `navigator.modelContext` only as a deprecated fallback alias).

### Correction 2: Rejected Hardcoded `simulateFailure` and `plannedFallback` in Agents
- **What the Assistant Got Wrong**: The initial `src/agents/dom-agent.js` and `src/runner/benchmark.js` contained a hardcoded `simulateFailure: true` flag on Run 5 that forcibly marked `task-5-checkout` as failed, plus a `plannedFallback` script that bypassed LLM reasoning on parse errors, and hardcoded `steps = 1` in `webmcp-agent.js`.
- **How We Caught It**: During a pre-submission red-team audit of the codebase, we saw that `results/run_1..5.json` had 138 ms total execution time (from an earlier mock run) and that Run 5's 80% success rate was artificially injected rather than emerging from real LLM behavior.
- **Action Taken**: Deleted `simulateFailure`, `plannedFallback`, and hardcoded `steps = 1`. Both agents now run genuine multi-turn LLM loops against OpenRouter. In the live 5-run benchmark, Run 2 (`banner` modal overlay) **naturally** caused the DOM agent to hit the 12-step limit on `task-5-checkout` (80% success), while WebMCP completed all 5 runs at 100% (1.6 median steps/task — 1 step for simple tasks, 2–3 steps for multi-tool tasks).

### Correction 3: Migrated from `opencode` CLI Wrapper to Direct OpenRouter API
- **What the Assistant Got Wrong**: An earlier iteration spawned the `opencode` CLI as a child process, which introduced hidden CLI system prompts, plugin startup overhead, stdin hangs, and relied on heuristic token estimation (`chars / 3.8`).
- **How We Caught It**: Auditing the baseline fairness (Rubric Criterion 1) showed that wrapping a coding-agent CLI contaminated prompt tokens and wall latency.
- **Action Taken**: Removed `src/runner/opencode-runner.js` and wrote a zero-dependency `src/runner/openrouter-client.js` calling OpenRouter's Chat Completions API directly with `temperature = 0`. This gave exact API-reported `usage.prompt_tokens`, `usage.completion_tokens`, and `usage.cost` (USD) for both agents.

### Correction 4: Fixed Replay Mode to Truly Recompute from Raw Logs & Fixed USD Rounding Bug
- **What the Assistant Got Wrong**: (a) `replayBenchmark()` in `src/runner/benchmark.js` originally only read and printed `results/summary.json` without recomputing from `results/run_1..5.json`. (b) `computeSpread()` in `src/runner/metrics.js` used `.toFixed(2)`, which rounded small USD costs (`$0.0011`–`$0.0023`) to `$0.0000` in `min`/`max`.
- **How We Caught It**: Inspected `benchmark.js` line-by-line against Rubric Criterion 2 (*"recomputes your numbers from them"*) and noticed `$0.0000-$0.0000` in the live run's cost spread output.
- **Action Taken**: Rewrote `replayBenchmark()` to load `results/run_1..5.json`, sum every per-turn log entry from scratch, and recompute all medians and spreads; updated `roundMetric()` in `src/runner/metrics.js` to preserve 6 decimal places for sub-`0.1` values.

### Correction 5: Fixed Broken Local File Links and Added `.gitignore`
- **What the Assistant Got Wrong**: Generated `file:///home/giahuy/...` absolute links in `README.md` and `SELF_ASSESSMENT_REPORT.md` (which break on GitHub and other machines) and left `.env` untracked without a `.gitignore`.
- **How We Caught It**: Checked `git status` and audited all markdown links.
- **Action Taken**: Replaced all absolute paths with relative markdown links (`./REPORT.md`, etc.) and added `.gitignore` + `.env.example` so secrets are never committed or zipped.
