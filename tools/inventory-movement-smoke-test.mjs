import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const controls = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');

assert.match(app, /className="inventory-quick-overlay"><div className={`inventory-quick-panel/);
assert.match(app, /aria-label="Baú, mochila e carrinho"/);

const aimResetEffect = controls.match(/useEffect\(\(\) => \{\s*if \(!aimEnabled[^]*?\}, \[[^\]]*\]\);/);
assert.ok(aimResetEffect, 'efeito de reset da mira permanece presente');
assert.match(aimResetEffect[0], /!aimEnabled \|\| menuOpen \|\| flagWheelOpen/);
assert.doesNotMatch(aimResetEffect[0], /inventoryPanelOpen/, 'abrir o inventário não pode limpar a mira');

assert.match(controls, /activePointer\.current = \{ id: e\.pointerId/);
assert.match(controls, /e\.currentTarget\.setPointerCapture\(e\.pointerId\)/);
assert.match(controls, /if \(!active \|\| active\.id !== e\.pointerId\) return/);
assert.match(controls, /runTouchAction\(event, \(\) => \{ setMenuOpen\(false\); onInventoryToggle\(\); \}\)/);

assert.match(css, /\.game-shell \.inventory-quick-overlay\{[^}]*pointer-events:none!important/s);
assert.match(css, /\.game-shell \.inventory-quick-overlay \.inventory-quick-panel\{[^}]*pointer-events:auto!important/s);
assert.match(css, /calc\(166px \+ env\(safe-area-inset-bottom\)\)/);
assert.match(css, /\.inventory-quick-overlay \.inventory-quick-panel \.quick-slot-grid\.bag\{[^}]*max-width:none/s);
assert.match(css, /\.mobile-quick-buttons\{[^}]*pointer-events:auto!important/s);
assert.match(css, /\.joystick-touch-area\{[^}]*pointer-events:auto/s);

console.log('Inventory movement smoke test: OK (panel hit-testing, reserved mobile control area, pointer capture, X multitouch and aim preservation).');

assert.match(app, /new ResizeObserver\\(updateFit\\)/);
assert.match(app, /availableHeight \\/ naturalHeight/);\nassert.match(app, /Math.max\\(0\\.01, scale\\)/);
assert.match(app, /ref=\\{inventoryPanelRef\\}/);
assert.match(css, /transform:scale\\(var\\(--inventory-fit-scale,1\\)\\)!important/);
assert.match(css, /inventory-quick-content\\{[^}]*overflow:visible!important/s);
assert.match(css, /inventory-quick-column\\{[^}]*overflow:visible!important/s);
