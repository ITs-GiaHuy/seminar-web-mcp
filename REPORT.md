https://github.com/ITs-GiaHuy/seminar-web-mcp

# WebMCP: Exposing Client-Side Page Functions to In-Browser Agents

**Course**: CSC13114 · Advanced Web Application Development (23KTPM1)  
**Topic**: A1 — WebMCP: A page exposes its functions to in-browser agents (W3C community draft, in trial in Chrome)  
**Authors**: Ho Van Khai (23127059), Ngo Tran Quang Dat (23127341), Nguyen Gia Huy (23127378)  

---

## 1. The Question

> **Research Question**: On a 5-workflow e-commerce web application driven by the same LLM (`upstage/solar-mini-4-5`, `temperature=0`), how much does exposing client-side functions via WebMCP (`document.modelContext`) reduce agent steps per task, total token consumption (tokens), API cost (USD), and end-to-end wall latency (ms) compared to a DOM-reading actuation agent—while preserving task success rate (%) under realistic DOM layout changes—and what developer, security, and browser-coverage costs does it introduce?

---

## 2. Experimental Setup

Both agents execute five end-to-end e-commerce tasks against the same local storefront application (`src/app/catalog.js`):
1. **Product Search & Price Filter**: Search for `"jacket"` with maximum price `$80`.
2. **Faceted Filtering & Sorting**: Filter category `"electronics"` and sort by rating descending.
3. **Cart Mutation & Promo Code**: Add 2 units of `PROD-101` to cart and apply coupon `"DISCOUNT20"`.
4. **Customer Shipping Address Form**: Fill and save shipping details for `"John Doe"`, `123 Market St`, `94105`, `john@example.com`.
5. **End-to-End Order Transaction**: Add 1 unit of `PROD-101`, fill and save shipping details, and submit checkout.

### Environment & Protocol
- **OS & Runtime**: Linux x86_64 · Node.js `v24.19.0` (zero external npm dependencies; native `fetch`)
- **LLM Provider & Model**: OpenRouter Chat Completions API · `upstage/solar-mini-4-5` · `temperature = 0`
- **Repetitions & Variants**: 5 live runs ($5 \text{ runs} \times 5 \text{ tasks} = 25$ task executions per agent) across 4 realistic DOM presentation states: Run 1 (`standard`), Run 2 (`banner` modal overlay), Run 3 (`standard`), Run 4 (`obfuscated` CSS classes), Run 5 (`redesigned` wrapper layout).
- **Reproducibility & Replay**: Every live LLM response, exact API token count (`prompt_tokens`, `completion_tokens`), and API cost (`usage.cost`) is recorded in `results/run_1.json` through `results/run_5.json`. Running `npm run measure` executes offline replay mode, reading `results/run_1..5.json` directly and recomputing all totals, medians, and spreads with zero API keys or network calls.

---

## 3. Baseline and Change (What Was Held Fixed)

- **Held Strictly Fixed**:
  - Identical backend store state, 10-item product catalog, coupon validation, checkout rules, and ground-truth task validators (`src/app/catalog.js`, `src/runner/benchmark.js`).
  - Identical 5 task prompts, identical LLM model (`upstage/solar-mini-4-5`), identical `temperature = 0`, identical OpenRouter API endpoint, and the same local machine.
  - Identical token accounting: exact provider-reported `usage.prompt_tokens`, `usage.completion_tokens`, and `usage.cost` from OpenRouter responses (no heuristic estimation).
  - Zero hardcoded fallback actions and zero artificial failure injection: every step and failure comes directly from live LLM decisions.

- **Baseline — DOM-Reading Actuation Agent (`src/agents/dom-agent.js`)**:
  At each turn (up to 12 steps), receives the full serialized HTML DOM (`~10.1–10.5 KB`) plus action history and outputs one synthetic UI action (`type`, `select`, `click`, or `done`) targeting CSS ID selectors.

- **Change — WebMCP Tool-Calling Agent (`src/agents/webmcp-agent.js`)**:
  Discovers the 6 typed JSON Schema tool definitions registered via `document.modelContext.registerTool(...)` (`~2.9 KB` schema), receives tool schemas plus prior tool results, and dispatches single or batched calls via `document.modelContext.executeTool(name, args)` (up to 6 turns).

---

## 4. Quantitative Results

All numbers below are the **median and [min – max] spread** across 5 live runs, recomputed directly from `results/run_1.json`–`run_5.json` (matching `results/summary.json` and `npm run measure`):

| Metric | Baseline (DOM Agent) | Change (WebMCP) | Delta |
| :--- | :--- | :--- | :--- |
| **Avg Steps / Task** | **4.8** [4.6 – 7.0] steps | **1.6** [1.6 – 1.8] steps | **−66.7%** |
| **Total Prompt Tokens (5 tasks)** | **86,397** [82,463 – 128,917] tok | **9,529** [9,529 – 10,752] tok | **−89.0%** |
| **Total Output Tokens (5 tasks)** | **482** [467 – 679] tok | **245** [245 – 274] tok | **−49.2%** |
| **Total Tokens (5 tasks)** | **86,879** [82,930 – 129,596] tok | **9,774** [9,774 – 11,026] tok | **−88.7%** |
| **API Cost (5 tasks)** | **$0.0019** [$0.0011 – $0.0023] | **$0.0002** [$0.0002 – $0.0003] | **−88.4%** |
| **Task Success Rate** | **100%** [80% – 100%] | **100%** [100% – 100%] | **+0.0 pts** (med) / **+20 pts** (Run 2) |
| **Wall Duration (5 tasks)** | **37,840** [31,857 – 53,829] ms | **9,471** [7,783 – 15,253] ms | **−75.0%** |

