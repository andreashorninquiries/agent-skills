import { AppError } from '../lib/core.js';

const TOKENS_PER_MTOK = 1_000_000n;
const MESSAGE_OVERHEAD = 8;
const ROLES = new Set(['system', 'developer', 'user', 'assistant', 'tool', 'function']);

const bytes = (text) => Buffer.byteLength(text, 'utf8');
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const badMessages = (message) => new AppError(400, 'invalid_messages', message);

// Media is rejected: its token cost cannot be bounded from the request bytes.
function contentBytes(content) {
  if (content === undefined || content === null) return 0;
  if (typeof content === 'string') return bytes(content);
  if (!Array.isArray(content)) throw badMessages('content must be a string or an array of text parts');
  return content.reduce((sum, part) => {
    if (part?.type !== 'text' || typeof part.text !== 'string') throw badMessages('only text content parts are supported');
    return sum + bytes(part.text);
  }, 0);
}

// Price per side, rounded up. BigInt because tokens * price can exceed 2^53.
function sideCost(tokens, price) {
  if (!isCount(tokens) || !isCount(price)) throw new AppError(400, 'invalid_metering', 'Token counts and prices must be non-negative integers');
  const uusd = Number((BigInt(tokens) * BigInt(price) + TOKENS_PER_MTOK - 1n) / TOKENS_PER_MTOK);
  if (!Number.isSafeInteger(uusd)) throw new AppError(400, 'invalid_metering', 'Cost is out of range');
  return uusd;
}

function total(inputPrice, outputPrice, prompt, completion) {
  const uusd = sideCost(prompt, inputPrice) + sideCost(completion, outputPrice);
  if (!Number.isSafeInteger(uusd)) throw new AppError(400, 'invalid_metering', 'Cost is out of range');
  return uusd;
}

export function createMetering() {
  // Upper bound: a token covers at least one byte. Fields such as tool_calls count as JSON.
  function estimatePromptTokens(messages) {
    if (!Array.isArray(messages) || messages.length === 0) throw badMessages('messages must be a non-empty array');
    return messages.reduce((sum, message) => {
      if (!message || typeof message !== 'object' || !ROLES.has(message.role)) throw badMessages('each message needs a valid role');
      const { role, content, ...extra } = message;
      const extraBytes = Object.keys(extra).length ? bytes(JSON.stringify(extra)) : 0;
      return sum + contentBytes(content) + extraBytes + MESSAGE_OVERHEAD;
    }, 0);
  }

  const refCost = (model, prompt, completion) => (
    total(model.ref_input_uusd_per_mtok, model.ref_output_uusd_per_mtok, prompt, completion));

  // Accepts an offer row, or a model row (which only has reference prices).
  const cost = (prices, prompt, completion) => (prices.input_uusd_per_mtok === undefined
    ? refCost(prices, prompt, completion)
    : total(prices.input_uusd_per_mtok, prices.output_uusd_per_mtok, prompt, completion));

  // Sellers control upstream usage, so each count is capped. Completion tokens never exceed the
  // delivered text's byte size, because a token covers at least one byte. Missing or malformed counts
  // are estimated at 4 bytes per token.
  function normalizeUsage(usage, { promptEstimate, completionText = '', maxTokens }) {
    const textBytes = bytes(completionText);
    const completionCap = Math.min(maxTokens ?? textBytes, textBytes);
    if (!isCount(promptEstimate) || !isCount(completionCap)) {
      throw new AppError(400, 'invalid_metering', 'promptEstimate and maxTokens must be non-negative integers');
    }
    const hasPrompt = isCount(usage?.prompt_tokens);
    const hasCompletion = isCount(usage?.completion_tokens);
    return {
      prompt_tokens: Math.min(hasPrompt ? usage.prompt_tokens : Math.ceil(promptEstimate / 4), promptEstimate),
      completion_tokens: Math.min(hasCompletion ? usage.completion_tokens : Math.ceil(textBytes / 4), completionCap),
      estimated: !hasPrompt || !hasCompletion,
    };
  }

  return { estimatePromptTokens, cost, refCost, normalizeUsage };
}
