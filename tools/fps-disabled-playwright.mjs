import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({
  configFile: 'vite.config.ts',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const baseUrl = 'http://127.0.0.1:' + address.port;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.localStorage.setItem('fibula-perf', '1');
  });
  await page.goto(baseUrl + '/?fps=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.localStorage.getItem('fibula-perf') === null);
  await page.waitForFunction(() => {
    const root = document.querySelector('#root');
    return root instanceof HTMLElement && root.childElementCount > 0;
  });
  await page.waitForTimeout(1200);
  const result = await page.evaluate(() => ({
    storedPreference: window.localStorage.getItem('fibula-perf'),
    appMounted: (document.querySelector('#root')?.childElementCount ?? 0) > 0,
    reportDialog: [...document.querySelectorAll('[role="dialog"]')]
      .some(dialog => /relatório do teste de 60 s/i.test(dialog.textContent ?? '')),
    fpsCounter: /FPS:\s*\d+/i.test(document.body.innerText),
    fpsMenuOption: /Mostrar monitor de FPS|Gravar teste de 60 s/i.test(document.body.innerText),
  }));
  assert.equal(result.appMounted, true, 'O app deve montar normalmente.');
  assert.equal(result.storedPreference, null, 'A preferência legada deve ser apagada.');
  assert.equal(result.reportDialog, false, 'O modal de relatório não pode aparecer.');
  assert.equal(result.fpsCounter, false, 'O contador FPS não pode aparecer.');
  assert.equal(result.fpsMenuOption, false, 'A opção FPS não pode aparecer no menu.');
  console.log('fps-disabled-playwright: PASS — ?fps=1 e fibula-perf=1 não reativam FPS nem relatório.');
  await page.close();
} finally {
  await browser.close();
  await server.close();
}
