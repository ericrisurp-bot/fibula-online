import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf8');
const preview = readFileSync('src/ui/ForgeProductionPreview.tsx', 'utf8');

// O botão do lobby que ficava no lugar da Oficina agora abre a Cozinha.
const start = app.indexOf('<div className="lobby-workshop">');
assert.ok(start > 0, 'o contêiner lobby-workshop deve continuar existindo (layout do lobby)');
const block = app.slice(start, app.indexOf('</div>', start));
assert.ok(block.includes("openStation('fogao')"), 'o botão deve abrir a estação fogao');
assert.ok(block.includes('aria-label="Abrir Cozinha"'));
assert.ok(block.includes('COZINHA'));
assert.equal(block.includes("openStation('bigorna')"), false, 'o botão não abre mais a Bigorna');
assert.equal(block.includes('OFICINA'), false);
assert.equal(app.includes('Abrir Oficina: Bigorna'), false);
assert.ok(block.includes('lobby-workshop-trigger'), 'mantém a classe usada pelo CSS e pelo teste de layout');

// O modal de "fabricado" não manda mais fechar uma oficina que o jogador nem abriu.
for (const station of ['Bigorna', 'Alfaiataria', 'Joalheria']) {
  assert.equal(preview.includes('Feche a ' + station), false, 'texto antigo de ' + station);
}
assert.ok(preview.includes('Armadura salva no Arsenal.'));
assert.ok(preview.includes('Acessório salvo no Arsenal.'));
assert.ok(preview.includes('Arma salva no Arsenal.'));

 // Barra da Cozinha: apenas Lobby, ancorado na célula da direita.
 assert.ok(stationNav.includes('const STATION_NAV_ORDER: StationRouteId[] = [];'), 'a barra não lista estações até a Estufa existir');
 assert.ok(stationNav.includes('station-nav-lobby') && stationNav.includes('>Lobby</button>'), 'o botão Lobby permanece na barra');
 assert.ok(stationNav.includes("fogao: 'Cozinha'"), 'STATION_LABELS preserva o nome da Cozinha');
assert.equal((stationNav.match(/const STATION_NAV_ORDER: StationRouteId\\[\\] = \\[\\];/) ?? []).length, 1, 'a lista vazia impede a renderização de Cozinha na barra');
 const stationNavCss = style.slice(style.indexOf('.station-nav {'), style.indexOf('.side-nav {'));
 assert.ok(stationNavCss.includes('left:auto;'), 'station-nav não deve ter âncora à esquerda');
 assert.ok(stationNavCss.includes('right:6px;'), 'station-nav fica ancorada à direita');
 assert.ok(stationNavCss.includes('width:calc((100vw - 12px) / 5);'), 'station-nav ocupa uma célula');
 assert.ok(app.includes("openStation('fogao')") && app.includes('COZINHA'), 'o botão COZINHA do lobby continua abrindo fogao');

// Etapa 5b: a Bigorna foi apagada de vez (criar arma/armadura é pelo Baú).
const stationRoute = readFileSync('src/ui/stationRoute.ts', 'utf8');
const stationNav = readFileSync('src/ui/StationNav.tsx', 'utf8');
const style = readFileSync('src/style.css', 'utf8');
const coreDetail = readFileSync('src/ui/CoreDetail.tsx', 'utf8');
assert.equal(existsSync('src/ui/ForgeScene.tsx'), false, 'ForgeScene foi removida');
assert.equal(app.includes("'bigorna'"), false, 'App.tsx não referencia mais a estação bigorna');
assert.equal(app.includes('craftAnvil'), false);
assert.equal(app.includes('anvilArmor'), false);
assert.equal(app.includes('ForgeScene'), false);
assert.equal(stationRoute.includes('bigorna'), false, 'rota /bigorna removida');
assert.equal(stationNav.includes('Bigorna'), false, 'aba Bigorna removida');
assert.equal(app.includes('Leve à Joalheria para revelar'), false);
assert.ok(app.includes('openBauCraft') && app.includes('openBauArmorCraft') && app.includes('openBauAccessoryCraft'), 'criação continua pelo Baú');
// Etapa 5c: a Alfaiataria foi apagada de vez (armadura é criada pelo Baú).
for (const file of ['TailorScene', 'TailorCraftSlots', 'ArmorCraftPanel']) {
  assert.equal(existsSync('src/ui/' + file + '.tsx'), false, file + ' foi removido');
}
assert.equal(app.includes("'costura'"), false, 'App.tsx não referencia mais a estação costura');
assert.equal(app.includes('craftTailorArmor'), false);
assert.equal(app.includes('TailorScene'), false);
assert.equal(app.includes('Tailor'), false);
assert.equal(stationRoute.includes('costura'), false, 'rota /alfaiataria removida');
assert.equal(stationRoute.includes('alfaiataria'), false);
assert.equal(stationNav.includes('Alfaiataria'), false, 'aba Alfaiataria removida');
// Etapa 5d: a Joalheria foi apagada; revelação e criação continuam pelo Baú.
assert.equal(existsSync('src/ui/JewelryScene.tsx'), false, 'JewelryScene foi removida');
assert.equal(app.includes("'joalheria'"), false, 'App.tsx não referencia mais a estação joalheria');
assert.equal(app.includes('JewelryScene'), false);
assert.equal(app.includes('selectedJewelryCoreId'), false);
assert.equal(app.includes('jewelryActionBusy'), false);
assert.equal(app.includes('openBauCoreActions'), false);
assert.equal(app.includes('coreDetailOpen'), false);
assert.equal(app.includes('stationChestInventory'), false);
assert.equal(app.includes('revealCoreFromChest'), false);
assert.equal(app.includes('craftAccessoryFromChest'), false);
assert.ok(app.includes('revealClosedCoreOnServer'), 'revelação continua usando o RPC compartilhado pelo Baú');
assert.equal(stationRoute.includes('joalheria'), false, 'rota /joalheria removida');
assert.equal(stationNav.includes('Joalheria'), false, 'aba Joalheria removida');
assert.equal(coreDetail.includes('Joalheria'), false, 'CoreDetail não menciona mais a Joalheria');
assert.equal((app.match(/jewelry-closed:/g) ?? []).length, 4, 'as quatro compatibilidades jewelry-closed do Baú são preservadas');

// Etapa 5e: restos das estações apagadas.
assert.equal(app.includes('productionCore'), false, 'menu de núcleo de estação removido');
assert.equal(app.includes('coreArmorTypes'), false);
const weaponsClient = readFileSync('src/game/weapons.ts', 'utf8');
assert.equal(weaponsClient.includes('Bigorna'), false, 'textos do cliente de armas não citam a Bigorna');

console.log('lobby-kitchen-button smoke test OK');
