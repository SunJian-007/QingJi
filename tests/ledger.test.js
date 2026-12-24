'use strict';
const assert = require('assert').strict;
const L = require('../app/src/main/assets/ledger');
const Fund = require('../app/src/main/assets/core');
const near = (actual,expected) => assert.ok(Number.isFinite(actual) &&
  Math.abs(actual-expected)<1e-8, actual + ' vs ' + expected);

const start = Object.freeze({code:'015795', name:'天弘创业板指数增强C', watch:true});
const dates = ['2026-12-17','2026-12-18','2026-12-21','2026-12-22','2026-12-23','2026-12-24'];
const [thu,fri,mon,tue,wed,now] = dates;
const prices = [1.20,1.25,1.40,1.10,1,1.15].map((nav,i)=>({date:dates[i],nav}));
const order = (id,date,side,quantity,overrides={}) =>
  L.order({id,date,side,quantity,mode:'auto',...overrides},now);
const put = (row,t,asOf=now,history=prices) => L.put(row,t,history,asOf);

// Friday's price is available before Monday, but no shares are credited yet.
const buy = order('b1',fri,'buy','1000');
assert.equal(buy.tradeDate,fri);
assert.equal(buy.confirmDate,mon);
const waiting = put(start,buy,fri);
assert.equal(waiting.shares,0);
assert.equal(L.pending(waiting).length,1);
assert.equal(L.available(waiting),0);
assert.deepEqual(L.series(waiting,prices),[]);
assert.strictEqual(L.settle(waiting,prices,'2026-12-20'),waiting);
assert.throws(()=>put(waiting,order('early',fri,'sell',1),fri));
const late = order('late',fri,'buy','1000',{late:true});
assert.equal(late.tradeDate,mon);
assert.equal(late.confirmDate,tue);
assert.equal(put(start,late,mon).shares,0);
assert.equal(put(start,late,tue).shares,714.29);

// Only an exact official price can settle a record. After settlement, retain
// the original execution even if the data source changes or disappears.
for(const replacement of [null,0,-1,NaN,'1.25']) {
  const missing = [...prices.filter(p=>p.date!==fri),{date:fri,nav:replacement}];
  assert.strictEqual(L.settle(waiting,missing,now),waiting);
}
assert.strictEqual(L.settle(waiting,prices.slice(2),now),waiting);
const held = L.settle(waiting,prices,mon);
assert.equal(held.shares,800);
assert.equal(held.cost,1.25);
assert.equal(held.watch,true);
assert.equal(held.trades[0].nav,1.25);
assert.equal(held.trades[0].done,true);
assert.equal(waiting.trades[0].done,false);
assert.strictEqual(L.settle(held,[{date:fri,nav:3}],now),held);
assert.deepEqual(put(held,buy),held);
assert.deepEqual(L.rebuild(JSON.parse(JSON.stringify(held))),held);
assert.throws(()=>put(held,order('same',fri,'sell',1)));

// Reserve pending sells without changing the confirmed balance. A replacement
// of the same order releases the old reservation before validating the new one.
const sale = order('s1',mon,'sell','300',{fee:'4'});
const reserved = put(held,sale,mon);
assert.equal(reserved.shares,800);
assert.equal(L.available(reserved),500);
assert.equal(L.available(reserved,'s1'),800);
assert.throws(()=>put(reserved,order('extra',mon,'sell',500.01),mon));
assert.equal(L.available(put(reserved,order('s1',mon,'sell',800),mon)),0);
assert.equal(L.available(L.remove(reserved,'s1')),800);
assert.equal(L.pending(reserved).length,1);
const partial = L.settle(reserved,prices,tue);
assert.equal(partial.shares,500);
assert.equal(partial.trades[1].amount,416);
near(partial.cost,1.25);
near(partial.realized,41);
near(L.cumulative(partial,1.4),116);
assert.equal(L.cumulative(partial,null),null);
assert.equal(L.pending(partial).length,0);
assert.throws(()=>L.remove(partial,'b1'));
assert.deepEqual(L.remove(partial,'s1'),held);

