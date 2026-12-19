import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getNightLayerGeometry } from '../src/ui/nightLayerStyles.ts';
const root = new URL('../', import.meta.url);
const component = await readFile(new URL('src/ui/NightLayer.tsx', root), 'utf8');
const styles = await readFile(new URL('src/style.css', root), 'utf8');
const width = 764, height = 360;
const geometry = getNightLayerGeometry({ playerScreenX: 381.7, playerScreenY: 179.6, width, height, scale: 1, fogPresetId: 'a' });
for (const background of [geometry.fogBackground, geometry.vignetteBackground]) {
  assert.equal(geometry.width, width); assert.equal(geometry.height, height);
  assert.match(background, /at 382px 180px/);
  assert.doesNotMatch(background, /vmax|box-shadow/i);
  assert.equal((background.match(/radial-gradient\(/g) || []).length, 1);
}
assert.doesNotMatch(component, /boxShadow|box-shadow|vmax|will-change:\s*transform|\.style\.transform|getNightLayerTransforms/);
assert.match(component, /className="night-layer__fog"/);
assert.match(component, /className="night-layer__vignette"/);
assert.match(component, /nextGeometryKey[\s\S]*?geometryKeyRef\.current = nextGeometryKey/);
assert.match(component, /if \(opacityRef\.current !== input\.darkness\)[\s\S]*?fog\.style\.opacity = opacity[\s\S]*?vignette\.style\.opacity = opacity[\s\S]*?opacityRef\.current = input\.darkness/);
assert.match(styles, /\.night-layer__fog,\.night-layer__vignette\{[^}]*will-change:opacity[^}]*pointer-events:none/);
assert.match(styles, /\.night-layer__fog\{z-index:1\}\.night-layer__vignette\{z-index:2\}/);
assert.doesNotMatch(styles, /\.night-layer__overlay|200vmax/i);
console.log('test:night-layer-compositing: PASS — duas camadas de tela exata, opacity independente e cache.');
