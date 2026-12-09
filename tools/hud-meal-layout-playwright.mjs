import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const css = readFileSync(join(root, 'src/style.css'), 'utf8');
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');

assert.match(app, /className="hud-layout-row"[\s\S]*?className="hud-left-stack"[\s\S]*?className="hud-vitals-panel"[\s\S]*?className="hud-center-group"[\s\S]*?className="hud-center-stack"[\s\S]*?<HudMealBuffs items=/,
  'O JSX real deve manter vitais, relógio e buffs na nova estrutura do HUD.');
assert.match(app, /className="hud-meter health-meter"[\s\S]*?<b>\{Math\.floor\(state\.player\.hp\)\}/,
  'O JSX real deve conter o número de HP usado na medição.');
assert.doesNotMatch(css, /\.game-shell \.hud-top \.cooking-match-actions\s*\{[^}]*\b(?:left|top):\s*(?:calc\(|\d)/,
  'Os chips não podem voltar a usar offsets fixos.');
assert.doesNotMatch(css, /\.game-shell \.cooking-match-actions \.cooking-active-meal[^}]*position:\s*absolute/,
  'Os chips individuais devem permanecer no fluxo flexível do container.');

const viewports = [
  { width: 412, height: 915 },
  { width: 393, height: 852 },
  { width: 720, height: 1600 },
  { width: 915, height: 412 },
  { width: 1280, height: 720 },
  { width: 1600, height: 720 },
];
const mealCounts = [1, 2, 4];
const htmlFor = (count) => {
  const meals = Array.from({ length: count }, (_, index) =>
    '<div class="cooking-active-meal" aria-label="Refeição ' + (index + 1) + '"><span>🍲</span><small>12:34</small></div>'
  ).join('');
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'
    + css
    + '</style></head><body><main class="game-shell" style="--interface-scale:1.3"><section class="game-stage">'
    + '<div class="hud-top" aria-label="Status da partida"><div class="hud-layout-row">'
    + '<div class="hud-left-stack"><div class="hud-vitals-panel">'
    + '<div class="hud-level">NÍVEL <strong>30</strong></div>'
    + '<div class="hud-meter health-meter"><span>HP</span><div class="bar"><i style="width:100%"></i></div><b>177/177</b></div>'
    + '<div class="hud-meter xp-meter"><span>XP</span><div class="bar"><i style="width:50%"></i></div><b>50/100</b></div>'
    + '</div></div><div class="hud-center-group">'
    + '<div class="hud-center-stack"><div class="day-night-dial"></div></div>'
    + '<div class="cooking-match-actions" aria-label="Refeições ativas">' + meals + '</div>'
    + '</div></div></div></section></main></body></html>';
};
const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const measurements = [];
  for (const viewport of viewports) {
    const page = await context.newPage();
    await page.setViewportSize(viewport);
    for (const count of mealCounts) {
      await page.setContent(htmlFor(count));
      const result = await page.evaluate(() => {
        const panel = document.querySelector('.hud-vitals-panel');
        const hp = document.querySelector('.health-meter b');
        const chips = [...document.querySelectorAll('.cooking-active-meal')];
        if (!(panel instanceof HTMLElement) || !(hp instanceof HTMLElement) || chips.length === 0) {
          throw new Error('HUD ou chips de refeição ausentes.');
        }
        const rect = (element) => {
          const r = element.getBoundingClientRect();
          return { left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height };
        };
        return {
          panel: rect(panel), hp: rect(hp), chips: chips.map(rect),
          viewport: { width:innerWidth, height:innerHeight },
        };
      });
      for (let index = 0; index < result.chips.length; index += 1) {
        const chip = result.chips[index];
        const label = viewport.width + 'x' + viewport.height + ', ' + count + ' refeições, chip ' + (index + 1);
        assert.ok(Math.abs(chip.width - 44) <= 0.1, label + ': largura deve permanecer 44px (±0,1).');
        assert.ok(Math.abs(chip.height - 48) <= 0.1, label + ': altura deve permanecer 48px (±0,1).');
        assert.equal(intersects(chip, result.panel), false, label + ': chip não pode intersectar o painel de vida.');
        assert.equal(intersects(chip, result.hp), false, label + ': chip não pode intersectar o número de HP.');
        assert.ok(chip.left >= 0 && chip.top >= 0, label + ': chip não pode sair pela borda superior/esquerda.');
        assert.ok(chip.right <= result.viewport.width && chip.bottom <= result.viewport.height,
          label + ': chip não pode sair pela borda direita/inferior.');
      }
      measurements.push({ viewport: viewport.width + 'x' + viewport.height, meals: count, chipRects: result.chips });
    }
    await page.close();
  }
  console.log('hud-meal-layout-playwright: PASS — 6 viewports × 3 quantidades de refeições.');
  console.log(JSON.stringify(measurements, null, 2));
  await context.close();
} finally {
  await browser.close();
}
