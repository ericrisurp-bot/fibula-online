import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const preview = readFileSync(new URL('../src/ui/ForgeProductionPreview.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const gifts = readFileSync(new URL('../src/game/christmasGifts.ts', import.meta.url), 'utf8');

// Lê regras por seletor e contexto, sem confundir overrides de @media com regras
// de topo. Para propriedades duplicadas fora de @media, a última regra que define
// a propriedade vence quando a especificidade é igual (ordem da cascata).
function rulesFor(selector, media = false) {
  const found = [];
  const stack = [];
  let boundary = 0;
  for (let i = 0; i < css.length; i += 1) {
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      while (++i < css.length) {
        if (css[i] === '\\\\') i += 1;
        else if (css[i] === quote) break;
      }
      continue;
    }
    if (ch === '{') {
      const prelude = css.slice(boundary, i).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      const inMedia = stack.some(entry => entry === 'media');
      if (prelude === selector && inMedia === media) {
        let depth = 1, end = i + 1;
        for (; end < css.length && depth; end += 1) {
          if (css[end] === '{') depth += 1;
          else if (css[end] === '}') depth -= 1;
        }
        assert.equal(depth, 0, `bloco CSS sem fechamento: ${selector}`);
        found.push(css.slice(i + 1, end - 1));
      }
      stack.push(/^@media\\b/i.test(prelude) ? 'media' : 'other');
      boundary = i + 1;
    } else if (ch === '}') {
      stack.pop();
      boundary = i + 1;
    } else if (ch === ';') boundary = i + 1;
  }
  return found;
}
function ruleWith(selector, property, media = false) {
  const matches = rulesFor(selector, media);
  assert.ok(matches.length, `regra ${media ? 'em @media' : 'de topo'} ausente: ${selector}`);
  const candidates = matches.filter(block => property.test(block));
  assert.ok(candidates.length, `nenhum bloco de ${selector} define ${property}`);
  return candidates.at(-1);
}
const backdrop = ruleWith('.forge-production-backdrop', /--rl-head:/);
const backdropLayout = ruleWith('.forge-production-backdrop', /position:\\s*fixed/);
assert.match(backdropLayout, /position:\\s*fixed/);
const smallScreenBackdrop = ruleWith('.forge-production-backdrop', /padding-top:/, true);
assert.match(smallScreenBackdrop, /align-items:flex-start/);
assert.match(backdrop, /--rl-head:#8247ee/);
assert.match(backdrop, /--rl-head-fg:#ffffff/);
assert.ok(backdrop.includes('background:rgba(10,20,45,.78)'));
const panel = ruleWith('.forge-production-backdrop .forge-production-result', /border:/);
assert.match(panel, /border:\s*3px solid var\(--rl-border,/);
assert.match(panel, /border-radius:\s*14px/);
assert.match(panel, /background:\s*var\(--rl-panel,/);
assert.match(panel, /padding:\s*8px/);
assert.match(panel, /outline:\s*1px solid var\(--rl-text,/);
assert.match(panel, /outline-offset:\s*1px/);
const header = ruleWith('.forge-production-backdrop .forge-production-modal-header', /background:/);
assert.match(header, /background:\s*var\(--rl-head,/);
assert.match(header, /color:\s*var\(--rl-head-fg,/);
const title = ruleWith('.forge-production-backdrop .forge-production-modal-title', /color:/);
assert.match(title, /color:\s*var\(--rl-head-fg,/);
const close = ruleWith('.forge-production-backdrop .forge-production-close', /width:/);
assert.match(close, /width:\s*40px/);
assert.match(close, /height:\s*40px/);
assert.match(close, /background:\s*var\(--rl-panel-soft,/);
assert.match(close, /color:\s*#ffffff/);
assert.match(close, /border:\s*1px solid var\(--rl-head-fg,/);
const card = ruleWith('.forge-production-backdrop .forge-production-result-card', /background:/);
assert.match(card, /background:\s*var\(--rl-card,/);
assert.match(card, /border:\s*2px solid var\(--rl-border,/);
assert.match(card, /border-radius:\s*10px/);
assert.match(card, /color:\s*var\(--rl-card-fg,/);
const summary = ruleWith('.forge-production-backdrop .forge-production-details>summary', /background:/);
assert.match(summary, /background:\s*var\(--rl-panel-soft,/);
assert.match(summary, /color:\s*var\(--rl-text,/);
assert.match(css, /forge-production-details>summary::after\{content:' ＋'/);
assert.match(css, /forge-production-details\[open\]>summary::after\{content:' −'/);
assert.ok(css.includes('border-bottom:1px solid color-mix(in srgb,var(--rl-border,#1f3a6e) 25%,transparent)'), 'divisores dos atributos devem usar --rl-border a 25%');
const button = ruleWith('.forge-production-backdrop .bau-action-button', /background:/);
assert.match(button, /background:\s*var\(--rl-gold,/);
assert.match(button, /color:\s*var\(--rl-gold-fg,/);
const secondary = ruleWith('.forge-production-backdrop .bau-action-button.is-secondary', /background:/);
assert.match(secondary, /background:\s*var\(--rl-panel-soft,/);
assert.match(secondary, /color:\s*var\(--rl-text,/);
assert.match(preview, /forge-production-result-card/);
assert.match(preview, /isWeapon \? 'Arma fabricada' : isArmor \? 'Armadura fabricada' : 'Acessório fabricado'/);
assert.match(preview, /createPortal\([\s\S]*document.body/);
for (const stationSelector of ['.forge-page .forge-production-result{', '.tailor-page .tailor-scene .forge-production-result{', '.jewelry-page .forge-production-result{']) {
  assert.ok(css.includes(stationSelector), `override da estação removido: ${stationSelector}`);
}
assert.match(preview, /forge-production-material/);
assert.match(preview, /forge-production-rarity-pill/);
assert.match(preview, /forge-production-stars/);
assert.match(preview, /getContrastTextColor/);
assert.match(css, /forge-production-stars[\s\S]*?text-shadow:/);
assert.match(css, /forge-production-material[\s\S]*?color:var\(--rl-card-fg,/);
assert.match(css, /forge-production-material-quantity[\s\S]*?color:var\(--rl-card-fg,/);
assert.match(app, /getContrastTextColor\(rarityColor\)/);
assert.match(app, /forge-production-result-card/);
assert.match(app, /forge-production-rarity-pill/);
assert.match(app, /is-secondary/);
assert.match(app, /className=\"forge-production-material-quantity\"/);
assert.match(app, /<CoreDetail itemId=\{coreToItemId/);
assert.match(app, /<h3>Efeitos<\/h3>/);
assert.match(css, /\.forge-production-backdrop \.core-detail-card[\s\S]*?background:var\(--rl-card,/);
assert.match(css, /\.forge-production-backdrop \.core-detail-attributes li[\s\S]*?color:var\(--rl-card-fg,/);
assert.match(css, /\.forge-production-backdrop \.forge-production-result-card>ul li\{color:var\(--rl-card-fg,/);
assert.match(css, /@media\(max-height:520px\)/);
const modalStyles = css.slice(css.lastIndexOf('/* Modais de resultado: moldura Royale'));
for (const legacy of ['#302b25', '#171a18', '#d7a56f']) {
  assert.doesNotMatch(modalStyles, new RegExp(legacy, 'i'));
  assert.doesNotMatch(panel, new RegExp(legacy, 'i'));
  assert.doesNotMatch(header, new RegExp(legacy, 'i'));
  assert.doesNotMatch(card, new RegExp(legacy, 'i'));
}

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(value => parseInt(value, 16) / 255);
  const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function contrast(foreground, background) {
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function choosePillText(background) {
  return contrast('#ffffff', background) >= contrast('#000000', background) ? '#ffffff' : '#000000';
}
const rarityBlock = gifts.match(/CHRISTMAS_GIFT_RARITY_COLORS:\s*Record<CoreRarity, string>\s*=\s*\{([^}]+)\}/)?.[1];
assert.ok(rarityBlock, 'não foi possível ler as cores oficiais de raridade');
const rarityPairs = Object.fromEntries([...rarityBlock.matchAll(/(normal|common|uncommon|rare|legendary):\s*'([^']+)'/g)].map(match => [match[1], match[2]]));
assert.deepEqual(Object.keys(rarityPairs), ['normal','common','uncommon','rare','legendary']);
const componentRarityBlock = preview.match(/const rarityColors:\s*Record<string, string>\s*=\s*\{([^}]+)\}/)?.[1];
assert.ok(componentRarityBlock, 'não foi possível ler rarityColors do modal de equipamento');
const componentRarityPairs = Object.fromEntries([...componentRarityBlock.matchAll(/(normal|common|uncommon|rare|legendary):\s*'([^']+)'/g)].map(match => [match[1], match[2]]));
assert.deepEqual(componentRarityPairs, rarityPairs, 'rarityColors e CHRISTMAS_GIFT_RARITY_COLORS precisam permanecer iguais');
for (const [rarity, background] of Object.entries(rarityPairs)) {
  const foreground = choosePillText(background);
  const ratio = contrast(foreground, background);
  assert.ok(['#ffffff','#000000'].includes(foreground), `texto não branco/escuro em ${rarity}`);
  assert.ok(ratio >= 4.5, `contraste da raridade ${rarity} abaixo de 4,5:1 (${ratio.toFixed(2)}:1)`);
  assert.match(preview, /return whiteContrast >= blackContrast \? '#ffffff' : '#000000'/);
  console.log(`raridade ${rarity}: texto ${foreground} sobre ${background} = ${ratio.toFixed(2)}:1`);
}
for (const [label, foreground, background] of [
  ['título do cabeçalho', '#ffffff', '#8247ee'],
  ['botão ×', '#ffffff', '#4a68a8'],
  ['texto principal do cartão', '#14305f', '#eef5ff'],
  ['texto secundário do cartão', '#4b628f', '#eef5ff'],
  ['barra de detalhes', '#ffffff', '#4a68a8'],
  ['botão primário', '#3a2600', '#f5b82e'],
  ['botão Fechar', '#ffffff', '#4a68a8'],
  ['SURP/assinatura', '#4b628f', '#eef5ff'],
  ['texto de material × quantidade', '#14305f', '#eef5ff'],
  ['CoreDetail — atributos', '#14305f', '#eef5ff'],
  ['efeitos de refeição', '#14305f', '#eef5ff'],
]) {
  const ratio = contrast(foreground, background);
  assert.ok(ratio >= 4.5, `contraste ${label} abaixo de 4,5:1 (${ratio.toFixed(2)}:1)`);
  console.log(`contraste ${label}: ${ratio.toFixed(2)}:1`);
}
const goldOutlineContrast = contrast('#f5b82e', '#14305f');
assert.ok(goldOutlineContrast >= 3, 'contorno escuro das estrelas sem contraste suficiente');
console.log(`contorno das estrelas: ${goldOutlineContrast.toFixed(2)}:1`);
console.log('result-modal-style: OK — moldura Royale, cartão interno, raridades e contrastes WCAG.');
