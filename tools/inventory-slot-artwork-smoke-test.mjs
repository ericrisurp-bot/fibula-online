import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

try {
  const { itemHasOwnArtwork } = await server.ssrLoadModule('/src/game/itemPresentation.tsx');
  const app = readFileSync('src/App.tsx', 'utf8');

  assert.equal(itemHasOwnArtwork('wood'), true, 'material com PNG deve ser reconhecido como arte própria');
  assert.equal(itemHasOwnArtwork('jabuticaba'), true, 'ingrediente com PNG deve ser reconhecido como arte própria');
  assert.equal(itemHasOwnArtwork('tilapia'), true, 'peixe com PNG deve ser reconhecido como arte própria');
  assert.equal(itemHasOwnArtwork('core:weapon:arco:normal'), true, 'núcleo com PNG deve ser reconhecido como arte própria');
  assert.equal(itemHasOwnArtwork('moeda'), false, 'emoji não deve ser tratado como imagem própria');
  assert.equal(itemHasOwnArtwork('item-sem-sprite'), false, 'placeholder genérico deve manter o nome');

  const bag = app.match(/\{item\?<>[\s\S]*?bag-discard-button/);
  assert.ok(bag, 'slot da Mochila deve existir');
  assert.match(bag[0], /!itemHasOwnArtwork\(item\.itemId\)&&<small>\{itemLabel\(item\.itemId\)\}<\/small>/, 'Mochila esconde o nome só quando há arte');
  assert.match(app, /aria-label=\{item\?\`\$\{itemLabel\(item\.itemId\)\} ×\$\{item\.quantity\}/, 'Mochila mantém nome e quantidade acessíveis');
  assert.match(app, /title=\{item\?itemLabel\(item\.itemId\)/, 'Mochila mantém nome no title');

  assert.match(app, /aria-label=\{\`Retirar \$\{itemLabel\(item\.itemId\)\} ×\$\{item\.quantity\} do carrinho para a mochila\`\}/, 'Carroça mantém nome no aria-label');
  assert.match(app, /!itemHasOwnArtwork\(item\.itemId\)&&<small>\{itemLabel\(item\.itemId\)\}<\/small>/, 'Carroça esconde o nome só quando há arte');
  assert.match(app, /title=\{\`Retirar \$\{itemLabel\(item\.itemId\)\} ×\$\{item\.quantity\} para a mochila\`\}/, 'Carroça mantém nome no title');

  assert.match(app, /aria-label=\{\`\$\{itemLabel\(item\.itemId\)\} ×\$\{item\.quantity\}: abrir ações\`\}/, 'Baú mantém nome e quantidade no aria-label');
  assert.match(app, /title=\{\`\$\{itemLabel\(item\.itemId\)\} ×\$\{item\.quantity\}\`\}/, 'Baú mantém nome no title');
  assert.match(app, /!itemHasOwnArtwork\(item\.itemId\)&&parseCoreItemId\(item\.itemId\)\?\.kind !== 'closed' && <small>\{itemLabel\(item\.itemId\)\}<\/small>/, 'Baú esconde o nome só quando há arte e preserva regra de núcleo fechado');

  const detailsStart = app.indexOf('const bauItemDetails =');
  assert.ok(detailsStart >= 0 && app.slice(detailsStart, detailsStart + 1400).includes('itemLabel'), 'detalhes do Baú continuam disponíveis');
  assert.match(app, /<small>\{itemLabel\(item\.itemId\)\}<\/small>/, 'itens sem arte continuam exibindo o nome');
  console.log('Slots de Mochila, Carroça e Baú: arte própria sem nome visível; fallback com nome e acessibilidade preservados');
} finally {
  await server.close();
}
