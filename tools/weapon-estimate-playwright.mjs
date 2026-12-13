import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0 },
  appType: 'spa',
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });

try {
  await mkdir('artifacts/weapon-estimates', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 440, height: 760 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${address.port}/`);
  const models = [
    { model: 'espada', classId: 'guerreiro', attribute: 'forca' },
    { model: 'arco', classId: 'arqueiro', attribute: 'destreza' },
    { model: 'cajado', classId: 'mago', attribute: 'inteligencia' },
    { model: 'bastao', classId: 'druida', attribute: 'inteligencia' },
  ];

  for (const entry of models) {
    await page.evaluate(async (data) => {
      await import('/src/style.css');
      const { mountWeaponEstimatePreview } = await import('/tools/weapon-estimate-preview.tsx');
      mountWeaponEstimatePreview(data);
    }, entry);

    await page.getByTestId('weapon-info-' + entry.model).waitFor();
    await page.getByText('Dano por golpe (estimado)').waitFor();
    await page.getByTestId('weapon-damage-comparison').waitFor();
    const deltaClass = await page.getByTestId('weapon-damage-delta').getAttribute('class');
    assert.match(deltaClass ?? '', /is-worse/, entry.model + ': a arma equipada deve aparecer como melhor no comparativo');
    const text = await page.locator('[data-testid="weapon-info-' + entry.model + '"]').innerText();
    assert.match(text, /Dano estimado/);
    assert.match(text, /Sem comida e proficiência/);
    await page.screenshot({ path: `artifacts/weapon-estimates/${entry.model}.png`, fullPage: true });
  }

  console.log('Playwright weapon estimate screenshots created: espada.png, arco.png, cajado.png, bastao.png.');
} finally {
  await browser.close();
  await server.close();
}
