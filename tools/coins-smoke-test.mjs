import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COIN_DROP_CHANCE, COIN_DROP_LIFETIME, rollCoinDrop } from '../src/game/coins.ts';
import { addToInventory } from '../src/game/inventory.ts';

assert.equal(COIN_DROP_CHANCE, 0.004);
assert.equal(COIN_DROP_LIFETIME, 60);
assert.equal(rollCoinDrop(123456, 789), rollCoinDrop(123456, 789));
let drops = 0;
for (let seed = 0; seed < 1000; seed += 1) {
  for (let enemyId = 0; enemyId < 1000; enemyId += 1) {
    if (rollCoinDrop(seed, enemyId)) drops += 1;
  }
}
const rate = drops / 1_000_000;
assert.ok(rate >= 0.0035 && rate <= 0.0045, `Taxa de moeda fora de 0,35%-0,45%: ${(rate * 100).toFixed(4)}%`);

const fullBag = [{ itemId: 'wood', quantity: 5 }, { itemId: 'stone', quantity: 5 }, { itemId: 'linen', quantity: 5 }];
assert.equal(addToInventory(fullBag, 'moeda', 1, { maxSlots: 3, maxPerSlot: 5 }).added, 0);
const withRoom = addToInventory([{ itemId: 'moeda', quantity: 4 }], 'moeda', 1, { maxSlots: 3, maxPerSlot: 5 });
assert.equal(withRoom.added, 1);
assert.equal(withRoom.inventory[0].quantity, 5);

const engine = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const presentation = await readFile(new URL('../src/game/itemPresentation.tsx', import.meta.url), 'utf8');
const matchItems = await readFile(new URL('../src/game/houseMatchItems.ts', import.meta.url), 'utf8');
assert.match(engine, /rollCoinDrop\(this\.seed, e\.id\)/);
assert.match(engine, /coinDrops\.map\(drop => \(\{ drop, itemId: 'moeda', amount: 1 \}\)\)/);
assert.match(engine, /coinDrops = this\.state\.coinDrops\.filter\(drop => drop\.age < COIN_DROP_LIFETIME\)/);
assert.match(engine, /private collectCoins\(\)/);
assert.match(engine, /addToInventory\(this\.state\.inventory, 'moeda', 1, CONFIG\.inventory\)/);
assert.match(engine, /HOUSE_NON_COIN_SLOTS = 119/);
assert.match(engine, /existingCoin\.quantity \+= stack\.quantity/);
assert.match(engine, /else if \(stored\.length < HOUSE_STORAGE_SLOTS\) stored\.push\(\{ \.\.\.stack \}\)/);
assert.match(engine, /stored\.filter\(item => item\.itemId !== 'moeda'\)\.length < HOUSE_NON_COIN_SLOTS/);
assert.match(app, /a\.itemId === 'moeda' && b\.itemId !== 'moeda'/);
assert.match(app, /Uso: moeda do Market\. Dá lances nos leilões\./);
assert.match(app, /itemId: 'moeda', quantity:/);
assert.match(presentation, /base === 'moeda' \? 'Moeda'/);
assert.match(matchItems, /'moeda'/);
const rollCall = engine.slice(engine.indexOf('if (rollCoinDrop'), engine.indexOf('// O sorteio novo'));
assert.doesNotMatch(rollCall, /this\.random\(/);
console.log(`coins smoke: ok; taxa=${(rate * 100).toFixed(4)}%; slots 3x5 e reserva de Baú verificados`);
