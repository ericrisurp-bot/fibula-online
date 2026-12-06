import assert from 'node:assert/strict';
import {
  getGameZoomLevels,
  readGameZoom,
  snapGameZoom,
  stepGameZoom,
  writeGameZoom,
} from '../src/game/devicePreferences.ts';

const storage = new Map();
let pointer = 'coarse';
const fakeWindow = {
  matchMedia: query => ({ matches: query === '(pointer: coarse)' && pointer === 'coarse' }),
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
  },
};

Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });

try {
  const key = 'fibula-game-zoom';

  assert.deepEqual(getGameZoomLevels(), [1.75, 1.6, 1.45], 'Touch usa os três níveis definidos');
  assert.equal(readGameZoom(), 1.6, 'Touch inicia no nível central');
  assert.equal(snapGameZoom(0.8), 1.45, 'Touch limita valores abaixo ao nível mais longe');
  assert.equal(snapGameZoom(1.55), 1.6, 'Empate escolhe o nível mais perto');
  assert.equal(snapGameZoom(1.7), 1.75, 'Touch aproxima para o nível mais próximo');
  assert.equal(snapGameZoom(2.0), 1.75, 'Touch limita valores acima ao nível mais perto');

  assert.equal(stepGameZoom(1.6, 1), 1.75, 'Touch +1 aproxima');
  assert.equal(stepGameZoom(1.6, -1), 1.45, 'Touch -1 afasta');
  assert.equal(stepGameZoom(1.75, 1), 1.75, 'Touch permanece no extremo mais perto');
  assert.equal(stepGameZoom(1.45, -1), 1.45, 'Touch permanece no extremo mais longe');

  writeGameZoom(1.55);
  assert.equal(storage.get(key), '1.6', 'Persistência grava o valor snapado');
  storage.set(key, 'valor-inválido');
  assert.equal(readGameZoom(), 1.6, 'Valor inválido retorna ao padrão Touch');
  storage.set(key, '');
  assert.equal(readGameZoom(), 1.6, 'Valor vazio retorna ao padrão Touch');

  pointer = 'fine';
  assert.deepEqual(getGameZoomLevels(), [1.45, 1.3, 1.15], 'PC usa os três níveis definidos');
  assert.equal(readGameZoom(), 1.3, 'PC inicia no nível central');
  assert.equal(snapGameZoom(0.8), 1.15, 'PC ajusta valor abaixo ao nível mais longe');
  assert.equal(snapGameZoom(1.55), 1.45, 'PC ajusta 1.55 ao nível mais próximo');
  assert.equal(snapGameZoom(1.7), 1.45, 'PC limita ao nível mais perto');
  assert.equal(snapGameZoom(2.0), 1.45, 'PC limita valores acima ao nível mais perto');
  assert.equal(stepGameZoom(1.3, 1), 1.45, 'PC +1 aproxima');
  assert.equal(stepGameZoom(1.3, -1), 1.15, 'PC -1 afasta');
  assert.equal(stepGameZoom(1.45, 1), 1.45, 'PC permanece no extremo mais perto');
  assert.equal(stepGameZoom(1.15, -1), 1.15, 'PC permanece no extremo mais longe');

  storage.set(key, 'não-numérico');
  assert.equal(readGameZoom(), 1.3, 'Valor inválido retorna ao padrão PC');
  writeGameZoom(1.55);
  assert.equal(storage.get(key), '1.45', 'PC persiste o nível snapado');

  console.log('game-zoom-smoke-test: PASS — níveis Touch/PC, snap, empate, passos, extremos e persistência.');
} finally {
  delete globalThis.window;
}
