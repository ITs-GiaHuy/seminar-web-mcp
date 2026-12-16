/**
 * WebMCP Benchmark Suite Orchestrator
 * Evaluates Baseline (DOM-reading agent) vs Change (WebMCP document.modelContext)
 * across 5 runs of 5 realistic e-commerce workflows using live OpenRouter LLM inference.
 *
 * Modes:
 *   - Replay (default: `npm run measure`): Reads raw logs `results/run_1.json`..`run_5.json`,
 *     recomputes every task/run total and statistical spread (median, min, max, IQR, std)
 *     from scratch with zero API keys and zero network calls.
 *   - Live (`npm run measure:live`): Re-executes all 5 runs x 5 tasks against OpenRouter API
 *     and writes raw responses + aggregated summary to `results/`.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { StoreState } from '../app/catalog.js';
import { DOMPageView } from '../app/dom-page.js';
import { installWebMCP } from '../mock/webmcp-polyfill.js';
import { registerStoreWebMCPTools } from '../app/webmcp-page.js';
import { DOMAgent } from '../agents/dom-agent.js';
import { WebMCPAgent } from '../agents/webmcp-agent.js';
import { computeSpread, formatMetric } from './metrics.js';
import { getOpenRouterConfig, isOpenRouterConfigured } from './openrouter-client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const RESULTS_DIR = resolve(__dirname, '../../results');

// 5 Standard E-Commerce Workflow Tasks
export const BENCHMARK_TASKS = [
  {
    id: 'task-1-search',
    name: 'Product Search & Price Filter',
    instruction: "Search for 'jacket' with maximum price $80.",
    validator: (store) => store.lastQuery === 'jacket' && store.lastMaxPrice === 80
  },
  {
    id: 'task-2-filter',
    name: 'Faceted Filtering & Sorting',
    instruction: "Filter category 'electronics' and sort by rating descending.",
    validator: (store) => store.selectedCategory === 'electronics' && store.sortBy === 'rating_desc'
  },
  {
    id: 'task-3-cart-coupon',
    name: 'Cart Mutation & Promo Code',
    instruction: "Add 2 units of Waterproof Winter Jacket (PROD-101) to cart and apply promo coupon 'DISCOUNT20'.",
    validator: (store) => store.getCartTotalItems() === 2 && store.appliedCoupon?.code === 'DISCOUNT20'
  },
  {
    id: 'task-4-shipping',
    name: 'Customer Shipping Address Form',
    instruction: 'Fill shipping form for John Doe, 123 Market St, 94105, email john@example.com, and save shipping details.',
    validator: (store) =>
      store.shippingAddress?.fullName === 'John Doe' &&
      store.shippingAddress?.address === '123 Market St' &&
      store.shippingAddress?.postalCode === '94105' &&
      store.shippingAddress?.email === 'john@example.com'
  },
  {
    id: 'task-5-checkout',
    name: 'End-to-End Order Transaction',
    instruction:
      'Add 1 unit of PROD-101 to cart, fill shipping details for John Doe, 123 Market St, 94105, email john@example.com, save the address, and submit the final checkout order.',
    validator: (store) =>
      store.orderStatus === 'completed' &&
      store.cart.length > 0 &&
      store.shippingAddress?.fullName === 'John Doe'
  }
];

// 5 benchmark runs covering realistic DOM presentation variants (no hardcoded failures)
const RUN_CONFIGS = [
  { runIndex: 1, variant: 'standard' },
  { runIndex: 2, variant: 'banner' },
  { runIndex: 3, variant: 'standard' },
  { runIndex: 4, variant: 'obfuscated' },
  { runIndex: 5, variant: 'redesigned' }
];

const sum = (arr, key) => arr.reduce((acc, x) => acc + (Number(x[key]) || 0), 0);
const avg = (arr, key) => (arr.length > 0 ? sum(arr, key) / arr.length : 0);

/**
 * Recomputes a single agent's run-level aggregates strictly from its per-task raw logs.
 */
