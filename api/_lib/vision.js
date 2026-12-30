// The learner's own cartoon (the "mirror"), picked from one photo they choose to send. A model that can see
// images chooses the cartoon's parts from fixed lists (skin tone, hair, hair colour, beard, glasses, age);
// nothing else comes back. The photo is sent once, is not stored or logged here, and the answer is only the
// parts, so the result is always a drawing and never a picture of the person.
// Models: VISION_MODELS (comma separated, "provider:model") when set, otherwise the defaults below, tried in
// order; a provider without a key is skipped.
import { env, fetchWithTimeout } from './util.js';

const PROVIDERS = {
  nebius: { url: 'https://api.tokenfactory.nebius.com/v1/chat/completions', key: () => env('NEBIUS_API_KEY') },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: () => env('GROQ_API_KEY') },
};
const DEFAULT_MODELS = ['groq:meta-llama/llama-4-scout-17b-16e-instruct', 'nebius:Qwen/Qwen2.5-VL-72B-Instruct', 'groq:meta-llama/llama-4-maverick-17b-128e-instruct'];

function models() {
  const list = (env('VISION_MODELS') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return (list.length ? list : DEFAULT_MODELS).flatMap((entry) => {
    const at = entry.indexOf(':');
    const p = PROVIDERS[entry.slice(0, at)];
    const model = entry.slice(at + 1);
    return p && model && p.key() ? [{ name: entry.slice(0, at), url: p.url, key: p.key(), model }] : [];
  });
}

export const visionReady = () => models().length > 0;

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
  const t = String(text || '').replace(/```(?:json)?/g, '');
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
  const list = models();
  if (!list.length) throw Object.assign(new Error('no vision model'), { code: 'no_vision' });
  const started = Date.now();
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
          max_tokens: 200,
          messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
        }),
      }, Math.min(25000, left));
      if (!r.ok) {
        // Only the status: the error text can repeat the request.
        lastErr = new Error(`vision ${c.name} ${r.status}`);
        continue;
      }
      const data = await r.json();
      const json = parse(data?.choices?.[0]?.message?.content);
      if (!json) { lastErr = new Error(`vision ${c.name}: no json`); continue; }
      return { parts: json, face: json.face !== false, model: `${c.name}:${c.model}` };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('vision failed');
}
