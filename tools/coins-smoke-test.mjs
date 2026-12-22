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
  const { COIN_DROP_CHANCE, COIN_DROP_LIFETIME, rollCoinDrop } = await server.ssrLoadModule('/src/game/coins.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { addToInventory } = await server.ssrLoadModule('/src/game/inventory.ts');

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
  assert.ok(rate >= 0.0035 && rate <= 0.0045,
    `Taxa de moeda fora de 0,35%-0,45%: ${(rate * 100).toFixed(4)}%`);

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

  const fullHouse = Array.from({ length: 119 }, (_, index) => ({ itemId: `legacy_item_${index}`, quantity: 1 }));
  const houseEngine = new GameEngine(() => {}, { seed: 15, headless: true, houseInventory: fullHouse });
  setPlayerAtHouse(houseEngine);
  houseEngine.state.inventory = [{ itemId: 'moeda', quantity: 7 }];
  houseEngine.storeAllBagToHouse();
  assert.equal(houseEngine.state.house.inventory.length, 120);
  assert.equal(houseEngine.state.house.inventory.find(item => item.itemId === 'moeda')?.quantity, 7);
  assert.equal(houseEngine.state.inventory.length, 0, 'Moeda deve ser aceita no slot reservado do Baú.');
  houseEngine.state.inventory = [{ itemId: 'item_120_diferente', quantity: 1 }];
  houseEngine.storeAllBagToHouse();
  assert.deepEqual(houseEngine.state.inventory, [{ itemId: 'item_120_diferente', quantity: 1 }],
    'O 120º item diferente não pode ocupar o slot reservado à moeda.');

  const cartHouseEngine = new GameEngine(() => {}, { seed: 16, headless: true, houseInventory: fullHouse });
  setPlayerAtHouse(cartHouseEngine);
  cartHouseEngine.state.cart.carried = true;
  cartHouseEngine.state.cart.inventory = [{ itemId: 'moeda', quantity: 9 }];
  cartHouseEngine.storeAllBagToHouse();
  assert.equal(cartHouseEngine.state.house.inventory.find(item => item.itemId === 'moeda')?.quantity, 9,
    'O fluxo de depósito da carroça também deve aceitar moeda no slot reservado.');

  const engineSource = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const presentationSource = await readFile(new URL('../src/game/itemPresentation.tsx', import.meta.url), 'utf8');
  const matchItemsSource = await readFile(new URL('../src/game/houseMatchItems.ts', import.meta.url), 'utf8');
  assert.match(engineSource, /rollCoinDrop\(this\.seed, e\.id\)/);
  assert.match(engineSource, /coinDrops\.map\(drop => \(\{ drop, itemId: 'moeda', amount: 1 \}\)\)/);
  assert.match(engineSource, /coinDrops = this\.state\.coinDrops\.filter\(drop => drop\.age < COIN_DROP_LIFETIME\)/);
  assert.match(engineSource, /HOUSE_NON_COIN_SLOTS = 119/);
  assert.match(engineSource, /private collectCoins\(\)/);
  assert.match(appSource, /a\.itemId === 'moeda' && b\.itemId !== 'moeda'/);
  assert.match(appSource, /Uso: moeda do Market\. Dá lances nos leilões\./);
  assert.match(appSource, /itemId: 'moeda', quantity:/);
  assert.match(presentationSource, /base === 'moeda' \? 'Moeda'/);
  assert.match(matchItemsSource, /'moeda'/);
  const coinRollCall = engineSource.slice(engineSource.indexOf('if (rollCoinDrop'), engineSource.indexOf('// O sorteio novo'));
  assert.doesNotMatch(coinRollCall, /this\.random\(/);
  assert.ok(engineSource.indexOf('this.collectCores(); this.collectCoins();') > -1,
    'A coleta de moeda deve seguir a ordem dos núcleos.');
  console.log(`coins smoke: ok; taxa=${(rate * 100).toFixed(4)}%; coleta, bolsa 3x5, Baú e carroça verificados`);
} finally {
  await server.close();
}
