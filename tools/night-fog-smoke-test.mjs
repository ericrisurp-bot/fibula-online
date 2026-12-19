import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { CONFIG } from '../src/game/config.ts';
import { getNightFogProfile, nightFogAlphaAt, resolveNightFogPreset } from '../src/game/nightFog.ts';
import { getNightLayerGeometry } from '../src/ui/nightLayerStyles.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const radius = CONFIG.dayNight.nightSight.radius;
const maxWeaponRange = Math.max(...Object.values(CONFIG.weapons).map((weapon) => weapon.range));
assert.ok(radius >= maxWeaponRange, 'nightSight.radius deve cobrir o maior alcance de todas as armas.');
for (const presetId of ['a', 'b']) {
  const { readableMaxAlpha } = CONFIG.dayNight.nightSight;
  assert.ok(nightFogAlphaAt(radius, presetId) <= readableMaxAlpha,
    presetId + ': a opacidade no alcance máximo da arma excede readableMaxAlpha.');
  assert.ok(nightFogAlphaAt(radius * 1.25, presetId) >= 0.80,
    presetId + ': a neblina fora do alcance máximo precisa ser densa.');
  let previous = -Infinity;
  for (let distance = 0; distance <= radius * 2; distance += radius / 100) {
    const alpha = nightFogAlphaAt(distance, presetId);
    assert.ok(alpha >= previous, presetId + ': a opacidade diminuiu com a distância.');
    previous = alpha;
  }
  const profile = getNightFogProfile(presetId);
  assert.equal(profile.length, 6, presetId + ': perfil deve manter os seis pontos calibrados.');
}
assert.equal(resolveNightFogPreset('?fog=b'), 'b');
assert.equal(resolveNightFogPreset('?fog=invalid'), CONFIG.dayNight.nightSight.defaultPreset);

const geometry = getNightLayerGeometry({ playerScreenX: 205.6, playerScreenY: 799.4, width: 412, height: 915, scale: 1, fogPresetId: 'a' });
assert.equal(geometry.width, 412);
assert.equal(geometry.height, 915);
assert.match(geometry.fogBackground, /at 206px 799px/);
assert.equal(geometry.fogBackground.split('radial-gradient(').length - 1, 1);
assert.match(geometry.vignetteBackground, /at 206px 799px/);
assert.equal(geometry.vignetteBackground.split('radial-gradient(').length - 1, 1);
const outputDir = join(root, 'artifacts/night-fog');
mkdirSync(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const presetId of ['a', 'b']) {
    const profile = getNightFogProfile(presetId);
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    const points = [0.35, 0.70, 1.00, 1.25, 1.50];
    const html = '<!doctype html><html><head><style>*{box-sizing:border-box}html,body{margin:0;width:412px;height:915px;overflow:hidden}.scene{position:relative;width:412px;height:915px;background:#557a43;overflow:hidden}.grass{position:absolute;inset:0;background-image:radial-gradient(#719657 1px,transparent 1px),radial-gradient(#456d38 1px,transparent 1px);background-size:19px 23px,31px 29px;background-position:0 0,8px 12px}.fog{position:absolute;inset:0;z-index:5;background:radial-gradient(circle 630px at 206px 800px,' + profile.map(([distance, alpha]) => 'rgba(5,8,18,' + alpha + ') ' + (distance / 1.5 * 100) + '%').join(',') + ')}.player{position:absolute;left:196px;top:790px;width:20px;height:20px;border-radius:50%;background:#e7e5d4;border:3px solid #263a28;z-index:6}.slime{position:absolute;width:30px;height:24px;border-radius:55% 55% 42% 42%;background:radial-gradient(ellipse at 35% 25%,#c7ffb2 0 10%,#65c957 35%,#287f39 100%);border:2px solid #245c32;box-shadow:0 3px 0 #214b2b;z-index:2}.slime:after{content:"";position:absolute;left:8px;top:8px;width:3px;height:3px;border-radius:50%;background:#172b1b;box-shadow:9px 0 #172b1b}.tag{position:absolute;z-index:7;color:white;font:12px Arial;text-shadow:0 1px 3px #000;transform:translateX(-50%);white-space:nowrap}</style></head><body><main class="scene"><div class="grass"></div>' + points.map((ratio,index)=>{const y=800-ratio*radius;return '<div class="slime" style="left:191px;top:'+(y-12)+'px"></div><div class="tag" style="left:206px;top:'+(y+16)+'px">'+ratio.toFixed(2)+' R</div>';}).join('') + '<div class="player"></div><div class="fog"></div></main></body></html>';
    await page.setContent(html);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: join(outputDir, 'night-fog-' + presetId + '.png') });
    await page.close();
  }
} finally {
  await browser.close();
}
console.log('test:night-fog: PASS — radius ' + radius + ', perfis A/B legíveis no alcance e densos além dele.');
