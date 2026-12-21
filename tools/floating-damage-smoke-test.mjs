import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const haloSource = await readFile(new URL('../src/game/healingHaloCache.ts', import.meta.url), 'utf8');
  assert.deepEqual(CONFIG.floatingText, { groupRadiusX: 44, groupMaxAge: 0.5, slotSpacing: 24, maxActive: 60, accumulateWindow: 0.4 });

  // Dano de inimigo agora é escalado pela magnitude (0,75 + log10(dano) × 0,2, limitado a 0,75–1,25).
  const magnitudeScale = amount => Math.min(1.25, Math.max(0.75, 0.75 + Math.log10(Math.max(1, amount)) * 0.2));
  const create = seed => new GameEngine(() => {}, { seed, headless: true });
  const batch = (game, callback) => {
    game.updatingFloatingDamage = true;
    callback();
    game.updatingFloatingDamage = false;
    game.layoutFloatingDamageBatch();
  };

  const simultaneous = create(0xF10A7);
  batch(simultaneous, () => {
    simultaneous.addFloatingLabel(500, 400, '+8', '#4dff82');
    simultaneous.addFloatingDamage(500, 400, 30, '#ff4545');
  });
  const largest = simultaneous.state.floatingDamage.find(item => item.slot === 0);
  const smaller = simultaneous.state.floatingDamage.find(item => item.slot === 1);
  assert.equal(largest.amount, 30, 'maior dano deve ser ordenado primeiro mesmo criado depois do rótulo de cura');
  assert.equal(largest.slot, 0);
  assert.ok(Math.abs(largest.scale - magnitudeScale(30)) < 1e-9, 'slot 0 preserva a escala cheia (com a escala por magnitude)');
  assert.equal(smaller.label, '+8');
  assert.equal(smaller.slot, 1);
  assert.ok(Math.abs(smaller.y - largest.y) >= CONFIG.floatingText.slotSpacing * 0.85);
  assert.ok(smaller.scale < largest.scale, 'número inferior deve usar fonte menor');
  assert.equal(smaller.color, '#4dff82');
  assert.match(appSource, /effect\.color === '#4dff82' && effect\.label\?\.startsWith\('\+'\)/, 'o halo continua reconhecendo rótulos verdes +N');
  assert.match(haloSource, /HEALING_HALO_DURATION = 0\.35/);
  simultaneous.stop();

  const numericLabels = create(0xA110);
  batch(numericLabels, () => {
    numericLabels.addFloatingLabel(520, 420, '+8', '#4dff82');
    numericLabels.addFloatingLabel(520, 420, '+30', '#4dff82');
    numericLabels.addFloatingLabel(520, 420, 'Vem!', '#f5b82e');
  });
  assert.equal(numericLabels.state.floatingDamage.find(item => item.slot === 0)?.label, '+30',
    'rótulos numéricos de cura também ordenam pelo valor exibido');
  assert.equal(numericLabels.state.floatingDamage.find(item => item.slot === 2)?.label, 'Vem!',
    'rótulos sem valor preservam a ordem de criação depois dos valores numéricos');
  numericLabels.stop();

  const delayed = create(0xD31A);
  delayed.addFloatingDamage(700, 500, 30, '#ff4545');
  delayed.state.floatingDamage[0].age = 0.3;
  delayed.addFloatingLabel(700, 500, '+8', '#4dff82');
  const [first, second] = delayed.state.floatingDamage;
  assert.equal(second.slot, 1, 'o segundo número deve escolher o próximo slot livre após 0,3 s');
  for (let elapsed = 0; elapsed <= 0.72; elapsed += 0.04) {
    const firstY = first.y - Math.min(1, (first.age + elapsed) / first.duration) * 46;
    const secondY = second.y - Math.min(1, (second.age + elapsed) / second.duration) * 46;
    assert.ok(Math.abs(firstY - secondY) >= CONFIG.floatingText.slotSpacing * 0.85,
      'números com 0,3 s de diferença não podem se cruzar durante a animação');
  }
  delayed.stop();

  const distant = create(0xD157);
  batch(distant, () => {
    distant.addFloatingDamage(100, 200, 30, '#ff4545');
    distant.addFloatingDamage(145, 200, 8, '#4dff82');
  });
  assert.equal(distant.state.floatingDamage[0].slot, 0);
  assert.equal(distant.state.floatingDamage[1].slot, 0, 'alvos separados por mais de 44 px não interagem');
  assert.equal(distant.state.floatingDamage[1].x, 145);
  distant.stop();

  const explosion = create(0xE4010);
  batch(explosion, () => {
    for (let amount = 1; amount <= 10; amount++) explosion.addFloatingDamage(900 + amount * 3, 600, amount, '#9c8be8');
  });
  const explosionBySlot = [...explosion.state.floatingDamage].sort((a, b) => a.slot - b.slot);
  assert.equal(explosionBySlot.length, 5, 'dez slimes atingidos devem gerar no máximo cinco números');
  assert.equal(explosionBySlot.reduce((total, item) => total + item.amount, 0), 55,
    'os cinco números devem preservar todo o dano causado aos dez slimes');
  assert.deepEqual(explosionBySlot.map(item => item.slot), [0, 1, 2, 3, 4]);
  assert.ok(explosionBySlot[4].scale < explosionBySlot[0].scale,
    'os totais menores devem continuar usando fontes menores');
  assert.ok(explosionBySlot.every(item => item.playerTextKind === undefined),
    'dano causado aos slimes não deve ser ancorado no jogador');
  explosion.stop();

  const specialScales = create(0x5CA1E);
  specialScales.addFloatingDamage(1300, 700, 12, '#d7b66e', 2 / 3);
  assert.equal(specialScales.state.floatingDamage[0].scale, 2 / 3, 'escala 2/3 existente permanece intacta no slot 0');
  specialScales.addFloatingLabel(1500, 700, 'rótulo', '#f5b82e', 0.62, 3);
  const treeLabel = specialScales.state.floatingDamage[1];
  assert.equal(treeLabel.scale, 0.62, 'escala especial 0,62 permanece intacta');
  assert.equal(treeLabel.duration, 3, 'duração longa do rótulo permanece intacta');
  specialScales.stop();

  const healing = create(0xAEA1);
  healing.state.player.maxHp = 100;
  healing.state.player.hp = 50;
  assert.equal(healing.healPlayer(8, 'druid-orb'), 8);
  assert.equal(healing.state.floatingDamage[0].label, '+8');
  assert.equal(healing.state.floatingDamage[0].color, '#4dff82', 'rótulo verde da cura permanece intacto');
  healing.stop();

  const playerDamage = create(0xD06A6E);
  const player = playerDamage.state.player;
  for (let hit = 0; hit < 5; hit += 1) {
    playerDamage.addFloatingDamage(player.x, player.y - CONFIG.player.radius * 1.8, 7, '#ff4545', 1, true);
    const accumulated = playerDamage.state.floatingDamage.find(item => item.playerTextKind === 'damage');
    if (hit < 4) accumulated.age += 0.05;
  }
  assert.equal(playerDamage.state.floatingDamage.length, 1, 'cinco golpes em 0,2 s devem virar um único número');
  const received = playerDamage.state.floatingDamage[0];
  assert.equal(received.amount, 35, 'o número de dano recebido deve somar os cinco golpes');
  assert.equal(received.playerTextKind, 'damage');
  assert.equal(received.offsetX, 0, 'dano do jogador não recebe deslocamento horizontal');
  assert.equal(received.pulseRemaining, 0.12, 'cada acúmulo reinicia o pulso curto sem criar outro rótulo');
  player.x += 125;
  player.y += 80;
  assert.equal(player.x + received.offsetX, player.x, 'a coordenada horizontal renderizada acompanha o jogador');
  assert.match(appSource, /damage\.playerTextKind \? s\.player\.x \+ \(damage\.offsetX \?\? 0\) : damage\.x/);
  assert.match(appSource, /s\.player\.y \+ \(damage\.offsetY \?\? 0\) \+ damage\.slot \* CONFIG\.floatingText\.slotSpacing/);
  playerDamage.stop();

  const separatedDamage = create(0xD06A6F);
  const separatedPlayer = separatedDamage.state.player;
  separatedDamage.addFloatingDamage(separatedPlayer.x, separatedPlayer.y - CONFIG.player.radius * 1.8, 6, '#ff4545', 1, true);
  separatedDamage.state.floatingDamage[0].age = CONFIG.floatingText.accumulateWindow + 0.001;
  separatedDamage.addFloatingDamage(separatedPlayer.x, separatedPlayer.y - CONFIG.player.radius * 1.8, 9, '#ff4545', 1, true);
  assert.equal(separatedDamage.state.floatingDamage.length, 2, 'golpes após 0,4 s devem criar números diferentes');
  assert.ok(separatedDamage.state.floatingDamage.every(item => item.playerTextKind === 'damage' && item.offsetX === 0));
  separatedDamage.stop();

  const proficiencyCombos = create(0xC0B0);
  proficiencyCombos.state.player.x = 800;
  proficiencyCombos.state.player.y = 600;
  proficiencyCombos.state.weapon = 'espada';
  proficiencyCombos.setProficiencyTotal('espada', 1000);
  proficiencyCombos.setProficiencyTotal('machado_madeira', 1000);
  proficiencyCombos.addFloatingDamage(900, 500, 12, '#ffffff');
  let combatCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-combat');
  assert.equal(combatCombo?.label, '+1', 'cada hit causado deve iniciar o combo de combate em +1');
  assert.equal(combatCombo?.color, '#9c8be8', 'combo de combate usa roxo');
  assert.equal(combatCombo?.offsetX, -28, 'combo de combate fica acima e à esquerda do personagem');
  assert.equal(combatCombo?.duration, 2.45, 'combo permanece visível por 2 s e usa 0,45 s para desaparecer');
  for (let hit = 0; hit < 4; hit += 1) {
    combatCombo!.age = 0.2;
    proficiencyCombos.addFloatingDamage(900, 500, 12, '#ffffff');
    combatCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-combat');
  }
  assert.equal(combatCombo?.label, '+5', 'cinco hits consecutivos atualizam o mesmo balão');
  assert.equal(combatCombo?.scale, 1.34, 'o quinto hit alcança o quinto tamanho de fonte');
  assert.equal(proficiencyCombos.state.floatingDamage.filter(item => item.playerTextKind === 'proficiency-combat').length, 1,
    'combo atualiza o próprio balão em vez de empilhar números');
  proficiencyCombos.recordProficiency('machado_madeira');
  const survivalCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-survival');
  assert.equal(survivalCombo?.label, '+1', 'ação de sobrevivência válida inicia combo separado');
  assert.equal(survivalCombo?.color, '#f5b82e', 'combo de sobrevivência usa amarelo');
  assert.equal(survivalCombo?.offsetX, 28, 'combo de sobrevivência fica no lado oposto ao combate');
  assert.equal(proficiencyCombos.state.proficiencyActivity.length, 2, 'combate e ferramenta podem exibir progresso ao mesmo tempo');
  assert.ok(proficiencyCombos.state.proficiencyActivity.every(item => item.remainingSeconds === 1), 'indicadores visíveis duram 1 segundo');
  assert.equal(proficiencyCombos.state.proficiencyActivity[0]?.key, 'espada', 'combate ocupa sempre a primeira linha');
  assert.ok((proficiencyCombos.state.proficiencyActivity[0]?.level ?? 0) > 0, 'o nível atual de combate aparece acima do nível inicial');
  assert.ok((proficiencyCombos.state.proficiencyActivity[1]?.level ?? 0) > 0, 'o nível atual de sobrevivência aparece acima do nível inicial');
  assert.equal(proficiencyCombos.state.proficiencyActivity[0]?.level, proficiencyCombos.getProficiencyProgress('espada').level,
    'nível exibido é o mesmo nível derivado do contador real de combate');
  assert.equal(proficiencyCombos.state.proficiencyActivity[1]?.level, proficiencyCombos.getProficiencyProgress('machado_madeira').level,
    'nível exibido é o mesmo nível derivado do contador real de sobrevivência');
  proficiencyCombos.recordWeaponKillProficiency('espada');
  assert.equal(proficiencyCombos.state.proficiencyActivity[0]?.progressRatio, proficiencyCombos.getProficiencyProgress('espada').progressRatio,
    'o indicador de combate é atualizado imediatamente após os pontos reais da eliminação serem contabilizados');
  proficiencyCombos.recordProficiency('picareta');
  assert.equal(proficiencyCombos.state.proficiencyActivity.length, 3, 'três ações ficam ativas simultaneamente');
  proficiencyCombos.recordProficiency('foice_mao');
  assert.equal(proficiencyCombos.state.proficiencyActivity.length, 4, 'a quarta ação permanece na fila em vez de ser descartada');
  assert.deepEqual(proficiencyCombos.state.proficiencyActivity.map(item => item.key),
    ['espada', 'machado_madeira', 'picareta', 'foice_mao'], 'combate fica no topo e sobrevivência preserva a ordem de chegada');
  assert.deepEqual(proficiencyCombos.state.proficiencyActivity.slice(0, 3).map(item => item.remainingSeconds),
    [1, 1, 1], 'somente os três primeiros indicadores contam o tempo de exibição');
  assert.equal(proficiencyCombos.state.proficiencyActivity[3]?.remainingSeconds, 0, 'a quarta ação aguarda sem perder seu tempo de exibição');
  for (let frame = 0; frame < 25; frame += 1) proficiencyCombos.step(0.04);
  assert.deepEqual(proficiencyCombos.state.proficiencyActivity.map(item => item.key), ['foice_mao'],
    'a ação enfileirada aparece depois que as três anteriores desaparecem');
  assert.equal(proficiencyCombos.state.proficiencyActivity[0]?.remainingSeconds, 1, 'o tempo da ação em fila começa somente quando ela aparece');
  assert.ok(survivalCombo!.offsetY < -CONFIG.player.radius * 3.15, 'combos ficam um pouco mais acima do personagem');
  assert.notEqual(survivalCombo?.offsetX, combatCombo?.offsetX, 'combos simultâneos usam posições horizontais diferentes');
  combatCombo!.age = 1.9;
  proficiencyCombos.addFloatingDamage(900, 500, 12, '#ffffff');
  combatCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-combat');
  assert.equal(combatCombo?.label, '+6', 'hit antes de 2 s mantém o combo');
  assert.equal(combatCombo?.age, 0, 'novo hit reinicia o tempo de desaparecimento');
  combatCombo!.age = 2.1;
  proficiencyCombos.addFloatingDamage(900, 500, 12, '#ffffff');
  combatCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-combat');
  assert.equal(combatCombo?.label, '+1', 'hit após 2 s sem ação reinicia em +1');
  combatCombo!.age = 3.46;
  proficiencyCombos.state.floatingDamage = proficiencyCombos.state.floatingDamage.filter(item => item.age < item.duration);
  proficiencyCombos.addFloatingDamage(900, 500, 12, '#ffffff');
  combatCombo = proficiencyCombos.state.floatingDamage.find(item => item.playerTextKind === 'proficiency-combat');
  assert.equal(combatCombo?.label, '+1', 'após 2 s sem hit o próximo combo recomeça em +1');
  assert.match(appSource, /1 \+ 0\.24 \* \(pulseProgress/);
  proficiencyCombos.stop();
  const playerHealing = create(0x0EA1);
  playerHealing.state.player.maxHp = 1000;
  playerHealing.state.player.hp = 100;
  for (let hit = 0; hit < 5; hit += 1) {
    playerHealing.healPlayer(3, 'druid-orb');
    const accumulated = playerHealing.state.floatingDamage.find(item => item.playerTextKind === 'healing');
    if (hit < 4) accumulated.age += 0.05;
  }
  assert.equal(playerHealing.state.floatingDamage.length, 1, 'cinco curas exibidas em 0,2 s devem ser somadas');
  assert.equal(playerHealing.state.floatingDamage[0].amount, 15);
  assert.equal(playerHealing.state.floatingDamage[0].label, '+15');
  assert.equal(playerHealing.state.floatingDamage[0].color, '#4dff82');
  assert.equal(playerHealing.state.floatingDamage[0].offsetX, 0);
  playerHealing.stop();

  const simultaneousPlayer = create(0xD4EA1);
  simultaneousPlayer.state.player.maxHp = 100;
  simultaneousPlayer.state.player.hp = 50;
  simultaneousPlayer.addFloatingDamage(simultaneousPlayer.state.player.x, simultaneousPlayer.state.player.y - CONFIG.player.radius * 1.8, 30, '#ff4545', 1, true);
  simultaneousPlayer.healPlayer(40, 'druid-orb');
  const playerTexts = simultaneousPlayer.state.floatingDamage;
  assert.equal(playerTexts.length, 2, 'dano e cura simultâneos devem manter dois números');
  assert.deepEqual(playerTexts.map(item => item.slot).sort(), [0, 1], 'dano e cura do personagem devem usar slots empilhados');
  assert.equal(playerTexts.find(item => item.slot === 0)?.playerTextKind, 'healing', 'o maior total fica acima, independentemente da ordem de chegada');
  assert.ok(playerTexts.every(item => item.offsetX === 0), 'nenhum número do jogador pode deslocar-se horizontalmente');
  const playerTextYs = playerTexts.map(item => item.offsetY + item.slot * CONFIG.floatingText.slotSpacing);
  assert.ok(Math.abs(playerTextYs[0] - playerTextYs[1]) >= CONFIG.floatingText.slotSpacing * 0.85,
    'dano e cura do jogador não podem se sobrepor');
  simultaneousPlayer.stop();

  const capped = create(0x60);
  for (let index = 1; index <= 65; index++) capped.addFloatingDamage(1200, 700, index, '#ffffff');
  assert.equal(capped.state.floatingDamage.length, CONFIG.floatingText.maxActive);
  assert.equal(capped.state.floatingDamage[0].amount, 6, 'ao atingir o limite, descarta primeiro os números mais antigos');
  capped.stop();

  const benchmark = create(0x4040);
  const startedAt = performance.now();
  batch(benchmark, () => {
    for (let index = 0; index < 40; index++) {
      benchmark.addFloatingDamage(1600 + (index % 5) * 8, 900 + Math.floor(index / 5) * 4, 40 - index, '#9c8be8');
    }
  });
  const elapsedMs = performance.now() - startedAt;
  assert.equal(benchmark.state.floatingDamage.length, 5, 'quarenta acertos devem ser representados por cinco números');
  assert.equal(benchmark.state.floatingDamage.reduce((total, item) => total + item.amount, 0), 820,
    'o agrupamento do benchmark deve preservar os quarenta valores');
  assert.ok(elapsedMs < 12, 'layout de 40 acertos agrupados excedeu 12 ms no runtime de teste: ' + elapsedMs.toFixed(3));
  console.log('FLOATING_DAMAGE_BENCHMARK: 40 números simultâneos = ' + elapsedMs.toFixed(3) + ' ms (Node/CI).');
  benchmark.stop();

  console.log('PASS: ordenação, slots, escalas, diferença de 0,3 s, alvos distantes, explosão, halo verde e limite maxActive.');
} finally {
  await server.close();
}
