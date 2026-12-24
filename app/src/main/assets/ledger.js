'use strict';

// Immutable transactions, replayed from an opening balance. The published NAV is
// copied into each execution so later cache expiry cannot change past results.
const Ledger = (() => {
  const days = typeof module !== 'undefined' ? require('./calendar') : TradingDays;
  const numeric = Number.isFinite;
  const valid = (condition, message) => { if (!condition) throw Error(message); };
  const round = (n, factor=100) => Math.round(n*factor+Number.EPSILON*Math.abs(n*factor))/factor;
  const units = n=>round(n,1e8);
  const special = r=>/QDII|FOF|港股|海外|全球|美元|美股|互认|跨境/i.test((r.type||'')+(r.name||''));
  const records = r=>r.trades||[];
  const pending = r=>records(r).filter(t=>!t.done);
  const opening = r=>r.opening || {shares:r.shares||0,cost:numeric(r.cost)?r.cost:null,realized:0,date:''};
  const compare = (a,b)=>a.tradeDate.localeCompare(b.tradeDate)||
    (a.side===b.side ? 0 : a.side==='sell' ? -1 : 1);
  const number = (s, label, digits=2, signed=false)=>{
    const raw=String(s==null?'':s).trim();
    const n=Number(raw);
    valid(/^-?(?:\d+\.?\d*|\.\d+)$/.test(raw) && numeric(n) && Math.abs(n)<=1e11 &&
      (signed||n>=0) && (raw.split('.')[1]||'').length<=digits,
      '请检查'+label+'，最多 '+digits+' 位小数');
    return n;
  };
  // Rates are stored as percentage points. Keep the fee unresolved until
  // the pricing day's NAV is known. Old records retain their fixed amount.
  function redemption(shares,nav,rate) {
    const gross=round(shares*nav);
    const fee=round(gross*rate/100);
    return {fee,amount:round(gross-fee)};
  }
  function execute(t,nav,actual) {
    valid(numeric(nav)&&nav>0,'请填写成交净值');
    const result={...t,nav,done:true};
    if(t.side==='buy') {
      result.shares=actual==null?round((t.amount-t.fee)/nav):actual;
      valid(result.shares>0,'扣费后买入份额须大于零');
    } else if(numeric(t.feeRate)) {
      const sale=redemption(t.shares,nav,t.feeRate);
      result.fee=sale.fee;
      result.amount=actual==null?sale.amount:actual;
    } else {
      valid(t.fee<=round(t.shares*nav),'费用不能超过卖出金额');
      result.amount=actual==null?round(round(t.shares*nav)-t.fee):actual;
      valid(result.amount>=0,'费用不能超过卖出金额');
    }
    return result;
  }
  // Input "date" is the date submitted by the user, not necessarily the pricing day.
  function order(form,today) {
    valid(days.valid(form.date)&&form.date<=today,'请选择今天或以前的申请日期');
    valid(form.side==='buy'||form.side==='sell','请确认操作类型');
    const plan=days.plan(form.date,!!form.late);
    const buy=form.side==='buy';
    const qty=number(form.quantity,buy?'买入金额':'卖出份额',buy?2:8);
    const rated=!buy&&form.feeRate!==undefined;
    const fee=rated?null:number(form.fee||'0','手续费');
    valid(qty>0,buy?'买入金额须大于零':'卖出份额须大于零');
    valid(!buy||fee<qty,'买入手续费须小于金额');
    const t={...plan,id:form.id,date:form.date,late:!!form.late,side:form.side,fee,
      [buy?'amount':'shares']:qty,done:false,manual:form.mode!=='auto'};
    if(rated) {
      t.feeRate=number(form.feeRate,'卖出费率',4);
      valid(t.feeRate<=100,'卖出费率不能超过 100%');
    }
    if(form.mode!=='actual')return t;
    valid(days.valid(form.tradeDate)&&form.tradeDate>=form.date&&form.tradeDate<=today,
      '成交日应在申请日至今天之间');
    valid(days.valid(form.confirmDate)&&form.confirmDate>=form.tradeDate&&form.confirmDate<=today,
      '确认日应在成交日至今天之间');
    t.tradeDate=form.tradeDate;
    t.confirmDate=form.confirmDate;
    const actual=form.actual==null||form.actual===''?null:number(form.actual,buy?'实得份额':'实收金额',buy?8:2);
    return execute(t,number(form.nav,'成交净值',8),actual);
  }
  function account(base) {
    return {shares:units(base.shares),book:base.shares===0?0:numeric(base.cost)?base.cost*base.shares:null,
      realized:base.realized||0};
  }
  function apply(a,t) {
    if(t.side==='buy') {
      a.shares=units(a.shares+t.shares);
      if(numeric(a.book))a.book+=t.amount;
    } else {
      valid(t.shares<=a.shares+1e-9,'卖出份额超出当时的持仓，请核对买卖记录');
      const soldCost=t.shares===a.shares?a.book:numeric(a.book)?a.book*t.shares/a.shares:null;
      a.realized=numeric(a.realized)&&numeric(soldCost)?a.realized+t.amount-soldCost:null;
      a.shares=units(a.shares-t.shares);
      a.book=!a.shares?0:numeric(soldCost)?a.book-soldCost:null;
    }
  }
  function rebuild(row,trades=records(row),base=opening(row)) {
    const list=trades.slice().sort(compare);
    const a=account(base);
    // Reserve all sell orders (including unconfirmed ones). A buy only becomes
    // available for redemption on its confirmation date, even when backdating.
    const buys=list.filter(t=>t.done&&t.side==='buy').sort((x,y)=>x.confirmDate.localeCompare(y.confirmDate));
    let free=units(base.shares), i=0;
    for(const t of list) {
      valid(!base.date||t.tradeDate>=base.date,'交易日期早于期初日期');
      if(t.side==='sell') {
        while(i<buys.length&&buys[i].confirmDate<=t.tradeDate)free=units(free+buys[i++].shares);
        valid(t.shares<=free+1e-9,'可卖份额不足，请检查交易日期和待确认的卖出');
        free=units(free-t.shares);
      }
      if(t.done)apply(a,t);
    }
    return {...row,opening:base,trades:list,shares:a.shares,
      cost:a.shares&&numeric(a.book)?a.book/a.shares:null,realized:a.realized};
  }
  function available(row,skipId) {
    // Editing a sale releases its reservation or restores its redeemed shares.
    const prior=skipId&&records(row).find(t=>t.id===skipId&&t.done&&t.side==='sell');
    const reserved=pending(row).reduce((n,t)=>n+(t.side==='sell'&&t.id!==skipId?t.shares:0),0);
    return units((row.shares||0)+(prior?prior.shares:0)-reserved);
  }
  function settle(row,history,today) {
    const prices=new Map(history.map(h=>[h.date,h.nav]));
    let changed=false;
    const next=records(row).map(t=>{
      if(t.done||t.manual||!t.certain||t.confirmDate>today||special(row))return t;
      const nav=prices.get(t.tradeDate);
      if(!numeric(nav)||nav<=0)return t;
      try {
        const filled=execute(t,nav);
        changed=true;
        return filled;
      } catch(e) { return t; } // Fee or rounding problem. Leave available for correction.
    });
    return changed?rebuild(row,next):row;
  }
  function put(row,t,history,today) {
    const list=records(row).filter(old=>old.id!==t.id);
    list.push(t);
    // Fill historical buys before checking whether later sells are covered.
    const base=opening(row);
    const draft={...row,opening:base,trades:list};
    return rebuild(settle(draft,history,today));
  }
  function remove(row,id) {
    return rebuild(row,records(row).filter(t=>t.id!==id));
  }
  function cumulative(row,nav) {
    const realised=row.realized===undefined?0:row.realized;
    if(!numeric(realised))return null;
    if(!row.shares)return realised;
    return numeric(nav)&&numeric(row.cost)?realised+(nav-row.cost)*row.shares:null;
  }
  function series(row,history) {
    const base=opening(row);
    const trades=records(row).filter(t=>t.done).sort(compare);
    if(!base.shares&&!trades.length)return [];
    const a=account(base), out=[];
    const start=base.shares?[base.date,trades[0]&&trades[0].tradeDate].filter(Boolean).sort()[0]:trades[0].tradeDate;
    let i=0;
    for (const h of history) {
      if(!start||h.date<start)continue;
      while(i<trades.length&&trades[i].tradeDate<=h.date)apply(a,trades[i++]);
      if(numeric(a.book)&&numeric(a.realized))out.push({date:h.date,value:round(a.realized+a.shares*h.nav-a.book)});
    }
    return out;
  }
  return {number,order,redemption,special,records,pending,opening,available,settle,put,remove,rebuild,cumulative,series};
})();
if(typeof module!=='undefined')module.exports=Ledger;
