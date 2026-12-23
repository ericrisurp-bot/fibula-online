import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.ts',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { COIN_DROP_CHANCE, COIN_DROP_LIFETIME, HOUSE_TOTAL_SLOTS, HOUSE_NON_COIN_SLOTS, houseCanAdd, houseMaxSlotsFor, rollCoinDrop } = await server.ssrLoadModule('/src/game/coins.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');

  assert.equal(COIN_DROP_CHANCE, 0.005);
  assert.equal(COIN_DROP_LIFETIME, 60);
  assert.equal(rollCoinDrop(123456, 789), rollCoinDrop(123456, 789));
  let drops = 0;
  for (let seed = 0; seed < 1000; seed += 1) {
    for (let enemyId = 0; enemyId < 1000; enemyId += 1) {
      if (rollCoinDrop(seed, enemyId)) drops += 1;
    }
  }
  const rate = drops / 1_000_000;
  assert.ok(rate >= 0.0045 && rate <= 0.0055,
    `Taxa de moeda fora de 0,45%-0,55%: ${(rate * 100).toFixed(4)}%`);

  const plainEngine = new GameEngine(() => {}, { seed: 445566, headless: true, houseInventory: [] });
  const coinEngine = new GameEngine(() => {}, { seed: 445566, headless: true, houseInventory: [] });
  assert.equal(plainEngine.random(), coinEngine.random());
  rollCoinDrop(coinEngine.seed, 1001);
  assert.deepEqual(
    [plainEngine.random(), plainEngine.random(), plainEngine.random()],
    [coinEngine.random(), coinEngine.random(), coinEngine.random()],
    'O sorteio de moeda não pode consumir o PRNG sequencial do motor.',
  );

  const playerFeetY = engine => engine.state.player.y + CONFIG.player.footOffset;
  const setPlayerAtHouse = engine => {
    engine.state.player.x = engine.state.house.x;
    engine.state.player.y = engine.state.house.y - CONFIG.player.footOffset;
    engine.state.house.built = true;
  };

  const collectEngine = new GameEngine(() => {}, { seed: 12, headless: true, houseInventory: [] });
  collectEngine.state.inventory = [
    { itemId: 'moeda', quantity: 4 },
    { itemId: 'wood', quantity: 5 },
    { itemId: 'stone', quantity: 5 },
  ];
  collectEngine.state.coinDrops = [{ id: 500, x: collectEngine.state.player.x, y: playerFeetY(collectEngine), age: 1, kind: 'coin' }];
  collectEngine.collectCoins();
  assert.deepEqual(collectEngine.state.inventory, [
    { itemId: 'moeda', quantity: 5 },
    { itemId: 'wood', quantity: 5 },
    { itemId: 'stone', quantity: 5 },
  ]);
  assert.equal(collectEngine.state.coinDrops.length, 0, 'A moeda coletada deve sair do chão.');

  const fullBagEngine = new GameEngine(() => {}, { seed: 13, headless: true, houseInventory: [] });
  fullBagEngine.state.inventory = [
    { itemId: 'wood', quantity: 5 },
    { itemId: 'stone', quantity: 5 },
    { itemId: 'linen', quantity: 5 },
  ];
  fullBagEngine.state.coinDrops = [{ id: 501, x: fullBagEngine.state.player.x, y: playerFeetY(fullBagEngine), age: 1, kind: 'coin' }];
  fullBagEngine.collectCoins();
  assert.equal(fullBagEngine.state.coinDrops.length, 1, 'Bolsa sem slot não deve coletar moeda.');

  const expiryEngine = new GameEngine(() => {}, { seed: 14, headless: true, houseInventory: [] });
  expiryEngine.state.coinDrops = [{ id: 502, x: expiryEngine.state.player.x + 500, y: playerFeetY(expiryEngine), age: 59.99, kind: 'coin' }];
  expiryEngine.attractMaterials(0.02, 0);
  assert.equal(expiryEngine.state.coinDrops.length, 0, 'A moeda deve sumir ao completar 60 segundos.');

  const stored119 = Array.from({ length: 119 }, (_, index) => ({ itemId: `legacy_item_${index}` }));
  assert.equal(HOUSE_TOTAL_SLOTS, 120);
  assert.equal(HOUSE_NON_COIN_SLOTS, 119);
  assert.equal(houseCanAdd(stored119, 'moeda'), true, 'Baú com 119 itens deve aceitar moeda no slot reservado.');
  assert.equal(houseCanAdd(stored119, 'item_120_diferente'), false, 'Baú com 119 itens não deve aceitar um 120º item não-moeda.');
  assert.equal(houseMaxSlotsFor(stored119, 'item_120_diferente'), 119);
  assert.equal(houseMaxSlotsFor(stored119, 'moeda'), 120);

  const stored119AndCoin = [...stored119, { itemId: 'moeda' }];
  assert.equal(stored119AndCoin.length, 120);
  assert.equal(houseCanAdd(stored119AndCoin, 'item_121_diferente'), false,
    'Baú com 119 não-moeda e uma moeda não deve aceitar outro item não-moeda.');
  assert.equal(houseCanAdd(stored119AndCoin, 'moeda'), true, 'Moeda existente deve continuar aceita para empilhar.');
  assert.equal(houseMaxSlotsFor(stored119AndCoin, 'item_121_diferente'), 120);
  assert.equal(houseMaxSlotsFor(stored119AndCoin, 'moeda'), 120);

  const emptyHouse = [];
  assert.equal(houseCanAdd(emptyHouse, 'wood'), true, 'Baú vazio aceita qualquer item.');
  assert.equal(houseCanAdd(emptyHouse, 'moeda'), true, 'Baú vazio aceita moeda.');
  assert.equal(houseMaxSlotsFor(emptyHouse, 'wood'), 119);
  assert.equal(houseMaxSlotsFor(emptyHouse, 'moeda'), 120);

  const houseEngine = new GameEngine(() => {}, { seed: 15, headless: true, houseInventory: [] });
  setPlayerAtHouse(houseEngine);
  houseEngine.state.inventory = [{ itemId: 'moeda', quantity: 7 }];
  houseEngine.storeAllBagToHouse();
  assert.deepEqual(houseEngine.state.house.inventory, [{ itemId: 'moeda', quantity: 7 }],
    'O depósito real deve mover as 7 moedas para o Baú vazio.');
  assert.equal(houseEngine.state.inventory.length, 0, 'A bolsa deve ficar vazia após o depósito das moedas.');

  const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const presentationSource = await readFile(new URL('../src/game/itemPresentation.tsx', import.meta.url), 'utf8');
  const matchItemsSource = await readFile(new URL('../src/game/houseMatchItems.ts', import.meta.url), 'utf8');
  const cookingSource = await readFile(new URL('../src/game/cooking.ts', import.meta.url), 'utf8');
  const duoTradeSource = await readFile(new URL('../src/ui/DuoTradeModal.tsx', import.meta.url), 'utf8');
  assert.match(engineSource, /rollCoinDrop\(this\.seed, e\.id\)/);
  assert.match(engineSource, /coinDrops\.map\(drop => \(\{ drop, itemId: 'moeda', amount: 1 \}\)\)/);
  assert.match(engineSource, /coinDrops = this\.state\.coinDrops\.filter\(drop => drop\.age < COIN_DROP_LIFETIME\)/);
  assert.match(engineSource, /HOUSE_NON_COIN_SLOTS, HOUSE_TOTAL_SLOTS, houseCanAdd, houseMaxSlotsFor/);
  assert.doesNotMatch(engineSource, /const HOUSE_NON_COIN_SLOTS\s*=/);
  assert.match(engineSource, /houseCanAdd\(stored, stack\.itemId\)/);
  assert.match(engineSource, /houseCanAdd\(normalizedHouse, stack\.itemId\)/);
  assert.match(engineSource, /maxSlots: houseMaxSlotsFor\(normalizedHouse, stack\.itemId\)/);
  assert.match(engineSource, /private collectCoins\(\)/);
  assert.match(appSource, /a\.itemId === 'moeda' && b\.itemId !== 'moeda'/);
  assert.match(appSource, /Uso: moeda do Market\. Dá lances nos leilões\./);
  assert.match(appSource, /itemId: 'moeda', quantity:/);
  assert.match(appSource, /disabled=\{item\.itemId === 'moeda' && item\.quantity <= 0\}/);
  assert.match(cookingSource, /inventory\.filter\(stack => isCookingIngredient\(stack\.itemId\) && stack\.quantity > 0\)/);
  assert.match(duoTradeSource, /Number\.isSafeInteger\(row\.quantity\) && \(row\.quantity as number\) > 0/);
  assert.match(presentationSource, /base === 'moeda' \? 'Moeda'/);
  assert.match(matchItemsSource, /'moeda'/);
  const coinRollCall = engineSource.slice(engineSource.indexOf('if (rollCoinDrop'), engineSource.indexOf('// O sorteio novo'));
  assert.doesNotMatch(coinRollCall, /this\.random\(/);
  assert.ok(engineSource.indexOf('this.collectCores(); this.collectCoins();') > -1,
    'A coleta de moeda deve seguir a ordem dos núcleos.');
  console.log(`coins smoke: ok; taxa=${(rate * 100).toFixed(4)}%; coleta, bolsa 3x5, Baú reservado e depósito real verificados`);
} finally {
  await server.close();
}
