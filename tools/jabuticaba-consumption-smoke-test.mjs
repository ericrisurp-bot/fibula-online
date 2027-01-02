import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: './vite.config.ts', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

try {
  const { getJabuticabaMultiplier, getAccountPointsPerLevel } = await server.ssrLoadModule('/src/game/attributes.ts');
  const { CONFIG } = await server.ssrLoadModule('/src/game/config.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/game/engine.ts');

  const app = readFileSync('src/App.tsx', 'utf8');
  const attributes = readFileSync('src/game/attributes.ts', 'utf8');
  const engineSource = readFileSync('src/game/engine.ts', 'utf8');
  const profile = readFileSync('src/ui/PlayerProfileModal.tsx', 'utf8');
  const css = readFileSync('src/style.css', 'utf8');

  for (const [consumed, expected] of [[0, 1], [1, 1.0796], [10, 1.76], [25, 2.75], [50, 4], [75, 4.75], [100, 5]]) {
    assert.ok(Math.abs(getJabuticabaMultiplier(consumed) - expected) < 0.000001, `fórmula incorreta para ${consumed}`);
  }
  assert.equal(getJabuticabaMultiplier(101), 5);
  assert.equal(getJabuticabaMultiplier(1000), 5);
  assert.equal(getAccountPointsPerLevel(0), 1);
  assert.equal(getAccountPointsPerLevel(100), CONFIG.rulesV2.enabled ? 5 : 1);

  const runWarriorLevelUps = consumed => {
    const game = new GameEngine(() => {}, { seed: 77123, headless: true, accountLevel: consumed, houseInventory: [] });
    for (let level = 0; level < 30; level += 1) {
      game.state.player.xp = game.state.player.nextXp;
      game.step(0.04);
    }
    assert.equal(game.state.player.level, 30, 'engine precisa executar os 30 level-ups reais');
    return game.state.player.maxHp;
  };
  const warriorAtZero = runWarriorLevelUps(0);
  const warriorAtMax = runWarriorLevelUps(100);
  assert.equal(warriorAtZero, 534, '0 jabuticabas: 150 + 30 × 12,8 × 1');
  assert.equal(warriorAtMax, 2070, '100 jabuticabas: 150 + 30 × 12,8 × 5');

  assert.match(attributes, /export function getAccountPointsPerLevel\(consumed: number\)/);
  assert.match(engineSource, /getAttributeEffectPerLevel\(this\.state\.classId, p\.level, 'vida', this\.pointsPerLevel\(\)\)/);
  assert.match(engineSource, /this\.state\.player\.level,\s*this\.pointsPerLevel\(\),\s*this\.getAccessoryAttributeBonuses\(\)/);
  assert.match(app, /session\.user\.name \?\? session\.user\.email\?\.split\('@'\)\[0\] \?\? 'Você'/);
  assert.match(app, /pointsPerLevel=\{getAccountPointsPerLevel\(accountLevel\)\}/);
  assert.match(css, /\.lobby-player-tag\{[^}]*top:-30px/);
  assert.match(app, /className="lobby-player-tag"/);

  assert.match(app, /const JABUTICABA_CONSUMPTION_ENABLED = false;/);
  assert.match(app, /select\('jabuticabas_consumed,display_name'\)/);
  assert.doesNotMatch(app, /select\('level,jabuticaba_progress'\)|jabuticaba_progress|jabuticabaLevelCost/);
  assert.match(app, /rpc\('fibula_consume_jabuticaba'\)/);
  assert.match(app, /result\.consumed/);
  assert.match(app, /result\.max/);
  assert.match(app, /result\.maxed/);
  assert.match(app, /Consumir 1 jabuticaba\? Isso é permanente e não pode ser desfeito\./);
  assert.match(app, /Bônus máximo atingido/);
  assert.match(app, /Consumir jabuticaba em breve\./);
  assert.match(app, /fibula_duo_partner_jabuticaba_level/);
  assert.match(app, /Nível \{duoPartnerJabuticabaLevel\}/);
  assert.match(profile, /getJabuticabaMultiplier/);
  assert.match(profile, /Bônus: ×/);
  assert.match(profile, /const jabuticabasConsumed = Math\.min\(100, Math\.max\(0, Math\.floor\(Number\(profile\?\.jabuticabas_consumed\) \|\| 0\)\)\)/);
  assert.match(profile, /className="player-profile-side-level"><span>NÍVEL<\/span><strong>\{jabuticabasConsumed\}<\/strong><small>×\{getJabuticabaMultiplier\(jabuticabasConsumed\)\.toFixed\(2\)\} de vida por nível<\/small>/);
  assert.match(css, /\.side-page\.player-profile-side \.player-profile-side-stats\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.side-page\.player-profile-side \.player-profile-side-stats article>small/);

  console.log('Jabuticaba: fórmula, 30 level-ups reais da engine, teto, RPC, confirmação e interfaces OK');
} finally {
  await server.close();
}
