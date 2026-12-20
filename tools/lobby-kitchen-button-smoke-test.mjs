import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
console.log('lobby-kitchen-button smoke test OK');
