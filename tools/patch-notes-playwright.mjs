import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

mkdirSync('artifacts/patch-notes', { recursive: true });
const browser = await chromium.launch({ headless: true });
const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], { stdio: 'ignore' });
try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try { const response = await fetch('http://127.0.0.1:5173/tools/patch-notes-playwright.html'); if (response.ok) { ready = true; break; } }
    catch {}
    await delay(500);
  }
  if (!ready) throw new Error('Vite não iniciou para a captura visual.');
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto('http://127.0.0.1:5173/tools/patch-notes-playwright.html');
  const dialog = page.getByRole('dialog', { name: /Notas de atualização da versão/ });
  await dialog.waitFor({ state: 'visible' });
  await page.screenshot({ path: 'artifacts/patch-notes/portrait.png', fullPage: true });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.screenshot({ path: 'artifacts/patch-notes/landscape.png', fullPage: true });
  await page.locator('.patch-notes-previous summary').click();
  if (!(await page.locator('.patch-notes-previous').evaluate(el => el.open))) throw new Error('Acordeão não abriu.');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  if (await page.evaluate(() => document.activeElement?.textContent) !== 'Abrir Novidades') throw new Error('Foco não retornou ao botão.');
  await page.getByRole('button', { name: 'Abrir Novidades' }).click();
  await dialog.waitFor({ state: 'visible' });
  console.log('Patch notes Playwright: modal real, foco, Escape e capturas OK');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