function aggregateAgentTasks(tasks) {
  const recomputedTasks = tasks.map(t => {
    const turns = Array.isArray(t.log) ? t.log : [];
    const steps = turns.length > 0 ? turns.length : (t.steps || 0);
    const promptTokens = turns.length > 0 ? sum(turns, 'promptTokens') : (t.promptTokens || 0);
    const outputTokens = turns.length > 0 ? sum(turns, 'outputTokens') : (t.outputTokens || 0);
    const totalTokens = promptTokens + outputTokens;
    const costUsd = turns.length > 0 ? Number(sum(turns, 'costUsd').toFixed(8)) : (t.costUsd || 0);
    const durationMs = typeof t.durationMs === 'number' ? t.durationMs : sum(turns, 'durationMs');
    return {
      ...t,
      steps,
      promptTokens,
      outputTokens,
      totalTokens,
      costUsd,
      durationMs
    };
  });

  const successCount = recomputedTasks.filter(r => r.success).length;
  return {
    totalSteps: sum(recomputedTasks, 'steps'),
    avgStepsPerTask: Number(avg(recomputedTasks, 'steps').toFixed(2)),
    totalPromptTokens: sum(recomputedTasks, 'promptTokens'),
    totalOutputTokens: sum(recomputedTasks, 'outputTokens'),
    totalTokens: sum(recomputedTasks, 'totalTokens'),
    totalCostUsd: Number(sum(recomputedTasks, 'costUsd').toFixed(8)),
    totalDurationMs: Math.round(sum(recomputedTasks, 'durationMs')),
    successCount,
    successRate: Number(((successCount / recomputedTasks.length) * 100).toFixed(2)),
    tasks: recomputedTasks
  };
}

/**
 * Computes statistical summary (median, min, max, IQR, std) directly from an array of run objects.
 */
export function buildSummaryFromRuns(allRuns, metadataOverrides = {}) {
  const normalizedRuns = allRuns.map(run => ({
    ...run,
    baseline_dom: aggregateAgentTasks(run.baseline_dom.tasks),
    change_webmcp: aggregateAgentTasks(run.change_webmcp.tasks)
  }));

  const extract = (agent, key) => normalizedRuns.map(r => r[agent][key]);
  const firstRun = normalizedRuns[0];

  return {
    metadata: {
      generatedAt: firstRun?.timestamp || new Date().toISOString(),
      runsCount: normalizedRuns.length,
      tasksCount: firstRun?.baseline_dom?.tasks?.length || BENCHMARK_TASKS.length,
      platform: process.platform,
      nodeVersion: process.version,
      llmProvider: 'OpenRouter API',
      model: firstRun?.model || getOpenRouterConfig().model,
      temperature: 0,
      chromeOriginTrial: 'Chrome 149+ (Origin Trial)',
      spec: 'W3C Web Machine Learning CG Draft (WebMCP)',
      ...metadataOverrides
    },
    metrics: {
      steps: {
        baseline: computeSpread(extract('baseline_dom', 'avgStepsPerTask')),
        change: computeSpread(extract('change_webmcp', 'avgStepsPerTask'))
      },
      promptTokens: {
        baseline: computeSpread(extract('baseline_dom', 'totalPromptTokens')),
        change: computeSpread(extract('change_webmcp', 'totalPromptTokens'))
      },
      outputTokens: {
        baseline: computeSpread(extract('baseline_dom', 'totalOutputTokens')),
        change: computeSpread(extract('change_webmcp', 'totalOutputTokens'))
      },
      totalTokens: {
        baseline: computeSpread(extract('baseline_dom', 'totalTokens')),
        change: computeSpread(extract('change_webmcp', 'totalTokens'))
      },
      costUsd: {
        baseline: computeSpread(extract('baseline_dom', 'totalCostUsd')),
        change: computeSpread(extract('change_webmcp', 'totalCostUsd'))
      },
      durationMs: {
        baseline: computeSpread(extract('baseline_dom', 'totalDurationMs')),
        change: computeSpread(extract('change_webmcp', 'totalDurationMs'))
      },
      successRate: {
        baseline: computeSpread(extract('baseline_dom', 'successRate')),
        change: computeSpread(extract('change_webmcp', 'successRate'))
      }
    }
  };
}

/**
 * Runs a single live benchmark run (all 5 tasks for both DOM and WebMCP) against OpenRouter.
 */
