'use strict';

// All inputs are Beijing civil dates. Read the ledger without mutating or
// settling it. A period measures the change in value net of external cash.
const Profit = (() => {
  const ledger=typeof module!=='undefined'?require('./ledger'):Ledger;
  const days=typeof module!=='undefined'?require('./calendar'):TradingDays;
  const numeric=Number.isFinite;
  const cents=n=>Math.sign(n)*Math.round(Math.abs(n)*100+1e-8)/100 || 0;
  const iso=d=>d.toISOString().slice(0,10);

  function startOf(key,date) {
    if(key==='year') return date.slice(0,4)+'-01-01';
    if(key==='month') return date.slice(0,7)+'-01';
    if(key!=='week') return date;
    const d=new Date(date);
    d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    return iso(d);
  }

  function replay({row,history,estimate},today,next) {
    const base=ledger.opening(row);
    const trades=ledger.records(row).filter(t=>t.done&&t.tradeDate<=today);
    if(!base.shares&&!base.realized&&!trades.length)return null;
    const prices=new Map(), orders=new Map();
    for(const t of trades) {
      if(!orders.has(t.tradeDate))orders.set(t.tradeDate,[]);
      orders.get(t.tradeDate).push(t);
      prices.set(t.tradeDate,t.nav);
    }
    for(const p of history) {
      if(p.date<=today&&p.nav>0&&numeric(p.nav)&&days.valid(p.date))prices.set(p.date,p.nav);
    }
    const dates=[...prices.keys()].sort();
    const last=dates[dates.length-1];
    const firstTrade=dates.find(d=>orders.has(d));
    const start=base.shares?(base.date||firstTrade||last||today):firstTrade;
    const stale=last&&last<start&&next(last)<=start;
    const lifetime=ledger.cumulative(row,stale?null:prices.get(last));
    const live=estimate&&estimate.date===today&&estimate.nav>0&&numeric(estimate.nav)&&last<today;
    if(live) { dates.push(today); prices.set(today,estimate.nav); }

    // The opening balance is a snapshot. Only subsequent moves and confirmed
    // transactions have dates. Old undated holdings start at the last NAV.
    const moves=[],missing=[];
    let shares=base.shares, previous, previousDate;
    for(const date of dates) {
      const nav=prices.get(date);
      if(date<start) {
        if(shares&&next(date)>start){previous=nav;previousDate=start;}
        continue;
      }
      const held=shares, list=orders.get(date)||[];
      let cash=0;
      for(const t of list) {
        const buy=t.side==='buy';
        shares+=(buy?1:-1)*t.shares;
        cash+=buy?-t.amount:t.amount;
      }
      if(list.length)shares=Math.round(shares*1e8)/1e8;
      if(held&&!previousDate&&date>start)missing.push([next(start),date]);
      if(list.length||(held&&previousDate)) {
        const value=shares*nav-held*(previousDate?previous:nav)+cash;
        const expected=held&&previousDate?next(previousDate):date;
        const from=expected>date?date:expected;
        moves.push({date,from,value,estimated:live&&date===today});
      }
      previous=nav;
      previousDate=date;
    }
    if(shares) {
      const from=previousDate?next(previousDate):start;
      if(from<=today)missing.push([from,today]);
    }
    return {row,start,lifetime,moves,missing};
  }

  function build(items,today) {
    const sessions=new Map();
    function next(date) {
      if(!sessions.has(date))sessions.set(date,days.plan(date,true).tradeDate);
      return sessions.get(date);
    }
    const accounts=items.map(item=>replay(item,today,next)).filter(Boolean);
    function summary(key,through=today) {
      const start=startOf(key,through), all=key==='all';
      const parts=[];
      let partial=false,estimated=false,total=0;
      for(const account of accounts) {
        let value=null,live=false;
        if(all) {
          value=account.lifetime;
          if(!numeric(value))partial=true;
        } else {
          if(account.missing.some(([a,b])=>a<=through&&b>=start))partial=true;
          for(const m of account.moves) {
            if(m.from>through)break;
            if(m.date<start)continue;
            // A change spanning missing marks can be included only when the
            // entire interval is in range. Never assign it to a single day.
            if(m.date>through||m.from<start){partial=true;continue;}
            value=(value||0)+m.value;
            if(m.estimated)live=true;
          }
        }
        if(numeric(value)) {
          total+=value;
          parts.push({row:account.row,value:cents(value),estimated:live});
        }
        if(live)estimated=true;
      }
      const value=parts.length?cents(total):null;
      return {value,parts,partial,estimated};
    }
    return {summary,accounts};
  }
  return {build,startOf};
})();
if(typeof module!=='undefined')module.exports=Profit;
