import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PATCH_NOTES, PATCH_NOTES_LAST_SEEN_KEY, canOpenAutomaticPatchNotes, checkPatchNotesOnInstall, comparePatchVersions, getPatchNote, getPatchNotesUpTo, markPatchNotesSeen } from '../src/data/patchNotes.ts';

const versions = PATCH_NOTES.map(note => note.version);
assert.deepEqual(versions, [...versions].sort((a, b) => comparePatchVersions(b, a)), 'notas em ordem decrescente');
assert.equal(new Set(versions).size, versions.length, 'versões duplicadas');

const hasExamplePatchNotes = () => PATCH_NOTES.some(note =>
  note.sections.some(section =>
    section.title === 'Exemplo de novidades'
    || section.items.some(item => item.includes('[EXEMPLO]')),
  ),
);
assert.equal(hasExamplePatchNotes(), false, 'notas não podem conter itens ou títulos de exemplo');
// Prova negativa: a guarda detecta um item de exemplo e volta a passar após removê-lo.
PATCH_NOTES.push({
  version: '0.0.0-test',
  date: '2026-12-13',
  sections: [{ title: 'Novidades', items: ['[EXEMPLO] item temporário de teste.'] }],
});
assert.equal(hasExamplePatchNotes(), true, 'detectar item [EXEMPLO] em qualquer versão');
PATCH_NOTES.pop();
assert.equal(hasExamplePatchNotes(), false, 'nenhum item temporário permanece');
for (const note of PATCH_NOTES) {
  assert.match(note.version, /^\d+\.\d+\.\d+$/, 'versão major.minor.patch');
  assert.match(note.date, /^\d{4}-\d{2}-\d{2}$/, 'data AAAA-MM-DD');
  assert.equal(new Date(note.date + 'T00:00:00Z').toISOString().slice(0, 10), note.date, 'data real');
  assert.ok(Array.isArray(note.sections));
  for (const section of note.sections) {
    assert.equal(typeof section.title, 'string');
    assert.ok(Array.isArray(section.items));
    assert.ok(section.items.every(item => typeof item === 'string'));
  }
}
assert.equal(versions[0], '0.2.10', '0.2.10 é a primeira nota');
assert.equal(getPatchNote('0.2.10')?.date, '2027-01-01');
assert.deepEqual(getPatchNote('0.2.10')?.sections.map(section => section.title), ['O que há de novo?', 'Invocação da noite', 'Market', 'Interface']);
assert.deepEqual(getPatchNote('0.2.10')?.sections.flatMap(section => section.items), [
  'Invocar a noite: agora você pode adiantar a noite pela fogueira, no Solo e no Duo.',
  'Refeições prontas agora podem ser vendidas no Market, direto pelo Baú.',
  'Solo: custa 5 carvões da mochila. Duo: só o líder invoca, e custa 10 madeiras da mochila dele.',
  'Só dá para invocar com a fogueira parada, nos primeiros 30 segundos do dia. Depois de invocar, a noite chega em 10 segundos, com o anoitecer gradual.',
  'É preciso ter a casa, a refinaria e a tecelaria construídas.',
  'Se você morrer durante a invocação, o custo não volta. Partidas com noite invocada contam normalmente no Ranking.',
  'A lista agora mostra primeiro os anúncios que terminam antes.',
  'O vendedor é anônimo: o Market não mostra quem está vendendo.',
  'Cards mais limpos: ícone, valor inicial, valor atual e tempo restante. Toque em Detalhes para ver os atributos do item.',
  'Dê ou cubra o lance direto na janela de detalhes, sem precisar fechar nada.',
  'Armas e armaduras agora aparecem com a imagem do item, e os atributos ficam arredondados.',
  'A raridade aparece por cor na borda do ícone, igual ao Baú.',
  'As janelas do Market abrem por cima da página, sem cobrir o fundo.',
  'O título da tela de entrada aparece mais rápido.',
]);
assert.equal(getPatchNote('0.2.9')?.date, '2026-12-27');
assert.deepEqual(getPatchNote('0.2.9')?.sections.map(section => section.title), ['O que há de novo?', 'Como funciona o Market', 'Baú', 'Interface']);
assert.deepEqual(getPatchNote('0.2.9')?.sections.flatMap(section => section.items), [
  'Novo Market: um leilão entre jogadores. Abra pelo botão 🪙 no lobby, logo abaixo do Ranking.',
  'Anuncie materiais, núcleos, ingredientes, armas, armaduras e acessórios direto pelo Baú e pelo Arsenal.',
  'Moeda 🪙: cai dos slimes (0,5% de chance) e fica no primeiro slot do Baú. Ela é usada para dar lances.',
  'Materiais, núcleos fechados e ingredientes são vendidos em pacotes de 5. Você escolhe de 1 a 10 pacotes por anúncio, e o comprador leva o lote inteiro.',
  'Armas, armaduras, acessórios e núcleos abertos são vendidos 1 peça por anúncio.',
  'Itens que voltaram ou foram arrematados, e moedas a receber, ficam na aba Resgate.',
  'As refeições prontas agora aparecem em slots compactos, e refeições idênticas se empilham (×N).',
  'Consumir jabuticaba está desativado por enquanto, até o nível da conta ser ajustado. A jabuticaba continua guardada no seu Baú.',
  'Nova capa na tela de entrada, com o título FÍBULA ONLINE.',
  'Os menus de ação do Arsenal e do Baú ficaram mais compactos.',
  'Market e Ranking têm só o botão Lobby para voltar, e as abas de filtro ficam na parte de baixo.',
]);
assert.equal(getPatchNote('0.2.8')?.date, '2026-12-21');
assert.deepEqual(getPatchNote('0.2.8')?.sections.map(section => section.title), ['O que há de novo?', 'Classes', 'Proficiência']);
assert.deepEqual(getPatchNote('0.2.8')?.sections.flatMap(section => section.items), [
  'Armas, armaduras e acessórios agora são revelados e criados direto pelo Baú, no lobby.',
  'As estações Bigorna, Alfaiataria e Joalheria foram removidas. A Cozinha continua no lobby, com um botão próprio.',
  'Druida: a cura passou a depender do dano causado, o veneno pode se espalhar para até 10 inimigos e a bolinha de cura agora cura uma parte do dano da arma.',
  'Arqueiro: o dano do arco aumentou de 13 para 16 e as flechas passaram a curar um pouco a cada 6 acertos.',
  'O perfil agora mostra o progresso de cada proficiência em porcentagem.',
  'Novo indicador de proficiência na tela durante o jogo: nível e porcentagem aparecem ao treinar, com até 3 ao mesmo tempo, e um combo "+N" ao lado do personagem.',
]);
assert.deepEqual(getPatchNotesUpTo('0.2.9').map(note => note.version), ['0.2.9', '0.2.8', '0.2.7', '0.2.6', '0.2.5']);
assert.deepEqual(getPatchNotesUpTo('0.2.8').map(note => note.version), ['0.2.8', '0.2.7', '0.2.6', '0.2.5']);
assert.equal(getPatchNote('0.2.5')?.version, '0.2.5');
assert.deepEqual(getPatchNote('0.2.6')?.sections.map(section => section.title), ['O que mudou?', 'O que há de novo?', 'Correções', 'Dicas e orientações']);
assert.ok(getPatchNote('0.2.6')?.sections.some(section => section.items.some(item => item.includes('indicador roxo'))), 'orientação da carroça incluída');
assert.deepEqual(getPatchNotesUpTo('0.2.5').map(note => note.version), versions.filter(v => comparePatchVersions(v, '0.2.5') <= 0));
assert.deepEqual(getPatchNotesUpTo('0.2.4'), []);
const originalNoteCount = PATCH_NOTES.length;
PATCH_NOTES.push(
  { version: '0.2.4', date: '2026-12-12', sections: [{ title: 'Anterior', items: ['Nota anterior.'] }] },
  { version: '0.2.6', date: '2026-12-14', sections: [{ title: 'Futura', items: ['Não deve aparecer.'] }] },
);
assert.deepEqual(getPatchNotesUpTo('0.2.5').map(note => note.version), ['0.2.5', '0.2.4']);
PATCH_NOTES.splice(originalNoteCount);

