import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const controls = await readFile(new URL('../src/ui/Controls.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');

assert.ok(app.includes('className="inventory-quick-overlay inventory-quick-overlay-with-controls"><div ref={inventoryPanelRef} className={`'), 'painel medido está ligado ao overlay');
assert.ok(css.includes('max(12px,env(safe-area-inset-bottom))'), 'overlay usa a área segura inferior sem reservar espaço fixo');
assert.ok(!css.includes('calc(166px + env(safe-area-inset-bottom))'), 'overlay não reserva uma faixa fixa que reduza o modal');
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
assert.match(css, /\.inventory-quick-overlay \.inventory-quick-panel \.quick-slot-grid\.bag\{[^}]*max-width:none/s);
assert.match(css, /\.mobile-quick-buttons\{[^}]*pointer-events:auto!important/s);
assert.match(css, /\.joystick-touch-area\{[^}]*pointer-events:auto/s);


assert.ok(app.includes('new ResizeObserver(updateFit)'), 'inventário recalcula escala quando o conteúdo muda');
assert.ok(app.includes('availableHeight / naturalHeight'), 'escala considera altura natural total do painel');
assert.ok(app.includes('Math.max(0.01, scale)'), 'escala não impõe limite que permita corte');
assert.ok(app.includes('ref={inventoryPanelRef}'), 'painel usa a referência de medição');
assert.ok(css.includes('transform:scale(var(--inventory-fit-scale,1))!important'), 'painel inteiro recebe a escala calculada');
assert.ok(css.includes('.inventory-quick-content{') && css.includes('overflow:visible!important'), 'conteúdo não depende de rolagem interna');
assert.ok(css.includes('.inventory-quick-column{') && css.includes('overflow:visible!important'), 'colunas não dependem de rolagem interna');

console.log('Inventory movement smoke test: OK (pointer controls, X multitouch, aim preservation and full inventory viewport fit).');

assert.ok(app.includes('inventory-quick-overlay-with-controls'), 'overlay reserva faixa para o joystick no celular');
assert.ok(app.includes('width:30,height:30,minWidth:30,minHeight:30'), 'botão de descarte tem área de toque ampliada');
assert.ok(controls.includes('mobile-controls inventory-open'), 'controles identificam inventário aberto');
assert.ok(css.includes('z-index:2147483000!important') && css.includes('z-index:2147483001!important'), 'joystick fica acima do overlay');
assert.ok(css.includes('width:clamp(82px,22vw,104px)!important'), 'faixa de movimento não cobre os botões do painel');
