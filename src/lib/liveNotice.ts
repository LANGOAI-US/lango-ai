// The short notice the learner sends to the people in a meeting, so they know Lango is listening. It is in
// the language being learned, because that is the language of the meeting. It says only what is true: Lango
// listens through the learner's microphone, and the sound is deleted once it is written down.
import type { Target } from './target';

const NOTICE: Record<Target, string> = {
  en: 'I am using Lango AI, a language coach. It listens through my microphone during this meeting to give me feedback on how I speak. The sound is deleted once it is written down.',
  ar: 'أستخدم Lango AI، وهو مدرّب لغة. يستمع عبر ميكروفوني خلال هذا الاجتماع ليعطيني ملاحظات على طريقة كلامي. يُحذف الصوت بعد تحويله إلى نص.',
  fr: "J'utilise Lango AI, un coach de langue. Il écoute par mon micro pendant cette réunion pour me donner un retour sur ma façon de parler. Le son est supprimé une fois transcrit.",
  es: 'Estoy usando Lango AI, un coach de idiomas. Escucha por mi micrófono durante esta reunión para darme comentarios sobre cómo hablo. El sonido se borra una vez transcrito.',
  de: 'Ich nutze Lango AI, einen Sprachcoach. Er hört über mein Mikrofon in diesem Meeting zu, um mir Rückmeldung zu meinem Sprechen zu geben. Der Ton wird gelöscht, sobald er aufgeschrieben ist.',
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
