import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDuoChatPanelGeometry } from '../src/game/duoChatViewport.ts';

const closed = getDuoChatPanelGeometry({ layoutHeight: 740, viewportHeight: 740, offsetTop: 0 });
assert.deepEqual(closed, { keyboardHeight: 0, bottom: 8, maxHeight: 370 }, 'teclado fechado: painel compacto ancorado embaixo');

const keyboard300 = getDuoChatPanelGeometry({ layoutHeight: 740, viewportHeight: 440, offsetTop: 0 });
assert.deepEqual(keyboard300, { keyboardHeight: 300, bottom: 308, maxHeight: 424 }, 'teclado de 300px: usa o espaço visível menos 16px');

const reducedViewport = getDuoChatPanelGeometry({ layoutHeight: 740, viewportHeight: 380, offsetTop: 0 });
assert.deepEqual(reducedViewport, { keyboardHeight: 360, bottom: 368, maxHeight: 364 }, 'visualViewport reduzida a 380px usa o espaço visível');

const pannedViewport = getDuoChatPanelGeometry({ layoutHeight: 740, viewportHeight: 380, offsetTop: 40 });
assert.deepEqual(pannedViewport, { keyboardHeight: 320, bottom: 328, maxHeight: 364 }, 'offsetTop entra no cálculo do teclado e mantém a altura visível');

const resizedAndroid = getDuoChatPanelGeometry({ layoutHeight: 440, viewportHeight: 440, offsetTop: 0 });
assert.deepEqual(resizedAndroid, { keyboardHeight: 0, bottom: 8, maxHeight: 220 }, 'adjustResize: teclado não é contado duas vezes');

const tinySpace = getDuoChatPanelGeometry({ layoutHeight: 740, viewportHeight: 100, offsetTop: 0 });
assert.deepEqual(tinySpace, { keyboardHeight: 640, bottom: 648, maxHeight: 160 }, 'espaço pequeno respeita o mínimo de 160px');

const component = await readFile(new URL('../src/ui/DuoChat.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
assert.match(component, /bottom:\s*panelGeometry\.bottom/);
assert.doesNotMatch(component, /top:\s*Math\.max\(4,\s*viewport/);
assert.match(component, /visual\?\.addEventListener\('resize'/);
assert.match(component, /visual\?\.addEventListener\('scroll'/);
assert.match(component, /window\.addEventListener\('resize'/);
assert.match(component, /document\.body\.style\.overflow = 'hidden'/);
assert.match(component, /setTimeout\(\(\) => window\.scrollTo\(0, 0\), 50\)/);
assert.match(component, /setTimeout\(\(\) => window\.scrollTo\(0, 0\), 300\)/);
assert.match(component, /atBottomRef\.current = true/);
assert.match(css, /\.duo-chat-input-wrap input\{[^}]*font-size:16px/);
assert.match(css, /\.duo-chat-panel\{[^}]*min-height:160px/);
console.log('Duo chat viewport smoke test: OK (closed, 300px keyboard, offsetTop, adjustResize, minimum height, scroll lock and input sizing).');
