import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { isChristmasSplashActive } = await server.ssrLoadModule('/src/game/christmasSplash.ts');
  const gateSource = readFileSync(new URL('../src/ui/UpdateGate.tsx', import.meta.url), 'utf8');
  assert.match(gateSource, /\(showChecking \|\| christmasActive\)/, 'a tela de Natal aparece sem aguardar o atraso de 300 ms');
  assert.match(gateSource, /Buscando atualização…/, 'texto de verificação de Natal');
  const cases = [
    ['2026-12-10T02:59:59.000Z', false, '09/12 23:59 Brasília'],
    ['2026-12-10T03:00:00.000Z', true, '10/12 00:00 Brasília'],
    ['2026-12-26T02:59:59.000Z', true, '25/12 23:59 Brasília'],
    ['2026-12-26T03:00:00.000Z', false, '26/12 00:00 Brasília'],
  ];
  for (const [iso, expected, label] of cases) assert.equal(isChristmasSplashActive(new Date(iso)), expected, label);
  const previousTz = process.env.TZ;
  process.env.TZ = 'Pacific/Auckland';
  try {
    assert.equal(isChristmasSplashActive(new Date('2026-12-10T02:59:59.000Z')), false, 'fuso do aparelho não antecipa o evento');
    assert.equal(isChristmasSplashActive(new Date('2026-12-10T03:00:00.000Z')), true, 'fuso do aparelho não posterga o evento');
    assert.equal(isChristmasSplashActive(new Date('2026-12-26T02:59:59.000Z')), true, 'fim do evento usa Brasília');
    assert.equal(isChristmasSplashActive(new Date('2026-12-26T03:00:00.000Z')), false, 'após o evento usa Brasília');
  } finally {
    if (previousTz === undefined) delete process.env.TZ;
    else process.env.TZ = previousTz;
  }
  console.log('christmas-splash-smoke-test: PASS — limites civis e fuso America/Sao_Paulo.');
} finally { await server.close(); }