const exit = order('s2',tue,'sell',500,{fee:5});
const flat = put(partial,exit);
assert.equal(flat.shares,0);
assert.equal(flat.cost,null);
near(flat.realized,-39);
near(L.cumulative(flat,null),-39);
assert.throws(()=>put(flat,order('tooMuch',wed,'sell',1)));
const again = order('b2',wed,'buy',202,{fee:2});
const rebought = put(flat,again);
assert.equal(rebought.shares,200);
near(rebought.cost,1.01);
near(rebought.realized,-39);
near(L.cumulative(rebought,1.15),-11);
assert.deepEqual(L.series(rebought,prices),
    [0,116,-39,-41,-11].map((value,i)=>({date:dates[i+1],value})));
assert.deepEqual(L.series(rebought,prices.slice(-1)),[{date:now,value:-11}]);

// Insert a historical sell after the rebuy, and compare to chronological replay.
const withoutPartial = L.remove(rebought,'s1');
assert.equal(withoutPartial.shares,500);
near(withoutPartial.cost,577/500);
near(withoutPartial.realized,-80);
assert.deepEqual(put(withoutPartial,sale),rebought);
assert.deepEqual(L.remove(rebought,'b2'),flat);
near(put(held,again).cost,1202/1000);

// Manual / special funds must wait for a real confirmation. An explicit net
// settlement is authoritative, with no second deduction of fees.
const manual = put(start,order('a',fri,'buy',1000,{mode:'manual'}));
assert.equal(manual.shares,0);
assert.strictEqual(L.settle(manual,prices,now),manual);
for(const type of ['QDII','FOF','海外股票型']) {
  assert.equal(put({...start,type},buy).shares,0);
}
const actual = {mode:'actual',tradeDate:fri,confirmDate:tue,nav:'1.25',actual:'795.50',fee:'5'};
const filled = put(manual,order('a',fri,'buy',1000,actual),now,[]);
assert.equal(filled.trades.length,1);
assert.equal(filled.shares,795.5);
near(filled.cost,1000/795.5);
const payout = put(filled,order('pay',wed,'sell',795.5,
  {mode:'actual',tradeDate:wed,confirmDate:now,nav:'1.12',fee:'1.00',actual:'889.96'}));
near(L.cumulative(payout,null),-110.04);
assert.throws(()=>order('bad',fri,'buy',1000,{...actual,confirmDate:thu}));
assert.throws(()=>order('bad',fri,'buy',1000,{...actual,confirmDate:'2026-12-25'}));
assert.throws(()=>order('bad',fri,'buy',1000,{...actual,nav:'0'}));
assert.throws(()=>order('bad',fri,'buy',1000,{...actual,actual:'0'}));
assert.throws(()=>order('bad',fri,'buy',1000,{fee:'1000'}));
assert.throws(()=>order('bad',fri,'buy','1000.001'));
assert.throws(()=>order('bad',fri,'sell','0'));
assert.throws(()=>order('bad','2026-12-25','buy','1'));
const badFee = put(held,order('bad',mon,'sell',10,{fee:20}));
assert.equal(badFee.shares,held.shares);
assert.equal(L.pending(badFee).length,1);
assert.throws(()=>put(held,order('bad',mon,'sell',10,
  {mode:'actual',tradeDate:mon,confirmDate:tue,nav:'1.4',fee:'20',actual:'10'})));

// An opening balance establishes both the earliest price and the historical
// realized profit. Missing opening cost cannot be silently treated as zero.
const base = {shares:500,cost:1.2,realized:10,date:mon};
const legacy = L.rebuild({...start,opening:base});
assert.throws(()=>put(legacy,buy));
assert.throws(()=>put(legacy,order('before',fri,'sell',100)));
assert.deepEqual(L.series(legacy,prices).map(p=>p.value),[110,-40,-90,-15]);
near(L.cumulative(put(legacy,sale),1.4),106);
const unknown = put({...start,shares:300,cost:null},sale);
assert.equal(L.cumulative(unknown,1.4),null);
assert.deepEqual(L.series(unknown,prices),[]);

