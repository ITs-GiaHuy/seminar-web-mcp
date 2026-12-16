/**
 * Live LLM Interactive Single-Task Runner (OpenRouter Streaming)
 * Streams real-time LLM responses for both WebMCP and DOM agents on a single task.
 * Falls back cleanly to replaying recorded turns from results/run_1.json if OPENROUTER_API_KEY is not configured.
 *
 * Usage:
 *   npm run measure:task -- --task=1
 *   node src/runner/live-single-task.js --task=3
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { BENCHMARK_TASKS } from './benchmark.js';
import { StoreState } from '../app/catalog.js';
import { DOMPageView } from '../app/dom-page.js';
import { installWebMCP } from '../mock/webmcp-polyfill.js';
import { registerStoreWebMCPTools } from '../app/webmcp-page.js';
import { DOM_AGENT_SYSTEM_PROMPT } from '../agents/dom-agent.js';
import { WEBMCP_AGENT_SYSTEM_PROMPT } from '../agents/webmcp-agent.js';
import { callOpenRouterStream, getOpenRouterConfig, isOpenRouterConfigured } from './openrouter-client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const RESULTS_DIR = resolve(__dirname, '../../results');

async function streamReplayText(text, delay = 15) {
  for (let i = 0; i < text.length; i++) {
    process.stdout.write('\x1b[33m' + text[i] + '\x1b[0m');
    await new Promise(r => setTimeout(r, delay));
  }
  process.stdout.write('\n');
}

async function runLiveSingleTask(taskNumber = 1) {
  const taskIdx = Math.max(0, Math.min(BENCHMARK_TASKS.length - 1, taskNumber - 1));
  const task = BENCHMARK_TASKS[taskIdx];
  const cfg = getOpenRouterConfig();
  const hasKey = isOpenRouterConfigured();

  console.log(`\n========================================================================`);
  console.log(`  INTERACTIVE TASK DEMO: Task ${taskIdx + 1} — ${task.name}`);
  console.log(`  Goal: "${task.instruction}"`);
  console.log(`  Mode: ${hasKey ? `LIVE OpenRouter (${cfg.model})` : 'OFFLINE REPLAY (no OPENROUTER_API_KEY in .env)'}`);
  console.log(`========================================================================\n`);

  if (!hasKey) {
    const run1Path = resolve(RESULTS_DIR, 'run_1.json');
    if (!existsSync(run1Path)) {
      console.error('No OPENROUTER_API_KEY and no results/run_1.json found.');
      process.exit(1);
    }
    const run1 = JSON.parse(readFileSync(run1Path, 'utf-8'));
    const mcpTask = run1.change_webmcp.tasks[taskIdx];
    const domTask = run1.baseline_dom.tasks[taskIdx];

    console.log(`\x1b[32m--- [1/2] CHANGE: WebMCP Agent (Recorded Replay) ---\x1b[0m`);
    for (const turn of mcpTask.log) {
      console.log(`Turn ${turn.step} (${turn.promptTokens} prompt tok, ${turn.durationMs} ms):`);
      await streamReplayText(turn.rawResponse || JSON.stringify(turn.toolCalls));
    }
    console.log(`Result: success=${mcpTask.success}, steps=${mcpTask.steps}, totalTokens=${mcpTask.totalTokens}\n`);

    console.log(`\x1b[31m--- [2/2] BASELINE: DOM Agent (Recorded Replay) ---\x1b[0m`);
    for (const turn of domTask.log) {
      console.log(`Turn ${turn.step} (DOM ${turn.domSizeChars} chars, ${turn.promptTokens} prompt tok, ${turn.durationMs} ms):`);
      await streamReplayText(turn.rawResponse || JSON.stringify(turn.action));
    }
    console.log(`Result: success=${domTask.success}, steps=${domTask.steps}, totalTokens=${domTask.totalTokens}\n`);
    return;
  }

  // 1. Live WebMCP Agent
  console.log(`\x1b[32m--- [1/2] CHANGE: WebMCP Agent (document.modelContext) ---\x1b[0m`);
  const mcpStore = new StoreState();
  const mockWindow = { document: {} };
  installWebMCP(mockWindow);
  registerStoreWebMCPTools(mockWindow.document, mcpStore);

  const tools = await mockWindow.document.modelContext.getTools();
  const toolsSchemaJson = JSON.stringify(tools, null, 2);
  let mcpSteps = 0;
  let mcpPromptTok = 0;
  let mcpOutTok = 0;
  const mcpHistory = [];
  const mcpStart = performance.now();

  for (let turn = 1; turn <= 6; turn++) {
    mcpSteps++;
    process.stdout.write(`\x1b[36m[WebMCP Turn ${turn}] Streaming ${cfg.model}...\x1b[0m\n`);
    const res = await callOpenRouterStream({
      systemPrompt: WEBMCP_AGENT_SYSTEM_PROMPT,
      userPrompt: `Available WebMCP Tools (from document.modelContext.getTools()):\n${toolsSchemaJson}\n\nUser Goal: "${task.instruction}"\n\nPrevious Tool Results:\n${mcpHistory.length ? JSON.stringify(mcpHistory, null, 2) : 'None yet.'}\n\nOutput ONLY valid JSON for the tool call(s) to execute:`,
      model: cfg.model,
      onToken: (tok) => process.stdout.write('\x1b[33m' + tok + '\x1b[0m')
    });
    process.stdout.write('\n');
    mcpPromptTok += res.tokens.input;
    mcpOutTok += res.tokens.output;

    const match = res.text.trim().match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (!Array.isArray(parsed) && parsed.done) break;
      const calls = Array.isArray(parsed) ? parsed : [parsed];
      const execResults = [];
      for (const c of calls) {
        const out = await mockWindow.document.modelContext.executeTool(c.tool || c.name, c.args || {});
        execResults.push({ tool: c.tool || c.name, result: out });
      }
      mcpHistory.push({ step: turn, toolCalls: execResults });
      console.log(`\x1b[90m  Executed ${calls.length} tool(s) | ${res.tokens.input} prompt tok | ${res.durationMs} ms\x1b[0m`);
    }
    if (task.validator(mcpStore)) break;
  }
  const mcpDur = Math.round(performance.now() - mcpStart);
  console.log(`\x1b[32m=> WebMCP Done: success=${task.validator(mcpStore)}, steps=${mcpSteps}, tokens=${mcpPromptTok + mcpOutTok}, duration=${mcpDur}ms\x1b[0m\n`);

  // 2. Live DOM Agent
  console.log(`\x1b[31m--- [2/2] BASELINE: DOM Actuation Agent ---\x1b[0m`);
  const domStore = new StoreState();
  const domView = new DOMPageView(domStore, { variant: 'standard' });
  let domSteps = 0;
  let domPromptTok = 0;
  let domOutTok = 0;
  const domHistory = [];
  const domStart = performance.now();

  for (let turn = 1; turn <= 12; turn++) {
    domSteps++;
    const html = domView.renderHTML();
    process.stdout.write(`\x1b[36m[DOM Turn ${turn}] Sending ${html.length} chars HTML to ${cfg.model}...\x1b[0m\n`);
    const res = await callOpenRouterStream({
      systemPrompt: DOM_AGENT_SYSTEM_PROMPT,
      userPrompt: `Current Page HTML:\n${html}\n\nUser Goal: "${task.instruction}"\n\nPrevious Actions & Results:\n${domHistory.length ? JSON.stringify(domHistory, null, 2) : 'None yet.'}\n\nOutput ONLY the JSON object for the single next action:`,
      model: cfg.model,
      onToken: (tok) => process.stdout.write('\x1b[33m' + tok + '\x1b[0m')
    });
    process.stdout.write('\n');
    domPromptTok += res.tokens.input;
    domOutTok += res.tokens.output;

    const match = res.text.trim().match(/\{[\s\S]*?\}/);
    if (match) {
      const action = JSON.parse(match[0]);
      if (action.action === 'done') break;
      const execOut = domView.executeAction(action);
      domHistory.push({ step: turn, action, result: execOut });
      console.log(`\x1b[90m  Result: ${JSON.stringify(execOut)} | ${res.tokens.input} prompt tok | ${res.durationMs} ms\x1b[0m`);
    }
    if (task.validator(domStore)) break;
  }
  const domDur = Math.round(performance.now() - domStart);
  console.log(`\x1b[31m=> DOM Done: success=${task.validator(domStore)}, steps=${domSteps}, tokens=${domPromptTok + domOutTok}, duration=${domDur}ms\x1b[0m\n`);
}

const args = process.argv.slice(2);
const taskArg = args.find(a => a.startsWith('--task='))?.split('=')[1];
const taskNum = taskArg ? parseInt(taskArg, 10) : 1;
await runLiveSingleTask(taskNum);