### Key Observations from Raw Logs
1. **89.0% Prompt Token Reduction**: The DOM agent re-sends the ~10 KB HTML document on every turn (23–35 turns per 5-task run), consuming a median of 86,397 prompt tokens. WebMCP sends compact JSON tool schemas for only 8–9 turns per run (9,529 prompt tokens), cutting total API cost by **88.4%**.
2. **66.7% Step & 75.0% Latency Reduction**: Multi-field forms and checkout flows that require 4–7 sequential DOM turns collapse into 1–3 semantic WebMCP turns (Tasks 1, 2, 4 complete in 1 turn; Task 3 in 2 turns; Task 5 in 3 turns), cutting median wall time from **37.8 s** to **9.5 s**.
3. **Natural DOM Fragility vs. WebMCP Stability**: In Run 2 (`banner` modal overlay), the DOM agent's clicks were intercepted by the modal, inflating total steps to 7.0/task (129,596 tokens, 53.8 s) and causing `task-5-checkout` to hit the 12-step limit (`80%` success rate). WebMCP was completely unaffected (`100%` success, 1.6 steps, 9,774 tokens across all DOM variants).

---

## 5. Findings, Costs, and Recommendation

### Recommendation
**Adopt WebMCP (`document.modelContext`)** for interactive, transactional web applications (e-commerce, SaaS dashboards, booking/banking forms) where agents perform repeatable multi-step workflows. The ~9× token reduction and 4× latency speedup directly lower inference cost and decouple agent reliability from UI redesigns.

### Costs & Trade-Offs
- **Engineering & Maintenance Cost**: Frontend teams must author, version, and validate JSON Schemas and `execute` handlers alongside UI components (in our testbed: ~140 LOC in `src/app/webmcp-page.js` for 6 tools).
- **Browser Coverage**: WebMCP is an experimental W3C Web Machine Learning Community Group draft available via **Chrome Origin Trial (starting Chrome 149)** and behind `chrome://flags/#enable-webmcp-testing`. Firefox and Safari do not yet ship native `document.modelContext`, requiring a polyfill or DOM fallback.
- **Security Surface**: Tools inherit the user's authenticated browser session. Exposing state-mutating functions (`readOnlyHint: false`) increases indirect prompt-injection blast radius; high-impact tools (e.g., `submitCheckoutOrder`) must declare `consequentialHint: true` for human-in-the-loop confirmation and enforce server-side authorization.

### When NOT to Use WebMCP
- **Static / Read-Only Sites** (blogs, docs, news): Standard HTML/accessibility trees already work with zero engineering overhead.
- **Untrusted Third-Party Embeds / Iframes**: Exposing mutating tools across trust boundaries risks privilege escalation.
- **Visual QA & UX Testing**: Testing layout, styling, or visual regressions inherently requires inspecting rendered DOM/pixels rather than calling JS functions.

### Limits of This Measurement
- **Local Polyfill vs. Native Chrome Runtime**: Tool discovery/dispatch used a W3C-compliant JS polyfill (`src/mock/webmcp-polyfill.js`) in Node.js rather than native Blink IPC in Chrome 149+, so browser permission-prompt UX latency is not measured.
- **Page Scale**: Our storefront DOM is ~10 KB; production e-commerce pages (50–200+ KB DOM) would widen the token gap further, whereas DOM pruning/accessibility-tree compression could narrow it.
- **Single Model**: Measured on `upstage/solar-mini-4-5`; larger frontier models may batch multi-tool WebMCP calls into even fewer turns or recover faster from modal overlays.

---

## 6. Sources and Facts

1. **W3C Web Machine Learning Community Group**, *Web Model Context Protocol (WebMCP) Draft Specification* (`document.modelContext`, `registerTool`, `readOnlyHint`, `consequentialHint`), GitHub: `https://github.com/webmachinelearning/webmcp`. Read and verified: December 16, 2026.
2. **Chrome for Developers**, *WebMCP Documentation & Origin Trial* (Origin Trial starting in Chrome 149; local flag `chrome://flags/#enable-webmcp-testing`), `https://developer.chrome.com/docs/ai/webmcp` and `https://developer.chrome.com/origintrials`. Read and verified: December 16, 2026.
3. **Chrome Platform Status**, *WebMCP (`document-modelcontext`, `Blink>Agentic Platform>WebMCP`)*, `https://chromestatus.com/`. Read and verified: December 16, 2026.
4. **Model Context Protocol (MCP) Specification**, `https://modelcontextprotocol.io/specification`. Read and verified: December 16, 2026.
