import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const viewports = [
  { width: 360, height: 800, label: '360x800' },
  { width: 412, height: 915, label: '412x915' },
  { width: 800, height: 360, label: '800x360' },
];
const counts = [1, 11, 30];

function fixture(count) {
  const slots = Array.from({ length: count }, (_, index) =>
    `<button class="arsenal-inventory-slot filled" aria-label="Item ${index + 1}"><span>🛡️</span><small>Item ${index + 1}</small></button>`
  ).join('');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--side-nav-clearance:calc(68px + env(safe-area-inset-bottom));}${css}</style></head><body>
    <main class="side-page arsenal-side">
      <div class="side-page-content">
        <div class="arsenal-side-panel">
          <section class="arsenal-equipment-section" aria-label="Equipamento">
            <div class="arsenal-character-tabs">
              <button class="active">Guerreiro</button><button>Mago</button><button>Arqueiro</button><button>Druida</button>
            </div>
            <div class="arsenal-equipment-stage">
              <div class="arsenal-character-canvas"></div>
              <div class="arsenal-equipment-grid"></div>
            </div>
            <section class="arsenal-armor-bonus-summary">
              <strong>BÔNUS DA ARMADURA · Guerreiro</strong>
              <div><span>Vida</span><b>+20</b></div>
              <div><span>Armadura</span><b>15% de redução</b></div>
              <div><span>Mobilidade</span><b>+5</b></div>
              <div><span>Esquiva</span><b>+2% da armadura</b></div>
            </section>
          </section>
          <section class="arsenal-inventory-section" aria-label="Inventário de equipamentos">
            <div class="arsenal-section-heading"><strong>INVENTÁRIO</strong><span>${count}/30</span></div>
            <div class="arsenal-inventory-grid">${slots}</div>
          </section>
        </div>
      </div>
    </main>
  </body></html>`;
}

const browser = await chromium.launch({ headless: true });
let failures = 0;
try {
  const page = await browser.newPage();
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const count of counts) {
      await page.setContent(fixture(count), { waitUntil: 'domcontentloaded' });
      const result = await page.locator('.side-page.arsenal-side .arsenal-inventory-grid').evaluate(grid => {
        const slots = [...grid.querySelectorAll('.arsenal-inventory-slot')];
        const rects = slots.map((slot, index) => {
          const r = slot.getBoundingClientRect();
          return { index: index + 1, x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom, right: r.right };
        });
        const rows = [...grid.querySelectorAll('.arsenal-inventory-slot')].map(slot => {
          const r = slot.getBoundingClientRect();
          return { top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, height: Math.round(r.height * 100) / 100 };
        });
        const rowGroups = [];
        for (const item of rows) {
          let row = rowGroups.find(group => Math.abs(group.top - item.top) < 1);
          if (!row) { row = { top: item.top, bottom: item.bottom, heights: [] }; rowGroups.push(row); }
          row.bottom = Math.max(row.bottom, item.bottom);
          row.heights.push(item.height);
        }
        let overlapPairs = [];
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          const intersection = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x))
            * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
          if (intersection > 0) overlapPairs.push({ a: a.index, b: b.index, area: intersection });
        }
        const style = getComputedStyle(grid);
        return {
          rects,
          rows: rowGroups.map((row, index) => ({ row: index + 1, y: row.top, height: row.bottom - row.top, itemHeights: [...new Set(row.heights)] })),
          gridAutoRows: style.gridAutoRows,
          gridTemplateRows: style.gridTemplateRows,
          overlapPairs,
        };
      });
      const firstFour = result.rows.slice(0, 4);
      console.log(`DIAGNÓSTICO ${viewport.label} — ${count} item(ns): grid-auto-rows=${result.gridAutoRows}; linhas calculadas=${result.gridTemplateRows}`);
      for (const row of firstFour) {
        const rowRects = result.rects.filter(rect => Math.abs(rect.y - row.y) < 1);
        for (const rect of rowRects) console.log(`  linha ${row.row} item ${rect.index}: x=${rect.x.toFixed(2)}, y=${rect.y.toFixed(2)}, largura=${rect.width.toFixed(2)}, altura=${rect.height.toFixed(2)}`);
        console.log(`  altura da linha ${row.row}: ${row.height.toFixed(2)}px`);
      }
      console.log(`  interseções: ${result.overlapPairs.length}`);
      if (result.overlapPairs.length) {
        failures++;
        console.log(`  pares sobrepostos: ${JSON.stringify(result.overlapPairs)}`);
      }
    }
  }
} finally {
  await browser.close();
}
assert.equal(failures, 0, `Foram encontradas sobreposições em ${failures} cenário(s).`);
console.log('arsenal-inventory-layout: OK — nenhuma sobreposição em todas as resoluções e quantidades.');
