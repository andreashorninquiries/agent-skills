import { AppError, tx } from '../lib/core.js';

// Illustrative reference prices for the prototype, not live quotes from any provider.
// [id, name, context_tokens, max_output_tokens, input $/Mtok in uusd, output $/Mtok in uusd]
const DEFAULTS = [
  ['llama-3.3-70b', 'Llama 3.3 70B', 131_072, 8_192, 700_000, 2_800_000],
  ['llama-3.2-3b', 'Llama 3.2 3B', 131_072, 4_096, 150_000, 600_000],
  ['qwen3-235b', 'Qwen3 235B', 131_072, 16_384, 900_000, 4_500_000],
  ['qwen3-coder-480b', 'Qwen3 Coder 480B', 262_144, 32_768, 750_000, 3_000_000],
  ['deepseek-v3', 'DeepSeek V3', 131_072, 16_384, 400_000, 1_200_000],
  ['deepseek-r1', 'DeepSeek R1', 131_072, 32_768, 800_000, 2_400_000],
  ['mistral-small-24b', 'Mistral Small 24B', 131_072, 8_192, 500_000, 2_000_000],
  ['gemma-3-27b', 'Gemma 3 27B', 131_072, 8_192, 120_000, 400_000],
].map(([id, name, context_tokens, max_output_tokens, ref_input_uusd_per_mtok, ref_output_uusd_per_mtok]) => (
  { id, name, context_tokens, max_output_tokens, ref_input_uusd_per_mtok, ref_output_uusd_per_mtok }));

const invalid = (message) => new AppError(400, 'invalid_model', message);

function requireInt(model, field, min) {
  if (!Number.isSafeInteger(model[field]) || model[field] < min) {
    throw invalid(`${field} must be an integer of at least ${min}`);
  }
}

function validate(input) {
  if (!input || typeof input !== 'object') throw invalid('model must be an object');
  const model = { modality: 'text', ...input };
  if (typeof model.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model.id)) throw invalid('id is invalid');
  if (typeof model.name !== 'string' || !model.name.trim() || model.name.length > 200) throw invalid('name is invalid');
  if (typeof model.modality !== 'string' || !/^[a-z_]{1,32}$/.test(model.modality)) throw invalid('modality is invalid');
  requireInt(model, 'context_tokens', 1);
  requireInt(model, 'max_output_tokens', 1);
  requireInt(model, 'ref_input_uusd_per_mtok', 0);
  requireInt(model, 'ref_output_uusd_per_mtok', 0);
  if (model.max_output_tokens > model.context_tokens) throw invalid('max_output_tokens cannot exceed context_tokens');
  return model;
}

export function createCatalog({ db }) {
  const find = (id) => (typeof id === 'string' ? db.prepare('SELECT * FROM models WHERE id = ?').get(id) : undefined);

  function get(id) {
    const row = find(id);
    if (!row) throw new AppError(404, 'model_not_found', 'Model not found');
    return { ...row };
  }

  const list = () => db.prepare('SELECT * FROM models ORDER BY id').all().map((row) => ({ ...row }));

  function upsert(input) {
    const m = validate(input);
    db.prepare(`INSERT INTO models (id, name, modality, context_tokens, max_output_tokens, ref_input_uusd_per_mtok, ref_output_uusd_per_mtok)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, modality = excluded.modality,
        context_tokens = excluded.context_tokens, max_output_tokens = excluded.max_output_tokens,
        ref_input_uusd_per_mtok = excluded.ref_input_uusd_per_mtok, ref_output_uusd_per_mtok = excluded.ref_output_uusd_per_mtok`)
      .run(m.id, m.name, m.modality, m.context_tokens, m.max_output_tokens, m.ref_input_uusd_per_mtok, m.ref_output_uusd_per_mtok);
    return get(m.id);
  }

  // Adds missing defaults only, so restarting never overwrites edited models.
  function seedDefaults() {
    tx(db, () => { for (const model of DEFAULTS) if (!find(model.id)) upsert(model); });
    return list();
  }

  return { list, get, upsert, seedDefaults };
}
