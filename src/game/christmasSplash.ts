const TIME_ZONE = 'America/Sao_Paulo';

/** Janela civil do splash natalino em Brasília, independente do fuso do aparelho. */
export function isChristmasSplashActive(now: Date): boolean {
  if (!Number.isFinite(now.getTime())) return false;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  const local = Number(values.year) * 1e8 + Number(values.month) * 1e6 + Number(values.day) * 1e4
    + Number(values.hour) * 1e2 + Number(values.minute);
  return local >= 202612100000 && local <= 202612252359 && Number(values.second) <= 59;
}
