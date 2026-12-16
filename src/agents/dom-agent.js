/**
 * Baseline Agent: DOM-Reading and Actuation Agent
 * Interacts with the web page by reading the full serialized HTML DOM at every turn,
 * calling the LLM via OpenRouter to decide the next single UI action, and dispatching
 * synthetic clicks/types/selects against CSS selectors.
 *
 * No hardcoded fallback actions and no artificial failure injection:
 * every step, token count, latency, and success/failure outcome comes directly from live LLM decisions.
 */

import { callOpenRouter } from '../runner/openrouter-client.js';

export const DOM_AGENT_SYSTEM_PROMPT = `You are a web automation agent interacting with a webpage through its HTML DOM.
At each turn, inspect the current HTML and your previous action history, then choose the NEXT SINGLE UI action needed to accomplish the user's goal.

Rules:
1. Perform ONLY ONE action per turn.
2. Output ONLY a single valid JSON object with no markdown fences and no explanation.
3. Valid action formats:
   - {"action": "type", "selector": "#element-id", "value": "text to type"}
   - {"action": "select", "selector": "#select-id", "value": "option-value"}
   - {"action": "click", "selector": "#button-id"}
   - {"action": "done"} (only when the user's entire goal is already completed on the page)
4. Always use exact CSS ID selectors present in the current HTML (e.g. "#search-input").
5. If a modal overlay is blocking clicks, dismiss it first by clicking its close button.`;

export class DOMAgent {
  constructor(domView, store, options = {}) {
    this.domView = domView;
    this.store = store;
    this.model = options.model;
    this.maxSteps = options.maxSteps || 12;
  }

  /**
   * Executes a high-level web task against the DOM view using live OpenRouter LLM calls.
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

    for (let turn = 1; turn <= this.maxSteps; turn++) {
      steps++;
      const currentDom = this.domView.renderHTML();

      const historySummary = actionLog.map(entry => ({
        step: entry.step,
        action: entry.action,
        result: entry.result
      }));

      const userPrompt = `Current Page HTML:
${currentDom}

User Goal: "${task.instruction}"

Previous Actions & Results:
${historySummary.length > 0 ? JSON.stringify(historySummary, null, 2) : 'None yet.'}

Output ONLY the JSON object for the single next action:`;

      const llmResult = await callOpenRouter({
        systemPrompt: DOM_AGENT_SYSTEM_PROMPT,
        userPrompt,
        model: this.model,
        temperature: 0,
        maxTokens: 256
      });

      resolvedModel = llmResult.model;
      promptTokens += llmResult.tokens.input;
      outputTokens += llmResult.tokens.output;
      totalCostUsd += llmResult.costUsd;

      let chosenAction = null;
      let parseError = null;
      try {
        const cleaned = llmResult.text.trim();
        const match = cleaned.match(/\{[\s\S]*?\}/);
        if (!match) {
          throw new Error('No JSON object found in LLM response');
        }
        chosenAction = JSON.parse(match[0]);
      } catch (err) {
        parseError = err.message;
      }

      if (parseError || !chosenAction || !chosenAction.action) {
        actionLog.push({
          step: steps,
          domSizeChars: currentDom.length,
          promptTokens: llmResult.tokens.input,
          outputTokens: llmResult.tokens.output,
          totalTokens: llmResult.tokens.total,
          tokenSource: llmResult.tokenSource,
          costUsd: llmResult.costUsd,
          durationMs: llmResult.durationMs,
          rawResponse: llmResult.text,
          action: null,
          result: { success: false, error: `Invalid action JSON: ${parseError || 'missing action field'}` }
        });
        continue;
      }

      if (chosenAction.action === 'done') {
        actionLog.push({
          step: steps,
          domSizeChars: currentDom.length,
          promptTokens: llmResult.tokens.input,
          outputTokens: llmResult.tokens.output,
          totalTokens: llmResult.tokens.total,
          tokenSource: llmResult.tokenSource,
          costUsd: llmResult.costUsd,
          durationMs: llmResult.durationMs,
          rawResponse: llmResult.text,
          action: chosenAction,
          result: { success: true, status: 'Agent declared task complete' }
        });
        break;
      }

      const execResult = this.domView.executeAction(chosenAction);
      actionLog.push({
        step: steps,
        domSizeChars: currentDom.length,
        promptTokens: llmResult.tokens.input,
        outputTokens: llmResult.tokens.output,
        totalTokens: llmResult.tokens.total,
        tokenSource: llmResult.tokenSource,
        costUsd: llmResult.costUsd,
        durationMs: llmResult.durationMs,
        rawResponse: llmResult.text,
        action: chosenAction,
        result: execResult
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
      agentType: 'DOM-Actuation (Baseline)',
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
