'use strict';
const assert=require('assert').strict;
const S=require('../app/src/main/assets/sources');
const F=require('../app/src/main/assets/core');
const date='2026-12-23', code='900100', now=date+' 15:10', time=date+' 15:00';
const row={code,shares:1000,cost:1};
const q={code,name:'示例指数',nav:1,navDate:'2026-12-22',estimate:1.019,estimateTime:time,estimatePct:1.9,referencePct:2};
const base={code,base:1,baseDate:q.navDate,time};
const frame={code,q,direct:{...base,nav:1.015,pct:1.5},
  ex:{date:'2026-09-30',stocks:[1,2,3].map(n=>({code:'A'+n,quoteTime:time,weight:10,pct:n}))},
  pulse:{...base,pct:-1.1},fit:{...base,pct:.75}};
const list=S.candidates(frame,now);
assert.deepEqual(Object.keys(list),['1','2','3','4','5']);
assert.equal(list[2].pct,2);
assert.equal(list[4].pct,-1.1);
assert.equal(S.choose(row,list,[],q.navDate).chosen.id,1);
assert.equal(S.choose({...row,method:'stocks'},list,[],q.navDate).chosen.id,3);
assert.equal(S.choose({...row,sourceId:0,method:'stocks'},list,[],q.navDate).chosen.id,1);
const manual={...row,sourceId:4};
let decision=S.choose(manual,list,[],q.navDate);
assert.equal(decision.chosen.id,4);
assert.equal(F.evaluate(row,q,frame.ex,date,decision).amount,989);
const lost=S.candidates({...frame,pulse:null},now);
decision=S.choose(manual,lost,[],q.navDate);
assert.ok(decision.fallback);
assert.equal(decision.chosen.id,1);
assert.equal(S.choose(manual,list,[],q.navDate).chosen.id,4);
for (const field of [{base:2},{baseDate:'2026-12-21'},{code:'900101'},{time:date+' 16:00'},
  {time:date+' 10:00'},{nav:1.2},{pct:NaN}]) {
  assert.ok(!S.candidates({...frame,direct:{...frame.direct,...field}},now)[1]);
}
assert.deepEqual(S.candidates(frame,'2026-12-24 15:03'),{});
assert.deepEqual(S.candidates({...frame,q:{...q,navDate:'2026-12-21'}},now),{});
assert.deepEqual(S.candidates(frame,date+' 14:58'),{});
assert.ok(S.candidates({...frame,pulse:{...frame.pulse,time:date+' 11:28'}},date+' 12:45')[4]);
const official={...q,nav:1.01,navDate:date,navPct:1,prevNav:1};
const closed=S.candidates({...frame,q:official},now);
assert.deepEqual(closed,{});
decision=S.choose(manual,closed,[],date);
assert.equal(F.evaluate(row,official,frame.ex,date,decision).amount,1010);
assert.deepEqual(S.record([],{...frame,q:official},now),[]);
assert.deepEqual(S.record([],frame,date+' 14:00'),[]);
let book=S.record([],frame,now);
assert.equal(book.length,1);
assert.equal(Object.keys(book[0].prices).length,5);
assert.deepEqual(S.record(book,frame,now),book);
assert.ok(!('actual' in S.score(book,q)[0]));
assert.equal(S.score(book,{...official,navPct:0})[0].actual,0);
assert.equal(S.score(book,{...official,navPct:2})[0].actual,2);
book=S.score(book,official);
assert.equal(book[0].actual,1);
assert.deepEqual(S.record(book,{...frame,direct:{...frame.direct,time:date+' 15:05',pct:.5,nav:1.005}},now),book);
const missed=S.score(S.record([],frame,now),{navDate:'2026-12-24',nav:1.05,navPct:4,history:[{date,nav:1.01,pct:1}]});
assert.equal(missed[0].actual,1);
const training=['16','17','18','21','22'].map((d,i)=>({date:'2026-12-'+d,
  prices:{1:[2,'15:00'],2:[.9,'15:00'],4:[1.5,'15:00'],5:[i?1:0,'15:00']},actual:1}));
decision=S.choose(row,list,training.slice(1),q.navDate);
assert.ok(!decision.learned);
assert.equal(decision.chosen.id,1);
decision=S.choose(row,list,training,q.navDate);
assert.ok(decision.learned);
assert.ok(Math.abs(decision.stats[2].error-.1)<1e-8);
assert.equal(decision.stats[2].n,5);
assert.equal(decision.chosen.id,2);
assert.equal(S.choose(manual,list,training,q.navDate).chosen.id,4);
assert.equal(S.choose(manual,lost,training,q.navDate).chosen.id,2);
assert.equal(S.choose(row,list,training,'2027-02-10').stats[2].n,0);
assert.equal(S.choose(row,list,training,'2026-12-18').stats[2].n,3);
console.log('Source ranking, history, dating and failover tests passed');
