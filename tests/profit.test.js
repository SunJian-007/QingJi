'use strict';
const assert = require('assert').strict;
const Ledger = require('../app/src/main/assets/ledger');
const P = require('../app/src/main/assets/profit');

const fri='2026-12-18', mon='2026-12-21', tue='2026-12-22', wed='2026-12-23';
const opening={date:fri,shares:100,cost:.9,realized:5};
const fund=(base=opening,trades=[])=>Ledger.rebuild({code:'900111'},trades,base);
const item=(row,points,estimate)=>({row,history:points.map(([date,nav])=>({date,nav})),estimate});
const buy={side:'buy',done:true,tradeDate:mon,confirmDate:tue,shares:100,amount:111,fee:1,nav:1.1};
const sell={side:'sell',done:true,tradeDate:tue,confirmDate:wed,shares:200,amount:238,fee:2,nav:1.2};
const pending={side:'buy',done:false,tradeDate:wed,amount:900,fee:0};
const quotes=[[fri,1],[mon,1.1],[tue,1.2],[wed,1.3]];
const closed=fund(opening,[buy,sell,pending]);
const report=P.build([item(closed,quotes)],wed);

// Count only market movement and fees, including a sale on the pricing day.
// Opening P&L of 15 belongs to the lifetime figure, never to Friday.
assert.equal(report.summary('day',fri).value,null);
assert.equal(report.summary('day',mon).value,9);
assert.equal(report.summary('day',tue).value,18);
assert.equal(report.summary('day').value,null);
assert.equal(report.summary('week').value,27);
assert.equal(report.summary('all').value,42);
assert.equal(P.build([item(closed,[])],wed).summary('all').value,42);
assert.equal(P.build([item(fund(opening,[buy]),quotes)],wed).summary('week').value,49);
assert.equal(report.summary('week').value,27);

// A first purchase, a sale to zero and re-entry must not book capital as profit.
const start={date:'',shares:0,cost:null,realized:0};
const reopened=fund(start,[buy,{...sell,shares:100,amount:118},{...buy,tradeDate:wed,confirmDate:wed,amount:131,nav:1.3}]);
const result=P.build([item(reopened,quotes)],wed);
assert.equal(result.summary('day',mon).value,-1);
assert.equal(result.summary('day',tue).value,8);
assert.equal(result.summary('day').value,-1);
assert.equal(result.summary('all').value,6);
assert.equal(result.summary('week').value,6);

// Missing costs block lifetime gain only. Legacy holdings with no known date
// cannot be projected backwards over historical prices.
const unknown=fund({...opening,cost:null});
const incomplete=P.build([item(unknown,quotes),item(closed,quotes)],wed);
assert.equal(incomplete.summary('all').partial,true);
assert.equal(incomplete.summary('all').value,42);
assert.equal(incomplete.summary('week').value,57);
assert.equal(P.build([item({shares:50,cost:.9},quotes)],wed).summary('week').value,null);
assert.equal(P.build([],wed).summary('all').value,null);
assert.equal(P.build([item(fund(start,[pending]),quotes)],wed).summary('all').value,null);
assert.equal(P.build([item(fund(),[[fri,1],[mon,1]])],mon).summary('day').value,0);
const soldLegacy=fund({...opening,date:''},[{...sell,tradeDate:mon,shares:100,amount:118}]);
assert.equal(P.build([item(soldLegacy,quotes.slice(0,3),{date:wed,nav:1.3})],wed).summary('day').value,null);
const stale=P.build([item(fund({...opening,date:tue}),[[fri,1.5]])],wed);
assert.equal(stale.summary('all').value,null);
assert.equal(stale.summary('all').partial,true);
const weekend=fund({...opening,date:'2026-12-20'});
assert.equal(P.build([item(weekend,quotes)],wed).summary('day',mon).value,10);
// Like the home screen, round the portfolio once after combining fractional cents.
const tiny=item(fund({...opening,shares:1}),[[fri,1],[mon,1.004]]);
assert.equal(P.build([tiny,tiny],mon).summary('day').value,.01);

// Never count an intraday price twice, reuse yesterday's estimate, or retain
// it after publication. Lifetime P&L follows the ledger's official figure.
const estimate={date:wed,nav:1.25};
const live=P.build([item(fund(),quotes.slice(0,3),estimate)],wed);
assert.equal(live.summary('day').value,5);
assert.equal(live.summary('week').value,25);
assert.equal(live.summary('month').estimated,true);
assert.equal(live.summary('all').value,35);
const final=P.build([item(fund(),quotes,estimate)],wed);
assert.equal(final.summary('day').value,10);
assert.equal(final.summary('week').estimated,false);
assert.equal(P.build([item(fund(),quotes.slice(0,3),{date:tue,nav:2})],wed).summary('day').value,null);

// A gap can support a whole-period change but not a spurious one-day spike.
const gap=P.build([item(fund(),[[fri,1],[wed,1.3]])],wed);
assert.equal(gap.summary('day').value,null);
assert.equal(gap.summary('week').value,30);
const missing=P.build([item(fund(),[[tue,1.1],[wed,1.3]])],wed);
assert.equal(missing.summary('week').value,20);
assert.equal(missing.summary('week').partial,true);
assert.equal(missing.summary('day').partial,false);
assert.equal(P.build([item(fund(),[[fri,1],[mon,1.1]])],wed).summary('week').partial,true);

// Use civil dates, including the week spanning New Year, and actual cash totals.
const days=[['2026-12-25',1],['2026-12-28',1.01],['2026-12-29',1.02],
  ['2026-12-30',1.03],['2026-12-31',1.04],['2027-01-04',1.06]];
const rollover=P.build([item(fund({...opening,date:days[0][0]}),days)],'2027-01-04');
assert.equal(rollover.summary('week','2027-01-03').value,4);
assert.equal(rollover.summary('week').value,2);
assert.equal(rollover.summary('month').value,2);
assert.equal(rollover.summary('year').value,2);
assert.equal(rollover.summary('month','2026-12-31').value,4);
console.log('盈亏日历、交易现金流、估算与跨年边界通过');