export async function executeSingleRun(runIndex) {
  const cfg = getOpenRouterConfig();
  const runCfg = RUN_CONFIGS[runIndex - 1] || { variant: 'standard' };
  const domRunResults = [];
  const webmcpRunResults = [];

  for (const task of BENCHMARK_TASKS) {
    // 1. Baseline: DOM-reading agent
    const domStore = new StoreState();
    const domView = new DOMPageView(domStore, { variant: runCfg.variant });
    const domAgent = new DOMAgent(domView, domStore, { model: cfg.model });
    const domRes = await domAgent.runTask(task);
    domRunResults.push(domRes);

    // 2. Change: WebMCP tool-calling agent
    const mcpStore = new StoreState();
    const mockWindow = { document: {} };
    installWebMCP(mockWindow);
    registerStoreWebMCPTools(mockWindow.document, mcpStore);
    const mcpAgent = new WebMCPAgent(mockWindow.document, mcpStore, { model: cfg.model });
    const mcpRes = await mcpAgent.runTask(task);
    webmcpRunResults.push(mcpRes);
  }

  return {
    runIndex,
    timestamp: new Date().toISOString(),
    environmentVariant: runCfg.variant,
    llmProvider: 'OpenRouter API',
    model: domRunResults[0]?.model || cfg.model,
    temperature: 0,
    baseline_dom: aggregateAgentTasks(domRunResults),
    change_webmcp: aggregateAgentTasks(webmcpRunResults)
  };
}

/**
 * Executes full live benchmark suite (5 runs x 5 tasks) and writes raw logs + summary to results/.
 */
export async function runFullBenchmark(runsCount = 5) {
  if (!isOpenRouterConfigured()) {
    throw new Error(
      'OPENROUTER_API_KEY is missing. Copy .env.example to .env and configure your key, or run `npm run measure` for offline replay.'
    );
  }

  if (!existsSync(RESULTS_DIR)) {
    mkdirSync(RESULTS_DIR, { recursive: true });
  }

  const cfg = getOpenRouterConfig();
  console.log(`\n========================================================================`);
  console.log(`  EXECUTING LIVE WEBMCP BENCHMARK SUITE (${runsCount} RUNS x ${BENCHMARK_TASKS.length} TASKS)`);
  console.log(`  Provider: OpenRouter API | Model: ${cfg.model} | Temp: 0`);
  console.log(`========================================================================\n`);

  const allRuns = [];
  for (let i = 1; i <= runsCount; i++) {
    const runCfg = RUN_CONFIGS[i - 1] || { variant: 'standard' };
    process.stdout.write(`Executing Run ${i}/${runsCount} [DOM variant: ${runCfg.variant}]... `);
    const runData = await executeSingleRun(i);
    allRuns.push(runData);

    const runFilePath = resolve(RESULTS_DIR, `run_${i}.json`);
    writeFileSync(runFilePath, JSON.stringify(runData, null, 2), 'utf-8');
    console.log(
      `Done (DOM: ${runData.baseline_dom.avgStepsPerTask} steps, ${runData.baseline_dom.totalTokens} tok, ${runData.baseline_dom.successRate}% | ` +
      `WebMCP: ${runData.change_webmcp.avgStepsPerTask} steps, ${runData.change_webmcp.totalTokens} tok, ${runData.change_webmcp.successRate}%)`
    );
  }

  const summary = buildSummaryFromRuns(allRuns, {
    generatedAt: new Date().toISOString()
  });

  const summaryFilePath = resolve(RESULTS_DIR, 'summary.json');
  writeFileSync(summaryFilePath, JSON.stringify(summary, null, 2), 'utf-8');
  console.log(`\nAggregated statistical summary written to results/summary.json`);

  printSummaryTable(summary);
  return summary;
}

/**
 * Replays recorded benchmark runs by reading results/run_*.json directly and recomputing
 * all run totals, medians, and spreads from raw per-turn LLM logs (zero API keys needed).
 */
