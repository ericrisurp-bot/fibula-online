const BRASILIA_TIME_ZONE = 'America/Sao_Paulo';

function brasiliaParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BRASILIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}

/** Retorna a data civil de Brasília, independentemente do fuso do aparelho. */
export function brasiliaDayKey(date: Date): string {
  const parts = brasiliaParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** A coleta do evento fica disponível de 10 a 24 de dezembro de 2026, inclusive. */
export function isChristmasCollectionDay(date: Date): boolean {
  const day = brasiliaDayKey(date);
  return day >= '2026-12-10' && day <= '2026-12-24';
}

/** A abertura só é liberada a partir da meia-noite de Brasília em 25/12/2026. */
export function isChristmasOpeningOpen(now: Date): boolean {
  return brasiliaDayKey(now) >= '2026-12-25';
}
