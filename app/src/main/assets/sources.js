'use strict';

// Stable numeric preferences. The saved preference and the day's effective
// choice are independent, so transient failures never overwrite a manual pick.
const Sources = ((F, calendar) => {
  const ids = [1,2,3,4,5], minimum = 5, horizon = 20;
  const validPct = v => F.number(v) && v > -100 && v <= 100;
  const preference = row => ids.includes(row.sourceId) ? row.sourceId :
    (row.sourceId == null && row.method === 'stocks' ? 3 : 0);

  function consecutive(base, date) {
    if (!calendar.valid(base) || !calendar.valid(date) || base>=date ||
        calendar.open(date)===false || calendar.open(base)===false) return false;
    const next=calendar.plan(base,true);
    return next.certain ? next.tradeDate===date : Date.parse(date)-Date.parse(base)<=8*86400000;
  }
  const minutes = s => Number(s.slice(0,2))*60+Number(s.slice(3,5));
  function candidates(frame, now = F.day(Date.now())) {
    const {code,q,ex,direct,pulse,fit} = frame;
    const list = {}, day=now.slice(0,10), clock=now.slice(11,16);
    if (!q || !F.positive(q.nav) || (q.code && code!==q.code) || !consecutive(q.navDate,day)) return list;
    function offer(id, tick, checkBase=true) {
      if (!tick || !validPct(tick.pct) || typeof tick.time!=='string' ||
          !/^\d{4}-\d\d-\d\d [0-2]\d:[0-5]\d$/.test(tick.time) || tick.time.slice(0,10)!==day) return;
      const at=tick.time.slice(11);
      if (at<'09:15' || at>clock || at>'17:00' ||
          (clock>='15:15' && at<'14:55') ||
          (at<'14:55' && clock<'15:15' && minutes(clock)-minutes(at)>15 &&
           !(clock>='11:30' && clock<='13:10' && at>='11:25'))) return;
      if (checkBase && (tick.code!==code || tick.baseDate!==q.navDate ||
          !F.positive(tick.base) || Math.abs(tick.base-q.nav)>0.000051)) return;
      const computed=q.nav*(1+tick.pct/100);
      if (id===1 && (!F.positive(tick.nav) || Math.abs(tick.nav-computed)>.00011+q.nav*.00006)) return;
      list[id]={id,pct:tick.pct,time:tick.time,nav:id===1?tick.nav:computed};
    }
    offer(1,direct);
    if (!frame.skipReference && F.positive(q.estimate)) {
      offer(2,{pct:F.number(q.referencePct)?q.referencePct:q.estimatePct,time:q.estimateTime},false);
    }
    if(!frame.skipStocks)offer(3,F.basket(q,ex,day),false);
    if (!/债券|货币|海外|QDII|FOF|理财|美元|港股|全球|美股/i.test((q.type||'')+(q.name||''))) {
      offer(4,pulse);
      offer(5,fit);
    }
    return list;
  }

  // A closing observation contains only values obtained before publication,
  // including for sources that were not selected. Never reconstruct a forecast
  // from a published return or infer one from a transaction receipt.
  function record(book, frame, now) {
    const day=now.slice(0,10);
    if (now.slice(11)<'14:55') return book;
    const list=candidates(frame,now);
    const old=book.find(r=>r.date===day);
    if (old && F.number(old.actual)) return book;
    const prices=Object.assign({},old && old.prices);
    let changed=false;
    for (const id of ids) {
      const quote=list[id];
      if (!quote) continue;
      const time=quote.time.slice(11);
      if (time<'14:55' || (prices[id] && prices[id][1]>=time)) continue;
      prices[id]=[quote.pct,time];
      changed=true;
    }
    if (!changed) return book;
    const entry={date:day,baseDate:frame.q.navDate,base:frame.q.nav,prices};
    return book.filter(r=>r.date!==day).concat(entry).sort((a,b)=>a.date.localeCompare(b.date)).slice(-25);
  }

  // Only compare like dates and units. Use the vendor's published daily return
  // (which can reflect a distribution), with an exact NAV-pair fallback.
  function score(book,q) {
    if (!q || !calendar.valid(q.navDate) || !F.positive(q.nav)) return book;
    const history = new Map((q.history||[]).filter(h=>h.date<=q.navDate).map(h=>[h.date,h]));
    const latest=history.get(q.navDate);
    history.set(q.navDate,{nav:q.nav,pct:F.number(q.navPct)?q.navPct:latest && latest.pct});
    return book.map(entry=>{
      const h=history.get(entry.date);
      if (!h || !F.positive(h.nav)) return entry;
      const prev=history.get(entry.baseDate);
      if (prev && Math.abs(prev.nav-entry.base)>.000051) return {...entry,actual:null};
      const actual=validPct(h.pct) ? h.pct :
        prev && F.positive(prev.nav) ? (h.nav/prev.nav-1)*100 : null;
      return validPct(actual) ? {...entry,actual} : entry;
    });
  }

  function startDay(end) {
    let t=Date.parse(end);
    if (!Number.isFinite(t)) return end;
    for (let count=0;count<horizon;t-=86400000) {
      const d=new Date(t).toISOString().slice(0,10);
      if (calendar.open(d)!==false && ++count===horizon) return d;
    }
  }
  function choose(row,list,book,latest) {
    const start=startDay(latest), stats={};
    const usable=book.filter(r=>r.date>=start && r.date<=latest && F.number(r.actual));
    for (const id of ids) {
      const errors=usable.filter(r=>r.prices[id] && validPct(r.prices[id][0]))
        .map(r=>Math.abs(r.prices[id][0]-r.actual));
      stats[id]={n:errors.length, error:errors.length?errors.reduce((x,y)=>x+y,0)/errors.length:null};
    }
    const manual=preference(row);
    const active=ids.filter(id=>list[id]);
    const trained=active.filter(id=>stats[id].n>=minimum).sort((a,b)=>
      stats[a].error-stats[b].error || stats[b].n-stats[a].n || a-b);
    const auto=trained[0]||active[0];
    const chosen=list[manual]||list[auto]||null;
    return {manual,list,stats,chosen,auto,learned:trained.length>0,
      fallback:!!(manual && chosen && chosen.id!==manual)};
  }
  return {ids,minimum,horizon,candidates,record,score,choose,preference};
})(typeof module!=='undefined' ? require('./core') : Fund,
   typeof module!=='undefined' ? require('./calendar') : TradingDays);
if(typeof module!=='undefined')module.exports=Sources;
