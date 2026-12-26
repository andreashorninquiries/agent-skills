import { AppError } from '../lib/core.js';
import * as mock from './mock.js';
import * as openai from './openai.js';

const providers = new Map([
  ['mock', mock],
  ['venice', openai],
  ['openai_compatible', openai],
]);

export function getProvider(name) {
  const provider = providers.get(name);
  if (!provider) throw new AppError(400, 'unknown_provider', 'Unknown provider');
  return provider;
}