export function replayBenchmark() {
  if (!existsSync(RESULTS_DIR)) {
    throw new Error('results/ directory not found. Run `npm run measure:live` with an OpenRouter key first.');
  }

  const runFiles = readdirSync(RESULTS_DIR)
    .filter(f => /^run_\d+\.json$/.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)[0], 10);
      const nb = parseInt(b.match(/\d+/)[0], 10);
      return na - nb;
    });

  if (runFiles.length === 0) {
    throw new Error('No results/run_*.json files found to replay.');
  }

  const loadedRuns = runFiles.map(file => {
    const raw = readFileSync(resolve(RESULTS_DIR, file), 'utf-8');
    return JSON.parse(raw);
  });

  // Recompute everything from scratch from raw per-turn logs
  const recomputedSummary = buildSummaryFromRuns(loadedRuns);

  console.log(`\n========================================================================`);
  console.log(`  REPLAYING WEBMCP BENCHMARK FROM RAW LOGS (${runFiles.length} RECORDED RUNS)`);
  console.log(`  Provider: ${recomputedSummary.metadata.llmProvider} | Model: ${recomputedSummary.metadata.model}`);
  console.log(`  Recomputed from: ${runFiles.map(f => `results/${f}`).join(', ')}`);
  console.log(`========================================================================`);

  printSummaryTable(recomputedSummary);
  return recomputedSummary;
}

/**
 * Formats and prints statistical comparison table.
 */
export function printSummaryTable(summary) {
  const m = summary.metrics;

  const pctDiff = (bMed, cMed) => {
    if (!bMed) return 'N/A';
    const diff = ((cMed - bMed) / bMed) * 100;
    return diff > 0 ? `+${diff.toFixed(1)}%` : `${diff.toFixed(1)}%`;
  };

  const ptsDiff = (bMed, cMed) => {
    const diff = cMed - bMed;
    return `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pts`;
  };

  const fmtUsd = (spreadObj) =>
    `$${spreadObj.median.toFixed(4)} [$${spreadObj.min.toFixed(4)}-$${spreadObj.max.toFixed(4)}]`;

  const row = (label, base, chg, delta) =>
    `║ ${label.padEnd(24)} ║ ${base.padEnd(28)} ║ ${chg.padEnd(28)} ║ ${delta.padEnd(13)} ║\n`;

  console.log(
    `\n` +
    `╔════════════════════════════════════════════════════════════════════════════════════════════════════════╗\n` +
    `║                            WEBMCP BENCHMARK RESULTS (MEDIAN & SPREAD)                                  ║\n` +
    `╠══════════════════════════╦══════════════════════════════╦══════════════════════════════╦═══════════════╣\n` +
    `║ Metric                   ║ Baseline (DOM Agent)         ║ Change (WebMCP)              ║ Delta         ║\n` +
    `╠══════════════════════════╬══════════════════════════════╬══════════════════════════════╬═══════════════╣\n` +
    row('Avg Steps / Task', formatMetric(m.steps.baseline, 'steps'), formatMetric(m.steps.change, 'steps'), pctDiff(m.steps.baseline.median, m.steps.change.median)) +
    row('Total Prompt Tokens', formatMetric(m.promptTokens.baseline, 'tok'), formatMetric(m.promptTokens.change, 'tok'), pctDiff(m.promptTokens.baseline.median, m.promptTokens.change.median)) +
    row('Total Output Tokens', formatMetric(m.outputTokens.baseline, 'tok'), formatMetric(m.outputTokens.change, 'tok'), pctDiff(m.outputTokens.baseline.median, m.outputTokens.change.median)) +
    row('Total Tokens (5 tasks)', formatMetric(m.totalTokens.baseline, 'tok'), formatMetric(m.totalTokens.change, 'tok'), pctDiff(m.totalTokens.baseline.median, m.totalTokens.change.median)) +
    row('API Cost (5 tasks)', fmtUsd(m.costUsd.baseline), fmtUsd(m.costUsd.change), pctDiff(m.costUsd.baseline.median, m.costUsd.change.median)) +
    row('Task Success Rate', formatMetric(m.successRate.baseline, '%'), formatMetric(m.successRate.change, '%'), ptsDiff(m.successRate.baseline.median, m.successRate.change.median)) +
    row('Wall Duration (5 tasks)', formatMetric(m.durationMs.baseline, 'ms'), formatMetric(m.durationMs.change, 'ms'), pctDiff(m.durationMs.baseline.median, m.durationMs.change.median)) +
    `╚══════════════════════════╩══════════════════════════════╩══════════════════════════════╩═══════════════╝\n`
  );
}

// CLI entry point
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const modeArg = args.find(a => a.startsWith('--mode='))?.split('=')[1] || 'replay';

  if (modeArg === 'live' || modeArg === 'benchmark') {
    await runFullBenchmark(5);
  } else {
    replayBenchmark();
  }
}
