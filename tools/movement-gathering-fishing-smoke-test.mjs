import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');

function methodBody(name) {
  const marker = 'private ' + name + '(';
  const start = engine.indexOf(marker);
  assert.ok(start >= 0, 'método ' + name + ' deve existir');
  const open = engine.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < engine.length; i += 1) {
    if (engine[i] === '{') depth += 1;
    else if (engine[i] === '}') {
      depth -= 1;
      if (depth === 0) return engine.slice(open + 1, i);
    }
  }
  assert.fail('corpo do método ' + name + ' não foi fechado');
}

const gather = methodBody('autoGather');
assert.ok(gather.includes('this.state.player.moving'),
  'coleta de recursos não pode iniciar enquanto o personagem se move');
assert.ok(gather.includes('this.fishingTimer > 0'),
  'coleta de recursos não pode iniciar durante a pesca');

const knife = methodBody('autoKnife');
assert.ok(knife.includes('this.state.player.moving'),
  'coleta de fauna com a faca não pode iniciar enquanto o personagem se move');
assert.ok(knife.includes('this.fishingTimer > 0'),
  'coleta de fauna não pode iniciar durante a pesca');

const fishing = methodBody('updateFishing');
for (const timer of ['treeChopTimer', 'rockMineTimer', 'cottonHarvestTimer', 'knifeSwingTimer']) {
  assert.ok(fishing.includes('this.state.' + timer + ' > 0'),
    'pesca deve ser bloqueada durante ' + timer);
}
assert.ok(fishing.includes('!gathering'),
  'pesca deve ser bloqueada durante qualquer animação de coleta');

const combat = methodBody('autoAttack');
assert.ok(!combat.includes('this.state.player.moving'),
  'a regra nova não pode bloquear ataque durante movimento');
assert.ok(!combat.includes('this.fishingTimer'),
  'a regra nova não pode alterar o fluxo de combate');

console.log('OK: movimento, coleta e pesca mutuamente bloqueados; rotina de combate sem alterações.');
