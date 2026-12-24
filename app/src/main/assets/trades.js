'use strict';
// Nothing entered in these forms is transmitted to a broker. Only official
// observations from the history APIs are eligible for automatic execution.
function navHistory(code,includeReceipts=false) {
  const q=current('quote'+code)||{}, all=new Map();
  if(includeReceipts) {
    for(const t of Ledger.records(getRow(code)||{})) {
      if(t.done) all.set(t.tradeDate,{date:t.tradeDate,nav:t.nav,fromTrade:true});
    }
  }
  const long=current('history'+code);
  for(const p of [...(Array.isArray(long)?long:[]),...(q.history||[])]) {
    if(p.nav>0&&p.date)all.set(p.date,p);
  }
  if(q.nav>0&&q.navDate)all.set(q.navDate,{date:q.navDate,nav:q.nav,pct:q.navPct});
  return [...all.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function profitSeries(row,history) {
  if(!row.opening && row.shares && history.length) {
    return Ledger.series({...row,opening:{...Ledger.opening(row),date:history[history.length-1].date}},history);
  }
  return Ledger.series(row,history);
}
function reconcile(code) {
  const row=getRow(code);
  if(!row||((modal==='trade'||modal==='edit')&&selected&&selected.code===code)) return;
  const q=current('quote'+code);
  try {
    let next=row;
    if(!row.opening&&row.shares&&q&&q.navDate&&!Ledger.records(row).length) {
      next={...row,opening:{...Ledger.opening(row),date:q.navDate},trades:[],realized:0};
    }
    if(Ledger.pending(next).length) {
      if (!next.type&&q&&q.type)next={...next,type:q.type};
      next=Ledger.settle(next,navHistory(code),Fund.today());
    }
    if(next!==row && storeRow(next) && Ledger.pending(row).length>Ledger.pending(next).length) {
      toast(row.name+' · 交易已确认');
    }
  } catch(e) { toast('请核对'+row.name+'的交易记录'); }
}

function cumulativeStat(row,q) {
  const total=Ledger.cumulative(row,q.nav);
  return `<div>累计收益<button data-act="incomeInfo" class="incomeInfo" aria-label="累计收益说明">${icon('info',13)}</button>
    <b class="${state.private?'':shade(total)}">${money(total,true)}</b></div>`;
}
function closedHTML(row,q) {
  const total=Ledger.cumulative(row,q.nav);
  const cleared=Ledger.records(row).some(t=>t.done);
  return `<div class="box line closed"><div><h2>${cleared?'已清仓':'暂未持有'}</h2>
    <button class="link" data-act="edit">期初持仓 ${icon('edit',13)}</button></div>
    <div><button data-act="incomeInfo">累计收益（元） ${icon('info',13)}</button>
    <strong class="${state.private?'':shade(total)}">${cleared?money(total,true):'—'}</strong></div></div>`;
}
function pendingChip(r) {
  const n=Ledger.pending(r).length;
  return n?`<i class="pendingChip">${n} 笔待确认</i>`:'';
}
function archiveHTML(list) {
  if(!list.length) return `<div class="empty"><h2>暂无买卖记录</h2>
    <p>点开基金记一笔买入或卖出<br>清仓后仍可在这里查看累计收益</p><button class="primary" data-act="add">搜索基金</button></div>`;
  const last=v=>v.row.trades[v.row.trades.length-1];
  list.sort((a,b)=>last(b).date.localeCompare(last(a).date));
  return `<div class="archiveLabel">按基金查看全部交易和累计收益</div>`+list.map(v=>{
    const r=v.row,t=last(v), total=Ledger.cumulative(r,v.q.nav), n=Ledger.pending(r).length;
    const activity=n?n+' 笔待确认':r.shares?'持有中':'已清仓';
    return `<button data-act="detail" data-code="${r.code}" class="archiveRow">
      <span><strong>${esc(r.name)}</strong><small>${r.code} · ${r.trades.length} 笔 · ${activity}</small></span>
      <span><b class="${state.private?'':shade(total)}">${r.trades.some(x=>x.done)?money(total,true):'—'}</b>
      <small>${part(t.date,5)} ${t.side==='buy'?'买入':'卖出'}</small></span>${icon('right',16)}</button>`;
  }).join('');
}
function actionsHTML(r) {
  const has=Ledger.records(r).length>0;
  const next=Ledger.pending(r);
  const msg=next.length?`${next.length} 笔待确认`:'交易记录';
  return `<section class="box tradeActions">
    <div class="tradeButtons"><button data-act="buy" class="buy">${icon('add',17)}记买入</button>
      ${r.shares||has?`<button data-act="sell" class="sell"><span>−</span>记卖出</button>`:
        `<button data-act="edit" class="initPosition">${icon('edit',15)}已有持仓</button>`}
      <button data-act="log" class="${next.length?'waiting':''}">${msg}${icon('right',15)}</button></div>
    ${next.length?`<button class="nextTrade" data-act="log">${tradeShort(next[0])}<span>${statusText(next[0])}</span></button>`:''}</section>`;
}
function tradeShort(t) {
  return t.side==='buy'?`买入 ${money(t.amount)} 元`:`卖出 ${state.private?'••••':fmt(t.shares)} 份`;
}
function statusText(t) {
  if(t.done)return '已确认';
  if(t.manual||!t.certain)return '待核对回单';
  return t.confirmDate>Fund.today()?`${part(t.confirmDate,5)} 预计确认`:`待核对 ${part(t.tradeDate,5)} 净值`;
}
function logLine(t,expanded=false) {
  const buy=t.side==='buy';
  const text=buy?'买':'卖';
  const opposite=buy?`${state.private?'••••':fmt(t.shares)} 份`:`实收 ${money(t.amount)} 元`;
  return `<div class="tradeLine">
    <div class="line"><div class="entryHead"><i class="${buy?'buy':'sell'}">${text}</i><div>
      <strong>${tradeShort(t)}</strong>
      <small>${t.date} · ${t.late?'15 点及以后':'15 点前'}</small></div></div>
      <div class="entryStatus"><b class="${t.done?'':'waiting'}">${statusText(t)}</b>
        <small>${t.done?opposite:'暂不计入持仓'}</small></div></div>
    ${expanded?`<div class="receipt">
      <div>净值日 <b>${t.tradeDate}</b></div><div>${t.done?'确认日':'预计确认'} <b>${t.manual&&!t.done?'以回单为准':t.confirmDate}</b></div>
      <div>成交净值 <b>${t.done?fmt(t.nav,4):'—'}</b></div>
      ${num(t.feeRate)&&!t.done?`<div>卖出费率 <b>${t.feeRate}%</b></div>`:
        `<div>手续费${num(t.feeRate)?' · '+t.feeRate+'%':''} <b>${money(t.fee)} 元</b></div>`}
      </div>
      <div class="recordEdit"><span>${t.manual?'按平台回单':'按 T+1 记账'}</span>
      <button class="link" data-act="revise" data-id="${t.id}">${t.done?'更正':'核对 / 修改'}</button>
      <button class="link" data-act="cancelTrade" data-id="${t.id}">${t.done?'删除':'撤销'}</button></div>`:''}
    </div>`;
}
function lastTradesHTML(r) {
  if(!Ledger.records(r).length)return '';
  return `<div class="box recent"><div class="line"><h2>交易记录</h2>
    <button class="link" data-act="log">全部 ${r.trades.length} 笔 ${icon('right',14)}</button></div>
    ${r.trades.slice(-2).reverse().map(t=>logLine(t)).join('')}</div>`;
}
function showDayTrades(date) {
  const r=detailRow();
  const list=Ledger.records(r).filter(t=>!date||(t.done&&t.tradeDate===date)).reverse();
  sheet(date?`${date} 的买卖`:'交易记录',`
    <div class="sheetName">${esc(r.name)}<small>${r.code}</small></div>
    <div class="logList">${list.length?list.map(t=>logLine(t,true)).join(''):'<p>还没有买卖记录</p>'}</div>
    <div class="hint">仅在本机记账。确认日期、份额和费用请以原平台为准。</div>
    ${date?'<button class="link" data-act="log">查看全部交易</button>':''}`,'records');
}
function chooseEntry() {
  sheet('添加基金',`<div class="sheetName">${esc(detailRow().name)}</div>
    <button class="entryChoice" data-act="buy"><b>记一笔买入</b><span>按金额记录，等待交易确认</span>${icon('right',16)}</button>
    <button class="entryChoice" data-act="edit"><b>录入已有持仓</b><span>填写已经确认的份额或金额</span>${icon('right',16)}</button>`,'choice');
}

let draft=null;
const field=id=>document.getElementById(id);
const sellRates=[['1.5','不足 7 天'],['0.5','7 至 29 天'],['0','满 30 天']];
function sellFields(free,trade) {
  const legacy=trade&&!num(trade.feeRate);
  const rate=trade?String(trade.feeRate):'';
  draft.rateKey=legacy?'fixed':trade&&!sellRates.some(([key])=>key===rate)?'other':rate;
  draft.exactShares=trade?trade.shares:null;
  return `<div class="sellFields">
    <div class="line"><label for="tradeQty">卖出份额（份）</label><small>可卖 ${state.private?'••••':fmt(free)} 份</small></div>
    <div class="sellQty">
      <input id="tradeQty" inputmode="decimal" value="${trade?trade.shares.toFixed(2):''}" placeholder="填写卖出份额" maxlength="20">
      <button class="link" data-act="sellAll">全部卖出</button>
    </div>
    <div id="rateTitle">卖出费率</div>
    <div class="sellRates" role="group" aria-labelledby="rateTitle">
      ${sellRates.map(([rate,days])=>`<button data-act="sellRate" data-rate="${rate}"><b>${rate}%</b><small>${days}</small></button>`).join('')}
      <button data-act="sellRate" data-rate="other" aria-controls="otherRate"><b>自定义</b><small>输入 %</small></button>
    </div>
    <div id="otherRate" hidden><input aria-label="自定义卖出费率（%）" inputmode="decimal" id="customRate"
      placeholder="例如 0.25 表示 0.25%" maxlength="8" value="${draft.rateKey==='other'?rate:''}"><span>%</span></div>
    ${legacy?`<div class="rateHint" id="originalFee">未改选费率，保留原手续费 ${money(trade.fee)} 元。</div>`:''}
    <div class="rateHint">天数仅作示例，请按原平台显示的费率选择。</div>
    <div id="salePreview" hidden></div>
  </div>`;
}
// Formatting must never change the actual reservation. A manual edit cancels
// the exact quantity associated with "sell all" or the original receipt.
function saleQuantity() {
  return num(draft.exactShares)?draft.exactShares.toFixed(8):field('tradeQty').value;
}
function saleRate() {
  return draft.rateKey==='other'?field('customRate').value:draft.rateKey;
}
function updateSale(nav,estimated) {
  for(const button of overlay.querySelectorAll('[data-act="sellRate"]')) {
    button.setAttribute('aria-pressed',String(draft.rateKey===button.dataset.rate));
  }
  field('otherRate').hidden=draft.rateKey!=='other';
  if(field('originalFee'))field('originalFee').hidden=draft.rateKey!=='fixed';
  const preview=field('salePreview');
  preview.hidden=true;
  preview.textContent='';
  if(!draft.rateKey||draft.rateKey==='fixed'||!(nav>0))return;
  let shares,rate,actual;
  try {
    shares=Ledger.number(saleQuantity(),'卖出份额',8);
    rate=Ledger.number(saleRate(),'卖出费率',4);
    if(draft.mode==='actual'&&field('actual').value)actual=Ledger.number(field('actual').value,'实收金额');
  } catch(e) {return;}
  if(!(shares>0&&shares<=draft.free&&rate<=100))return;
  const sale=Ledger.redemption(shares,nav,rate);
  preview.innerHTML=`<span>${estimated?'预估手续费':'手续费'} <b>${money(sale.fee)}</b></span>
    <span>${num(actual)?'回单实收':estimated?'预计实收':'实收'} <b>${money(num(actual)?actual:sale.amount)}</b> 元</span>`;
  preview.hidden=false;
}
function tradeForm(side,trade) {
  const r=detailRow(), buy=side==='buy', now=Fund.day(Date.now());
  const special=Ledger.special(r)||Ledger.special(current('quote'+r.code)||{});
  const free=Ledger.available(r,trade&&trade.id);
  if(!buy&&!(free>0)) {toast('没有可卖份额，请先核对持仓或待确认记录');return;}
  draft={
    side,id:trade?trade.id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9),
    late:trade?trade.late:now.slice(11)>='15:00', special, free,
    mode:trade&&trade.done?'actual':special||(trade&&trade.manual)?'manual':'auto',
    trade, previousDate:''
  };
  const today=now.slice(0,10);
  const receipt=trade&&trade.done;
  sheet((trade?'修改':'记录')+(buy?'买入':'卖出'),`
    <div class="sheetName">${esc(r.name)}<small>${r.code}</small></div>
    <div class="localNote">${icon('shield',15)}仅记录已在原平台提交的操作，不会下单</div>
    ${buy?`<div class="tradeFields">
      <label>买入总金额（元）
        <input id="tradeQty" inputmode="decimal" value="${trade?trade.amount:''}" placeholder="例如 1000，含手续费" maxlength="20"></label>
      <label>手续费（元）<input id="tradeFee" inputmode="decimal" placeholder="默认 0" value="${trade?trade.fee:''}" maxlength="15"></label>
    </div>`:sellFields(free,trade)}
    <div class="tradeDate"><label>申请日期<input type="date" id="orderDate" max="${today}" value="${trade?trade.date:today}"></label>
      <div><span>提交时间（北京时间）</span>
        <div class="mode"><button data-act="early">15 点前</button><button data-act="late">15 点起</button></div></div></div>
    <div id="schedule"></div>
    <div class="tradeModes">
      ${special?'':'<button data-act="orderMode" data-key="auto">自动确认</button>'}
      <button data-act="orderMode" data-key="manual">等回单</button>
      <button data-act="orderMode" data-key="actual">已确认，填回单</button>
    </div>
    <div id="actualFields" hidden>
      <div class="tradeFields">
        <label>实际净值日<input type="date" id="tradeDate" max="${today}" value="${trade?trade.tradeDate:''}"></label>
        <label>实际确认日<input type="date" id="confirmDate" max="${today}" value="${trade?trade.confirmDate:''}"></label>
        <label>成交净值<input id="actualNav" inputmode="decimal" placeholder="按确认单填写" value="${receipt?trade.nav:''}"></label>
        <label>${buy?'实得份额':'实收金额（元）'}<input id="actual" inputmode="decimal" placeholder="留空自动计算" value="${receipt&&trade.manual?(buy?trade.shares:trade.amount):''}"></label>
      </div></div>
    <div class="error" id="validation" role="alert"></div>
    <button class="primary wide" data-act="saveTrade"></button>`,'trade');
  for(const id of ['orderDate','tradeDate','confirmDate','tradeQty',buy?'tradeFee':'customRate','actualNav','actual']) {
    field(id).addEventListener('input',()=>{
      if(id==='orderDate')draft.resetDates=true;
      if(id==='tradeDate')field('actualNav').value='';
      if(id==='tradeQty')draft.exactShares=null;
      if(['tradeQty','tradeFee','customRate','actualNav','tradeDate'].includes(id))field('actual').value='';
      updateSchedule();
    });
  }
  updateSchedule();
}
function updateSchedule() {
  if(!draft||modal!=='trade')return;
  const r=detailRow(), date=field('orderDate').value, plan=TradingDays.plan(date,draft.late);
  const actual=draft.mode==='actual', auto=draft.mode==='auto';
  for(const button of overlay.querySelectorAll('[data-act="orderMode"]'))button.classList.toggle('active',button.dataset.key===draft.mode);
  for(const key of ['early','late']) overlay.querySelector(`[data-act="${key}"]`).classList.toggle('active',draft.late===(key==='late'));
  field('actualFields').hidden=!actual;
  if(!draft.previousDate||draft.resetDates) {
    if(!draft.trade||draft.resetDates) {
      field('tradeDate').value=plan.tradeDate||'';
      field('confirmDate').value=plan.confirmDate||'';
      field('actualNav').value='';
      field('actual').value='';
    }
    draft.previousDate=date;
    draft.resetDates=false;
  }
  const tradeDate=actual?field('tradeDate').value:plan.tradeDate;
  const confirmDate=actual?field('confirmDate').value:plan.confirmDate;
  const nav=navHistory(r.code).find(x=>x.date===tradeDate);
  if(nav&&actual&&!field('actualNav').value&&document.activeElement!==field('actualNav'))field('actualNav').value=nav.nav;
  if(draft.side==='sell') {
    const price=actual?Number(field('actualNav').value):nav?nav.nav:(current('quote'+r.code)||{}).nav;
    updateSale(price,!actual&&!nav);
  }
  const base=Ledger.opening(r);
  const early=base.shares&&base.date&&tradeDate<base.date;
  const visible=plan.certain&&!draft.special;
  const ready=auto&&visible&&confirmDate<=Fund.today()&&!!nav;
  const note=actual?'保存时按回单立即入账，请核对费用和实得数。':
    !auto?'保留待确认状态，收到回单后点「核对 / 修改」。':
    !visible?'未覆盖该日历或确认周期，请按原平台回单确认。':
    ready?`已取得成交日净值 ${fmt(nav.nav,4)}，保存即入账。`:
    '确认日打开或刷新时按成交日净值入账，缺净值时继续等待。';
  field('schedule').innerHTML=`${!actual&&visible&&plan.tradeDate?`<div class="schedulePair">
      <span>净值日 <b>${part(tradeDate,5)}</b></span>${icon('right',14)}
      <span>预计确认 <b>${part(confirmDate,5)}</b></span></div>`:''}
    <div>${note}</div>${early?'<div class="earlier">本次补录将把现有期初余额视为该笔交易前的持仓，请勿重复记账。</div>':''}`;
  overlay.querySelector('[data-act="saveTrade"]').textContent=(actual||ready)?'保存并入账':'保存为待确认';
}
function saveTrade() {
  try {
    const r=detailRow(), q=current('quote'+r.code)||{};
    const form={...draft,date:field('orderDate').value,quantity:draft.side==='sell'?saleQuantity():field('tradeQty').value,
      tradeDate:field('tradeDate').value,confirmDate:field('confirmDate').value,
      nav:field('actualNav').value,actual:field('actual').value};
    if(draft.side==='buy')form.fee=field('tradeFee').value;
    else if(draft.rateKey==='fixed')form.fee=draft.trade.fee;
    else {
      form.feeRate=saleRate();
      if(!form.feeRate)throw Error(draft.rateKey==='other'?'请输入自定义卖出费率':'请选择卖出费率，免手续费请选择 0%');
    }
    if(form.mode==='auto'&&Ledger.special(q))form.mode='manual';
    const t=Ledger.order(form,Fund.today());
    const base={...Ledger.opening(r)};
    if(base.date&&t.tradeDate<base.date)base.date=t.tradeDate;
    const next=Ledger.put({...r,opening:base,type:q.type||r.type},t,navHistory(r.code),Fund.today());
    if(!storeRow(next))return;
    const done=next.trades.find(x=>x.id===t.id).done;
    chartOptions.tab='performance';
    if(done&&Date.parse(Fund.today())-Date.parse(t.tradeDate)>28*86400000)chartOptions.range='all';
    draft=null;
    closeSheet();
    toast(done?'交易已入账':'已保存，等待确认');
  } catch(e){field('validation').textContent=e.message;}
}
function dismissTrade() {
  const previous=modal;
  draft=null;
  if(previous==='deleteTrade') {showDayTrades();return;}
  closeSheet();
  if(selected)reconcile(selected.code);
  draw();
}
function tradeAction(act,el) {
  const r=selected&&detailRow();
  if(!r)return;
  const trade=Ledger.records(r).find(t=>t.id===el.dataset.id);
  switch(act) {
    case 'incomeInfo':
      sheet('累计收益',`<p>累计收益 = 已实现收益 + 按公布净值计算的持有盈亏。</p>
        <p>已实现收益包括期初录入的历史已实现收益，以及卖出净额减去对应的平均持仓成本。清仓后仍会保留。</p>
        <p>图表按成交净值日记录已确认交易。买入本金不计入收益。分红等未录入的现金流不包含在内。</p>
        <p>当前公布净值日期为 ${esc((current('quote'+r.code)||{}).navDate||'暂无')}，盘中预估变化不计入该数字。</p>`,'income');break;
    case 'log':showDayTrades();break;
    case 'buy':case 'sell':tradeForm(act);break;
    case 'revise':if(trade)tradeForm(trade.side,trade);break;
    case 'sellAll':
      draft.exactShares=draft.free;
      field('tradeQty').value=draft.free.toFixed(2);
      field('actual').value='';
      updateSchedule();break;
    case 'sellRate':
      if(draft.rateKey!==el.dataset.rate)field('actual').value='';
      draft.rateKey=el.dataset.rate;
      field('validation').textContent='';
      updateSchedule();
      if(draft.rateKey==='other')field('customRate').focus();
      break;
    case 'early':case 'late':
      draft.late=act==='late';
      draft.resetDates=true;
      updateSchedule();break;
    case 'orderMode':draft.mode=el.dataset.key;updateSchedule();break;
    case 'saveTrade':saveTrade();break;
    case 'cancelTrade':
      if(trade)sheet(trade.done?'删除这笔交易？':'撤销待确认记录？',`
        <p>${trade.date}　${tradeShort(trade)}</p>
        <p>会重新计算本机的份额和收益，不影响原平台交易。</p>
        <div class="actions"><button data-act="dismiss">返回</button><button data-act="deleteTrade" data-id="${trade.id}" class="danger">确认移除</button></div>`,'deleteTrade');
      break;
    case 'deleteTrade':
      if(!trade)break;
      try {
        const next=Ledger.remove(r,trade.id);
        if(storeRow(next)){closeSheet();toast('已移除记录');}
      } catch(err){toast(err.message);}
      break;
  }
}
