import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function rule(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `seletor ausente: ${selector}`);
  const open = css.indexOf('{', start);
  assert.notEqual(open, -1, `bloco CSS ausente: ${selector}`);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') depth -= 1;
    if (depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`bloco CSS sem fechamento: ${selector}`);
}

const panel = rule('.forge-production-backdrop .forge-production-result');
assert.match(panel, /background:\s*var\(--rl-card\s*,/);
assert.match(panel, /color:\s*var\(--rl-card-fg\s*,/);
assert.match(panel, /border:\s*2px solid var\(--rl-border\s*,/);
assert.match(panel, /border-radius:\s*12px/);
assert.match(panel, /box-shadow:\s*none/);
for (const legacy of ['#302b25', '#171a18', '#d7a56f']) assert.doesNotMatch(panel, new RegExp(legacy, 'i'));

const title = rule('.forge-production-backdrop .forge-production-modal-title');
assert.match(title, /color:\s*var\(--rl-card-fg\s*,/);

const copy = rule('.forge-production-backdrop .forge-production-result-copy>strong');
assert.match(copy, /color:\s*var\(--rl-card-fg\s*,/);
const secondary = rule('.forge-production-backdrop .forge-production-result-copy>span:not\([style\]\)');
assert.match(secondary, /color:\s*var\(--rl-card-muted\s*,/);

const buttons = rule('.forge-production-backdrop .bau-action-button');
assert.match(buttons, /background:\s*var\(--rl-gold\s*,/);
assert.match(buttons, /color:\s*var\(--rl-gold-fg\s*,/);
assert.match(buttons, /border:\s*1px solid var\(--rl-border\s*,/);
assert.match(buttons, /min-height:\s*44px/);
assert.match(buttons, /font-size:\s*12px/);
assert.match(buttons, /font-weight:\s*900/);
assert.match(buttons, /width:\s*100%/);

const actions = rule('.forge-production-backdrop .forge-production-actions');
assert.match(actions, /display:\s*flex/);
assert.match(actions, /gap:\s*8px/);
const close = rule('.forge-production-backdrop .forge-production-close');
assert.match(close, /width:\s*40px/);
assert.match(close, /height:\s*40px/);
assert.match(close, /background:\s*var\(--rl-panel-soft\s*,/);
assert.match(close, /color:\s*var\(--rl-head-fg\s*,/);

for (const selector of [
  '.forge-production-backdrop .forge-production-details>summary',
  '.forge-production-backdrop .forge-production-details-content>div span',
  '.forge-production-backdrop .item-signature-line',
  '.forge-production-backdrop .core-detail-card',
  '.forge-production-backdrop .core-detail-attributes li',
  '.forge-production-backdrop .core-detail-note',
  '.forge-production-backdrop .forge-production-result>h3',
  '.forge-production-backdrop .forge-production-result>ul',
]) assert.notEqual(css.indexOf(selector), -1, `estilo de conteúdo ausente: ${selector}`);

assert.match(css, /\.forge-production-backdrop \.forge-production-result\s*\{[\s\S]*?var\(--rl-card,#eef5ff\)/);
assert.match(css, /\.forge-production-backdrop \.forge-production-result-copy>span:not\(\[style\]\)[\s\S]*?var\(--rl-card-muted,#4b628f\)/);

// O padrão Royale usa #f5b82e sobre #3a2600: contraste calculado > 4,5:1.
function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(value => parseInt(value, 16) / 255);
  const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
const goldLuminance = luminance('#f5b82e');
const goldTextLuminance = luminance('#3a2600');
const contrast = (Math.max(goldLuminance, goldTextLuminance) + 0.05) / (Math.min(goldLuminance, goldTextLuminance) + 0.05);
assert.ok(contrast >= 4.5, `contraste do botão OK abaixo de 4,5:1 (${contrast.toFixed(2)}:1)`);

console.log(`result-modal-style: OK — cartão, conteúdos e ações; contraste do botão dourado ${contrast.toFixed(2)}:1`);
