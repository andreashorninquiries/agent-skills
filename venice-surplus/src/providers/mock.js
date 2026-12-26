// Deterministic provider for demos and tests. No model runs; replies say so.
import { setImmediate as nextTick } from 'node:timers/promises';
import { ProviderError } from './errors.js';

const MAX_ECHO_CHARS = 500;

function plainText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join(' ');
}

function reply(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const lastUser = messages.findLast((m) => m?.role === 'user');
  const echo = plainText(lastUser?.content).slice(0, MAX_ECHO_CHARS).toWellFormed();
  const words = `[mock reply, no model was run] You said: ${echo}`.match(/\s*\S+/g);
  const limit = body.max_completion_tokens ?? body.max_tokens ?? Infinity;
  const pieces = words.slice(0, limit); // one word counts as one token
  const promptBytes = messages.reduce((sum, m) => sum + Buffer.byteLength(plainText(m?.content)), 0);
  const prompt_tokens = Math.max(1, Math.ceil(promptBytes / 4));
  return {
    pieces,
    finish_reason: pieces.length < words.length ? 'length' : 'stop',
    usage: {
      prompt_tokens,
      completion_tokens: pieces.length,
      total_tokens: prompt_tokens + pieces.length,
    },
  };
}

function assertNotAborted(signal, text = '') {
  if (signal?.aborted) throw new ProviderError('Request cancelled', { status: 499, text });
}

export async function chat({ offer, body, signal, ctx, onChunk }) {
  assertNotAborted(signal);
  if (offer.upstream_model === 'mock-fail') {
    throw new ProviderError('Mock provider failure', { retryable: true });
  }
  const midfail = offer.upstream_model === 'mock-midfail';
  const { pieces, finish_reason, usage } = reply(body);
  const base = { id: 'chatcmpl-mock', created: Math.floor((ctx?.clock?.() ?? 0) / 1000), model: body.model };

  if (!onChunk) {
    if (midfail) throw new ProviderError('Mock provider failed mid-response', { retryable: true });
    const text = pieces.join('');
    const choice = { index: 0, message: { role: 'assistant', content: text }, finish_reason };
    return { response: { ...base, object: 'chat.completion', choices: [choice], usage }, usage, text };
  }

  const emit = (delta, finish = null) =>
    onChunk({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: finish }] });

  const sent = midfail ? pieces.slice(0, Math.ceil(pieces.length / 2)) : pieces;
  let text = '';
  for (const piece of sent) {
    await nextTick(); // let a buyer disconnect be noticed between chunks
    assertNotAborted(signal, text);
    await emit(text ? { content: piece } : { role: 'assistant', content: piece });
    text += piece;
  }
  if (midfail) throw new ProviderError('Mock provider failed mid-stream', { text });
  await emit({}, finish_reason);
  return { usage, text };
}
