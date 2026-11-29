import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile('src/App.tsx', 'utf8');
const duoStart = app.indexOf('const duoSelectedClass =');
assert.notEqual(duoStart, -1, 'início da seleção de classe do Duo deve existir');
const duoEnd = app.indexOf('engine.configureCooperativeMatch', duoStart);
assert.notEqual(duoEnd, -1, 'configuração cooperativa deve existir após selecionar a classe');
const duoSetup = app.slice(duoStart, duoEnd);

const orderedCalls = [
  'engine.setClass(duoSelectedClass)',
  'prepareEquippedWeaponForClass(engine, duoSelectedClass)',
  'engine.setEquippedArmors(equippedArmorsRef.current[duoSelectedClass] ?? {})',
  'engine.setEquippedAccessories(accessoryListReady ? equippedAccessoriesRef.current[duoSelectedClass] ?? {} : {})',
];
let previousIndex = -1;
for (const call of orderedCalls) {
  const index = duoSetup.indexOf(call);
  assert.ok(index > previousIndex, `chamada ausente ou fora de ordem no início Duo: ${call}`);
  previousIndex = index;
}
assert.match(duoSetup, /if \(CONFIG\.rulesV2\.armorCraftingEnabled\) engine\.setEquippedArmors/,
  'armaduras devem respeitar a configuração atual de criação de armaduras');
assert.match(duoSetup, /engine\.setEquippedAccessories\(accessoryListReady \?/,
  'acessórios devem respeitar o estado de carregamento atual');

console.log('OK: o Duo aplica classe, arma, armaduras e acessórios da classe primária antes de configurar o motor cooperativo.');