// Amount-based positions in 1.0 may have more than eight decimal places.
const byAmount = {...start,...Fund.position('amount','1000','40',.9779)};
const all = L.available(byAmount);
const closed = put(byAmount,order('clear',mon,'sell',all));
assert.equal(closed.shares,0);
near(L.cumulative(closed,null),1431.64-960);

// A pending rate must survive a restart without locking in a stale NAV.
const rated=order('rate',mon,'sell',300,{feeRate:'1.5'});
assert.equal(rated.feeRate,1.5);
assert.equal(rated.fee,null);
const parked=JSON.parse(JSON.stringify(put(held,rated,mon)));
assert.equal(L.available(parked),500);
assert.equal(L.available(parked,'rate'),800);
assert.strictEqual(L.settle(parked,prices.slice(3),tue),parked);
const charged=L.settle(parked,prices,tue);
assert.equal(charged.trades[1].fee,6.30);
assert.equal(charged.trades[1].amount,413.70);
near(charged.realized,38.70);
assert.strictEqual(L.settle(charged,[{date:mon,nav:2}],now),charged);
assert.deepEqual(L.rebuild(JSON.parse(JSON.stringify(charged))),charged);
assert.equal(L.available(charged,'rate'),800);
const corrected=put(charged,order('rate',mon,'sell',800,{feeRate:'0.5'}));
assert.equal(corrected.trades[1].fee,5.60);
assert.equal(corrected.shares,0);
assert.equal(L.available(corrected,'rate'),800);
near(corrected.realized,114.40);
assert.deepEqual(L.remove(corrected,'rate'),held);
const noFee=put(held,order('free',mon,'sell',800,{feeRate:0}));
assert.equal(noFee.trades[1].fee,0);
near(noFee.realized,120);

// A fee entered in yuan stays fixed when a different NAV is published.
assert.deepEqual(L.redemption(200,1.2,null,2.35),{fee:2.35,amount:237.65});
assert.deepEqual(L.redemption(200,1.2,0),{fee:0,amount:240});
assert.throws(()=>L.redemption(1,1.2,null,2.35));
const fixedPending=put(held,order('fixed',mon,'sell',200,{fee:'2.35'}),mon);
const fixedDone=L.settle(JSON.parse(JSON.stringify(fixedPending)),prices,tue);
assert.equal(fixedDone.trades[1].fee,2.35);
assert.equal(fixedDone.trades[1].amount,277.65);
near(fixedDone.realized,27.65);
assert.deepEqual(L.rebuild(fixedDone),fixedDone);
assert.strictEqual(L.settle(fixedDone,prices,now),fixedDone);
for(const fee of ['-1','0.333','1%'])assert.throws(()=>order('invalid',mon,'sell',200,{fee}));

// Round the gross and the fee to cents. An explicit receipt is already net.
const receipt={mode:'actual',tradeDate:mon,confirmDate:tue,nav:'1.01',feeRate:0.5};
const rounded=order('round',mon,'sell',100,receipt);
assert.equal(rounded.fee,.51);
assert.equal(rounded.amount,100.49);
const manualNet=order('exact',mon,'sell',100,{...receipt,actual:'100.48'});
assert.equal(manualNet.amount,100.48);
near(put(held,manualNet).realized,-24.52);
assert.equal(order('custom',mon,'sell',100,{...receipt,feeRate:'0.125'}).fee,.13);
for(const feeRate of ['','1.5%',-1,101,.12345,NaN]) {
  assert.throws(()=>order('invalid',mon,'sell',100,{feeRate}));
}
// The last few decimals must not create a residual after redeeming the balance.
const exactShares=L.rebuild({...start,shares:100.12789,cost:1});
const aPart=put(exactShares,order('part',mon,'sell',5,{feeRate:0}),mon);
const full=order('rest',mon,'sell',L.available(aPart),{feeRate:'1.5'});
const allReserved=put(aPart,full,mon);
assert.equal(L.available(allReserved),0);
assert.equal(L.available(allReserved,'rest'),95.12789);
assert.equal(L.settle(allReserved,prices,tue).shares,0);
console.log('Ledger tests passed');
