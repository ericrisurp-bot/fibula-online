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
      const React = await import('/node_modules/.vite/deps/react.js');
      const { createRoot } = await import('/node_modules/.vite/deps/react-dom_client.js');
      const { default: WeaponInfoDialog } = await import('/src/ui/WeaponInfoDialog.tsx');
      const makeWeapon = (id, damage, attributeValue) => ({
        id, model: data.model, rarity: 'rare', tier: 1, damage,
        surp: false, coreSurp: false, coreAffinity: null,
        attributes: [{ key: data.attribute, value: attributeValue }],
        craftedBy: null, createdAt: '2026-12-13T00:00:00.000Z',
      });
      document.body.style.margin = '0';
      document.body.style.background = '#111';
      const host = document.createElement('div');
      document.body.replaceChildren(host);
      createRoot(host).render(React.createElement(WeaponInfoDialog, {
        weapon: makeWeapon('candidate-' + data.model, 13.14, 0.2),
        comparison: makeWeapon('equipped-' + data.model, 8.14, 0.1),
        activeClassId: data.classId,
        playerLevel: 0,
        pointsPerLevel: 1,
        accessoryBonuses: {},
        onClose: () => {},
      }));
    }, entry);

    await page.getByTestId('weapon-info-' + entry.model).waitFor();
    await page.getByText('Dano por golpe (estimado)').waitFor();
    await page.getByTestId('weapon-damage-comparison').waitFor();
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
