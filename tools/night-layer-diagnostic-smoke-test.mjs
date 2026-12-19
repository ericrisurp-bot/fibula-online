import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shouldDrawNightLayer } from '../src/game/nightLayerDiagnostic.ts';

const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const nightLayerSource = await readFile(new URL('../src/ui/NightLayer.tsx', import.meta.url), 'utf8');
const controlsSource = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
assert.match(appSource, /const nightLayerEnabledRef = useRef\(true\)/,
  'O ref da camada de noite deve iniciar ligado por padrão.');
assert.match(appSource, /nightLayerCanvasModeRef = useRef\(new URLSearchParams\(window\.location\.search\)\.get\('night'\) === 'canvas'\)/,
  'A URL ?night=canvas deve selecionar o caminho legado do canvas.');
assert.match(appSource, /nightLayerCanvasModeRef\.current && octx && shouldDrawNightLayer\(nightLayerEnabledRef\.current, darkness, !!octx\)/,
  'O overlay antigo só deve ser desenhado no modo canvas.');
assert.match(appSource, /shouldDrawNightLayer\(nightLayerEnabledRef\.current, darkness, !!octx\)/,
  'O estado do ref deve controlar a entrada no bloco completo da camada de noite.');
assert.match(controlsSource, /<span>Camada de noite<\/span><b>\{nightLayerEnabledRef\.current \? 'LIGADA' : 'DESLIGADA'\}<\/b>/,
  'O controle atual deve identificar claramente o estado da camada de noite.');
assert.match(controlsSource, /nightLayerEnabledRef\.current = !nightLayerEnabledRef\.current/,
  'O controle atual deve alternar o mesmo ref usado pelo motor.');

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

assert.match(nightLayerSource, /className="night-layer__fog"/);\nassert.match(nightLayerSource, /className="night-layer__vignette"/);
assert.doesNotMatch(nightLayerSource, /getNightLayerTransforms|transformPlayer|\.style\.transform/);
assert.match(nightLayerSource, /geometryKeyRef\.current !== nextGeometryKey/);
