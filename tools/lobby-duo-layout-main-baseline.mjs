// Ferramenta manual de diagnóstico da main; não faz parte do package.json nem do CI.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { spawn } from 'node:child_process';

execFileSync('git', ['fetch', 'origin', 'main'], { stdio: 'ignore' });
const mainStylesheet = execFileSync('git', ['show', 'origin/main:src/style.css'], { encoding: 'utf8' });

const fixtureHtml = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${mainStylesheet}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#071426}
.lobby-screen{position:relative!important;inset:auto!important;width:100vw!important;height:100dvh!important;min-height:100dvh!important;overflow:hidden!important}
.lobby-character-wrap{position:absolute!important;left:50%!important;top:48%!important;width:220px!important;height:310px!important;transform:translate(-50%,-50%)!important}
.lobby-character-wrap>.lobby-character-canvas{position:absolute;inset:0;width:100%;height:100%}
</style></head><body><main class="lobby-screen">
<div class="lobby-sky" aria-hidden="true"><i class="lobby-moon"></i></div>
<button class="lobby-release-button" type="button" aria-label="Baixar APK"><svg viewBox="0 0 24 24"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 17v3h14v-3"/></svg></button>
<button class="lobby-menu-trigger" type="button" aria-label="Menu"><span>☰</span><b>MENU</b></button>
<canvas class="lobby-grass-floor" aria-hidden="true"></canvas><i class="lobby-ground-light" aria-hidden="true"></i>
<div class="lobby-character-wrap"><canvas class="lobby-character-canvas" aria-hidden="true"></canvas></div>
<button class="lobby-ranking-trigger" type="button" aria-label="Ranking"><span class="lobby-ranking-trophy" aria-hidden="true">🏆</span><span>RANKING</span></button>
<button class="lobby-arsenal-trigger" type="button" aria-label="Arsenal"><span class="lobby-top-emoji">⚔️</span><span>ARSENAL</span></button>
<div class="lobby-social"><button class="lobby-friends-trigger lobby-social-trigger" type="button" aria-label="Social"><span class="lobby-top-emoji">👥</span><span>SOCIAL</span></button></div>
<button class="lobby-chest-trigger" type="button" aria-label="Baú"><span class="lobby-top-emoji">🧰</span><span>BAÚ</span></button>
<button class="lobby-play-trigger" type="button" aria-label="Jogar">Jogar</button>
<div class="lobby-workshop"><button class="lobby-workshop-trigger" type="button" aria-label="Cozinha"><span class="lobby-workshop-icon">🍲</span><span>COZINHA</span></button></div>
</main></body></html>`;

const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  response.end(fixtureHtml);
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const address = server.address();
const url = `http://127.0.0.1:${address.port}/`;
const child = spawn(process.execPath, ['tools/lobby-duo-layout-check.mjs'], {
  env: { ...process.env, FIBULA_LAYOUT_URL: url, FIBULA_LAYOUT_SKIP_MARKET: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', chunk => { stdout += chunk; process.stdout.write(chunk); });
child.stderr.on('data', chunk => { stderr += chunk; process.stderr.write(chunk); });
const exitCode = await new Promise(resolve => child.once('close', resolve));
server.close();

const results = stdout.split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line));
if (results.length !== 12) {
  throw new Error(`Auditoria da main incompleta: esperados 12 resultados host/convidado, recebidos ${results.length}. Código do auditor: ${exitCode}. ${stderr}`);
}
const checks = results.flatMap(result => result.buttonChecks.map(check => ({
  viewport: result.viewport,
  role: result.role,
  label: check.label,
  rect: check.rect,
  hitOk: check.hitOk,
  hitElement: check.hitElement,
  insideViewport: check.insideViewport,
})));
const hitDetection = checks.filter(check => !check.hitOk);
const kickOutside = checks.filter(check => /Expulsar/i.test(check.label ?? '') && !check.insideViewport);
const summary = {
  source: 'main stylesheet served by a local HTTP fixture; FIBULA_LAYOUT_URL points to this server',
  results: results.length,
  hitDetection,
  kickOutsideViewport: kickOutside,
  allFailures: results.flatMap(result => result.failures.map(failure => ({ viewport: result.viewport, role: result.role, failure }))),
};
console.log('MAIN_BASELINE_SUMMARY ' + JSON.stringify(summary));
if (exitCode !== 0 && summary.allFailures.length === 0) {
  throw new Error('Auditoria da main retornou falha sem registrar verificações reprovadas.');
}
