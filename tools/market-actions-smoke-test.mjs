import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createMarketListing, getMarketMaxPacks, MARKET_MAX_PACKS, placeMarketBid, cancelMarketListing, MARKET_SELLING_ENABLED, isMarketSellAllowed, acquireMarketActionLock, releaseMarketActionLock, getMarketMinimumBid, isMarketBidAmountValid,
} from '../src/game/market.ts';
const market=await readFile(new URL('../src/game/market.ts',import.meta.url),'utf8');
const page=await readFile(new URL('../src/ui/MarketPage.tsx',import.meta.url),'utf8');
const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
const css=await readFile(new URL('../src/style.css',import.meta.url),'utf8');
const armorSource=await readFile(new URL('../src/ui/ArmorArsenal.tsx',import.meta.url),'utf8');
const accessorySource=await readFile(new URL('../src/ui/AccessoryArsenal.tsx',import.meta.url),'utf8');
const now='2026-12-25T12:00:00.000Z';
const id='00000000-0000-4000-8000-000000000001';
const listing={id,kind:'stack',category:'material',classKey:null,rarity:'common',itemId:'wood',quantity:5,equipment:null,startPrice:100,currentBid:null,bidCount:0,createdAt:now,expiresAt:'2027-01-01T12:00:00.000Z',endsAt:null,status:'active',isMine:false,isHighBidder:false};
const calls=[];
const client={rpc:async(name,args)=>{calls.push({name,args});return {data:{listing,serverNow:now},error:null};}};
assert.equal(MARKET_SELLING_ENABLED,true,'venda deve estar habilitada nesta etapa');
assert.equal(MARKET_MAX_PACKS,10);
assert.equal(getMarketMaxPacks(4),0);
assert.equal(getMarketMaxPacks(5),1);
assert.equal(getMarketMaxPacks(49),9);
assert.equal(getMarketMaxPacks(50),10);
assert.equal(getMarketMaxPacks(500),10);
const noBid={startPrice:100,currentBid:null}; const priorBid={startPrice:100,currentBid:150}; const bidConfig={minIncrement:10,maxPrice:1000};
assert.equal(getMarketMinimumBid(noBid,bidConfig.minIncrement),100);
assert.equal(getMarketMinimumBid(priorBid,bidConfig.minIncrement),160);
assert.equal(isMarketBidAmountValid(100,noBid,100,bidConfig),true);
assert.equal(isMarketBidAmountValid(99,noBid,100,bidConfig),false);
assert.equal(isMarketBidAmountValid(160,priorBid,160,bidConfig),true);
assert.equal(isMarketBidAmountValid(159,priorBid,1000,bidConfig),false);
assert.equal(isMarketBidAmountValid(161,priorBid,160,bidConfig),false);
assert.equal(isMarketBidAmountValid(1001,noBid,2000,bidConfig),false);
assert.equal(isMarketBidAmountValid(1.5,noBid,2000,bidConfig),false);
const lock={current:false}; let guardedCalls=0;
const guardedAction=async()=>{if(!acquireMarketActionLock(lock))return;try{guardedCalls++;await Promise.resolve();}finally{releaseMarketActionLock(lock);}};
await Promise.all([guardedAction(),guardedAction()]);
assert.equal(guardedCalls,1,'dois toques simultâneos devem produzir uma única chamada');
await createMarketListing(client,{kind:'stack',itemId:'wood',startPrice:100,packs:3});
assert.deepEqual(calls.pop(),{name:'fibula_market_create_listing',args:{p_kind:'stack',p_item_id:'wood',p_equipment_id:null,p_start_price:100,p_packs:3}});
await createMarketListing(client,{kind:'stack',itemId:'wood',startPrice:100});
assert.equal(calls.pop().args.p_packs,1);
const jabuticabaListing={...listing,category:'food',itemId:'jabuticaba',quantity:1};
const jabuticabaClient={rpc:async(name,args)=>{calls.push({name,args});return {data:{listing:jabuticabaListing,serverNow:now},error:null};}};
await createMarketListing(jabuticabaClient,{kind:'stack',itemId:'jabuticaba',startPrice:100});
assert.equal(calls.pop().args.p_packs,1,'jabuticaba deve enviar exatamente um pacote');
await assert.rejects(()=>createMarketListing(jabuticabaClient,{kind:'stack',itemId:'jabuticaba',startPrice:100,packs:2}),/Dados do anúncio inválidos/);
await assert.rejects(()=>createMarketListing(jabuticabaClient,{kind:'stack',itemId:'jabuticaba:rare',startPrice:100,packs:3}),/Dados do anúncio inválidos/);
for(const packs of [0,11,1.5,'2']) await assert.rejects(()=>createMarketListing(client,{kind:'stack',itemId:'wood',startPrice:100,packs}));
for(const kind of ['weapon','armor','accessory']) await assert.rejects(()=>createMarketListing(client,{kind,equipmentId:id,startPrice:100,packs:2}));
await assert.rejects(()=>createMarketListing(client,{kind:'rcore',itemId:'rcore:normal',startPrice:100,packs:2}));
await createMarketListing(client,{kind:'weapon',equipmentId:id,startPrice:100,packs:1});
assert.equal(calls.pop().args.p_packs,1);
await placeMarketBid(client,{listingId:id,amount:120});
assert.deepEqual(calls.pop(),{name:'fibula_market_bid',args:{p_listing_id:id,p_amount:120}});
const cancelClient={rpc:async(name,args)=>{calls.push({name,args});return {data:{ok:true,serverNow:now},error:null};}};
assert.deepEqual(await cancelMarketListing(cancelClient,id),{ok:true,serverNow:now});
assert.deepEqual(calls.pop(),{name:'fibula_market_cancel',args:{p_listing_id:id}});
for(const fn of [
  ()=>createMarketListing(client,{kind:'stack',itemId:'moeda',startPrice:1}),
  ()=>createMarketListing(client,{kind:'weapon',equipmentId:'not-a-uuid',startPrice:1}),
  ()=>placeMarketBid(client,{listingId:id,amount:0}),
  ()=>cancelMarketListing(client,'bad'),
]) await assert.rejects(fn);
let callsOnError=0;
const serverError={rpc:async()=>{callsOnError++;return {data:null,error:{message:'O leilão terminou.'}};}};
await assert.rejects(()=>placeMarketBid(serverError,{listingId:id,amount:100}),e=>e instanceof Error&&e.message==='O leilão terminou.');
assert.equal(callsOnError,1,'não pode repetir RPC não idempotente');
const malformed={rpc:async()=>({data:{listing:{...listing,quantity:0},serverNow:now},error:null})};
await assert.rejects(()=>placeMarketBid(malformed,{listingId:id,amount:100}),/Anúncio do Market inválido/);
assert.equal(isMarketSellAllowed(false,{kind:'stack',itemId:'wood',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'wood',quantity:5}),true);
assert.equal(isMarketSellAllowed(true,{kind:'meal',itemId:'meal-ready-1',quantity:1}),true);
assert.equal(isMarketSellAllowed(true,{kind:'meal',itemId:'meal-ready-1',quantity:2}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'core:normal:closed',quantity:5}),true);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'core:normal:closed',quantity:5}),true);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'wood',quantity:4}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'jabuticaba',quantity:1}),true,'jabuticaba pode ser anunciada individualmente');
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'jabuticaba:rare',quantity:1}),true,'qualquer raridade-base jabuticaba pode ser anunciada');
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'jabuticaba',quantity:0}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'moeda',quantity:5}),false);
assert.equal(isMarketSellAllowed(MARKET_SELLING_ENABLED,{kind:'stack',itemId:'moeda',quantity:5}),false,'moeda nunca pode receber botão de vender');
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'presente_natal',quantity:5}),false);
assert.equal(isMarketSellAllowed(MARKET_SELLING_ENABLED,{kind:'stack',itemId:'presente_natal',quantity:5}),false,'presente_natal nunca pode receber botão de vender');
assert.equal(isMarketSellAllowed(true,{kind:'rcore',itemId:'presente_natal'}),false);
assert.equal(isMarketSellAllowed(true,{kind:'weapon',itemId:'presente_natal',equipmentId:id,equipped:false}),false);
assert.equal(isMarketSellAllowed(true,{kind:'armor',itemId:'presente_natal',equipmentId:id,equipped:false}),false);
assert.equal(isMarketSellAllowed(true,{kind:'accessory',itemId:'presente_natal',equipmentId:id,equipped:false}),false);
assert.match(app,/itemId !== 'presente_natal'/,'presente de Natal não pode receber botão de venda no Baú');
assert.match(app,/const allowed = isMarketSellAllowed\(true,[\s\S]*?if \(!allowed\) return null;/,'Baú só renderiza o botão quando o helper confirma elegibilidade; moeda e presente_natal ficam sem botão');
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'meal:stew',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'meal',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'meal-roasted',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'cooking-meal:stew',quantity:5}),false);
assert.match(app,/Object\.prototype\.hasOwnProperty\.call\(ITEM_SPRITE_FILES, getBaseItemId\(itemId\)\)/,'Baú deve limitar o botão aos itens materiais');
assert.match(app,/isJabuticaba \|\| isOpenCore \|\| isClosedCore \|\| isMaterial/,'jabuticaba deve ter elegibilidade própria, fora dos materiais');
assert.match(app,/maxPacks: isJabuticaba \? 1/,'jabuticaba deve ter limite de um anúncio');
assert.match(app,/marketSellDraft\.itemId\?\.split\(':', 1\)\[0\] !== 'jabuticaba'/,'jabuticaba não deve exibir seletor de pacotes');
assert.match(app,/Consumo em breve: o nível da conta ainda está em ajuste\./,'aviso de consumo deve permanecer no anúncio');
assert.match(app,/Consumir \(em breve\)/,'consumo continua bloqueado no Baú');
assert.equal(isMarketSellAllowed(true,{kind:'weapon',equipmentId:id,equipped:true}),false);
assert.equal(isMarketSellAllowed(true,{kind:'weapon',equipmentId:id,equipped:false}),true);
assert.equal(isMarketSellAllowed(true,{kind:'armor',equipmentId:id,equipped:true}),false);
assert.equal(isMarketSellAllowed(true,{kind:'accessory',equipmentId:id,equipped:true}),false);
assert.match(market,/export const MARKET_SELLING_ENABLED = true/);
assert.match(page,/getMarketMinimumBid\(bidTarget/);
assert.match(page,/isMarketBidAmountValid\(parsedBidAmount, bidTarget, coinCount, config\)/);
assert.match(page,/Seu lance é o maior/);
assert.match(page,/<span>Seu lance<\/span>/);
assert.match(page,/listing\.isMine && scope === 'mine' && listing\.status === 'active' && listing\.bidCount === 0/);
assert.match(page,/Recebeu lance — não pode cancelar/);
assert.match(page,/acquireMarketActionLock\(actionBusyRef\)/);
assert.match(page,/O Market precisa de internet/);
assert.match(page,/As moedas do lance ficam reservadas e voltam se alguém cobrir/);
assert.match(page,/Anúncio cancelado\. O item ficará guardado para resgate/);
assert.match(page,/setListings\(current => current\.map/);
assert.match(page,/setListings\(current => current\.filter/);
assert.match(app,/onWalletRefresh=\{\(\) => \{ void refreshLobbyChestFromCloud\(\); \}\}/);
assert.match(app,/readyCookingMeals\.some\(meal => meal\.id === bauAction\.meal\.id\)/,'só refeições prontas podem ser anunciadas');
assert.doesNotMatch(page,/Vender no Market/);
assert.doesNotMatch(page,/Taxa|fee/i);
assert.match(page,/cancelMarketListing/);
assert.match(page,/placeMarketBid/);
assert.match(css,/\.market-action-dialog/);
assert.match(css,/background:var\(--rl-head/);
assert.match(css,/background:var\(--rl-gold/);
assert.match(css,/color:var\(--rl-gold-fg/);
function rgb(hex){let s=hex.replace('#','');if(s.length===3)s=[...s].map(x=>x+x).join('');return s.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);}
function lum(hex){const x=rgb(hex);return .2126*x[0]+.7152*x[1]+.0722*x[2];}
function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const tokenStart=css.indexOf('/* L4a — Tokens compartilhados da identidade Royale.');
assert.notEqual(tokenStart,-1,'tokens Royale compartilhados precisam existir');
const tokenOpen=css.indexOf('{',tokenStart),tokenEnd=css.indexOf('}',tokenOpen);
const tokens=Object.fromEntries([...css.slice(tokenOpen+1,tokenEnd).matchAll(/(--rl-[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)].map(x=>[x[1],x[2].toLowerCase()]));
for(const required of ['--rl-head','--rl-head-fg','--rl-gold','--rl-gold-fg','--rl-card','--rl-card-fg','--rl-card-muted','--rl-down'])assert.ok(tokens[required],'Token real ausente: '+required);
const normalizeHex=hex=>{const value=hex.slice(1).toLowerCase();return '#'+(value.length===3?[...value].map(channel=>channel+channel).join(''):value);};
const marketCssStart=css.indexOf('/* Market: estilos atualizados do PR #953');
assert.notEqual(marketCssStart,-1,'bloco de estilos do Market precisa existir');
const marketCssEnd=css.indexOf('/* Baú: refeições prontas',marketCssStart);
assert.ok(marketCssEnd>marketCssStart,'fim dos estilos do Market precisa existir antes dos estilos do Baú');
const marketCss=css.slice(marketCssStart,marketCssEnd);
for(const m of marketCss.matchAll(/var\((--rl-[\w-]+)\s*,\s*(#[0-9a-fA-F]{3,8})\)/g))assert.equal(normalizeHex(m[2]),normalizeHex(tokens[m[1]]),'Fallback divergente: '+m[1]);
const palette={head:tokens['--rl-head'],headFg:tokens['--rl-head-fg'],gold:tokens['--rl-gold'],goldFg:tokens['--rl-gold-fg'],card:tokens['--rl-card'],cardFg:tokens['--rl-card-fg'],muted:tokens['--rl-card-muted'],down:tokens['--rl-down'],text:tokens['--rl-text'],panelSoft:tokens['--rl-panel-soft']};
for(const [label,fg,bg] of [['cabeçalho',palette.headFg,palette.head],['botão primário',palette.goldFg,palette.gold],['texto do cartão',palette.cardFg,palette.card],['texto secundário',palette.muted,palette.card],['resumo do item',palette.text,palette.panelSoft]]) assert.ok(contrast(fg,bg)>=4.5,label+' abaixo de 4,5:1');

assert.match(app,/MARKET_SELLING_ENABLED && bauAction\.kind === 'item'/,'Baú precisa respeitar a constante de venda');
assert.match(app,/MARKET_SELLING_ENABLED && !arsenalActionItem\.equipped/,'Arsenal de armas/acessórios precisa respeitar constante e estado equipado');
assert.match(armorSource,/MARKET_SELLING_ENABLED && !equipped/,'Armaduras precisam respeitar constante e estado equipado');
assert.match(accessorySource,/if \(!MARKET_SELLING_ENABLED\) return null/,'acessórios precisam respeitar a constante de venda');
assert.match(accessorySource,/if \(equipped\) return/,'acessórios equipados não podem receber o botão');
assert.match(app,/draft\.kind === 'stack' && config\.lotSize !== 5/,'lotes de materiais e núcleos fechados devem ser de exatamente cinco unidades');
assert.match(app,/const insufficient = kind === 'stack' && bauAction\.item\.quantity < \(isJabuticaba \? 1 : 5\)/,'jabuticaba exige uma unidade e os demais itens stack exigem cinco');
assert.match(app,/Você precisa de 1 unidade/,'mensagem de quantidade mínima da jabuticaba ausente');
assert.match(app,/Você precisa de 5 unidades/,'mensagem de quantidade mínima dos demais itens ausente');
assert.match(app,/quantity: isJabuticaba \? 1 : kind === 'stack' \? 5 : 1/,'jabuticaba anuncia uma unidade, demais stacks cinco e equipamentos uma');
assert.match(app,/readyCookingMeals\.some\(meal => meal\.id === bauAction\.meal\.id\)/,'venda só é exibida para refeição pronta');
assert.doesNotMatch(armorSource,/Vender no Market/,'o texto de venda da armadura deve vir do helper protegido pela constante');
assert.doesNotMatch(accessorySource,/Vender no Market/,'o texto de venda do acessório deve vir do helper protegido pela constante');
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'wood',quantity:5}),true);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'moeda',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'stack',itemId:'meal:stew',quantity:5}),false);
assert.equal(isMarketSellAllowed(true,{kind:'weapon',equipmentId:id,equipped:true}),false);
assert.equal(isMarketSellAllowed(true,{kind:'armor',equipmentId:id,equipped:true}),false);
assert.equal(isMarketSellAllowed(true,{kind:'accessory',equipmentId:id,equipped:true}),false);
assert.equal(isMarketSellAllowed(true,{kind:'rcore',itemId:'rcore:common:weapon'}),true);
const mapped=[];
const mapClient={rpc:async(name,args)=>{mapped.push({name,args});return {data:{listing,serverNow:now},error:null};}};
for(const input of [
 {kind:'stack',itemId:'wood',startPrice:10},
 {kind:'stack',itemId:'core:normal:closed',startPrice:10},
 {kind:'rcore',itemId:'rcore:common:weapon',startPrice:10},
 {kind:'weapon',equipmentId:id,startPrice:10},
 {kind:'armor',equipmentId:id,startPrice:10},
 {kind:'accessory',equipmentId:id,startPrice:10},
]) await createMarketListing(mapClient,input);
assert.deepEqual(mapped.map(x=>[x.args.p_kind,x.args.p_item_id,x.args.p_equipment_id]),[
 ['stack','wood',null],['stack','core:normal:closed',null],['rcore','rcore:common:weapon',null],['weapon',null,id],['armor',null,id],['accessory',null,id],
]);
const mealMapped=[];
const mealListing={id,kind:'meal',category:'food',classKey:null,rarity:'rare',itemId:'meal-ready-1',quantity:1,equipment:null,meal:{id:'meal-ready-1',slot:'quick',name:'Sopa',icon:'🥣',rarity:'rare',effects:{healingPerSecond:2},ingredients:[{itemId:'tomato',quantity:10}]},startPrice:10,currentBid:null,bidCount:0,createdAt:now,expiresAt:'2027-01-01T12:00:00.000Z',endsAt:null,status:'active',isMine:false,isHighBidder:false};
const mealClient={rpc:async(name,args)=>{mealMapped.push({name,args});return {data:{listing:mealListing,serverNow:now},error:null};}};
await createMarketListing(mealClient,{kind:'meal',itemId:'meal-ready-1',startPrice:10});
assert.equal(mealMapped[0].args.p_kind,'meal');
assert.equal(mealMapped[0].args.p_item_id,'meal-ready-1');
assert.equal(mealMapped[0].args.p_equipment_id,null);
await assert.rejects(()=>createMarketListing(mealClient,{kind:'meal',itemId:'meal-ready-1',startPrice:10,packs:2}),/Dados do anúncio inválidos/);
const unsupportedPacksMessage='Só itens empilháveis podem ter mais de um pacote.';
const unsupportedPacksClient={rpc:async()=>({data:null,error:{message:unsupportedPacksMessage}})};
await assert.rejects(()=>createMarketListing(unsupportedPacksClient,{kind:'stack',itemId:'wood',startPrice:10,packs:2}),error=>error instanceof Error&&error.message===unsupportedPacksMessage);
const mealMissingMessage='Esta refeição não está mais no seu Baú.';
const mealMissingClient={rpc:async()=>({data:null,error:{message:mealMissingMessage}})};
await assert.rejects(()=>createMarketListing(mealMissingClient,{kind:'meal',itemId:'meal-ready-1',startPrice:10}),error=>error instanceof Error&&error.message===mealMissingMessage);
const doubleCalls=[];
const doubleClient={rpc:async(name,args)=>{doubleCalls.push(name);return {data:{listing,serverNow:now},error:null};}};
const doubleLock={current:false};
const doubleSubmit=async()=>{if(!acquireMarketActionLock(doubleLock))return;try{await createMarketListing(doubleClient,{kind:'stack',itemId:'wood',startPrice:10});}finally{releaseMarketActionLock(doubleLock);}};
await Promise.all([doubleSubmit(),doubleSubmit()]);
assert.equal(doubleCalls.filter(name=>name==='fibula_market_create_listing').length,1,'toque duplo deve gerar uma única RPC');
const sellModal=app.slice(app.indexOf('market-sell-dialog'),app.indexOf('{bauAction && createPortal'));
assert.doesNotMatch(sellModal,/Taxa|fee/i,'modal de venda não pode mostrar taxa');
assert.match(sellModal,/Lance inicial/);
assert.match(sellModal,/inputMode="numeric"/);
assert.match(app,/Number\.isSafeInteger\(Number\(marketSellPrice\)\)/,'lance inicial precisa ser inteiro');
assert.match(app,/Number\(marketSellPrice\) > marketSellConfig\.maxPrice/,'lance inicial deve respeitar maxPrice');
assert.match(sellModal,/marketSellConfig\.listingDays/);
assert.match(sellModal,/marketSellConfig\.auctionHours/);
assert.match(sellModal,/O comprador leva o lote inteiro\./);
assert.match(sellModal,/'Anunciar'/);
assert.match(sellModal,/>Cancelar</);


const bauSellButtonStart = app.indexOf('className="bau-action-button is-market"');
const bauSellButtonEnd = app.indexOf('</button>', bauSellButtonStart);
const bauSellButton = app.slice(bauSellButtonStart, bauSellButtonEnd);
assert.ok(bauSellButtonStart >= 0 && bauSellButtonEnd > bauSellButtonStart, 'botão de venda do Baú precisa existir no JSX');
assert.ok(bauSellButton.indexOf('setBauAction(null)') >= 0 && bauSellButton.indexOf('setBauAction(null)') < bauSellButton.indexOf('void openMarketSell(draft)'), 'Baú deve fechar o modal antes de abrir o anúncio');
assert.ok(app.includes("kind: 'weapon', equipmentId: arsenalActionItem.weapon.id") && app.includes("setArsenalActionItem(null); void openMarketSell(draft);"), 'venda de arma deve preservar draft e fechar o modal antes do anúncio');
assert.ok(app.includes("kind: 'accessory', equipmentId: arsenalActionItem.accessory.id") && app.includes("setArsenalActionItem(null); void openMarketSell(draft);"), 'venda de acessório deve preservar draft e fechar o modal antes do anúncio');
assert.ok(app.includes("kind: 'armor', equipmentId: armorActionArmor.id") && app.includes("setArmorActionArmor(null); void openMarketSell(draft);"), 'venda de armadura deve preservar draft e fechar o modal antes do anúncio');
assert.ok(app.includes('O anúncio pode ter sido criado. Confira na aba Resgate e na página do Market antes de tentar de novo.'), 'falha de resposta deve orientar conferência antes de tentar novamente');
assert.ok(app.includes("message === 'Anúncio do Market inválido.' || message === 'Resposta do Market inválida.'"));
assert.ok(app.includes('void refreshLobbyChestFromCloud();'));
assert.ok(app.includes('marketSellBusy || marketSellLockRef.current || !acquireMarketActionLock(marketSellLockRef)'), 'submit precisa respeitar estado busy e lock síncrono');
assert.ok(app.includes('disabled={!marketSellConfig || marketSellBusy'), 'botão Anunciar deve ficar desabilitado durante o envio');
assert.ok(app.includes('marketSellPacks * 5') && app.includes('pacotes = {marketSellPacks * 5} itens'), 'modal deve mostrar quantidade total e resumo dos pacotes');
assert.ok(app.includes('maxPacks: isJabuticaba ? 1 : getMarketMaxPacks(bauAction.item.quantity)'), 'máximo de pacotes deve respeitar o estoque do Baú');
assert.ok(app.includes("marketSellDraft.kind === 'stack' && marketSellDraft.itemId?.split(':', 1)[0] !== 'jabuticaba' && <div className=\"market-sell-packs\""), 'seletor deve aparecer somente para stack que não seja jabuticaba');
assert.ok(app.includes('O comprador leva o lote inteiro.'), 'aviso deve informar que o comprador leva o lote inteiro');
assert.match(app,/marketSellDraft\.kind === 'meal' \? '1 refeição'/,'modal deve identificar uma refeição por anúncio');
assert.match(app,/marketSellDraft\.kind === 'stack' && marketSellDraft\.itemId\?\.split\(':', 1\)\[0\] !== 'jabuticaba' && <div className="market-sell-packs"/,'seletor de pacotes só aparece para stack que não seja jabuticaba');
assert.match(app,/kind: 'meal', itemId: bauAction\.meal\.id, quantity: 1/,'draft de refeição deve carregar somente uma unidade e o ID');
assert.match(app,/setBauAction\(null\);\s*void openMarketSell\(draft\)/,'modal de ações deve fechar antes de abrir a venda da refeição');
assert.match(app,/await refreshCookingState\(\);/,'cozinha deve ser atualizada depois de anunciar a refeição');
assert.ok(app.includes("const insufficient = kind === 'stack' && bauAction.item.quantity < (isJabuticaba ? 1 : 5)"), 'jabuticaba exige uma unidade e os demais itens stack exigem cinco');
assert.ok(app.includes('Você precisa de 1 unidade') && app.includes('Você precisa de 5 unidades'), 'mensagens de quantidade mínima devem cobrir jabuticaba e itens comuns');

console.log('market-actions: wrappers, erros, sem retry, elegibilidade, mapeamento, trava anti-toque duplo e contraste OK.');