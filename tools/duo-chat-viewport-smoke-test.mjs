import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDuoChatPanelGeometry } from '../src/game/duoChatViewport.ts';

assert.deepEqual(getDuoChatPanelGeometry({ layoutHeight: 740 }), { maxHeight: 346 }, 'layout de 740px reserva metade da altura para o teclado e margens');
assert.deepEqual(getDuoChatPanelGeometry({ layoutHeight: 440 }), { maxHeight: 196 }, 'layout menor recalcula somente quando a orientação/largura muda');
assert.deepEqual(getDuoChatPanelGeometry({ layoutHeight: 300 }), { maxHeight: 160 }, 'painel respeita altura mínima de 160px');
assert.deepEqual(getDuoChatPanelGeometry({ layoutHeight: Number.NaN }), { maxHeight: 160 }, 'altura inválida usa o mínimo seguro');

const component = await readFile(new URL('../src/ui/DuoChat.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
assert.match(component, /top:\s*'max\(12px, env\(safe-area-inset-top\)\)'/);
assert.match(component, /layoutHeightRef\.current = document\.documentElement\.clientHeight/);
assert.match(component, /window\.addEventListener\('orientationchange', updateForOrientation\)/);
assert.match(component, /window\.addEventListener\('resize', updateForWidthChange\)/);
assert.match(component, /if \(window\.innerWidth === viewportWidthRef\.current\) return/);
assert.doesNotMatch(component, /visualViewport|visual\?\.addEventListener\('(resize|scroll)'/);
assert.doesNotMatch(component, /panelGeometry\.(bottom|keyboardHeight)/);
assert.match(component, /document\.body\.style\.overflow = 'hidden'/);
assert.match(component, /setTimeout\(\(\) => window\.scrollTo\(0, 0\), 50\)/);
assert.match(component, /setTimeout\(\(\) => window\.scrollTo\(0, 0\), 300\)/);
assert.match(component, /atBottomRef\.current = true/);
assert.match(css, /\.duo-chat-input-wrap input\{[^}]*font-size:16px/);
assert.match(css, /\.duo-chat-panel\{[^}]*min-height:160px/);
console.log('Duo chat viewport smoke test: OK (top anchor, safe area, keyboard-independent geometry, orientation/width updates, minimum height and history scroll).');
