const CHRISTMAS_TIME_ZONE = 'America/Sao_Paulo';

export function isChristmasSplashActive(now: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CHRISTMAS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts
    .filter(part => part.type !== 'literal')
    .map(part => [part.type, part.value]));
  const day = `${values.year}-${values.month}-${values.day}`;
  return day >= '2026-12-10' && day <= '2026-12-25';
}
