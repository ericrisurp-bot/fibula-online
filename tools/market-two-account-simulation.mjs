import assert from 'node:assert/strict';

/**
 * Simulação determinística e totalmente em memória do fluxo de leilão do Market.
 *
 * Não importa cliente Supabase, não chama RPC, não acessa rede e não grava dados.
 * Este teste valida invariantes do fluxo esperado entre duas contas fictícias;
 * não substitui testes de integração das funções SQL/RPC do servidor.
 */

function createAccount(id, coins, inventory) {
  return { id, coins, inventory: new Map(Object.entries(inventory)), reservedCoins: 0, claims: [] };
}

function quantity(account, itemId) {
  return account.inventory.get(itemId) ?? 0;
}

function addItem(account, itemId, amount) {
  const next = quantity(account, itemId) + amount;
  if (next === 0) account.inventory.delete(itemId);
  else account.inventory.set(itemId, next);
}

function createListing(seller, { itemId, quantity: amount, startPrice }) {
  assert.ok(itemId && Number.isSafeInteger(amount) && amount >= 5, 'lote inválido');
  assert.ok(Number.isSafeInteger(startPrice) && startPrice > 0, 'preço inicial inválido');
  assert.ok(quantity(seller, itemId) >= amount, 'inventário insuficiente');
  addItem(seller, itemId, -amount);
  return {
    sellerId: seller.id,
    itemId,
    quantity: amount,
    startPrice,
    currentBid: null,
    highestBidderId: null,
    status: 'active',
    bidCount: 0,
  };
}

function placeBid(listing, bidder, amount, minIncrement = 10) {
  assert.equal(listing.status, 'active', 'anúncio não está ativo');
  assert.notEqual(bidder.id, listing.sellerId, 'não é permitido dar lance no próprio anúncio');
  const minimum = listing.currentBid === null ? listing.startPrice : listing.currentBid + minIncrement;
  assert.ok(Number.isSafeInteger(amount) && amount >= minimum, 'lance abaixo do mínimo');
  const available = bidder.coins - bidder.reservedCoins;
  assert.ok(amount <= available, 'saldo disponível insuficiente');

  const previousBidderId = listing.highestBidderId;
  const previousAmount = listing.currentBid;
  if (previousBidderId && previousAmount !== null) {
    const previousBidder = accounts.get(previousBidderId);
    previousBidder.reservedCoins -= previousAmount;
  }
  bidder.reservedCoins += amount;
  listing.currentBid = amount;
  listing.highestBidderId = bidder.id;
  listing.bidCount += 1;
  return { previousBidderId, previousAmount };
}

function cancelListing(listing, seller) {
  assert.equal(listing.status, 'active', 'anúncio não está ativo');
  assert.equal(seller.id, listing.sellerId, 'somente o vendedor pode cancelar');
  assert.equal(listing.bidCount, 0, 'anúncio com lance não pode ser cancelado');
  addItem(seller, listing.itemId, listing.quantity);
  listing.status = 'cancelled';
}

function settleListing(listing, seller, buyer) {
  assert.equal(listing.status, 'active', 'anúncio não está ativo');
  assert.ok(listing.highestBidderId, 'não existe lance vencedor');
  assert.equal(listing.highestBidderId, buyer.id, 'comprador não é o maior lance');
  assert.notEqual(seller.id, buyer.id);
  const amount = listing.currentBid;
  assert.ok(Number.isSafeInteger(amount) && amount > 0);
  assert.ok(buyer.reservedCoins >= amount);
  buyer.reservedCoins -= amount;
  buyer.coins -= amount;
  seller.coins += amount;
  addItem(buyer, listing.itemId, listing.quantity);
  listing.status = 'sold';
  seller.claims.push({ type: 'coins_sale', amount });
  buyer.claims.push({ type: 'item_won', itemId: listing.itemId, quantity: listing.quantity });
}

