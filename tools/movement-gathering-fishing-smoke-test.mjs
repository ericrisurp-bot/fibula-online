import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await readFile(new URL('../src/game/engine.ts', import.meta.url), 'utf8');

function methodBody(name) {
  const signature = new RegExp('\\\\bprivate\\\\s+' + name + '\\\\s*\\\\([^)]*\\\\)\\\\s*\\\\{');
  const match = signature.exec(engine);
  assert.ok(match, 'método ' + name + ' deve existir');
  const open = engine.indexOf('{', match.index);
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
assert.match(gather, /this\\.state\\.player\\.moving/,
  'coleta de recursos não pode iniciar enquanto o personagem se move');
assert.match(gather, /this\\.fishingTimer\\s*>\\s*0/,
  'coleta de recursos não pode iniciar durante a pesca');

const knife = methodBody('autoKnife');
assert.match(knife, /this\\.state\\.player\\.moving/,
  'coleta de fauna com a faca não pode iniciar enquanto o personagem se move');
assert.match(knife, /this\\.fishingTimer\\s*>\\s*0/,
  'coleta de fauna não pode iniciar durante a pesca');

const fishing = methodBody('updateFishing');
assert.match(fishing, /treeChopTimer\\s*>\\s*0/);
assert.match(fishing, /rockMineTimer\\s*>\\s*0/);
assert.match(fishing, /cottonHarvestTimer\\s*>\\s*0/);
assert.match(fishing, /knifeSwingTimer\\s*>\\s*0/);
assert.match(fishing, /!gathering/,
  'pesca deve ser bloqueada durante qualquer animação de coleta');

const combat = methodBody('autoAttack');
assert.doesNotMatch(combat, /this\\.state\\.player\\.moving/,
  'a regra nova não pode bloquear ataque durante movimento');
assert.doesNotMatch(combat, /this\\.fishingTimer/,
  'a regra nova não pode alterar o fluxo de combate');

console.log('OK: movimento, coleta e pesca mutuamente bloqueados; rotina de combate sem alterações.');
