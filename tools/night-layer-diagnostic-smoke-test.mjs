import assert from 'node:assert/strict';
import { shouldDrawNightLayer } from '../src/game/nightLayerDiagnostic.ts';

const defaultEnabled = true;
assert.equal(shouldDrawNightLayer(defaultEnabled, 0.5, true), true,
  'O padrão ligado deve executar o bloco visual da noite.');
assert.equal(shouldDrawNightLayer(false, 0.5, true), false,
  'Com a opção desligada, o bloco visual da noite deve ser ignorado.');
assert.equal(shouldDrawNightLayer(defaultEnabled, 0.01, true), false,
  'A condição original de darkness deve continuar preservada.');
assert.equal(shouldDrawNightLayer(defaultEnabled, 0.5, false), false,
  'A ausência do contexto deve continuar impedindo o bloco visual.');

console.log('Night layer diagnostic smoke test: OK');
