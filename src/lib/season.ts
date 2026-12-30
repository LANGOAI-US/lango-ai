// Santa is a holiday character. He appears from 1 December to 7 January (after Orthodox Christmas), by the
// phone's own date, and is hidden the rest of the year: a new learner goes straight on to the Live Coach,
// and Profile no longer offers him. What a learner already told him stays in their profile.
// Pure, so it is unit tested (tests/season.test.ts).

/** Last day of the season in January (inclusive). */
export const SANTA_LAST_JANUARY_DAY = 7;

export function santaInSeason(now: Date = new Date()): boolean {
  const month = now.getMonth(); // 0 is January, 11 is December
  return month === 11 || (month === 0 && now.getDate() <= SANTA_LAST_JANUARY_DAY);
}
