import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const viewports = [
  { width: 412, height: 915, orientation: 'portrait' },
  { width: 393, height: 852, orientation: 'portrait' },
  { width: 720, height: 1600, orientation: 'portrait' },
  { width: 915, height: 412, orientation: 'landscape' },
  { width: 1280, height: 720, orientation: 'landscape' },
  { width: 1600, height: 720, orientation: 'landscape' },
];
const counts = [0, 1, 4, 12, 20];
const waitTwoFrames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const intersects = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const closeTo = (a,b,t,label) => assert.ok(Math.abs(a-b)<=t,label+': esperado '+b.toFixed(2)+', recebido '+a.toFixed(2));
const baselineCss = execFileSync('git',['show','origin/main:src/style.css'],{encoding:'utf8',maxBuffer:32*1024*1024});
const baselineMarkup = count => {
  const meals = Array.from({length:count},(_,i)=>'<div class="cooking-active-meal" aria-label="Buff '+i+'"><span>🍖</span><small>01:24</small></div>').join('');
  return '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'
    +'<main class="game-shell" style="--interface-scale:1"><section class="game-stage">'
    +'<div class="hud-top" aria-label="Status da partida"><div class="hud-layout-row">'
    +'<div class="cooking-match-actions" aria-label="Refeições ativas">'+meals+'</div>'
    +'<div class="hud-left-stack"><div class="hud-vitals-panel"><div class="hud-level">NÍVEL <strong>12</strong></div>'
    +'<div class="hud-meter health-meter"><span>HP</span><div class="bar"><i style="width:75%"></i></div><b>75/100</b></div>'
    +'<div class="hud-meter xp-meter"><span>XP</span><div class="bar"><i style="width:40%"></i></div><b>40/100</b></div></div>'
    +'<div class="hud-center-stack"><div class="day-night-dial"><div class="day-night-dial__lower"><span>4</span></div></div></div></div>'
    +'</div></div><div class="mobile-controls"><button class="mobile-menu-trigger" aria-label="Menu">☰</button>'
    +'<div class="mobile-quick-buttons"><button>B</button></div></div></section></main></body></html>';
};

