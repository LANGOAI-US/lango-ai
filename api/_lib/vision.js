// The learner's own cartoon (the "mirror"), picked from one photo they choose to send. A model that can see
// images chooses the cartoon's parts from fixed lists (skin tone, hair, hair colour, beard, glasses, age);
// nothing else comes back. The photo is sent once, is not stored or logged here, and the answer is only the
// parts, so the result is always a drawing and never a picture of the person.
// Models: VISION_MODELS (comma separated, "provider:model") when set, otherwise the defaults below, tried in
// order; a provider without a key is skipped. Providers retire models, so each provider is also asked which
// models it has now (its /models list, kept for 10 minutes): a named model it no longer has is skipped, and the
// image models it does have are tried after the named ones.
import { env, fetchWithTimeout } from './util.js';

const PROVIDERS = {
  nebius: { base: 'https://api.tokenfactory.nebius.com/v1', key: () => env('NEBIUS_API_KEY') },
  groq: { base: 'https://api.groq.com/openai/v1', key: () => env('GROQ_API_KEY') },
};
// Names of models that can see images (vision-language models), as providers name them.
const SEES = /(vl\b|-vl|vision|llama-4|scout|maverick|gemma-?3|gemma-?4|pixtral|llava|omni|kimi-vl|glm-4\.\dv|minicpm-v|internvl|qvq)/i;
const NOT = /(whisper|tts|speech|audio|guard|embed|rerank|orpheus|playai)/i;
const DEFAULT_MODELS = ['groq:meta-llama/llama-4-scout-17b-16e-instruct', 'nebius:Qwen/Qwen2.5-VL-72B-Instruct', 'groq:meta-llama/llama-4-maverick-17b-128e-instruct'];

function named() {
  const list = (env('VISION_MODELS') || '').split(',').map((x) => x.trim()).filter(Boolean);
  return (list.length ? list : DEFAULT_MODELS).flatMap((entry) => {
    const at = entry.indexOf(':');
    const name = entry.slice(0, at);
    const model = entry.slice(at + 1);
    return PROVIDERS[name] && model && PROVIDERS[name].key() ? [{ name, model }] : [];
  });
}

// What each provider has now: a Set of model ids, or null when the list could not be read (then the named
// models are tried as they are).
const listed = new Map();
const asking = new Map();
function available(name) {
  const hit = listed.get(name);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return Promise.resolve(hit.ids);
  // Requests at the same time share one question to the provider.
  if (!asking.has(name)) asking.set(name, readList(name).finally(() => asking.delete(name)));
  return asking.get(name);
}
async function readList(name) {
  const p = PROVIDERS[name];
  let ids = null;
  try {
    const r = await fetchWithTimeout(`${p.base}/models`, { headers: { Authorization: `Bearer ${p.key()}` } }, 3000);
    if (r.ok) {
      const data = await r.json();
      const list = (Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []).map((m) => String(m?.id || '')).filter(Boolean);
      if (list.length) ids = new Set(list);
    }
  } catch {}
  listed.set(name, { at: Date.now(), ids });
  return ids;
}

/** Every model each provider lists (ids only), for choosing VISION_MODELS. */
export async function listedModels() {
  const names = Object.keys(PROVIDERS).filter((n) => PROVIDERS[n].key());
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, [...((await available(n)) || [])]])));
}

/** The models to try, in order: the named ones the provider still has, then the image models it lists. */
export async function visionModels() {
  const names = Object.keys(PROVIDERS).filter((n) => PROVIDERS[n].key());
  const lists = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await available(n)])));
  const out = [];
  const seen = new Set();
  const add = (name, model) => {
    const id = `${name}:${model}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ name, model, url: `${PROVIDERS[name].base}/chat/completions`, key: PROVIDERS[name].key() });
  };
  for (const c of named()) if (!lists[c.name] || lists[c.name].has(c.model)) add(c.name, c.model);
  for (const n of names) for (const id of lists[n] || []) if (SEES.test(id) && !NOT.test(id)) add(n, id);
  return out;
}

// How each model did the last time it was tried here: names and status codes only, for checking setup.
export const lastTried = new Map();
const note = (c, how) => lastTried.set(`${c.name}:${c.model}`, `${how} ${new Date().toISOString().slice(0, 16)}`);

export const visionReady = () => Object.values(PROVIDERS).some((p) => p.key());

const PROMPT = `You draw simple cartoon avatars. Look at the photo of one person and choose the avatar parts that match them best.
Reply with JSON only, no other text:
{"face": true or false (false when there is no clear single human face in the photo),
 "skin": 1 to 5 (1 lightest, 5 darkest),
 "hair": "short" | "long" | "curly" | "bald" | "bun" | "scarf" ("scarf" when the head is covered by a headscarf),
 "hairColor": "black" | "brown" | "blond" | "red" | "grey" | "white",
 "beard": "none" | "short" | "full",
 "glasses": true | false,
 "age": "young" | "adult" | "older"}
Describe only what you can see. Do not guess anything about the person beyond these parts, and never describe or name them.`;

function parse(text) {
  // Some image models think out loud first (<think>...</think>): only what comes after is the answer.
  const t = String(text || '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/```(?:json)?/g, '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}

/**
 * The cartoon parts for a photo (a data: URL of a small JPEG or PNG). Returns { parts, face, model }.
 * Throws when no model could answer, so the app can offer to choose the parts by hand.
 */
export async function partsFromPhoto(image, { budgetMs = 40000 } = {}) {
  // The model lists count against the same budget, so the app (45 s) always gets an answer in time.
  const started = Date.now();
  const list = (await visionModels()).slice(0, 6);
  if (!list.length) throw Object.assign(new Error('no vision model'), { code: 'no_vision' });
  // What was tried and how it ended (model names and status codes only), for the request log.
  const tried = [];
  let lastErr;
  for (const c of list) {
    const left = budgetMs - (Date.now() - started);
    if (left < 4000) break;
    try {
      const r = await fetchWithTimeout(c.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: c.model,
          temperature: 0.1,
          // Room for a model that reasons before it answers; the answer itself is a few lines of JSON.
          max_tokens: 1500,
          messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
        }),
      }, Math.min(25000, left));
      if (!r.ok) {
        // Only the status: the error text can repeat the request.
        lastErr = new Error(`vision ${c.name} ${r.status}`);
        tried.push(`${c.name}:${c.model} ${r.status}`);
        note(c, String(r.status));
        continue;
      }
      const data = await r.json();
      const msg = data?.choices?.[0]?.message;
      // The answer, or, from a model that put everything in its reasoning, the JSON at the end of it.
      const json = parse(msg?.content) || parse(msg?.reasoning_content) || parse(msg?.reasoning);
      if (!json) { lastErr = new Error(`vision ${c.name}: no json`); tried.push(`${c.name}:${c.model} no json`); note(c, `no json (${String(data?.choices?.[0]?.finish_reason || '')})`); continue; }
      note(c, 'ok');
      return { parts: json, face: json.face !== false, model: `${c.name}:${c.model}` };
    } catch (e) {
      lastErr = e;
      tried.push(`${c.name}:${c.model} ${e?.name === 'AbortError' ? 'timeout' : 'error'}`);
      note(c, e?.name === 'AbortError' ? 'timeout' : 'error');
    }
  }
  throw Object.assign(lastErr || new Error('vision failed'), { tried });
}
