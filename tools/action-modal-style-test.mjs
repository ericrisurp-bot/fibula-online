import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const armor = readFileSync(new URL('../src/ui/ArmorArsenal.tsx', import.meta.url), 'utf8');
const accessory = readFileSync(new URL('../src/ui/AccessoryArsenal.tsx', import.meta.url), 'utf8');
const compact = css.slice(css.lastIndexOf('/* Modais de ação compactos: Arsenal e Baú compartilham dimensões e tokens Royale. */'));
assert.ok(compact.length > 0, 'bloco CSS compacto ausente');
assert.match(compact, /width:min\(300px,calc\(100% - 32px\)\)/);
assert.match(compact, /max-height:calc\(100dvh - 24px - env\(safe-area-inset-top\) - env\(safe-area-inset-bottom\)\)/);
assert.match(compact, /min-height:40px/);
assert.match(compact, /padding:4px 8px/);
assert.match(compact, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(compact, /gap:6px/);
assert.match(compact, /min-height:44px/);
assert.match(compact, /min-height:42px/);
assert.match(compact, /font-size:12px/);
assert.match(compact, /padding:8px 10px/);
assert.match(compact, /\.arsenal-action-hint[\s\S]*?margin:0/);
assert.match(compact, /header button::after[\s\S]*?inset:-2px/);
assert.match(compact, /background:var\(--rl-panel-soft\)/);
assert.match(compact, /border:1px solid var\(--rl-head-fg\)/);
assert.match(compact, /color:var\(--rl-head-fg\)/);
assert.match(compact, /background:var\(--rl-down\)/);
assert.match(compact, /color:var\(--rl-head-fg\)/);
assert.match(compact, /\.is-primary[\s\S]*?grid-column:1 \/ -1/);
assert.match(compact, /\.is-market[\s\S]*?grid-column:1 \/ -1/);
assert.match(compact, /\.is-secondary[\s\S]*?order:3/);
assert.match(app, /className="arsenal-action-button is-primary"/);
assert.match(app, /className="arsenal-action-button is-secondary"/);
assert.match(app, /className="arsenal-action-button danger"/);
assert.match(app, /className="bau-action-button is-primary"/);
assert.match(app, /className="bau-action-button is-secondary"/);
assert.match(app, /className="bau-action-button danger"/);
assert.match(app, /className="bau-action-button is-market"/);
assert.match(armor, /className="arsenal-action-button is-primary"/);
assert.match(armor, /className="arsenal-action-button is-secondary"/);
assert.match(accessory, /arsenal-action-market/);

function token(name) {
  const matches = [...css.matchAll(new RegExp('(?:^|[;{\\s])'+name+'\\s*:\\s*(#[0-9a-fA-F]{6})', 'g'))];
  assert.ok(matches.length, 'token real ausente: '+name);
  return matches.at(-1)[1].toLowerCase();
}
function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(v => parseInt(v, 16) / 255);
  const linear = channels.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
}
function contrast(fg,bg) {
  const a=luminance(fg), b=luminance(bg);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
function scopedToken(selector, name) {
  const escaped = selector.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\const pairs = [
  ['botão principal', token('--rl-gold-fg'), token('--rl-gold')],
  ['botão secundário', token('--rl-cyan-fg'), token('--rl-cyan')],
  ['Excluir', token('--rl-head-fg'), token('--rl-down')],
  ['cabeçalho', token('--rl-head-fg'), token('--rl-head')],
  ['botão ×', token('--rl-head-fg'), token('--rl-panel-soft')],
];');
  const block = css.match(new RegExp(escaped+'\\s*\\{([^{}]*)\\}'))?.[1];
  assert.ok(block, 'escopo real ausente: '+selector);
  const value = block.match(new RegExp(name+'\\s*:\\s*(#[0-9a-fA-F]{6})'))?.[1];
  assert.ok(value, 'token '+name+' ausente em '+selector);
  return value.toLowerCase();
}
const arsenalScope = 'body:has(.side-page.arsenal-side)';
const bauScope = 'body:has(.side-page.bau-side)';
assert.match(compact, /side-page\\.arsenal-side[\\s\\S]*?header button::after/);
assert.match(compact, /side-page\\.bau-side[\\s\\S]*?header button::after/);
const pairs = [
  ['botão principal', token('--rl-gold-fg'), token('--rl-gold')],
  ['botão secundário', token('--rl-cyan-fg'), token('--rl-cyan')],
  ['Excluir', token('--rl-head-fg'), token('--rl-down')],
  ['cabeçalho Arsenal', scopedToken(arsenalScope, '--rl-head-fg'), scopedToken(arsenalScope, '--rl-head')],
  ['cabeçalho Baú', scopedToken(bauScope, '--rl-head-fg'), scopedToken(bauScope, '--rl-head')],
  ['botão × Arsenal', scopedToken(arsenalScope, '--rl-head-fg'), token('--rl-panel-soft')],
  ['botão × Baú', scopedToken(bauScope, '--rl-head-fg'), token('--rl-panel-soft')],
];
for (const [label,fg,bg] of pairs) {
  const ratio=contrast(fg,bg);
  assert.ok(ratio >= 4.5, 'contraste '+label+' abaixo de 4,5:1 ('+ratio.toFixed(2)+':1)');
  console.log('contraste '+label+': '+ratio.toFixed(2)+':1');
}
console.log('action-modal-style: OK — dimensões, grid, ações e contraste WCAG dos modais Arsenal/Baú.');