const seller = createAccount('conta-vendedora-ficticia', 100, { wood: 20 });
const buyer = createAccount('conta-compradora-ficticia', 500, { stone: 3 });
const secondBuyer = createAccount('segunda-conta-ficticia', 250, {});
const accounts = new Map([[seller.id, seller], [buyer.id, buyer], [secondBuyer.id, secondBuyer]]);

// 1. Publicação: o lote sai do inventário do vendedor e fica retido no anúncio.
const listing = createListing(seller, { itemId: 'wood', quantity: 5, startPrice: 100 });
assert.equal(quantity(seller, 'wood'), 15);
assert.equal(listing.status, 'active');

// 2. Bloqueios: auto-lance, valor inválido e saldo insuficiente não alteram o estado.
assert.throws(() => placeBid(listing, seller, 100), /próprio anúncio/);
assert.throws(() => placeBid(listing, buyer, 99), /abaixo do mínimo/);
assert.throws(() => placeBid(listing, secondBuyer, 300), /saldo disponível insuficiente/);
assert.equal(listing.bidCount, 0);
assert.equal(buyer.reservedCoins, 0);
assert.equal(secondBuyer.reservedCoins, 0);

// 3. Lance inicial e disputa: a reserva do lance anterior é liberada ao ser superado.
placeBid(listing, buyer, 100);
assert.equal(buyer.reservedCoins, 100);
assert.equal(buyer.coins, 500, 'saldo nominal permanece até a liquidação');
placeBid(listing, secondBuyer, 120);
assert.equal(buyer.reservedCoins, 0, 'lance superado deve ser desbloqueado');
assert.equal(secondBuyer.reservedCoins, 120);
assert.equal(listing.currentBid, 120);
assert.equal(listing.highestBidderId, secondBuyer.id);
assert.equal(listing.bidCount, 2);

// 4. Liquidação: item vai ao vencedor e moedas vão ao vendedor.
settleListing(listing, seller, secondBuyer);
assert.equal(listing.status, 'sold');
assert.equal(quantity(seller, 'wood'), 15);
assert.equal(quantity(secondBuyer, 'wood'), 5);
assert.equal(seller.coins, 220);
assert.equal(secondBuyer.coins, 130);
assert.equal(secondBuyer.reservedCoins, 0);
assert.deepEqual(seller.claims, [{ type: 'coins_sale', amount: 120 }]);
assert.deepEqual(secondBuyer.claims, [{ type: 'item_won', itemId: 'wood', quantity: 5 }]);

// 5. Cancelamento sem lances: o lote volta ao inventário do vendedor.
const cancellable = createListing(seller, { itemId: 'wood', quantity: 5, startPrice: 50 });
assert.equal(quantity(seller, 'wood'), 10);
cancelListing(cancellable, seller);
assert.equal(cancellable.status, 'cancelled');
assert.equal(quantity(seller, 'wood'), 15);

// 6. Cancelamento após lance é recusado e preserva item e reserva.
const nonCancellable = createListing(seller, { itemId: 'wood', quantity: 5, startPrice: 50 });
placeBid(nonCancellable, buyer, 50);
assert.throws(() => cancelListing(nonCancellable, seller), /com lance não pode ser cancelado/);
assert.equal(quantity(seller, 'wood'), 10);
assert.equal(buyer.reservedCoins, 50);

// 7. Contabilidade: item anunciado está retido; moedas reservadas não são gastas duas vezes.
assert.equal(quantity(seller, 'wood') + quantity(secondBuyer, 'wood'), 20);
assert.equal(seller.coins + buyer.coins + secondBuyer.coins, 850);
assert.equal(buyer.reservedCoins, 50);
assert.equal(secondBuyer.reservedCoins, 0);

console.log('market-two-account-simulation: publicação, disputa, reserva, reembolso de lance superado, liquidação, cancelamento e bloqueios OK (somente memória).');
