import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
const a=app.indexOf('{rankingOpen && <PageFrame'), b=app.indexOf('</PageFrame>}',a);
assert.ok(a>=0&&b>a,'PageFrame do Ranking existe');
const rank=app.slice(a,b);
assert.match(rank,/<SideNav current=\{null\} onLobby=\{closeGamePage\} onOpenPage=\{openSidePage\} \/>/);
const sideNavSource = await readFile(new URL('../src/ui/SideNav.tsx', import.meta.url), 'utf8');
assert.match(sideNavSource, /current !== null && SIDE_NAV_ITEMS\.map/);
assert.match(sideNavSource, /side-nav-lobby-only/);
assert.match(css, /\.side-nav\.side-nav-lobby-only\s*\{[\s\S]*left:auto[\s\S]*right:max\(8px,env\(safe-area-inset-right\)\)[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
assert.match(css, /\.side-nav\s*\{[\s\S]*position:fixed/);
assert.match(css, /\.side-nav\.side-nav-lobby-only\s*\{[\s\S]*right:max\(8px,env\(safe-area-inset-right\)\)[\s\S]*bottom:max\(8px,env\(safe-area-inset-bottom\)\)/);
assert.match(sideNavSource, /safe-area-inset-bottom/);
assert.doesNotMatch(rank,/BackToLobbyButton/);
assert.match(rank,/ranking-bottom-tabs[\s\S]*ranking-mode-tabs[\s\S]*ranking-category-tabs/);
assert.ok(app.slice(app.indexOf('const openSidePage'),app.indexOf('const applyCookingInventory')).includes('setRankingOpen(false)'));
assert.match(css,/\.side-page\.ranking-page \.ranking-bottom-tabs\{[^}]*position:fixed[^}]*bottom:calc\(var\(--side-nav-clearance\) \+ 6px\)/);
assert.match(css,/\.side-page\.ranking-page \.ranking-list\s*\{[\s\S]*?overflow-y:auto/);
assert.match(css,/padding:max\(8px,env\(safe-area-inset-top\)\) 10px calc\(var\(--side-nav-clearance\) \+ 90px\)!important/);
const rows=Array.from({length:30},(_,i)=>'<article class="ranking-entry"><span class="ranking-entry-position">'+(i+1)+'</span><span class="ranking-entry-avatar">🛡️</span><strong>Jogador '+(i+1)+'</strong><b>'+(1800-i*7)+'</b></article>').join('');
const side='<nav class="side-nav" aria-label="Navegação das páginas"><button class="side-nav-button is-inactive">Status</button><button class="side-nav-button is-inactive">Arsenal</button><button class="side-nav-button is-inactive">Amigos</button><button class="side-nav-button is-inactive">Baú</button><button class="side-nav-button side-nav-lobby is-inactive">Lobby</button></nav>';
const scenarios=[{name:'solo-dias',mode:'SOLO',category:'DIAS',list:true,duo:false},{name:'solo-pd',mode:'SOLO',category:'PD',list:true,duo:false},{name:'solo-abates-vazio',mode:'SOLO',category:'ABATES',list:false,duo:false},{name:'duo',mode:'DUO',category:'DIAS',list:false,duo:true}];
function html(s){
 const content=s.list?'<div class="ranking-list">'+rows+'</div>':'<div class="ranking-empty"><span>'+(s.duo?'🤝':'💀')+'</span><strong>'+(s.duo?'Ranking Duo em preparação':'Ainda não há abates registrados')+'</strong><p>Os melhores resultados dos jogadores aparecerão aqui.</p></div>';
 const mode='<nav class="ranking-mode-tabs" role="tablist" aria-label="Modalidade do ranking"><button role="tab" aria-selected="'+(s.mode==='SOLO')+'" class="'+(s.mode==='SOLO'?'active':'')+'">SOLO</button><button role="tab" aria-selected="'+(s.mode==='DUO')+'" class="'+(s.mode==='DUO'?'active':'')+'">DUO</button></nav>';
 const cats='<nav class="ranking-category-tabs" aria-label="Categoria do ranking"><button class="'+(s.category==='DIAS'?'active':'')+'">🌄 DIAS</button><button class="'+(s.category==='PD'?'active':'')+'">⚔️ PD</button><button class="'+(s.category==='ABATES'?'active':'')+'">💀 ABATES</button></nav>';
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>'+css+'\nhtml,body{margin:0;width:100%;height:100%;overflow:hidden}:root{--rl-bg:#344d77;--rl-panel:#5d7fc8;--rl-panel-soft:#4a68a8;--rl-card:#eef5ff;--rl-card-fg:#14305f;--rl-card-muted:#4b628f;--rl-border:#1f3a6e;--rl-text:#fff;--rl-muted:#e6efff;--rl-head:#9a5a24;--rl-head-fg:#fff;--rl-gold:#f5b82e;--rl-gold-fg:#3a2600;--rl-green:#33c24d;--side-nav-clearance:calc(68px + env(safe-area-inset-bottom))}</style></head><body><main class="station-page side-page ranking-page"><div class="station-page-content side-page-content ranking-page-content"><section class="side-page-panel ranking-panel"><section class="ranking-board"><header class="ranking-board-heading"><div><span>TOP 100</span><h3>'+(s.duo?'Duplas lendárias':'Lendas individuais')+'</h3></div><strong>'+s.category+'</strong></header>'+content+'</section><footer class="ranking-player-position"><div><span>SUA POSIÇÃO</span><strong>#12</strong></div><div><span>SEU RESULTADO</span><strong>1.234</strong></div></footer></section></div><nav class="ranking-bottom-tabs" aria-label="Filtros do ranking">'+mode+cats+'</nav>'+side+'</main></body></html>';
}
const out=new URL('../artifacts/ranking-side-nav/',import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:process.env.HEADLESS!=='0'});let failures=0;
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 for(const s of scenarios){
  await page.setContent(html(s),{waitUntil:'domcontentloaded'});
  const m=await page.evaluate(()=>{
   const r=q=>{const e=document.querySelector(q);if(!e)return null;const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right}};
   const visible=x=>x&&x.top>=0&&x.bottom<=innerHeight&&x.left>=0&&x.right<=innerWidth;
   const mode=r('.ranking-mode-tabs'),cat=r('.ranking-category-tabs'),tabs=r('.ranking-bottom-tabs'),side=r('.side-nav'),foot=r('.ranking-player-position'),list=document.querySelector('.ranking-list');
   return {mode,cat,tabs,side,foot,order:mode&&cat&&side&&mode.top<cat.top&&cat.bottom<=side.top,noOverlap:tabs&&side&&tabs.bottom<=side.top,tabsFixed:getComputedStyle(document.querySelector('.ranking-bottom-tabs')).position==='fixed',tabsVisible:visible(tabs),sideVisible:visible(side),footerVisible:visible(foot),listScrollable:list&&getComputedStyle(list).overflowY==='auto'&&list.scrollHeight>list.clientHeight,listHeight:list?{scroll:list.scrollHeight,client:list.clientHeight}:null};
  });
  const checks=[['abas fixas',m.tabsFixed],['ordem modo/categoria/SideNav',m.order],['sem sobreposição com SideNav',m.noOverlap],['abas visíveis',m.tabsVisible],['SideNav visível',m.sideVisible],['SUA POSIÇÃO visível',m.footerVisible]];
  if(s.list)checks.push(['lista com rolagem interna',m.listScrollable]);
  for(const [label,ok] of checks)if(!ok){failures++;console.error(s.name+' — '+label+' falhou');}
  const path=new URL('../artifacts/ranking-side-nav/'+s.name+'-390x844.png',import.meta.url);await page.screenshot({path:path.pathname,fullPage:false});
  console.log(JSON.stringify({scenario:s.name,viewport:'390x844',...m,failed:checks.filter(x=>!x[1]).map(x=>x[0]),screenshot:path.pathname}));
 }
}finally{await browser.close();}
if(failures)process.exitCode=1;
console.log('Ranking layout Playwright: SideNav, abas, SUA POSIÇÃO e rolagem interna verificados.');
