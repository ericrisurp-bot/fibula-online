import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { host: '127.0.0.1', port: 0 }, appType: 'spa' });
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Servidor Vite sem endereço TCP.');
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('artifacts/christmas-tree', { recursive: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/`);
  const readiness = await page.evaluate(async () => {
    const { drawChristmasTree, preloadChristmasTreeImage, CHRISTMAS_TREE_GEOMETRY } =
      await import('/src/game/christmasTreeCanvas.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 714;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    drawChristmasTree(ctx, 200, 100, 0, 0);
    const before = ctx.getImageData(0, 0, 400, 714).data;
    const beforeAlpha = before.some((value, index) => index % 4 === 3 && value > 0);
    const image = await preloadChristmasTreeImage();
    if (!image) throw new Error('Sprite de Natal não foi carregado/decodificado.');
    drawChristmasTree(ctx, 200, 100, 0, 0);
    const after = ctx.getImageData(0, 0, 400, 714).data;
    const afterAlpha = after.some((value, index) => index % 4 === 3 && value > 0);
    return {
      beforeAlpha,
      afterAlpha,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      baseAnchorY: CHRISTMAS_TREE_GEOMETRY.imageHeight * CHRISTMAS_TREE_GEOMETRY.baseAnchorRatio,
      displayHeight: CHRISTMAS_TREE_GEOMETRY.displayHeight,
    };
  });
  assert.equal(readiness.beforeAlpha, false, 'a árvore não pode desenhar antes de a imagem estar decodificada');
  assert.equal(readiness.afterAlpha, true, 'a árvore deve aparecer depois da decodificação');
  assert.equal(readiness.naturalWidth, 400);
  assert.equal(readiness.naturalHeight, 714);
  assert.ok(Math.abs(readiness.baseAnchorY - 649.74) < 0.01);
  assert.equal(readiness.displayHeight, 340);

  const alignment = await page.evaluate(async () => {
    const { drawChristmasTree, preloadChristmasTreeImage, CHRISTMAS_TREE_GEOMETRY } =
      await import('/src/game/christmasTreeCanvas.ts');
    const image = await preloadChristmasTreeImage();
    if (!image) throw new Error('Sprite indisponível para alinhamento.');
    const source = document.createElement('canvas');
    source.width = image.naturalWidth;
    source.height = image.naturalHeight;
    const sourceCtx = source.getContext('2d');
    if (!sourceCtx) throw new Error('Canvas 2D indisponível para pixels de origem.');
    sourceCtx.drawImage(image, 0, 0);
    const pixels = sourceCtx.getImageData(0, 0, source.width, source.height).data;
    let lowestTrunkY = -1;
    for (let y = 620; y < 675; y += 1) {
      for (let x = 185; x <= 215; x += 1) {
        const offset = (y * source.width + x) * 4;
        const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2], alpha = pixels[offset + 3];
        if (alpha > 0 && red > 55 && red < 160 && green > 20 && green < 105 && blue < 85) lowestTrunkY = Math.max(lowestTrunkY, y);
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 500;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível para alinhamento final.');
    const baseY = 300;
    drawChristmasTree(ctx, 160, baseY - CHRISTMAS_TREE_GEOMETRY.collisionBaseOffset, 0, 0);
    const rendered = ctx.getImageData(0, 0, 320, 500).data;
    let lowestRenderedTrunkY = -1;
    for (let y = baseY - 5; y <= baseY + 5; y += 1) {
      for (let x = 145; x <= 175; x += 1) {
        const offset = (y * 320 + x) * 4;
        const red = rendered[offset], green = rendered[offset + 1], blue = rendered[offset + 2], alpha = rendered[offset + 3];
        if (alpha > 0 && red > 55 && red < 160 && green > 20 && green < 105 && blue < 85) lowestRenderedTrunkY = Math.max(lowestRenderedTrunkY, y);
      }
    }
    const scale = CHRISTMAS_TREE_GEOMETRY.displayHeight / CHRISTMAS_TREE_GEOMETRY.imageHeight;
    const expectedWorldOffset = CHRISTMAS_TREE_GEOMETRY.collisionBaseOffset
      + (lowestTrunkY - CHRISTMAS_TREE_GEOMETRY.imageHeight * CHRISTMAS_TREE_GEOMETRY.baseAnchorRatio) * scale;
    return { lowestTrunkY, anchorSourceY: CHRISTMAS_TREE_GEOMETRY.imageHeight * CHRISTMAS_TREE_GEOMETRY.baseAnchorRatio,
      expectedWorldY: baseY + expectedWorldOffset - CHRISTMAS_TREE_GEOMETRY.collisionBaseOffset,
      lowestRenderedTrunkY, baseY, scale };
  });
  assert.ok(alignment.lowestTrunkY >= 0, 'sprite deve conter pixels do tronco na região da base');
  assert.ok(Math.abs(alignment.lowestTrunkY - alignment.anchorSourceY) * alignment.scale <= 3,
    'base visível do tronco no sprite deve coincidir com a âncora em até 3 px: ' + JSON.stringify(alignment));
  assert.ok(Math.abs(alignment.lowestRenderedTrunkY - alignment.baseY) <= 3,
    'base do tronco renderizada deve coincidir com a colisão em até 3 px: ' + JSON.stringify(alignment));

  const capture = await page.evaluate(async () => {
    const [{ drawChristmasTree }, { drawTree }] = await Promise.all([
      import('/src/game/christmasTreeCanvas.ts'),
      import('/src/game/environment.ts'),
    ]);
    const { preloadChristmasTreeImage } = await import('/src/game/christmasTreeCanvas.ts');
    await preloadChristmasTreeImage();
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#1b3028;display:grid;place-items:center;overflow:hidden;';
    const canvas = document.createElement('canvas');
    canvas.id = 'christmas-tree-capture';
    canvas.style.cssText = 'width:100vw;height:100vh;display:block;';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível para captura.');
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1b3028';
      ctx.fillRect(0, 0, innerWidth, innerHeight);
      const scale = Math.min(innerWidth / 480, innerHeight / 400, 1.6);
      ctx.save();
      ctx.translate(innerWidth / 2, innerHeight / 2 + 145 * scale);
      ctx.scale(scale, scale);
      drawTree(ctx, -115, -97.5, 'large');
      drawChristmasTree(ctx, 115, -112, 4.25, 0);
      ctx.restore();
    };
    window.addEventListener('resize', resize);
    resize();
  });
  assert.ok(capture);
  for (const viewport of [{ width: 412, height: 915, name: '412x915' }, { width: 720, height: 1600, name: '720x1600' }]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(80);
    const canvas = page.locator('#christmas-tree-capture');
    assert.equal(await canvas.count(), 1);
    await page.screenshot({ path: `artifacts/christmas-tree/${viewport.name}.png` });
  }
  console.log('OK: PNG RGBA, espera de decode, âncora de tronco, sprite natalino + large em 412x915 e 720x1600.');
} finally {
  await browser.close();
  await server.close();
}
