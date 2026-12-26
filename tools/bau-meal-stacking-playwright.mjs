import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
const outputDir = new URL('../artifacts/bau-meal-stacking/', import.meta.url);
await mkdir(outputDir, { recursive: true });
const readyMeals = [
  ...Array.from({ length: 4 }, (_, index) => ({ id: `soup-${index}`, key: 'soup', name: 'Sopa de tomate e ervas', type: 'E', rarity: 'rare', icon: '🥣' })),
  ...Array.from({ length: 3 }, (_, index) => ({ id: `roast-${index}`, key: 'roast', name: 'Carne assada com batata', type: 'E', rarity: 'legendary', icon: '🍖' })),
];
const meals = [...new Map(readyMeals.map(meal => {
  const group = readyMeals.filter(item => item.key === meal.key);
  return [meal.key, { ...meal, count: group.length }];
})).values()];
const cards = meals.map(meal => `
  <button type="button" class="quick-slot filled lobby-chest-slot lobby-chest-meal-card" data-rarity="${meal.rarity}"
    aria-label="${meal.name}, quantidade ${meal.count}, Elaborada">
    <span class="lobby-chest-meal-icon">${meal.icon}</span>
    <small title="${meal.name}">${meal.name}</small>
    <i class="lobby-chest-meal-type" aria-hidden="true">${meal.type}</i>
    <b class="lobby-chest-meal-count">×${meal.count}</b>
  </button>`).join('');
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
:root{--rl-bg:#344d77;--rl-panel:#5d7fc8;--rl-panel-soft:#4a68a8;--rl-card:#eef5ff;--rl-card-fg:#14305f;--rl-card-muted:#4b628f;--rl-border:#1f3a6e;--rl-text:#fff;--rl-muted:#e6efff;--rl-head:#8247ee;--rl-head-fg:#fff;--rl-gold:#f5b82e;--rl-gold-fg:#3a2600;--rl-pill:#31558e;--rl-f-common:#8da4c9;--rl-f-uncommon:#33c24d;--rl-f-rare:#4eafff;--rl-f-legend:#8247ee;--rl-r-common:#14305f}
html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#243b61}
.side-page.bau-side{width:100%;height:100%;padding:0}
.bau-side-panel{width:100%;height:100%;max-height:100%;display:flex;flex-direction:column;min-height:0}
</style></head><body>
<main class="side-page bau-side"><section class="side-page-panel bau-side-panel lobby-chest-modal">
<header style="padding:12px;color:white">BAÚ · Refeições</header>
<div class="lobby-chest-grid lobby-chest-meals bau-side-grid" aria-label="Refeições prontas">${cards}</div>
<nav class="lobby-chest-tabs"><button>Recursos</button><button class="active">Refeições</button></nav>
</section></main></body></html>`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await page.setContent(html.replace('</style>', css + '</style>'), { waitUntil: 'domcontentloaded' });
  const metrics = await page.evaluate(() => {
    const grid = document.querySelector('.lobby-chest-meals');
    const cards = [...document.querySelectorAll('.lobby-chest-meal-card')];
    const rect = element => {
      const r = element.getBoundingClientRect();
      return { x:r.x, y:r.y, right:r.right, bottom:r.bottom, width:r.width, height:r.height };
    };
    const gridRect = rect(grid);
    const cardRects = cards.map(rect);
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    const overlaps = [];
    for (let i=0;i<cardRects.length;i++) for(let j=i+1;j<cardRects.length;j++) {
      const a=cardRects[i], b=cardRects[j];
      if(Math.min(a.right,b.right)>Math.max(a.x,b.x) && Math.min(a.bottom,b.bottom)>Math.max(a.y,b.y)) overlaps.push([i,j]);
    }
    const childOverlaps = cards.map(card => {
      const parts = ['.lobby-chest-meal-icon','small','.lobby-chest-meal-type','.lobby-chest-meal-count']
        .map(selector => ({ selector, ...rect(card.querySelector(selector)) }));
      const collisions=[];
      for(let i=0;i<parts.length;i++) for(let j=i+1;j<parts.length;j++) {
        const a=parts[i],b=parts[j];
        if(Math.min(a.right,b.right)>Math.max(a.x,b.x)+1 && Math.min(a.bottom,b.bottom)>Math.max(a.y,b.y)+1) collisions.push([a.selector,b.selector]);
      }
      return collisions;
    });
    return {
      columns, count:cards.length, gridRect, cardRects, overlaps, childOverlaps,
      scrollWidth:grid.scrollWidth, clientWidth:grid.clientWidth,
      badges:cards.map(card=>card.querySelector('.lobby-chest-meal-count')?.textContent.trim() ?? ''),
      names:cards.map(card=>card.querySelector('small')?.textContent.trim() ?? ''),
    };
  });
  assert.equal(metrics.columns, 3, 'A grade deve ter três colunas.');
  assert.equal(metrics.count, 2, 'Sete refeições devem formar dois grupos visuais.');
  assert.deepEqual(metrics.badges, ['×4','×3'], 'Os grupos devem exibir os selos ×N.');
  assert.equal(metrics.overlaps.length, 0, 'Os slots não podem se sobrepor.');
  assert.ok(metrics.childOverlaps.every(items=>items.length===0), 'Os elementos internos dos slots não podem se sobrepor.');
  assert.ok(metrics.scrollWidth <= metrics.clientWidth, 'A grade não pode estourar a largura.');
  assert.ok(metrics.cardRects.every(r=>Math.abs(r.width-r.height)<1.5), 'Os slots devem ser quadrados.');
  await page.screenshot({ path: new URL('bau-meals-390x844.png', outputDir).pathname, fullPage: true });
  console.log('bau-meal-stacking-layout: OK — 390x844, 3 colunas, 2 grupos de 7 refeições, selos ×N e sem sobreposição.');
} finally {
  await browser.close();
}
