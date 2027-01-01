import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const component = read('../src/ui/SwordOpening.tsx');
const html = read('../index.html');

const titleRule = component.match(/\.arena-entry-title\s*\{([^}]+)\}/)?.[1];
assert.ok(titleRule, 'regra .arena-entry-title existe');
assert.match(titleRule, /font-family:\s*'Lilita One','Fredoka',system-ui,sans-serif/);
const fontSize = titleRule.match(/font-size:\s*clamp\((\d+(?:\.\d+)?)px,/);
assert.ok(fontSize, 'font-size usa clamp com mínimo explícito');
assert.ok(Number(fontSize[1]) >= 56, 'mínimo do título é pelo menos 56px');
assert.match(html, /https:\/\/fonts\.googleapis\.com\/css2\?family=Fredoka:wght@600;700&family=Lilita\+One&display=swap/);

assert.match(component, /@keyframes arena-entry-letter\s*\{\s*from\s*\{\s*opacity:0;\s*transform:translateY\(14px\) scale\(\.9\)\s*\}\s*to\s*\{\s*opacity:1;\s*transform:translateY\(0\) scale\(1\)\s*\}\s*\}/);
assert.match(component, /animation:arena-entry-letter 400ms ease-out both/);
assert.match(component, /animationDelay:\s*index\*90\s*\+\s*'ms'/);
assert.match(component, /animationDelay:\s*500\s*\+\s*index\*90\s*\+\s*'ms'/);
const fibulaLastStart = 5 * 90;
const onlineFirstStart = 500;
const onlineLastStart = 500 + 5 * 90;
const letterDuration = 400;
assert.equal(fibulaLastStart + letterDuration, 850);
assert.equal(onlineFirstStart, 500);
assert.equal(onlineLastStart + letterDuration, 1350);
assert.equal(Math.max(fibulaLastStart, onlineLastStart) + letterDuration, 1350);

assert.match(component, /prefers-reduced-motion:reduce[^}]*arena-entry-title[^}]*animation:none!important/s);
assert.match(component, /arena-entry-title-line > span\s*\{\s*opacity:1!important;\s*transform:none!important;/);
assert.match(component, /\.sword-opening-started \.arena-entry-title\s*\{\s*opacity:0;\s*transition:opacity 200ms ease;/);
assert.match(component, /\.arena-entry-title[^}]*pointer-events:none/);
assert.match(component, /aria-label="Fíbula Online"/);
assert.match(component, /@media \(max-height:520px\)\s*\{\s*\.arena-entry-title\s*\{\s*top:3dvh;\s*font-size:clamp\(34px,9vw,54px\);\s*\}/);
console.log('entry-title-smoke-test: PASS — fonte, escala, delays de 90 ms/500 ms, duração total de 1350 ms, reduced-motion e fade-out verificados.');
