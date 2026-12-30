// The short notice the learner sends to the people in a meeting, so they know Lango is listening. It is in
// the language being learned, because that is the language of the meeting. It says only what is true: Lango
// listens through the learner's microphone, what it hears goes to an AI service to be written down, and the
// sound is deleted from the learner's device after that. It claims nothing about what a server keeps.
import type { Target } from './target';

const NOTICE: Record<Target, string> = {
  en: 'I am using Lango AI, a language coach. It listens through my microphone during this meeting and sends what it hears to an AI service to be written down, so it can give me feedback on how I speak. The sound is deleted from my device once it is written down.',
  ar: 'أستخدم Lango AI، وهو مدرّب لغة. يستمع عبر ميكروفوني خلال هذا الاجتماع ويرسل ما يسمعه إلى خدمة ذكاء اصطناعي لتحويله إلى نص، ليعطيني ملاحظات على طريقة كلامي. يُحذف الصوت من جهازي بعد تحويله إلى نص.',
  fr: "J'utilise Lango AI, un coach de langue. Il écoute par mon micro pendant cette réunion et envoie ce qu'il entend à un service d'IA pour le transcrire, afin de me donner un retour sur ma façon de parler. Le son est supprimé de mon appareil une fois transcrit.",
  es: 'Estoy usando Lango AI, un coach de idiomas. Escucha por mi micrófono durante esta reunión y envía lo que oye a un servicio de IA para transcribirlo, y así darme comentarios sobre cómo hablo. El sonido se borra de mi dispositivo una vez transcrito.',
  de: 'Ich nutze Lango AI, einen Sprachcoach. Er hört über mein Mikrofon in diesem Meeting zu und sendet das Gehörte an einen KI-Dienst, der es aufschreibt, um mir Rückmeldung zu meinem Sprechen zu geben. Der Ton wird von meinem Gerät gelöscht, sobald er aufgeschrieben ist.',
};

export const liveNotice = (target: Target) => NOTICE[target] ?? NOTICE.en;

/** Puts the notice on the clipboard of the given window (the page, or the small window over the meeting). Only from a tap. */
export async function copyNotice(target: Target, w?: Window): Promise<boolean> {
  try {
    const nav = (w ?? (typeof window !== 'undefined' ? window : undefined))?.navigator;
    if (!nav?.clipboard) return false;
    await nav.clipboard.writeText(liveNotice(target));
    return true;
  } catch {
    return false;
  }
}
