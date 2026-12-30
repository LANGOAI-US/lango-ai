import { cors, send, env } from './_lib/util.js';
import { llmProvider } from './_lib/llm.js';
import { voiceReady } from './_lib/voiceprint.js';
import { lastTried, listedModels, visionModels, visionReady } from './_lib/vision.js';

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  const p = llmProvider();
  send(res, 200, {
    ok: true,
    transcription: Boolean(env('GROQ_API_KEY')),
    analysis: p ? { provider: p.name, model: p.model } : null,
    textCoach: Boolean(env('LINQ_API_TOKEN')),
    voiceId: voiceReady(),
    mirrorPhoto: visionReady(),
    // Only when asked (?vision=1, never by the app): the image models the providers have now, for checking setup.
    ...(String(req.query?.vision || '') === '1' ? { visionModels: (await visionModels()).map((m) => `${m.name}:${m.model}`), visionLast: Object.fromEntries(lastTried) } : null),
    // ?vision=all: every model id the providers list (public names), to choose VISION_MODELS from.
    ...(String(req.query?.vision || '') === 'all' ? { listed: await listedModels() } : null),
  });
}
