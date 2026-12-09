import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const outputDir = join(root, 'artifacts/day-night-dial');
mkdirSync(outputDir, { recursive: true });

const cases = [
  { id: 'day-start', progress: 0, body: 'sun', warmth: 0, holding: false, day: '1' },
  { id: 'day-middle', progress: 0.5, body: 'sun', warmth: 1, holding: false, day: '4' },
  { id: 'day-end', progress: 1, body: 'sun', warmth: 1, holding: false, day: '8' },
  { id: 'night-start', progress: 0, body: 'moon', warmth: 0, holding: false, day: '8' },
  { id: 'night-holding', progress: 0.5, body: 'moon', warmth: 0, holding: true, day: '8' },
  { id: 'dawn-moon-leaving', progress: 0.875, body: 'moon', warmth: 0, holding: false, day: '8' },
  { id: 'dawn-sun-entering', progress: 0, body: 'sun', warmth: 0, holding: false, day: '8' },
];
const viewports = [
  { width: 412, height: 915 },
  { width: 393, height: 852 },
  { width: 720, height: 1600 },
  { width: 915, height: 412 },
  { width: 1280, height: 720 },
  { width: 1600, height: 720 },
];
const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const waitTwoFrames = page => page.evaluate(() => new Promise(resolve => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
}));

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  appType: 'spa',
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Não foi possível obter a porta do servidor Vite.');
const baseUrl = 'http://127.0.0.1:' + address.port;
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });

  const measurements = [];
  for (const testCase of cases) {
    // Cada estado recebe uma página independente para evitar resíduos de DOM ou estilo.
    const page = await context.newPage();
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(baseUrl + '/tools/fixtures/day-night-dial-hud.html?case=' + testCase.id, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => {
      const dial = document.querySelector('.day-night-dial');
      return dial instanceof HTMLElement && dial.getAttribute('aria-label') !== 'Relógio dia e noite';
    });
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await waitTwoFrames(page);
      const layout = await page.evaluate(() => {
        const dial = document.querySelector('.day-night-dial');
        const stack = document.querySelector('.hud-center-stack');
        const vitals = document.querySelector('.hud-vitals-panel');
        const meals = [...document.querySelectorAll('.cooking-active-meal')];
        const astro = dial?.querySelector('.day-night-dial__astro g[transform]');
        const number = dial?.querySelector('.day-night-dial__lower span');
        if (!(dial instanceof HTMLElement) || !(stack instanceof HTMLElement)
          || !(vitals instanceof HTMLElement) || !(astro instanceof SVGGElement)
          || !(number instanceof HTMLElement) || meals.length !== 2) {
          throw new Error('A estrutura real do HUD ou o astro não foi montado.');
        }
        const rect = element => {
          const r = element.getBoundingClientRect();
          return { left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height };
        };
        return {
          dial: rect(dial),
          stack: rect(stack),
          vitals: rect(vitals),
          meals: meals.map(rect),
          visibleText: dial.innerText.trim(),
          dayText: number.textContent?.trim(),
          ariaLabel: dial.getAttribute('aria-label'),
          body: dial.dataset.body,
          sky: dial.querySelector('.day-night-dial__sky')?.getAttribute('data-mode'),
          holding: dial.classList.contains('is-holding'),
          astroTransform: astro.getAttribute('transform'),
          sunFill: dial.querySelector('.day-night-dial__astro g[transform] g[display="inline"] circle')?.getAttribute('fill'),
          haloAnimation: getComputedStyle(dial.querySelector('.day-night-dial__halo')).animationName,
          viewport: { width: innerWidth, height: innerHeight },
        };
      });
      const label = testCase.id + ' @ ' + viewport.width + 'x' + viewport.height;
      assert.equal(layout.visibleText, testCase.day, label + ': o número do dia deve ser a única string visível.');
      assert.equal(layout.dayText, testCase.day, label + ': número de dia incorreto.');
      assert.equal(layout.body, testCase.body, label + ': astro incorreto.');
      if (testCase.body === 'sun') {
        const expectedSun = testCase.warmth === 0 ? 'rgb(255 138 42)' : 'rgb(255 210 63)';
        assert.equal(layout.sunFill, expectedSun, label + ': cor do sol deve acompanhar warmth.');
      }
      assert.equal(layout.holding, testCase.holding, label + ': estado de hold incorreto.');
      assert.equal(intersects(layout.dial, layout.vitals), false, label + ': relógio não pode sobrepor o painel de vida.');
      for (let index = 0; index < layout.meals.length; index += 1) {
        assert.equal(intersects(layout.dial, layout.meals[index]), false,
          label + ': relógio não pode sobrepor o chip de refeição ' + (index + 1) + '.');
      }
      assert.ok(layout.dial.left >= 0 && layout.dial.top >= 0
        && layout.dial.right <= viewport.width && layout.dial.bottom <= viewport.height,
      label + ': relógio deve permanecer dentro da tela.');
      const match = layout.astroTransform?.match(/^translate\((-?[\d.]+) (-?[\d.]+)\)$/);
      assert.ok(match, label + ': transformação do astro ausente.');
      const x = Number(match[1]);
      const y = Number(match[2]);
      const angle = Math.PI * testCase.progress;
      const expectedX = Math.round((29 - 22 * Math.cos(angle)) * 4) / 4;
      const expectedY = Math.round((29 - 22 * Math.sin(angle)) * 4) / 4;
      assert.equal(x, expectedX, label + ': coordenada X deve seguir o arco semicircular.');
      assert.equal(y, expectedY, label + ': coordenada Y deve seguir o arco semicircular.');
      assert.ok(x >= 0 && x <= 58 && y >= 0 && y <= 29,
        label + ': centro do astro deve ficar dentro do semicírculo superior.');
      assert.ok(layout.ariaLabel?.startsWith('Dia ' + testCase.day + ', '),
        label + ': aria-label deve informar o dia e a fase.');
      if (testCase.holding) {
        assert.equal(layout.haloAnimation, 'day-night-dial-halo-pulse', label + ': brilho de hold deve pulsar.');
      }
      measurements.push({ case: testCase.id, viewport: viewport.width + 'x' + viewport.height, dial: layout.dial });
    }

    // A captura é feita no viewport-base, após dois requestAnimationFrame.
    await page.setViewportSize({ width: 412, height: 915 });
    await waitTwoFrames(page);
    await page.screenshot({ path: join(outputDir, testCase.id + '.png'), fullPage: true });
    await page.setViewportSize({ width: 915, height: 412 });
    await waitTwoFrames(page);
    await page.screenshot({ path: join(outputDir, testCase.id + '-landscape.png'), fullPage: true });
    await page.close();
  }

  const reducedContext = await browser.newContext({
    viewport: { width: 412, height: 915 },
    reducedMotion: 'reduce',
  });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto(baseUrl + '/tools/fixtures/day-night-dial-hud.html?case=night-holding', { waitUntil: 'networkidle' });
  await reducedPage.waitForFunction(() => document.querySelector('.day-night-dial.is-holding'));
  await waitTwoFrames(reducedPage);
  const reducedAnimation = await reducedPage.locator('.day-night-dial__halo').evaluate(element => getComputedStyle(element).animationName);
  assert.equal(reducedAnimation, 'none', 'prefers-reduced-motion deve desligar a animação de brilho.');
  await reducedContext.close();

  console.log('day-night-dial-playwright: PASS — 7 estados × 6 viewports; sem sobreposição; astro no arco; reduced-motion OK.');
  console.log(JSON.stringify(measurements, null, 2));
} finally {
  await browser.close();
  await server.close();
}
