'use strict';

const ProfitPage=(()=>{
  const ranges={day:'当日',week:'本周',month:'本月',year:'今年',all:'累计'};
  const views={day:'日',month:'月',year:'年'};
  const pad=n=>String(n).padStart(2,'0');
  const civil=d=>d.toISOString().slice(0,10);
  const monthEnd=(year,month)=>civil(new Date(Date.UTC(year,month,0)));
  const clamp=date=>date>today?today:date;
  const eligible=r=>r.shares||Ledger.records(r).some(t=>t.done);
  let today,anchor,range,view,loading=false,version=0;

  function reset() {
    today=anchor=Fund.today();
    range=view='day';
  }
  function open() {
    homeY=window.scrollY;
    locationName='pnl';
    reset();
    load();
    draw();
    window.scrollTo(0,0);
  }
  async function load(force=false) {
    const id=++version, queue=state.rows.filter(eligible);
    loading=!!queue.length;
    async function worker() {
      while(id===version&&locationName==='pnl'&&queue.length) {
        await update('history',queue.shift(),force?0:12*3600000);
      }
    }
    try {await Promise.all([worker(),worker()]);}
    finally {
      if(id===version) {
        loading=false;
        if(locationName==='pnl')drawSoon();
      }
    }
  }
  function act(action,{key,date}) {
    switch(action) {
      case 'pnlInfo':
        sheet('盈亏怎么算',`
          <p><b>当日到今年</b><br>按北京时间汇总，本周从周一开始。先算持仓市值变化，再加卖出实收、减买入支出。手续费已计入，待确认交易确认后回填到成交日。</p>
          <p><b>累计盈亏</b><br>按最新公布净值计算持有盈亏，加上此前已实现收益和已确认卖出收益，包括已清仓基金。未填成本的基金可能无法计算。</p>
          <p><b>数据范围</b><br>期初持仓从期初日收盘后开始计算，期初已有盈亏只计入累计。日历最多加载近三年净值。「—」表示无可用数据，「*」表示仅合计可计算的部分。跨多日的净值变化仅计入覆盖完整区间的汇总。</p>
          <p>标有「估」的金额包含今日盘中估算。净值公布后自动替换。分红、折算等未单独记账的变动可能造成差异。</p>`,'pnlInfo');
        return;
      case 'pnlRange':reset();range=key;break;
      case 'pnlToday':reset();break;
      case 'pnlDate':anchor=date;range='day';break;
      case 'pnlView':view=key;break;
      case 'pnlPeriod':
        anchor=date;
        range=view;
        view=view==='year'?'month':'day';
        break;
      case 'pnlPrev':case 'pnlNext':{
        const offset=action==='pnlPrev'?-1:1;
        const year=Number(anchor.slice(0,4)),month=Number(anchor.slice(5,7));
        if(view==='month'){anchor=clamp((year+offset)+'-12-31');range='year';}
        else {anchor=clamp(monthEnd(year,month+offset));range='month';}
        break;
      }
    }
    draw();
  }
  const tone=n=>state.private?'flat':shade(n);
  const flag=r=>r.estimated?'<em class="pnl-est">估</em>':'';
  const detailDate=d=>d.slice(0,4)+'年'+Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日';
  function header(result) {
    const historical=anchor!==today;
    const title=historical?{day:'当日',month:'当月',year:'当年'}[range]:ranges[range];
    const from=Profit.startOf(range,anchor);
    let interval=range==='all'?'按公布净值计算':range==='day'?detailDate(anchor):
      from.slice(0,4)+'年 '+from.slice(5).replace('-','/')+' – '+anchor.slice(5).replace('-','/');
    if(result.estimated)interval+=' · 含估算';
    if(result.partial&&result.parts.length)interval+=' · 部分数据';
    return `<section class="summary pnl-card">${sky}
      <div class="line"><button class="balanceTitle" data-act="private">${title}盈亏（元）${icon(state.private?'blind':'eye',17)}</button>
      <button data-act="pnlInfo" class="stamp">计算说明${icon('info',15)}</button></div>
      <div class="balance pnl-total ${!state.private&&fmt(result.value).length>13?'long':''}">${money(result.value,true)}</div>
      <div class="pnl-interval">${interval}</div>
      <div class="pnl-ranges">${Object.keys(ranges).map(k=>`<button data-act="pnlRange" data-key="${k}" aria-pressed="${!historical&&range===k}">${ranges[k]}</button>`).join('')}</div>
    </section>`;
  }
  function tile(date,label,result,active,disabled=false) {
    const value=result.value;
    const text=disabled?'':state.private?'••••':fmt(value,2,true,false);
    const action=view==='day'?'pnlDate':'pnlPeriod';
    const size=text.length>8?' tiny':text.length>6?' compact':'';
    return `<button class="pnl-cell ${tone(value)}${size}" data-act="${action}" data-date="${date}"
        aria-pressed="${active}" ${disabled?'disabled':''}>
      <span>${label}${flag(result)}${result.partial&&num(value)?'<sup>*</sup>':''}</span><b>${text}</b></button>`;
  }
  function daysGrid(report,last) {
    const dates=[];
    for(let i=1;i<=Number(last.slice(8));i++) {
      const date=last.slice(0,8)+pad(i);
      dates.push({date,weekday:(new Date(date).getUTCDay()+6)%7,result:date<=today?report.summary('day',date):{}});
    }
    const cols=dates.some(d=>d.weekday>=5&&(num(d.result.value)||d.date===today))?7:5;
    const visible=dates.filter(d=>d.weekday<cols);
    const labels='一二三四五六日'.slice(0,cols).split('').map(d=>`<small>${d}</small>`).join('');
    const cells=visible.map(({date,result})=>tile(date,date===today?'今':Number(date.slice(8)),
      result,range==='day'&&date===anchor,date>today)).join('');
    return `<div class="pnl-grid cols${cols}">${labels}${'<i></i>'.repeat(visible[0].weekday)}${cells}</div>`;
  }
  function periodsGrid(report,y) {
    const annual=view==='year', currentYear=Number(today.slice(0,4));
    const periods=[];
    for(let i=1;i<=(annual?4:12);i++) {
      const year=annual?currentYear-i+1:y;
      const last=annual?year+'-12-31':monthEnd(year,i);
      const key=last.slice(0,annual?4:7);
      const future=key>today.slice(0,key.length);
      const result=future?{}:report.summary(view,clamp(last));
      periods.push(tile(clamp(last),(annual?year+'年':i+'月'),result,
        !future&&key===anchor.slice(0,key.length),future));
    }
    return `<div class="pnl-grid pnl-periods">${periods.join('')}</div>`;
  }
  function calendar(report) {
    const y=Number(anchor.slice(0,4)),m=Number(anchor.slice(5,7)),last=monthEnd(y,m);
    const daily=view==='day',annual=view==='year';
    const end=daily?last:y+'-12-31', key=daily?'month':'year';
    const label=annual?'年度盈亏':y+'年'+(daily?m+'月':'');
    const earliest=new Date(today);
    earliest.setUTCFullYear(earliest.getUTCFullYear()-3);
    const first=Profit.startOf(key,anchor)<=civil(earliest);
    const total=report.summary(key,clamp(end));
    return `<section class="box pnl-calendar">
      <div class="line"><div class="pnl-nav">
        ${annual?'':`<button data-act="pnlPrev" aria-label="上${daily?'个月':'一年'}" ${first?'disabled':''}>${icon('back',17)}</button>`}
        <h2>${label}</h2>
        ${annual?'':`<button data-act="pnlNext" aria-label="下${daily?'个月':'一年'}" ${end>=today?'disabled':''}>${icon('right',17)}</button>`}
      </div><div class="pnl-view">${Object.keys(views).map(k=>`<button data-act="pnlView" data-key="${k}" aria-pressed="${k===view}">${views[k]}</button>`).join('')}</div></div>
      ${daily?daysGrid(report,last):periodsGrid(report,y)}
      <div class="line pnl-footer">
      ${annual?'点年份查看各月盈亏':`<span>${daily?m+'月':y+'年'}合计 <b class="${tone(total.value)}">${money(total.value,true)}</b>${flag(total)}${total.partial&&total.parts.length?' · 部分':''}</span>`}
      ${anchor!==today||!daily?'<button data-act="pnlToday">回今天</button>':'<span>点日期看明细</span>'}
      </div>
    </section>`;
  }
  function breakdown(result,report) {
    const parts=result.parts;
    const title=range==='day'?Number(anchor.slice(5,7))+'月'+Number(anchor.slice(8))+'日':range==='all'?'累计':
      range==='week'?'本周':range==='month'?Number(anchor.slice(5,7))+'月':anchor.slice(0,4)+'年';
    if(!parts.length) {
      let reason='这一天没有可计算的盈亏';
      if(!report.accounts.length)reason='添加持仓或确认第一笔买入后，就能在这里查看盈亏。';
      else if(loading)reason='正在加载历史净值…';
      else if(range==='all')reason='请检查期初成本和最新净值是否齐全。';
      else if(range!=='day'||result.partial)reason='暂缺可用净值，或这一时段没有持仓。';
      return `<section class="box pnl-empty pnl-breakdown"><h2>${title}盈亏明细</h2><p>${reason}</p></section>`;
    }
    if(!state.private)parts.sort((a,b)=>b.value-a.value);
    const max=Math.max(1,...parts.map(p=>Math.abs(p.value)));
    return `<section class="box pnl-breakdown">
      <div class="line"><h2>${title}盈亏明细</h2><small>${parts.length} 只基金</small></div>
      ${parts.map(p=>`<div class="pnl-fund">
        <div><strong>${esc(p.row.name)}</strong><small>${esc(p.row.code)}${!p.row.shares?' · 已清仓':''}</small></div>
        <div class="${tone(p.value)}">${flag(p)}${money(p.value,true)}
        ${state.private?'':`<div class="pnl-track"><i style="width:${Math.abs(p.value)/max*100}%"></i></div>`}</div>
      </div>`).join('')}</section>`;
  }
  function html() {
    if(Fund.today()!==today)reset();
    const items=state.rows.filter(eligible).map(row=>{
      const v=valuation(row);
      return {row,history:navHistory(row.code,true),estimate:v.estimate&&{date:v.time.slice(0,10),nav:v.nav}};
    });
    const report=Profit.build(items,today), result=report.summary(range,anchor);
    const failed=items.some(({row})=>errors.has('history'+row.code)||errors.has('quote'+row.code));
    const note=loading?'正在补充历史净值…':failed?'部分行情未更新，已使用本机可用数据':
      result.partial&&result.parts.length?'只合计可计算的部分，点「计算说明」了解详情':'';
    return `<div class="pnl-page">
      <header class="appbar detailBar">${button('back','back','返回')}<div><h1>盈亏日历</h1></div>${progress()}</header>
      ${header(result)}${note?`<div class="pnl-note">${note}</div>`:''}
      ${calendar(report)}${breakdown(result,report)}${shield()}</div>`;
  }
  return {open,act,html,load};
})();
