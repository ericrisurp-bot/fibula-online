import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

mkdirSync('artifacts/patch-notes', { recursive: true });
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], { stdio: 'ignore' });
try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try { const response = await fetch('http://127.0.0.1:5173'); if (response.ok) { ready = true; break; } }
    catch {}
    await delay(500);
  }
  if (!ready) throw new Error('Vite não iniciou para a captura visual.');
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const markup = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body style="margin:0;background:#222322"><div class="patch-notes-backdrop"><section class="patch-notes-dialog" role="dialog" aria-modal="true" aria-labelledby="patch-notes-title" tabindex="-1"><header class="patch-notes-header"><div><span class="patch-notes-eyebrow">FÍBULA ONLINE</span><h2 id="patch-notes-title">Novidades</h2><p>Versão 0.2.5 · <time>13 de dez. de 2026</time></p></div><button class="patch-notes-close">×</button></header><div class="patch-notes-content"><section class="patch-notes-section"><h3>Exemplo de novidades</h3><ul><li>[EXEMPLO] Ajustes gerais de apresentação.</li><li>[EXEMPLO] Melhorias de estabilidade e navegação.</li></ul></section><details class="patch-notes-previous"><summary>Versões anteriores</summary><p>Ainda não há versões anteriores.</p></details></div><footer class="patch-notes-footer"><button class="patch-notes-primary">Fechar</button></footer></section></div></body></html>';
  await page.setContent(markup);
  await page.screenshot({ path: 'artifacts/patch-notes/portrait.png', fullPage: true });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.screenshot({ path: 'artifacts/patch-notes/landscape.png', fullPage: true });
  await page.locator('.patch-notes-previous summary').click();
  if (!(await page.locator('.patch-notes-previous').evaluate(el => el.open))) throw new Error('Acordeão não abriu.');
  if (!(await page.getByRole('dialog', { name: 'Novidades' }).isVisible())) throw new Error('Modal não visível.');
  console.log('Patch notes Playwright: capturas retrato/paisagem OK');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