assert.ok(comparePatchVersions('0.10.0', '0.2.9') > 0, 'comparação numérica');
const lobbyReady = {
  lobbyVisible: true, matchActive: false, startVisible: true, openingComplete: true,
  transitioning: false, updateGateBlocked: false, menuOpen: false,
  tutorialOpen: false, otherModalOpen: false,
};
assert.equal(canOpenAutomaticPatchNotes(lobbyReady), true);
assert.equal(canOpenAutomaticPatchNotes({ ...lobbyReady, matchActive: true, lobbyVisible: false }), false, 'não abrir durante a partida');
assert.equal(canOpenAutomaticPatchNotes({ ...lobbyReady, otherModalOpen: true }), false, 'não sobrepor outro modal');
assert.equal(canOpenAutomaticPatchNotes({ ...lobbyReady, updateGateBlocked: true }), false, 'aguardar UpdateGate');
assert.equal(canOpenAutomaticPatchNotes({ ...lobbyReady, tutorialOpen: true }), false, 'aguardar tutorial');


const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
  };
};
// Primeira instalação: grava silenciosamente e não abre.
const firstInstallStorage = memoryStorage();
assert.equal(checkPatchNotesOnInstall('0.2.5', firstInstallStorage), null);
assert.equal(firstInstallStorage.getItem(PATCH_NOTES_LAST_SEEN_KEY), '0.2.5');
// A versão instalada 0.2.7 continua recebendo somente a nota 0.2.7, nunca a 0.2.8.
const previousVersionStorage = memoryStorage();
previousVersionStorage.setItem(PATCH_NOTES_LAST_SEEN_KEY, '0.2.6');
assert.equal(checkPatchNotesOnInstall('0.2.7', previousVersionStorage)?.version, '0.2.7');
assert.equal(getPatchNote('0.2.7')?.version, '0.2.7');
assert.equal(checkPatchNotesOnInstall('0.2.8', previousVersionStorage)?.version, '0.2.8', '0.2.8 abre somente quando essa é a versão instalada');
// Atualização: abre exatamente a nota da versão instalada.
const upgradeStorage = memoryStorage();
upgradeStorage.setItem(PATCH_NOTES_LAST_SEEN_KEY, '0.2.9');
assert.equal(checkPatchNotesOnInstall('0.2.10', upgradeStorage)?.version, '0.2.10');
upgradeStorage.setItem(PATCH_NOTES_LAST_SEEN_KEY, '0.2.4');
assert.equal(checkPatchNotesOnInstall('0.2.5', upgradeStorage)?.version, '0.2.5');
// Fechar marca a versão; no próximo carregamento não abre novamente.
markPatchNotesSeen('0.2.5', upgradeStorage);
assert.equal(checkPatchNotesOnInstall('0.2.5', upgradeStorage), null);
// Versão sem nota não abre e não altera o último registro visto.
upgradeStorage.setItem(PATCH_NOTES_LAST_SEEN_KEY, '0.2.4');
assert.equal(checkPatchNotesOnInstall('99.0.0', upgradeStorage), null);
assert.equal(upgradeStorage.getItem(PATCH_NOTES_LAST_SEEN_KEY), '0.2.4');
// Falhas de localStorage são toleradas.
const brokenStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
assert.equal(checkPatchNotesOnInstall('0.2.5', brokenStorage), null);
markPatchNotesSeen('0.2.5', brokenStorage);

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const modal = readFileSync(new URL('../src/ui/PatchNotesModal.tsx', import.meta.url), 'utf8');
const data = readFileSync(new URL('../src/data/patchNotes.ts', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../src/ui/LobbyMenu.tsx', import.meta.url), 'utf8');
assert.match(app, /checkPatchNotesOnInstall\(version, window\.localStorage\)/);
assert.match(app, /markPatchNotesSeen\(installedPatchVersion, window\.localStorage\)/);
assert.match(app, /CapacitorApp\.getInfo\(\)/);
assert.match(app, /Capacitor\.isNativePlatform\(\)/);
assert.match(app, /setPatchNotesOpen\(true\)/);
assert.match(app, /if \(!pendingAutomaticPatchNotes \|\| !installedPatchVersion \|\| patchNotesOpen \|\| updateGateBlocked\) return;/);
assert.doesNotMatch(app, /canOpenAutomaticPatchNotes/);
assert.match(app, /patchNotesOpen \|\| updateGateBlocked/);
assert.match(app, /openPatchNotesManually/);
assert.match(app, /aria-modal="true"/);
assert.match(app, /getPatchNotesUpTo\(patchNotesCurrent\.version\)/);
assert.match(menu, /Novidades/);
assert.match(modal, /Notas de atualização da versão/);
assert.match(modal, /Acompanhe o que há de novo e o que mudou no Fíbula Online/);
assert.match(modal, /role="dialog"/);
assert.match(modal, /aria-label="Fechar notas de atualização"/);
assert.match(data, /Dicas e orientações/);
assert.match(modal, /aria-modal="true"/);
assert.match(modal, /event\.key === 'Escape'/);
assert.doesNotMatch(modal, /dangerouslySetInnerHTML/);
console.log('Patch notes smoke test: OK');
