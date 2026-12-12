import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const outputDir = join(root, 'artifacts/hp-xp-colors');
mkdirSync(outputDir, { recursive: true });

const css = readFileSync(join(root, 'src/style.css'), 'utf8');
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const classBars = readFileSync(join(root, 'src/ui/ClassStatBars.tsx'), 'utf8');
const tutorial = readFileSync(join(root, 'src/ui/LobbyTutorialModal.tsx'), 'utf8');
const baselineCss = execFileSync('git', ['show', 'origin/main:src/style.css'], { cwd: root, encoding: 'utf8' });

assert.match(baselineCss, /\.hud-meter\.health-meter \.bar i\{background:#f04444!important/);
assert.match(baselineCss, /\.hud-meter\.xp-meter \.bar i\{background:#43d17b!important/);
assert.match(css, /\.bar i\{display:block;height:100%;background:#4dff82/);
assert.match(css, /\.xp-bar i\{background:#d4202c\}/);
assert.match(css, /\.hud-meter\.health-meter \.bar i\{background:#4dff82!important;box-shadow:0 0 7px rgba\(77,255,130,/);
assert.match(css, /\.hud-meter\.xp-meter \.bar i\{background:#d4202c!important;box-shadow:0 0 7px rgba\(255,122,122,/);
assert.match(css, /\.profile-stat-summary \.stat-health\{border-color:rgba\(77,255,130,/);
assert.match(css, /\.profile-stat-summary \.stat-health span\{color:#4dff82\}/);
assert.match(css, /\.profile-stat-summary \.stat-health\{border-color:rgba\(47,207,99,/);
assert.match(css, /\.profile-stat-summary \.stat-health span\{color:#176b36\}/);
assert.ok(classBars.includes("hp: '💚'"));
assert.ok(classBars.includes('className={`class-initial-stat stat-${stat.key}`}'));
assert.match(css, /\.class-initial-stat\.stat-hp \.class-initial-stat-label,[\s\S]*?\.class-initial-stat\.stat-hp strong \{color:#176b36!important\}/);
assert.ok(tutorial.includes('fill="#4dff82"') && tutorial.includes('fill="#d4202c"'));
assert.ok(app.includes('className="hud-meter health-meter"><span>HP</span>'));
assert.ok(app.includes('className="hud-meter xp-meter"><span>XP</span>'));
assert.match(css, /\.player-proficiency-xp-fill\{[\s\S]*?background:linear-gradient\(90deg,#18c957,#39ff75,#a5ffbd\)/);

const server = await createServer({
  configFile: './vite.config.ts',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  appType: 'spa',
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string') throw new Error('Não foi possível obter a porta do servidor Vite.');
const baseUrl = 'http://127.0.0.1:' + address.port;
const browser = await chromium.launch({ headless: true });
try {
  const hudBefore = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  await hudBefore.goto(baseUrl + '/tools/fixtures/day-night-dial-hud.html?case=night-start&buffs=2', { waitUntil: 'networkidle' });
  await hudBefore.waitForSelector('.hud-meter.health-meter .bar i');
  await hudBefore.addStyleTag({ content: '.hud-meter.health-meter .bar i{background:#f04444!important;box-shadow:0 0 7px rgba(240,68,68,.4)!important}.hud-meter.xp-meter .bar i{background:#43d17b!important;box-shadow:0 0 7px rgba(67,209,123,.3)!important}' });
  await hudBefore.screenshot({ path: join(outputDir, 'hud-before.png'), fullPage: true });
  await hudBefore.close();

  const hudAfter = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  await hudAfter.goto(baseUrl + '/tools/fixtures/day-night-dial-hud.html?case=night-start&buffs=2', { waitUntil: 'networkidle' });
  await hudAfter.waitForSelector('.hud-meter.xp-meter .bar i');
  const hudColors = await hudAfter.evaluate(() => ({
    hp: getComputedStyle(document.querySelector('.health-meter .bar i')).backgroundColor,
    xp: getComputedStyle(document.querySelector('.xp-meter .bar i')).backgroundColor,
    hpLabel: document.querySelector('.health-meter > span')?.textContent?.trim(),
    xpLabel: document.querySelector('.xp-meter > span')?.textContent?.trim(),
  }));
  assert.equal(hudColors.hp, 'rgb(77, 255, 130)', 'HP deve usar o verde vívido no HUD.');
  assert.equal(hudColors.xp, 'rgb(212, 32, 44)', 'XP deve usar vermelho sangue no HUD.');
  assert.equal(hudColors.hpLabel, 'HP', 'O rótulo HP deve permanecer visível.');
  assert.equal(hudColors.xpLabel, 'XP', 'O rótulo XP deve permanecer visível.');
  await hudAfter.screenshot({ path: join(outputDir, 'hud-after.png'), fullPage: true });
  await hudAfter.close();

  const classesBefore = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  await classesBefore.goto(baseUrl + '/tools/fixtures/hp-xp-classes.html', { waitUntil: 'networkidle' });
  await classesBefore.waitForSelector('.class-initial-stat.stat-hp .class-initial-stat-icon');
  await classesBefore.addStyleTag({ content: '.side-page.classes-page .class-initial-stat.stat-hp .class-initial-stat-label{color:var(--rl-card-muted)!important}.side-page.classes-page .class-initial-stat.stat-hp strong{color:var(--class-accent)!important}' });
  await classesBefore.locator('.class-initial-stat.stat-hp .class-initial-stat-icon').evaluate(element => { element.textContent = '❤️'; });
  await classesBefore.screenshot({ path: join(outputDir, 'classes-before.png'), fullPage: true });
  await classesBefore.close();

  const classesAfter = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  await classesAfter.goto(baseUrl + '/tools/fixtures/hp-xp-classes.html', { waitUntil: 'networkidle' });
  await classesAfter.waitForSelector('.class-initial-stat.stat-hp .class-initial-stat-icon');
  const classHp = await classesAfter.evaluate(() => ({
    label: getComputedStyle(document.querySelector('.class-initial-stat.stat-hp .class-initial-stat-label')).color,
    value: getComputedStyle(document.querySelector('.class-initial-stat.stat-hp strong')).color,
    icon: document.querySelector('.class-initial-stat.stat-hp .class-initial-stat-icon')?.textContent?.trim(),
  }));
  assert.equal(classHp.label, 'rgb(23, 107, 54)', 'O rótulo HP da página Classes deve ter contraste verde.');
  assert.equal(classHp.value, 'rgb(23, 107, 54)', 'O valor de HP da página Classes deve ter contraste verde.');
  assert.equal(classHp.icon, '💚', 'O ícone HP da página Classes deve ser verde.');
  await classesAfter.screenshot({ path: join(outputDir, 'classes-after.png'), fullPage: true });
  await classesAfter.close();

  console.log('hp-xp-colors-playwright: PASS — cores computadas HP/XP, rótulos acessíveis e capturas antes/depois do HUD e da página Classes.');
} finally {
  await browser.close();
  await server.close();
}
