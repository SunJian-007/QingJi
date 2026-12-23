'use strict';

const Charts = (() => {
  const ranges = [['month','近1月'],['quarter','近3月'],['half','近6月'],['year','近1年'],['all','全部']];
  const months = {month:1,quarter:3,half:6,year:12};
  const validDate = date => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date));
  const height = 164;
  const xSize = 300;
  let displayed = [], timer, inspecting=false;

  function windowed(data, range) {
    if (!months[range] || data.length < 2) return data;
    const start = new Date(data[data.length-1].date);
    const day = start.getUTCDate();
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth()-months[range]);
    const max = new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
    start.setUTCDate(Math.min(day,max));
    const from = start.toISOString().slice(0,10);
    return data.filter(p=>p.date>=from);
  }

  // A confirmed NAV is also a useful point if the corresponding history page
  // has not loaded. Do not apply a single daily change across a missing period.
  function returns(history, trades, range) {
    const quotes = new Map();
    for (const t of trades) {
      if (Fund.positive(t.nav)) quotes.set(t.tradeDate,{date:t.tradeDate,nav:t.nav,fromTrade:true});
    }
    for (const p of history) {
      if (validDate(p.date) && Fund.positive(p.nav)) quotes.set(p.date,p);
    }
    const dates = Array.from(quotes.values()).sort((a,b)=>a.date.localeCompare(b.date));
    const list = windowed(dates,range);
    let multiple = 1;
    return list.map((p,i)=>{
      if (i) {
        const prior = list[i-1];
        const adjacent = !prior.fromTrade && Date.parse(p.date)-Date.parse(prior.date) <= 14*86400000;
        const useRate = adjacent && Number.isFinite(p.pct) && p.pct > -100;
        multiple *= useRate ? 1+p.pct/100 : p.nav/prior.nav;
      }
      return {date:p.date, nav:p.nav, value:(multiple-1)*100};
    });
  }

  function groupTrades(transactions) {
    const result = new Map();
    for (const t of transactions) {
      if (!validDate(t.tradeDate) || (t.side!=='buy' && t.side!=='sell')) continue;
      if (!result.has(t.tradeDate)) result.set(t.tradeDate,{buy:0,sell:0});
      result.get(t.tradeDate)[t.side]++;
    }
    return result;
  }

  function tradeLabel(group) {
    return [group.buy && `买入${group.buy}笔`,group.sell && `卖出${group.sell}笔`].filter(Boolean).join('，');
  }
  const markerColor = group => group.buy && group.sell ? 'both' : group.buy ? 'buy' : 'sell';

  function controls(items, selected, action) {
    return items.map(([key,label])=>`<button data-act="${action}" data-key="${key}" aria-pressed="${key===selected}">${label}</button>`).join('');
  }
  function tradingFraction(time) {
    const [hh,mm] = time.split(':').map(Number);
    const minute = hh*60+mm;
    return Math.max(0,Math.min(1,(minute-(minute>=780 ? 660 : 570))/240));
  }

  function timeline(points, minute) {
    let labels;
    if (minute) labels=['09:30','11:30 / 13:00','15:00'];
    else if (points.length===1) labels=['',points[0].date,''];
    else {
      const crossYear = points[0].date.slice(0,4)!==points[points.length-1].date.slice(0,4);
      const dateAt = i => points[i].date.slice(crossYear ? 0 : 5);
      labels=[dateAt(0),points.length%2 || points.length>5 ? dateAt(Math.floor(points.length/2)) : '',dateAt(points.length-1)];
    }
    return `<div class="qch-axis">${labels.map(text=>`<span>${esc(text)}</span>`).join('')}</div>`;
  }

  function lineChart(points, tab, groups, reference) {
    const minute=tab==='day', profit=tab==='profit', single=points.length===1;
    const last = points[points.length-1];
    const format = value => profit ? money(value,true) : percent(value);
    const values = points.map(p=>p.value);
    let min=Math.min(...values), max=Math.max(...values);
    if (!profit) {min=Math.min(0,min);max=Math.max(0,max);}
    const margin=Math.max(.015,(max-min)*.16);
    max+=margin;min-=margin;
    const yOf = y => Number(((max-y)/(max-min)*height).toFixed(2));
    const series = points.map((p,i)=>{
      const pos=minute ? tradingFraction(p.time) : single ? 0.5 : i/(points.length-1);
      const group=groups.get(p.date);
      const label=[minute?p.time:p.date, p.nav ? '净值 '+fmt(p.nav,4) : '',
        single && tab==='performance' ? '' : format(p.value)+(profit?' 元':''), group ? tradeLabel(group) : ''].filter(Boolean).join('　');
      return {x:Number((pos*xSize).toFixed(2)),y:yOf(p.value),label,date:p.date,group};
    });
    displayed=series;
    const trades = series.filter(p=>p.group);
    const buy = trades.reduce((s,p)=>s+p.group.buy,0);
    const sell = trades.reduce((s,p)=>s+p.group.sell,0);
    const path = series.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join('');
    const end=series[series.length-1];
    const title = minute ? esc(reference.name) : profit ? '累计收益' : single ? '单位净值' : '区间涨幅';
    const subtitle=minute && typeof errors!=='undefined' && errors.has('index'+reference.fund) ? '缓存' : '';
    const label = single && tab==='performance' ? fmt(last.nav,4) : format(last.value)+(profit?' 元':'');
    const valueClass = single && tab==='performance' ? '' : shade(last.value);
    const axisValue = n=>profit ? fmt(n,2,false) : percent(n);
    const color = minute ? shade(last.value) : 'qch-blue';
    const location = p=>`left:${p.x/xSize*100}%;top:${p.y}px`;
    const markers = trades.map(p=>`<button class="qch-pin" data-trade-date="${p.date}" style="${location(p)}"
      aria-label="${p.date} ${tradeLabel(p.group)}"><i class="qch-dot ${markerColor(p.group)}"></i></button>`).join('');
    // Nearby markers can overlap on a phone. Supply independent date targets in
    // addition to the actual chart positions, without displacing any data point.
    const dense = trades.some((p,i)=>i && Math.abs(p.x-trades[i-1].x)<31 && Math.abs(p.y-trades[i-1].y)<31);
    const chips = dense ? `<div class="qch-days">${trades.slice().reverse().map(p=>
      `<button data-trade-date="${p.date}"><i class="qch-dot ${markerColor(p.group)}"></i>${p.date.slice(5)} · ${p.group.buy+p.group.sell}笔</button>`).join('')}</div>` : '';
    return `<div class="qch-legend">
      <span>${title} <b class="${valueClass}">${label}</b></span>
      ${minute ? `<small>${esc(reference.date)} ${subtitle}</small>` : trades.length ?
        `<span class="qch-key"><i class="qch-dot buy"></i>买入 ${buy}<i class="qch-dot sell"></i>卖出 ${sell}</span>` : ''}
    </div>
    <div class="qch-plot ${color}" style="height:${height}px">
      <svg width="100%" height="${height}" viewBox="0 0 ${xSize} ${height}" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient x1="0" y1="0" x2="0" y2="1" id="qch-fill"><stop stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
        <path d="M0 1H300M0 55H300M0 109H300M0 163H300" fill="none" stroke="#edf1f8"/>
        ${min<0 && max>0 ? `<path d="M0 ${yOf(0)}H300" fill="none" stroke="#bcc6d8" stroke-dasharray="4 4"/>` : ''}
        <path d="${path}L${end.x},${height}L${series[0].x},${height}Z" fill="url(#qch-fill)"/>
        <path d="${path}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" stroke-width="2" fill="none"/>
      </svg>
      ${single && !minute ? '' : `<span class="qch-high">${axisValue(max)}</span><span class="qch-low">${axisValue(min)}</span>`}
      <i class="qch-end" style="${location(end)}"></i>${markers}
      <i class="qch-cursor" hidden></i><div class="qch-inspect" hidden></div>
    </div>${timeline(points,minute)}${chips}`;
  }

  function html(v,history=[],transactions=[],profits=[],options={}) {
    displayed=[];
    inspecting=false;
    transactions=transactions.filter(t=>t.done!==false && validDate(t.tradeDate) && (t.side==='buy'||t.side==='sell'));
    const pulse=v.estimate && v.estimate.id===4 && current('pulse'+v.row.code);
    const idx=pulse ? {name:'数据源 4',date:pulse.time.slice(0,10),points:pulse.points} : current('index'+v.row.code);
    const intraday=idx && Array.isArray(idx.points) ? idx.points.filter(p=>/^\d\d:\d\d$/.test(p.time) && Number.isFinite(p.pct)) : [];
    const tabs=[['performance','业绩走势'],['profit','我的收益']];
    if (intraday.length) tabs.unshift(['day',pulse?'分时参考':v.q.referenceType==='etf'?'ETF 分时':'指数分时']);
    const tab=tabs.some(([key])=>options.tab===key) ? options.tab :
      (!transactions.length && intraday.length ? 'day' : 'performance');
    const range = ranges.some(([key])=>key===options.range) ? options.range : 'quarter';
    const minute=tab==='day',profit=tab==='profit';
    const groups=groupTrades(transactions);
    const privateProfit=profit&&state.private;
    const list=minute ? intraday.map(p=>({time:p.time,value:p.pct})) :
      profit ? (privateProfit ? [] : windowed(profits.filter(p=>validDate(p.date) && Number.isFinite(p.value)),range))
      : returns(history,transactions,range);
    const empty=privateProfit ? '已隐藏金额，可在首页开启显示' : options.loading ? '正在加载历史净值…' :
      profit ? '记录买卖或补充持仓成本后，可查看累计收益' : '暂无历史净值';
    const dates = !minute && list.length ? new Set(list.map(p=>p.date)) : null;
    const pins = dates && Array.from(groups.keys()).some(d=>dates.has(d));
    const hint = minute || !list.length ? '' : options.loading ? '正在加载更多历史净值…' :
      pins ? '点红绿标记查看净值日的买卖记录' :
      list.length===1 ? '当前只有一个数据点' :
      range==='all' ? '显示已获取的全部历史数据' : '';
    return `<section class="box qch">
      <div class="qch-tabs">${controls(tabs,tab,'chartTab')}</div>
      ${list.length ? lineChart(list,tab,groups,minute ? {name:idx.name,date:idx.date,fund:v.row.code} : null) : `<div class="qch-empty">${empty}</div>`}
      ${minute || privateProfit ? '' : `<div class="qch-ranges">${controls(ranges,range,'chartRange')}</div>`}
      ${hint ? `<div class="qch-hint">${hint}</div>` : ''}
    </section>`;
  }

  function inspect(e) {
    const plot=e.target.closest('.qch-plot');
    if (!plot || !displayed.length) return;
    clearTimeout(timer);
    inspecting=true;
    const bounds=plot.getBoundingClientRect();
    const x=(e.clientX-bounds.left)*xSize/bounds.width;
    const p=displayed.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b);
    const cursor=plot.querySelector('.qch-cursor'), details=plot.querySelector('.qch-inspect');
    cursor.style.left=p.x/xSize*100+'%';
    cursor.style.setProperty('--dot',p.y+'px');
    details.textContent=p.label;
    details.classList.toggle('qch-bottom',p.y<height/2);
    cursor.hidden=details.hidden=false;
  }
  function clear() {
    if (!inspecting) return;
    inspecting=false;
    clearTimeout(timer);
    timer=setTimeout(()=>{
      document.querySelectorAll('.qch-cursor,.qch-inspect').forEach(el=>el.hidden=true);
    },1200);
  }
  document.addEventListener('pointerdown',inspect);
  document.addEventListener('pointermove',e=>{if (e.buttons) inspect(e);});
  document.addEventListener('pointerup',clear);
  document.addEventListener('pointercancel',clear);
  document.addEventListener('click',e=>{
    const button=e.target.closest('.qch [data-trade-date]');
    if (!button) return;
    if (e.detail && button.classList.contains('qch-pin')) {
      // Adjacent days can share the edge of a hit area. Pick the nearest
      // actual dot, not whichever transparent button was painted last.
      const rect=button.parentElement.getBoundingClientRect();
      const distance=p=>Math.hypot(rect.left+p.x/xSize*rect.width-e.clientX,rect.top+p.y-e.clientY);
      const nearest=displayed.filter(p=>p.group).reduce((a,b)=>distance(a)<distance(b)?a:b);
      showDayTrades(nearest.date);
      return;
    }
    showDayTrades(button.dataset.tradeDate);
  });
  return {html};
})();
