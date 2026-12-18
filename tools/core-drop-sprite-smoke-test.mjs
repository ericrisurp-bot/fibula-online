import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const renderer = app.match(/for \(const drop of s\.discardedDrops\) \{([\\s\\S]*?)\n      for \(const drop of s\.woodDrops\)/);

assert.ok(renderer, 'renderer de itens descartados existe');
const source = renderer[1];
assert.match(source, /const parsedCore = parseCoreItemId\(drop\.itemId\)/, 'o item descartado é identificado como núcleo');
assert.match(source, /parsedCore\.kind === 'closed' \? parsedCore\.rarity : parsedCore\.core\.rarity/, 'a raridade original do núcleo fechado ou revelado é preservada');
assert.match(source, /drawResourceRarityAura\(ctx, drop\.x, drop\.y \+ 3, 19, rarity\)/, 'a aura usa a raridade real do núcleo');
assert.match(source, /parsedCore\.kind === 'closed' \? CORE_SPRITE_FILES\.closed : CORE_SPRITE_FILES\[parsedCore\.core\.category\]/, 'núcleos fechados usam nucleo-fechado e revelados usam o PNG da categoria');
assert.match(source, /drawCoreSprite\(ctx, coreSpriteFile, 0, 0, 24\)/, 'o PNG específico do núcleo é desenhado no chão');
assert.match(source, /!drawItemSprite\(ctx, baseItemId, 0, 0, 24\)/, 'itens comuns continuam usando o renderizador normal');
assert.match(source, /ctx\.fillText\(String\(drop\.quantity\), 0, -12\)/, 'a quantidade do stack continua visível');

console.log('Core drop sprite smoke test: OK (closed/revealed PNG, rarity aura and ordinary item fallback).');
