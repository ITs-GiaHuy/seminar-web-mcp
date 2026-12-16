/**
 * OpenRouter API Client (Zero-Dependency)
 * Replaces the legacy opencode CLI wrapper with direct HTTP calls to OpenRouter's
 * OpenAI-compatible Chat Completions API.
 *
 * Benefits for controlled benchmarking:
 *   - Identical model, temperature (0), and API endpoint for both Baseline and Change.
 *   - Exact token counts (`prompt_tokens`, `completion_tokens`, `total_tokens`) and USD cost
 *     directly from API usage metadata (no heuristic guesswork).
 *   - Full raw LLM responses recorded for zero-cost offline replay verification.
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { estimateTokens } from './metrics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '../..');

let envLoaded = false;

/**
 * Loads key=value pairs from .env at repo root into process.env (without overwriting existing vars).
 */
export function loadEnvFile() {
  if (envLoaded) return;
  envLoaded = true;

  const envPath = resolve(ROOT_DIR, '.env');
  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function getOpenRouterConfig() {
  loadEnvFile();
  return {
    apiKey: process.env.OPENROUTER_API_KEY || '',
    baseUrl: (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    model: process.env.OPENROUTER_MODEL || 'upstage/solar-mini-4-5'
  };
}

export function isOpenRouterConfigured() {
  const { apiKey } = getOpenRouterConfig();
  return Boolean(apiKey && apiKey !== 'your_openrouter_api_key_here');
}

/**
 * Calls OpenRouter Chat Completions API with deterministic temperature=0 and retry on transient errors.
 * @param {Object} params
 * @param {string} params.systemPrompt
 * @param {string} params.userPrompt
 * @param {string} [params.model]
 * @param {number} [params.temperature=0]
 * @param {number} [params.maxTokens=512]
 * @returns {Promise<{text: string, tokens: {input: number, output: number, total: number}, tokenSource: string, costUsd: number, model: string, finishReason: string, durationMs: number}>}
 */
export async function callOpenRouter({
  systemPrompt,
  userPrompt,
  model,
  temperature = 0,
  maxTokens = 512,
  retries = 2
}) {
  const cfg = getOpenRouterConfig();
  if (!cfg.apiKey) {
    throw new Error(
      'OPENROUTER_API_KEY is not set. Copy .env.example to .env and add your OpenRouter API key, or run offline replay mode with `npm run measure`.'
    );
  }

  const targetModel = model || cfg.model;
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const payload = {
    model: targetModel,
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const startTime = performance.now();
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://github.com/ITs-GiaHuy/seminar-web-mcp',
          'X-Title': 'WebMCP vs DOM Seminar Benchmark'
        },
        body: JSON.stringify(payload)
      });

      const durationMs = Math.round(performance.now() - startTime);

      if (!response.ok) {
        const errBody = await response.text();
        const isRetryable = response.status === 429 || response.status >= 500;
        if (isRetryable && attempt < retries) {
          await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        throw new Error(`OpenRouter HTTP ${response.status}: ${errBody.slice(0, 300)}`);
      }

      const data = await response.json();
      const choice = data.choices?.[0];
      const text = choice?.message?.content ?? '';
      const finishReason = choice?.finish_reason ?? 'unknown';
      const usage = data.usage;

      const hasApiUsage = Boolean(usage && typeof usage.prompt_tokens === 'number');
      const inputTokens = hasApiUsage ? usage.prompt_tokens : estimateTokens(systemPrompt + '\n' + userPrompt);
      const outputTokens = hasApiUsage ? (usage.completion_tokens ?? 0) : estimateTokens(text);
      const totalTokens = hasApiUsage ? (usage.total_tokens ?? inputTokens + outputTokens) : inputTokens + outputTokens;
      const costUsd = typeof usage?.cost === 'number' ? Number(usage.cost.toFixed(8)) : 0;

      return {
        text,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          total: totalTokens
        },
        tokenSource: hasApiUsage ? 'api_usage' : 'estimated',
        costUsd,
        model: data.model || targetModel,
        finishReason,
        durationMs
      };
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
    }
  }

  throw lastError;
}

/**
 * Streams tokens from OpenRouter Chat Completions API (SSE) for interactive live demo.
 */
export async function callOpenRouterStream({
  systemPrompt,
  userPrompt,
  model,
  temperature = 0,
  maxTokens = 512,
  onToken
}) {
  const cfg = getOpenRouterConfig();
  if (!cfg.apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set.');
  }

  const targetModel = model || cfg.model;
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const startTime = performance.now();

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/ITs-GiaHuy/seminar-web-mcp',
      'X-Title': 'WebMCP vs DOM Seminar Benchmark'
    },
    body: JSON.stringify({
      model: targetModel,
      temperature,
      max_tokens: maxTokens,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`OpenRouter Stream HTTP ${response.status}: ${errBody.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let usage = null;
  let resolvedModel = targetModel;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const chunk = JSON.parse(dataStr);
        if (chunk.model) resolvedModel = chunk.model;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          if (onToken) onToken(delta);
        }
        if (chunk.usage) {
          usage = chunk.usage;
        }
      } catch {
        // Ignore partial/keepalive SSE comments
      }
    }
  }

  const durationMs = Math.round(performance.now() - startTime);
  const hasApiUsage = Boolean(usage && typeof usage.prompt_tokens === 'number');
  const inputTokens = hasApiUsage ? usage.prompt_tokens : estimateTokens(systemPrompt + '\n' + userPrompt);
  const outputTokens = hasApiUsage ? (usage.completion_tokens ?? 0) : estimateTokens(fullText);
  const totalTokens = hasApiUsage ? (usage.total_tokens ?? inputTokens + outputTokens) : inputTokens + outputTokens;
  const costUsd = typeof usage?.cost === 'number' ? Number(usage.cost.toFixed(8)) : 0;

  return {
    text: fullText,
    tokens: { input: inputTokens, output: outputTokens, total: totalTokens },
    tokenSource: hasApiUsage ? 'api_usage' : 'estimated',
    costUsd,
    model: resolvedModel,
    durationMs
  };
}