const server=await createServer({configFile:'./vite.config.ts',server:{host:'127.0.0.1',port:0,strictPort:false},appType:'spa',logLevel:'error'});
await server.listen();
const address=server.httpServer.address();
if(!address||typeof address==='string') throw new Error('Não foi possível obter a porta do Vite.');
const baseUrl='http://127.0.0.1:'+address.port;
const browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:2,isMobile:true,hasTouch:true});

  // Compara contra o CSS e o DOM da main pré-PR, não contra o layout novo.
  for(const viewport of viewports.filter(v=>v.orientation==='portrait')) {
    for(const count of counts) {
      const baselinePage=await context.newPage();
      await baselinePage.setViewportSize(viewport);
      await baselinePage.setContent(baselineMarkup(count),{waitUntil:'load'});
      await baselinePage.addStyleTag({content:baselineCss});
      await waitTwoFrames(baselinePage);
      const baseline=await baselinePage.evaluate(()=>{
        const get=selector=>{const e=document.querySelector(selector);if(!(e instanceof HTMLElement))throw new Error('Baseline ausente '+selector);const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};};
        return {vitals:get('.hud-vitals-panel'),dial:get('.day-night-dial'),buffs:[...document.querySelectorAll('.cooking-active-meal')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})};
      });
      await baselinePage.close();

      const page=await context.newPage();
      await page.setViewportSize(viewport);
      await page.goto(baseUrl+'/tools/fixtures/day-night-dial-hud.html?case=day-middle&buffs='+count,{waitUntil:'networkidle'});
      await waitTwoFrames(page);
      const current=await page.evaluate(()=>{
        const get=selector=>{const e=document.querySelector(selector);if(!(e instanceof HTMLElement))throw new Error('Atual ausente '+selector);const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};};
        return {vitals:get('.hud-vitals-panel'),dial:get('.day-night-dial'),buffs:[...document.querySelectorAll('.cooking-active-meal')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})};
      });
      const label=viewport.width+'x'+viewport.height+', '+count+' buffs';
      for(const key of ['vitals','dial']) {
        closeTo(current[key].left,baseline[key].left,1,label+' '+key+' left');
        closeTo(current[key].top,baseline[key].top,1,label+' '+key+' top');
        closeTo(current[key].width,baseline[key].width,1,label+' '+key+' width');
        closeTo(current[key].height,baseline[key].height,1,label+' '+key+' height');
      }
      assert.equal(current.buffs.length,baseline.buffs.length,label+' quantidade de buffs na paridade portrait');
      for(let index=0;index<baseline.buffs.length;index++) {
        for(const key of ['left','top','width','height']) {
          closeTo(current.buffs[index][key],baseline.buffs[index][key],1,label+' buff '+index+' '+key);
        }
      }
      await page.close();
    }
  }

  const matrix=[];
  for(const viewport of viewports) {
    for(const count of counts) {
      const page=await context.newPage();
      await page.setViewportSize(viewport);
      await page.goto(baseUrl+'/tools/fixtures/day-night-dial-hud.html?case=day-middle&buffs='+count,{waitUntil:'networkidle'});
      await waitTwoFrames(page);
      const layout=await page.evaluate(()=>{
        const r=selector=>{const e=document.querySelector(selector);if(!(e instanceof HTMLElement))throw new Error('Elemento ausente '+selector);const b=e.getBoundingClientRect();return {left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height};};
        const buffs=[...document.querySelectorAll('.cooking-active-meal,.cooking-overflow-chip')].map(e=>{const b=e.getBoundingClientRect();return {left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height};});
        const container=document.querySelector('.cooking-match-actions');
        return {dial:r('.day-night-dial'),vitals:r('.hud-vitals-panel'),buffs,total:Number(container?.getAttribute('data-total-buffs')??0),
          visible:Number(container?.getAttribute('data-visible-buffs')??0),overflow:Number(container?.getAttribute('data-overflow-count')??0),
          overflowText:document.querySelector('.cooking-overflow-chip')?.textContent?.trim()??null,
          menu:r('.mobile-menu-trigger'),quick:r('.mobile-quick-buttons')};
      });
      const label=viewport.width+'x'+viewport.height+', '+count+' buffs';
      if(viewport.orientation==='landscape') {
        closeTo((layout.dial.left+layout.dial.right)/2,viewport.width/2,1,label+' centro do relógio');
        assert.ok(layout.buffs.every(b=>b.left>=layout.dial.right-1),label+' buff à direita do relógio');
        assert.ok(layout.buffs.every(b=>b.right<=layout.menu.left-7),label+' buff antes do botão de canto');
        const rows=[...new Set(layout.buffs.map(b=>Math.round(b.top*2)/2))];
        assert.ok(rows.length<=2,label+' no máximo duas linhas');
        if(count>layout.visible) assert.equal(layout.overflowText,'+'+(count-layout.visible),label+' +N exato');
        else assert.equal(layout.overflowText,null,label+' sem +N desnecessário');
      } else {
        assert.ok(layout.dial.top>=layout.vitals.bottom-1,label+' relógio abaixo de vida/XP');
        if(layout.buffs.length) {
          assert.ok(Math.min(...layout.buffs.map(b=>b.top))>=layout.dial.bottom-1,label+' buffs abaixo do relógio');
          assert.ok(layout.buffs.every(b=>b.right<=viewport.width-50),label+' buffs respeitam a área dos controles');
        }
        assert.equal(layout.overflow,0,label+' sem limite de linhas em retrato');
      }
      assert.equal(intersects(layout.dial,layout.vitals),false,label+' dial/vida sem interseção');
      assert.equal(intersects(layout.dial,layout.menu),false,label+' dial/menu sem interseção');
      assert.equal(intersects(layout.dial,layout.quick),false,label+' dial/botões sem interseção');
      assert.equal(intersects(layout.vitals,layout.menu),false,label+' vida/menu sem interseção');
      assert.equal(intersects(layout.vitals,layout.quick),false,label+' vida/botões sem interseção');
      for(let i=0;i<layout.buffs.length;i++) {
        const buff=layout.buffs[i];
        assert.equal(intersects(buff,layout.vitals),false,label+' buff/vida sem interseção');
        assert.equal(intersects(buff,layout.dial),false,label+' buff/dial sem interseção');
        assert.equal(intersects(buff,layout.menu),false,label+' buff/menu sem interseção');
        assert.equal(intersects(buff,layout.quick),false,label+' buff/atalhos sem interseção');
        for(let j=i+1;j<layout.buffs.length;j++) assert.equal(intersects(buff,layout.buffs[j]),false,label+' buffs sem interseção');
      }
      matrix.push({viewport:viewport.width+'x'+viewport.height,buffs:count,rendered:layout.buffs.length,overflow:layout.overflow});
      await page.close();
    }
  }

  const rotation=await context.newPage();
  await rotation.setViewportSize({width:412,height:915});
  await rotation.goto(baseUrl+'/tools/fixtures/day-night-dial-hud.html?case=night-holding&buffs=20',{waitUntil:'networkidle'});
  await waitTwoFrames(rotation);
  for(const viewport of [{width:412,height:915},{width:915,height:412},{width:412,height:915}]) {
    await rotation.setViewportSize(viewport);
    await waitTwoFrames(rotation);
    const state=await rotation.evaluate(()=>{
      const r=selector=>{const e=document.querySelector(selector);if(!(e instanceof HTMLElement))throw new Error('Elemento ausente '+selector);const b=e.getBoundingClientRect();return {left:b.left,top:b.top,right:b.right,bottom:b.bottom};};
      return {label:document.querySelector('.day-night-dial')?.getAttribute('aria-label'),day:document.querySelector('.day-night-dial__lower span')?.textContent,
        holding:document.querySelector('.day-night-dial')?.classList.contains('is-holding'),dial:r('.day-night-dial'),vitals:r('.hud-vitals-panel'),
        buffs:[...document.querySelectorAll('.cooking-active-meal,.cooking-overflow-chip')].map(e=>{const b=e.getBoundingClientRect();return {left:b.left,top:b.top,right:b.right,bottom:b.bottom};})};
    });
    assert.equal(state.label,'Dia 8, noite','rotação preserva aria-label/fase');
    assert.equal(state.day,'8','rotação preserva número do dia');
    assert.equal(state.holding,true,'rotação preserva estado de hold');
    assert.equal(intersects(state.dial,state.vitals),false,'rotação não sobrepõe dial e vida');
    assert.ok(state.buffs.every(b=>!intersects(state.dial,b)&&!intersects(state.vitals,b)),'rotação não sobrepõe relógio, vida e buffs');
  }
  await rotation.close();
  await context.close();
  console.log('hud-dial-layout-playwright: PASS — 30 combinações; paridade portrait com origin/main; rotação sem perda de estado.');
  console.log(JSON.stringify(matrix,null,2));
} finally {
  await browser.close();
  await server.close();
}
