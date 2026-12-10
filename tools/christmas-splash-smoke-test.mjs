import assert from 'node:assert/strict';
import { isChristmasSplashActive } from '../src/game/christmasSplash.ts';

const instant = value => new Date(value);
assert.equal(isChristmasSplashActive(instant('2026-12-10T02:59:59.999Z')), false, '09/12 23:59:59.999 em São Paulo');
assert.equal(isChristmasSplashActive(instant('2026-12-10T03:00:00.000Z')), true, '10/12 00:00');
assert.equal(isChristmasSplashActive(instant('2026-12-26T02:59:59.999Z')), true, '25/12 23:59:59.999');
assert.equal(isChristmasSplashActive(instant('2026-12-26T03:00:00.000Z')), false, '26/12 00:00');
const previousTz = process.env.TZ;
process.env.TZ = 'Pacific/Honolulu';
assert.equal(isChristmasSplashActive(instant('2026-12-10T03:00:00.000Z')), true, 'fuso do aparelho não altera a janela');
assert.equal(isChristmasSplashActive(instant('2026-12-26T03:00:00.000Z')), false, 'fuso do aparelho não altera o encerramento');
if (previousTz === undefined) delete process.env.TZ; else process.env.TZ = previousTz;
assert.equal(isChristmasSplashActive(new Date(Number.NaN)), false, 'data inválida não ativa o splash');
console.log('christmas-splash: OK — limites inclusivos em America/Sao_Paulo e independência do fuso do aparelho.');
