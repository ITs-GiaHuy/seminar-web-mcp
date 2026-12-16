/**
 * Change Agent: WebMCP In-Browser Tool-Calling Agent
 * Discovers structured tool schemas registered on `document.modelContext`
 * and invokes them directly via OpenRouter LLM tool decisions.
 *
 * Runs a genuine multi-turn loop (up to maxSteps) with ZERO hardcoded steps or fallbacks:
 * if the LLM solves a task in 1 batched turn, steps = 1; if it needs more turns, steps reflects reality.
 */

import { callOpenRouter } from '../runner/openrouter-client.js';

export const WEBMCP_AGENT_SYSTEM_PROMPT = `You are an in-browser AI agent interacting with a webpage via WebMCP (document.modelContext).
You are given the JSON schemas of all tools registered by the page.

Rules:
1. Select the tool(s) needed to complete the user's goal using exact tool names and parameter schemas.
2. You may output either a single tool call object OR a JSON array of tool calls to execute sequentially in one turn.
3. Output ONLY valid JSON with no markdown fences and no explanation:
   - Single call: {"tool": "toolName", "args": {...}}
   - Multiple calls: [{"tool": "tool1", "args": {...}}, {"tool": "tool2", "args": {...}}]
   - Already complete: {"done": true}`;

export class WebMCPAgent {
  constructor(document, store, options = {}) {
    this.document = document;
    this.store = store;
    this.model = options.model;
    this.maxSteps = options.maxSteps || 6;
  }

  /**
   * Executes a high-level task using WebMCP tool discovery and live OpenRouter LLM calls.
   * @param {Object} task
   */
  async runTask(task) {
    const startTime = performance.now();
    const actionLog = [];
    let promptTokens = 0;
    let outputTokens = 0;
    let totalCostUsd = 0;
    let steps = 0;
    let resolvedModel = this.model || '';

    const availableTools = await this.document.modelContext.getTools();
    const toolsSchemaJson = JSON.stringify(availableTools, null, 2);

    for (let turn = 1; turn <= this.maxSteps; turn++) {
      steps++;

      const historySummary = actionLog.map(entry => ({
        step: entry.step,
        toolCalls: entry.toolCalls
      }));

      const userPrompt = `Available WebMCP Tools (from document.modelContext.getTools()):
${toolsSchemaJson}

User Goal: "${task.instruction}"

Previous Tool Results:
${historySummary.length > 0 ? JSON.stringify(historySummary, null, 2) : 'None yet.'}

Output ONLY valid JSON for the tool call(s) to execute:`;

      const llmResult = await callOpenRouter({
        systemPrompt: WEBMCP_AGENT_SYSTEM_PROMPT,
        userPrompt,
        model: this.model,
        temperature: 0,
        maxTokens: 384
      });

      resolvedModel = llmResult.model;
      promptTokens += llmResult.tokens.input;
      outputTokens += llmResult.tokens.output;
      totalCostUsd += llmResult.costUsd;

      let parsed = null;
      let parseError = null;
      try {
        const cleaned = llmResult.text.trim();
        const jsonMatch = cleaned.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
        if (!jsonMatch) {
          throw new Error('No JSON object or array found in LLM response');
        }
        parsed = JSON.parse(jsonMatch[0]);
      } catch (err) {
        parseError = err.message;
      }

      if (parseError || !parsed) {
        actionLog.push({
          step: steps,
          toolsSchemaChars: toolsSchemaJson.length,
          promptTokens: llmResult.tokens.input,
          outputTokens: llmResult.tokens.output,
          totalTokens: llmResult.tokens.total,
          tokenSource: llmResult.tokenSource,
          costUsd: llmResult.costUsd,
          durationMs: llmResult.durationMs,
          rawResponse: llmResult.text,
          toolCalls: [{ error: `Invalid JSON: ${parseError}` }]
        });
        continue;
      }

      if (!Array.isArray(parsed) && parsed.done) {
        actionLog.push({
          step: steps,
          toolsSchemaChars: toolsSchemaJson.length,
          promptTokens: llmResult.tokens.input,
          outputTokens: llmResult.tokens.output,
          totalTokens: llmResult.tokens.total,
          tokenSource: llmResult.tokenSource,
          costUsd: llmResult.costUsd,
          durationMs: llmResult.durationMs,
          rawResponse: llmResult.text,
          toolCalls: [{ done: true }]
        });
        break;
      }

      const calls = Array.isArray(parsed) ? parsed : [parsed];
      const executedCalls = [];

      for (const call of calls) {
        const toolName = call.tool || call.name;
        const toolArgs = call.args || call.arguments || {};
        try {
          const execResult = await this.document.modelContext.executeTool(toolName, toolArgs);
          executedCalls.push({ tool: toolName, args: toolArgs, result: execResult });
        } catch (err) {
          executedCalls.push({ tool: toolName, args: toolArgs, error: err.message });
        }
      }

      actionLog.push({
        step: steps,
        toolsSchemaChars: toolsSchemaJson.length,
        promptTokens: llmResult.tokens.input,
        outputTokens: llmResult.tokens.output,
        totalTokens: llmResult.tokens.total,
        tokenSource: llmResult.tokenSource,
        costUsd: llmResult.costUsd,
        durationMs: llmResult.durationMs,
        rawResponse: llmResult.text,
        toolCalls: executedCalls
      });

      if (task.validator(this.store)) {
        break;
      }
    }

    const success = Boolean(task.validator(this.store));
    const durationMs = Math.round(performance.now() - startTime);

    return {
      taskId: task.id,
      taskName: task.name,
      agentType: 'WebMCP (Change)',
      model: resolvedModel,
      success,
      steps,
      promptTokens,
      outputTokens,
      totalTokens: promptTokens + outputTokens,
      costUsd: Number(totalCostUsd.toFixed(8)),
      durationMs,
      log: actionLog
    };
  }
}
