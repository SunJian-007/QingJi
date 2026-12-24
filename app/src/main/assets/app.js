'use strict';
const screenEl = document.getElementById('screen'), overlay = document.getElementById('overlay');
const icons = {
  calendar:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM7.5 3v4m9-4v4M3 10h18M7 14h1m3.5 0h1m3.5 0h1M7 17.5h1m3.5 0h1',
  add:'M12 5v14M5 12h14',
  back:'M14.5 5l-7 7 7 7',
  close:'M6 6l12 12M6 18L18 6',
  refresh:'M20 10a8 8 0 1 0-.9 6M20 4v6h-6',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  blind:'M3 3l18 18M9 5.4Q16 3 22 12l-3.2 3.7M5.2 8Q3 10 2 12Q8 21 16 18M10 10a3 3 0 0 0 4 4',
  info:'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11v5m0-9v.2',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 0 1 15 0M16 16l5 5',
  star:'M12 2L15 8.35L22 9.3L17 14.2L18.2 21L12 17.7L5.8 21L7 14.2L2 9.3L9 8.35Z',
  edit:'M14 5l5 5M4 20l5-1 12-12-5-5L4 14z',
  up:'M12 20V4M5 11l7-7 7 7',
  down:'M12 4v16M5 13l7 7 7-7',
  right:'M9 6l6 6-6 6',
  check:'M4 12l5 5L20 6',
  shield:'M12 2L4 5v6q0 7 8 11 8-4 8-11V5z M8.6 11.6l2.3 2.3 4.6-4.6',
  swap:'M3 8h17l-4-4M21 16H4l4 4',
};
function icon(key,size=20,filled=false) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
}
const logo = `<svg width="34" height="34" viewBox="0 0 36 36"><rect width="36" height="36" rx="11" fill="#265AED"/><circle cx="10.4" cy="11.1" r="4.1" fill="#ffdb85"/><path d="M6 25L13 18Q14.5 16.5 16 18L19 21Q20.5 22.5 22 20.5L30 10" stroke="white" stroke-width="3.8" fill="none" stroke-linecap="round"/></svg>`;
const sky = `<svg class="sky" preserveAspectRatio="none" viewBox="0 0 360 180" aria-hidden="true">
<defs><linearGradient x1=".2" y1="0" x2=".6" y2="1" id="light"><stop stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#a6d7ff" stop-opacity="0"/></linearGradient>
<linearGradient x1=".7" x2="1" y2="0" id="hill"><stop stop-color="#96d6ff" stop-opacity="0"/><stop offset="1" stop-color="#ceefff" stop-opacity=".23"/></linearGradient>
</defs>
<circle cx="312" cy="68" r="27" fill="url(#light)"/>
<path d="M0 118Q53 90 124 110T254 85Q308 42 360 71V180H0Z" fill="url(#hill)"/>
<path d="M0 103Q75 75 148 114T288 98Q322 76 360 74V180H0Z" fill="url(#hill)"/>
<path d="M0 129Q44 153 154 115T331 96Q345 104 360 99V180H0Z" fill="url(#hill)"/>
<path d="M180 115C276 112 273 39 370 73M84 130C222 158 285 74 360 74" fill="none" stroke="#e2f8ff" stroke-width=".75" opacity=".25"/></svg>`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const num = Fund.number;
function fmt(n,dec=2,sign=false,group=true) {
  if (!num(n)) return '—';
  if (Math.abs(n)<.5*Math.pow(10,-dec)) n=0;
  const s = n.toFixed(dec);
  return (sign && n>0 ? '+' : '') + (group ? s.replace(/\B(?=(\d{3})+\.)/g,',') : s);
}
const percent = p => num(p) ? fmt(p,2,true,false)+'%' : '—';
const shade = n => !num(n) || Math.abs(n)<.005 ? 'flat' : n>0 ? 'rise' : 'fall';
const money = (v,signed=false) => state.private ? '••••' : fmt(v,2,signed);
const part = (v,start,end) => esc(String(v||'').slice(start,end));
const idok = code => /^[0-9]{6}$/.test(code);
const caption = v => v.estimate ? '估算' : '净值';
const article = (title,body) => `<div class="box"><h2>${title}</h2>${body}</div>`;
let toastTimer;
function toast(s) {
  const el = document.getElementById('toast');
  el.textContent=s;
  el.className='shown';
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.className='',2350);
}

let state;
try { state=JSON.parse(Native.read()); } catch(e) {}
if (!state || !Array.isArray(state.rows)) state={rows:[], private:false};
const getRow = code => state.rows.find(r=>r.code===code);
function persist(patch) {
  const next = Object.assign({},state,patch);
  if (!Native.save(JSON.stringify(next))) {toast('保存失败，请检查手机存储空间');return false;}
  state=next;
  return true;
}
function storeRow(row) {
  const rows = state.rows.filter(r=>r.code!==row.code);
  if (row.watch || row.shares || Ledger.records(row).length) {
    const i=state.rows.findIndex(r=>r.code===row.code);
    rows.splice(i<0?rows.length:i,0,row);
  }
  return persist({rows});
}

const data={}, jobs={}, errors=new Set(), callbacks=new Map();
let seq=0, locationName='home', tab='held', selected=null, homeY=0, modal='', order='', direction=-1;
let chartOptions={tab:'auto',range:'quarter'}, editMode='', original=null, refreshing=false, isActive=true, lastRefresh=0, redrawPending=false;
window.receive=(id,json)=>{
  const cb=callbacks.get(id);
  if (cb) {callbacks.delete(id); cb(json ? JSON.parse(json) : null);}
};
function ask(type,arg='',name='') {
  return new Promise(resolve=>{
    const id=++seq;
    const timeout=setTimeout(()=>{callbacks.delete(id);resolve(null);},30000);
    callbacks.set(id,packet=>{clearTimeout(timeout);resolve(packet);});
    Native.request(id,type,arg,name);
  });
}
function current(key) {
  if (!(key in data)) data[key]=JSON.parse(Native.cached(key) || 'null');
  return data[key] && data[key].value;
}
function update(type,row={},maxAge=0) {
  const code=row.code||'', key=type+code;
  if (jobs[key]) return jobs[key];
  if (current(key) && Date.now()-data[key].at<maxAge && !errors.has(key)) return Promise.resolve(current(key));
  jobs[key]=ask(type,code,row.name||'').then(packet=>{
    if (packet && packet.value && (type!=='indices' || packet.value.length)) {
      data[key]=packet; errors.delete(key);
    } else errors.add(key);
    delete jobs[key];
    if(type==='quote'||type==='history') reconcile(code);
    if(type==='quote'||type==='pulse'||type==='holdings'||type==='fit') learn(code,type==='quote');
    if(modal==='trade'&&selected&&selected.code===code) updateSchedule();
    drawSoon();
    return current(key);
  });
  return jobs[key];
}
const books={}, imports={}, pendingBatches=new Map();
function readArray(json) {
  try {const list=JSON.parse(json);return Array.isArray(list)?list:[];}
  catch(e){return [];}
}
function bookFor(code) {
  if(!books[code]) books[code]=Native.getBook ? readArray(Native.getBook(code)) : [];
  return books[code];
}
function frameFor(code) {
  const fresh=type=>errors.has(type+code)?null:current(type+code);
  return {code,q:current('quote'+code)||{},ex:current('holdings'+code),
    direct:fresh('direct'),pulse:fresh('pulse'),fit:fresh('fit'),
    skipStocks:errors.has('holdings'+code),skipReference:errors.has('quote'+code)};
}
function learn(code,loadJob=false) {
  if(!getRow(code))return;
  const frame=frameFor(code), q=frame.q, now=Fund.day(Date.now());
  const old=bookFor(code);
  let book=old;
  if(loadJob && Native.closings) {
    const json=Native.closings(code);
    if(json!==imports[code]) {
      for (const f of readArray(json)) {
        if(!f || !TradingDays.valid(f.date) || f.date>Fund.today() || !f.q) continue;
        book=Sources.record(book,{...f,code},f.date===Fund.today()?now:f.date+' 23:59');
      }
      imports[code]=json;
    }
  }
  if(q.navDate && q.navDate<=Fund.today()){
    book=Sources.record(book,frame,now);
    book=Sources.score(book,q);
  }
  const content=JSON.stringify(book);
  if(content!==JSON.stringify(old)) {
    if(!Native.saveBook || Native.saveBook(code,content)) books[code]=book;
    else toast('误差记录未保存，请检查存储空间');
  }
}
function valuation(row) {
  const frame=frameFor(row.code);
  const list=Sources.candidates(frame);
  const pref=row.sourceId==null && state.sourcePrefs && state.sourcePrefs[row.code];
  const choice=Sources.choose(pref?{...row,sourceId:pref}:row,list,bookFor(row.code),frame.q.navDate);
  const result=Fund.evaluate(row,frame.q,frame.ex,Fund.today(),choice);
  result.choice=choice;
  return result;
}
function requestBatch(rows,age=0) {
  const waiting=new Set(), codes=[];
  for (const row of rows) {
    const c=row.code;
    if (pendingBatches.has(c)) waiting.add(pendingBatches.get(c));
    else if (errors.has('direct'+c) || !current('direct'+c) || Date.now()-data['direct'+c].at>=age) codes.push(c);
  }
  for (let i=0;i<codes.length;i+=20) {
    const group=codes.slice(i,i+20);
    const promise=ask('batch',group.join(',')).then(packet=>{
      for(const code of group) {
        pendingBatches.delete(code);
        const key='direct'+code;
        if(packet && packet.value){
          const value=packet.value[code];
          data[key]=value?{at:packet.at,value}:null;
          errors.delete(key);
        } else errors.add(key);
        learn(code);
      }
      drawSoon();
    });
    group.forEach(code=>pendingBatches.set(code,promise));
    waiting.add(promise);
  }
  return Promise.all([...waiting]);
}
function fetchFund(row,detail=false,age=0,inBatch=false) {
  const q=update('quote',row,age);
  if (detail||Ledger.pending(row).some(t=>!t.manual&&t.tradeDate<Fund.day(Date.now()-100*86400000).slice(0,10))) {
    update('history',row,12*3600000);
  }
  const direct=inBatch ? Promise.resolve() : requestBatch([row],age);
  return q.then(quote=>{
    const work=[direct], now=Fund.day(Date.now());
    const eligible=quote && quote.navDate<Fund.today() && TradingDays.open(Fund.today())!==false &&
      now.slice(11)>='09:15' && !/QDII|债券|货币|海外|FOF|理财|美元|港股|全球|美股/i.test((quote.type||'')+quote.name);
    if (detail || eligible) work.push(update('holdings',row,age));
    if (detail) work.push(update('index',{code:row.code,name:(quote && quote.name)||row.name},age));
    if (eligible) work.push(update('pulse',row,age),update('fit',row,age));
    return Promise.all(work);
  }).then(()=>learn(row.code));
}
function detailRow() {return getRow(selected.code) || selected;}
function refresh(manual=false) {
  if (refreshing) return;
  cancelPull();
  refreshing=true;
  syncHomeRefresh();
  lastRefresh=Date.now();
  state.rows.forEach(r=>reconcile(r.code));
  const focus=locationName==='detail' ? detailRow() : null;
  const list=focus ? [focus,...state.rows.filter(r=>r.code!==focus.code)] : state.rows;
  let next=0;
  async function worker() {
    while(next<list.length) {
      const row=list[next++];
      await fetchFund(row,row===focus,0,true);
    }
  }
  const work=[requestBatch(list),update('indices'),worker(),worker(),worker()];
  drawSoon();
  Promise.all(work).finally(()=>{
    refreshing=false;
    syncHomeRefresh();
    drawSoon();
    if (manual) toast(list.some(r=>errors.has('quote'+r.code)) || errors.has('indices') ? '部分行情未更新，请检查网络' : '已刷新行情');
  });
}
function tick(force=false) {
  if (!isActive || document.hidden || (modal && modal!=='sources') || locationName==='search') return;
  const china=Fund.day(Date.now()), time=china.slice(11);
  const weekday=new Date(china.slice(0,10)).getUTCDay();
  const trading=weekday>0 && weekday<6 && ((time>='09:15' && time<='11:31') || (time>='13:00' && time<='15:02'));
  const age=Date.now()-lastRefresh;
  if (age>=(force?30000:trading?60000:600000)) refresh();
}
window.active=on=>{isActive=on;if(on) tick(true);else cancelPull();};
document.addEventListener('visibilitychange',()=>{if(!document.hidden) tick(true);else cancelPull();});
setInterval(()=>tick(),5000);

// Decide direction once per gesture. Only a pull that started at the very
// top of the portfolio should take over scrolling from the WebView.
const pullThreshold=88;
let pull=null;
function canPull() {
  return locationName==='home'&&!modal&&!refreshing&&isActive&&!document.hidden&&window.scrollY<=0;
}
function cancelPull() {
  if(!pull)return;
  pull.feed.classList.remove('pulling','ready');
  pull.feed.style.transform='';
  pull=null;
}
screenEl.addEventListener('touchstart',e=>{
  cancelPull();
  if(!canPull()||e.touches.length!==1)return;
  const t=e.touches[0];
  pull={x:t.clientX,y:t.clientY,id:t.identifier,feed:screenEl.querySelector('.homeFeed'),dragging:false};
},{passive:true});
screenEl.addEventListener('touchmove',e=>{
  if(!pull)return;
  const t=e.touches[0];
  if(!canPull()||!pull.feed.isConnected||e.touches.length!==1||t.identifier!==pull.id||!e.cancelable)return cancelPull();
  const dy=t.clientY-pull.y, dx=Math.abs(t.clientX-pull.x);
  if(!pull.dragging) {
    if(Math.max(dx,Math.abs(dy))<6)return;
    if(dy<=dx)return cancelPull();
    pull.dragging=true;
    pull.feed.classList.add('pulling');
  }
  e.preventDefault();
  const distance=Math.max(0,dy);
  const ready=distance>=pullThreshold;
  const offset=ready?Math.min(74,pullThreshold/2+(distance-pullThreshold)*.18):distance/2;
  pull.feed.style.transform=`translateY(${offset}px)`;
  if(pull.ready!==ready) {
    pull.feed.classList.toggle('ready',ready);
    pull.feed.querySelector('.pullHint span').textContent=ready?'松开刷新':'下拉刷新';
    pull.ready=ready;
  }
},{passive:false});
screenEl.addEventListener('touchend',e=>{
  const reload=pull&&pull.ready&&pull.feed.isConnected&&!e.touches.length&&canPull();
  cancelPull();
  if(reload)refresh(true);
},{passive:true});
screenEl.addEventListener('touchcancel',cancelPull);
window.addEventListener('blur',cancelPull);

function drawSoon() {
  if (redrawPending) return;
  redrawPending=true;
  setTimeout(()=>{
    redrawPending=false;
    if(!modal && locationName!=='search') draw();
    if(modal==='sources' && selected) document.getElementById('sourceOptions').innerHTML=sourceOptions();
  },90);
}
function draw() {
  if (locationName==='search') return;
  if (locationName!=='home') {
    screenEl.innerHTML=locationName==='pnl'?ProfitPage.html():detailHTML();
    return;
  }
  // Keep the toolbar mounted while individual quote responses redraw the list.
  let content=document.getElementById('homeContent');
  if(!content) {
    screenEl.innerHTML=`<header class="appbar homeBar"><div class="brand">${logo}<h1>晴基</h1></div>
      ${progress()}<button class="primary small" data-act="add">${icon('add',19)}添加</button></header>
      <div class="homeFeed">
        <div class="pullHint" aria-hidden="true">${icon('down',16)}<span>下拉刷新</span></div>
        <div id="homeContent"></div>
      </div>`;
    content=document.getElementById('homeContent');
    const control=screenEl.querySelector('.refresh');
    control.addEventListener('animationiteration',()=>{
      if(!refreshing)control.classList.remove('spinning');
    });
    syncHomeRefresh();
  }
  content.innerHTML=homeHTML();
}
function syncHomeRefresh() {
  const control=screenEl.querySelector('.homeBar .refresh');
  if(!control)return;
  control.disabled=refreshing;
  control.setAttribute('aria-busy',String(refreshing));
  // Stop at the iteration boundary unless animations are disabled.
  if(refreshing)control.classList.add('spinning');
  else if(matchMedia('(prefers-reduced-motion: reduce)').matches)control.classList.remove('spinning');
}
const button=(act,glyph,label,cls='plain')=>`<button class="${cls}" data-act="${act}" aria-label="${label}">${icon(glyph,22)}</button>`;
function progress() {
  return button('refresh','refresh','刷新行情','plain refresh'+(refreshing?' spinning':''));
}
function shield() {
  return `<div class="foot">${icon('shield',14)}持仓仅存本机 · 估算仅供参考</div>`;
}
function summary(t,stamp) {
  const est=t.estimates>0;
  const partial=t.dailyCount>0&&t.dailyCount<t.n;
  return `<section class="summary">${sky}
    <div class="line"><button class="balanceTitle" data-act="private">${est?'预估总资产':'持有总资产'}（元）${icon(state.private?'blind':'eye',18)}</button>
      <button data-act="info" class="stamp">${stamp}${icon('info',14)}</button></div>
    <div class="pnl-balance">
      <div class="balance ${!state.private && fmt(t.amount).length>=11?'long':''}">${money(t.amount)}</div>
      <button data-act="profitCalendar">${icon('calendar',16)}盈亏日历${icon('right',13)}</button>
    </div>
    <div class="three">
      <div>${est?'今日预估':'今日盈亏'}${partial?' *':''}<strong>${money(t.daily,true)}</strong></div>
      <div>持有盈亏<strong>${money(t.gain,true)}</strong></div>
      <div>持有收益率<strong>${state.private?'••••':percent(t.rate)}</strong></div>
    </div></section>`;
}
function marketHTML(markets) {
  return `<section class="indices">${['上证指数','深证成指','创业板指'].map((name,i)=>{
    const m=markets.find(x=>x.code===['000001','399001','399006'][i])||{};
    return `<div><span>${esc(m.name||name)}</span><b class="${shade(m.pct)}">${fmt(m.price,2,false,false)}</b><em class="${shade(m.pct)}">${percent(m.pct)}</em></div>`;
  }).join('')}</section>`;
}
function homeHTML() {
  const markets=current('indices')||[], all=state.rows.map(valuation), t=Fund.total(all);
  const stamp=markets.map(m=>m.quoteTime).filter(Boolean).sort().pop();
  const cached=errors.has('indices') || state.rows.some(r=>errors.has('quote'+r.code)||errors.has('holdings'+r.code));
  const indicator=cached?'部分数据未更新':stamp ? part(stamp,5,16)+' 行情':'估值说明';
  const hold=tab==='held', followed=all.filter(v=>v.row.watch);
  const logged=all.filter(v=>Ledger.records(v.row).length);
  const held=all.filter(v=>v.row.shares||Ledger.pending(v.row).length);
  const list=hold ? held : tab==='history'? logged : followed;
  if(order) list.sort((a,b)=>num(a[order]) ? (num(b[order]) ? direction*(a[order]-b[order]) : -1) : num(b[order]) ? 1 : 0);
  const label=(key,title)=>`<button data-act="sort" data-order="${key}" class="${order===key?'ordered':''}">${title}${order===key?icon(direction<0?'down':'up',12):`<i class="sort"></i>`}</button>`;
  let note='';
  if(t.priced<t.n) note='部分净值暂缺，暂不合计总资产';
  else if(t.dailyCount<t.n && t.dailyCount) note=`* 今日盈亏仅含已更新的 ${t.dailyCount} / ${t.n} 只基金`;
  else if(t.n && !t.dailyCount) note='今日暂无可用估值，显示最近公布的净值';
  else if(t.priced>t.known) note='补全各基金成本后可查看合计持有盈亏';
  return `${summary(t,indicator)}
    ${note || cached ? `<button class="notice" data-act="${cached?'refresh':'info'}">${icon('info',15)}${cached?'行情获取不完整，点此重试':note}</button>`:''}
    ${marketHTML(markets)}
    <section class="box list">
      <div class="line tabs"><button class="${hold?'current':''}" data-act="held">持仓<small>${held.length}</small></button>
        <button class="${tab==='watch'?'current':''}" data-act="watch">自选<small>${followed.length}</small></button>
        <button class="${tab==='history'?'current':''}" data-act="history">记录<small>${logged.length}</small></button>
        ${button('add','search','搜索基金')}</div>
      ${tab==='history'?archiveHTML(list):list.length ? `<div class="columns listHead"><span>基金名称</span>
         ${label(hold?'amount':'nav',hold?'金额 / 持有盈亏':'最新参考净值')}
         ${label('pct',hold?'涨跌 / 今日盈亏':'涨跌幅')}</div>
         ${list.map(v=>fundHTML(v,hold)).join('')}` : emptyHTML(hold)}
    </section>${shield()}`;
}
function fundHTML(v,hold) {
  const r=v.row, pct=shade(v.pct), stale=errors.has('quote'+r.code) || errors.has('holdings'+r.code);
  const label=stale&&v.time?'缓存':v.estimate?'估算':v.time?'净值':'';
  const tag=v.time ? (v.estimate?part(v.time,11,16):part(v.time,5,10)) : (jobs['quote'+r.code]?'更新中':'暂无数据');
  return `<button class="fund columns" data-act="detail" data-code="${r.code}">
    <div><strong>${esc(r.name)}</strong>${pendingChip(r)}<span class="subtitle">${r.code}${label?`<i class="${v.estimate?'tag live':'tag'}">${label}</i>`:''}${tag}</span></div>
    <div><b>${hold ? money(v.amount) : fmt(v.nav,4)}</b>
      <span class="${hold&&!state.private?shade(v.gain):''}">${hold?money(v.gain,true):(v.estimate?'估算净值':'公布净值')}</span></div>
    <div><b class="${pct} delta">${percent(v.pct)}</b><span class="${hold&&!state.private?shade(v.daily):''}">${hold?money(v.daily,true):v.estimate?'盘中参考':'已公布'}</span></div>
  </button>`;
}
function emptyHTML(hold) {
  return `<div class="empty">
  <svg width="124" height="88" viewBox="0 0 124 88" aria-hidden="true">
    <ellipse cx="61" cy="76" rx="52" ry="6" fill="#eef3ff"/><g transform="rotate(-9 54 45)">
    <rect x="24" y="16" width="62" height="53" rx="10" fill="#d6e4ff"/></g>
    <rect x="31" y="20" width="65" height="54" rx="9" fill="#f4f8ff" stroke="#c3d8ff" stroke-width="1.5"/>
    <circle cx="46" cy="34" r="5" fill="#ffcb68"/><path d="M41 57l14-13 9 7 17-18" stroke="#4d7ff9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <circle cx="91" cy="60" r="15" fill="#2d61eb"/><path stroke="white" d="M84 60h14m-7-7v14" stroke-width="2.6" stroke-linecap="round"/>
    <path stroke="#8fafef" d="M106 12v9m-4.5-4.5h9M12 54v7m-3.5-3.5h7" stroke-width="2"/></svg>
  <h2>${hold?'添加第一只基金':'还没有自选基金'}</h2>
  <p>${hold?'录入份额或金额，查看估值和持有盈亏':'搜索并点亮星标，随时查看涨跌'}</p>
  <button class="primary" data-act="add">${icon(hold?'add':'search',19)}${hold?'添加持仓':'搜索基金'}</button></div>`;
}

function stocksHTML(v) {
  const ex=v.ex, key='holdings'+v.row.code;
  if(!ex || !ex.stocks.length) return jobs[key]?article('重仓股','<p>正在读取持仓报告…</p>') :
    errors.has(key)?article('重仓股','<button class="link" data-act="refresh">加载失败，点击重试</button>'):'';
  const date=ex.stocks.map(s=>s.quoteTime).filter(Boolean).sort().pop();
  return `<section class="box stocks"><div class="line"><h2>重仓股</h2><small>持仓截至 ${esc(ex.date)}</small></div>
    <div class="stockRow stockHead"><span>股票名称</span><span>涨跌幅</span><span>持仓占比</span><span>较上期</span></div>
    ${ex.stocks.map(s=>{
      const diff=s.changeType==='新增'?'新增':num(s.change)?fmt(s.change,2,true):'—';
      const pct=date && s.quoteTime && s.quoteTime.slice(0,10)===date.slice(0,10)?s.pct:null;
      return `<div class="stockRow"><div><strong>${esc(s.name)}</strong><small>${esc(s.code)}</small></div><b class="${shade(pct)}">${percent(pct)}</b><b>${fmt(s.weight)}%</b><span class="${shade(s.change)}">${diff}</span></div>`;
    }).join('')}<div class="hint">${date?'行情 '+esc(date):'暂无个股行情'}${errors.has(key)?' · 缓存':''} · 占比变化按百分点计算</div></section>`;
}
function detailHTML() {
  const r=detailRow(), v=valuation(r), q=v.q, key='quote'+r.code;
  const t=Fund.total(state.rows.map(valuation));
  const stat=(label,value,cls='')=>`<div>${label}<b class="${cls}">${value}</b></div>`;
  const secret=(value)=>state.private?'••••':value;
  const log=Ledger.records(r), hasLog=log.length>0;
  const history=navHistory(r.code,true);
  const confirmed=log.filter(t=>t.done);
  return `<header class="appbar detailBar">${button('back','back','返回')}<div><h1>${esc(r.name)}</h1><small>${r.code}</small></div>
    ${progress()}<button class="plain ${r.watch?'starred':''}" data-act="star" aria-label="${r.watch?'取消自选':'加入自选'}">${icon('star',23,!!r.watch)}</button></header>
    <div class="detailBody">
    ${errors.has(key)||errors.has('holdings'+r.code)?`<button class="notice" data-act="refresh">网络异常，部分信息可能来自缓存 · 点此重试</button>`:''}
    <section class="box quote">
      <div class="line"><span>${v.estimate?'估算净值':'公布净值'} ${part(v.time,5)}</span>
      <button class="link" data-act="info">估值说明 ${icon('info',15)}</button></div>
      <div class="bigNumber">${fmt(v.nav,4)}<span class="${shade(v.pct)}">${percent(v.pct)}</span></div>
      ${v.estimate?`<div class="previous"><span>${part(q.navDate,5)} 公布净值</span><strong>${fmt(q.nav,4)}</strong><span class="${shade(q.navPct)}">${percent(q.navPct)}</span></div>`:
       `<div class="hint">${!v.nav? jobs[key]?'正在获取最新净值…':'暂无可用净值，请稍后刷新':q.navDate===Fund.today()?'当日净值已公布':'暂无当日估值，仅显示已公布数据'}</div>`}
      ${sourceRow(v)}
    </section>
    ${r.shares?`<section class="box heldInfo">
      <div class="line"><h2>我的持仓</h2><button class="link" data-act="edit">${icon('edit',15)}${hasLog?'期初持仓':'修改持仓'}</button></div>
      <div class="stats">
        ${stat(v.estimate?'预估金额':'持有金额',money(v.amount))}
        ${stat(v.estimate?'今日预估':'今日盈亏',money(v.daily,true),state.private?'':shade(v.daily))}
        ${stat('持仓占比',secret(t.amount&&num(v.amount)?fmt(v.amount/t.amount*100)+'%':'—'))}
        ${stat('持有份额',secret(fmt(r.shares)))}
        ${stat(v.estimate?'预估持有盈亏':'持有盈亏',money(v.gain,true),state.private?'':shade(v.gain))}
        ${stat('持有收益率',secret(percent(v.rate)),state.private?'':shade(v.rate))}
      </div>
      <div class="stats extraStats">
        ${stat('单位成本',secret(fmt(r.cost,4)))}
        ${stat('已实现收益',money(r.realized===undefined?0:r.realized,true),state.private?'':shade(r.realized))}
        ${cumulativeStat(r,q)}
      </div>
      ${!num(r.cost)?'<div class="hint">补全期初成本后可计算累计收益</div>':v.estimate?`<div class="hint">累计收益按 ${part(q.navDate,5)} 公布净值计算，不含今日预估。</div>`:''}</section>`:
      hasLog?closedHTML(r,q):''}
    ${actionsHTML(r)}
    ${Charts.html(v,history,confirmed,profitSeries(r,history),{...chartOptions,loading:!!jobs['history'+r.code]})}
    ${lastTradesHTML(r)}${stocksHTML(v)}
    <div class="foot">盘中估算仅供参考，以公布净值为准</div></div>`;
}
function openDetail(row,fromSearch=false) {
  if(!fromSearch) homeY=window.scrollY;
  selected={name:row.name,code:row.code,type:row.type};
  locationName='detail';chartOptions={tab:'auto',range:'quarter'};modal='';
  overlay.innerHTML='';
  fetchFund(row,true,45000);
  draw();window.scrollTo(0,0);
}
function goHome() {
  locationName='home';selected=null;
  draw();window.scrollTo(0,homeY);tick(true);
}

let searchTimer, searchSeq=0, searchResults=[];
function searchPage() {
  homeY=window.scrollY;
  locationName='search';
  screenEl.innerHTML=`<header class="appbar searchbar">${button('back','back','返回')}<label>${icon('search')}
    <input id="search" type="search" placeholder="输入基金代码或名称" maxlength="40" autocomplete="off" enterkeyhint="search"></label>
    <button data-act="query" class="link">搜索</button></header>
    <div id="results"></div>${shield()}`;
  window.scrollTo(0,0);
  const input=document.getElementById('search');
  input.focus();
  input.addEventListener('input',()=>query());
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){input.blur();query(true);}});
  query();
}
function query(immediate=false) {
  const input=document.getElementById('search');
  const key=input.value.trim(), out=document.getElementById('results'), id=++searchSeq;
  clearTimeout(searchTimer);
  if (!key) {
    out.innerHTML=article('按代码或名称搜索',`<p>输入六位基金代码，或输入名称中的关键词。<br>目前不支持货币基金和理财型产品。</p>
       <div class="line quick">${['015795','沪深300','创业板','中证传媒'].map(x=>`<button data-act="quick" data-word="${x}">${x}</button>`).join('')}</div>`);
    return;
  }
  out.innerHTML=article('搜索基金','<p>正在查询…</p>');
  searchTimer=setTimeout(async()=>{
    const res=await ask('search',key);
    if (id!==searchSeq || locationName!=='search') return;
    if (!res) {out.innerHTML=article('未能连接行情服务','<button class="link" data-act="query">点击重新搜索</button>');return;}
    searchResults=res.value.filter(r=>idok(r.code));
    if (!searchResults.length) {out.innerHTML=article('未找到可用基金','<p>检查代码、名称或份额类别后再试。</p>');return;}
    out.innerHTML=`<section class="box matches"><h2>搜索结果</h2>${searchResults.map(r=>{
      const item=getRow(r.code);
      return `<div class="match"><button data-act="result" data-code="${r.code}"><strong>${esc(r.name)}</strong>
        <small>${r.code}　${esc(r.type)}${item&&item.shares?' · 已持有':''}</small></button>
        <button data-act="watchItem" data-code="${r.code}" class="plain ${item&&item.watch?'starred':''}" aria-label="自选">${icon('star',22,!!(item&&item.watch))}</button>
        <button class="quickAdd" data-act="record" data-code="${r.code}">${item&&(item.shares||Ledger.records(item).length)?'查看':'添加'}</button></div>`;
    }).join('')}</section>`;
  },immediate?0:320);
}
function sheet(title,content,mode) {
  modal=mode;
  document.body.classList.add('lock');
  overlay.innerHTML=`<div class="shade" data-act="dismiss"></div><section role="dialog" aria-label="${esc(title)}" aria-modal="true" class="sheet">
    <div class="line sheetTitle"><h2>${title}</h2>${button('dismiss','close','关闭')}</div>${content}</section>`;
}
function closeSheet() {
  modal='';
  document.body.classList.remove('lock');
  overlay.innerHTML='';
  draw();
}
function sourceRow(v) {
  const {manual,chosen,fallback,learned,stats}=v.choice;
  const mode=manual?'数据源 '+manual:'自动选择';
  let reason='可为这只基金单独设置';
  if(chosen) {
    if(fallback) reason='暂不可用 · 改用数据源 '+chosen.id;
    else if(manual) reason='已设为首选';
    else reason='数据源 '+chosen.id+(learned?' · 误差 '+fmt(stats[chosen.id].error,2)+' 个百分点':' · 积累样本中');
  }
  return `<button class="sourceRow" data-act="switch" aria-label="切换估值数据源">
      <span>${icon('swap',16)}${mode}</span><small>${reason}</small>${icon('right',16)}</button>`;
}
function sourceOptions() {
  const v=valuation(detailRow()), {list,manual,stats,auto,learned,chosen,fallback}=v.choice;
  const radio=(id,title,desc,extra)=>`<button class="pickSource ${manual===id?'picked':''}" data-act="pickSource"
      data-id="${id}" role="radio" aria-checked="${manual===id}"><i></i>
      <span><strong>${title}</strong><small>${desc}</small></span>${extra}</button>`;
  const best=auto?`当前数据源 ${auto}`:'暂无当日估算';
  return `<div class="sourceName">${esc(v.row.name)} · ${v.row.code}</div>
    <div role="radiogroup" aria-label="选择估值数据源">
      ${radio(0,'自动选择',best+(auto?(learned?' · 按历史误差选择':' · 样本积累中'):''),'<b class="sourceSmart">推荐</b>')}
      <div class="sourceLegend"><span>数据源与平均误差</span><span>参考涨跌幅</span></div>
      ${Sources.ids.map(id=>{
        const quote=list[id], s=stats[id];
        const note=s.n?`${fmt(s.error,2)} 个百分点 · ${s.n} 天`:'暂无已核对样本';
        const value=quote ? `<b class="${shade(quote.pct)}">${percent(quote.pct)}<small>${part(quote.time,11)}</small></b>` :
          '<small>暂无估算</small>';
        return radio(id,`数据源 ${id}`+(chosen&&chosen.id===id?'<em>使用中</em>':''),note,value);
      }).join('')}
    </div>
    <div class="sourceNote">${fallback?'首选暂不可用，已临时切换。恢复后会自动切回。':'手动选择仅对这只基金生效。首选缺失时临时自动选择。'}
    近 ${Sources.horizon} 个交易日内，至少 ${Sources.minimum} 天的收盘估算与公布涨跌幅核对后，按平均绝对误差从小到大选择。过往误差仅供参考。</div>`;
}
function showSources(){
  sheet('估值数据源','<div id="sourceOptions">'+sourceOptions()+'</div>','sources');
}
function pickSource(id) {
  if(!selected || !(id===0 || Sources.ids.includes(id)))return;
  const row={...detailRow(),sourceId:id};
  delete row.method;
  const prefs=Object.assign({},state.sourcePrefs);
  if(id)prefs[row.code]=id;else delete prefs[row.code];
  const rows=state.rows.map(r=>r.code===row.code?row:r);
  if(!persist({rows,sourcePrefs:prefs}))return;
  selected=row;
  closeSheet();
  toast(id?'已首选数据源 '+id:'已开启自动选择');
}
function info() {
  sheet('估值说明',`<div class="help">
    <h3>盘中参考</h3><p>按最近公布净值和当日参考涨跌估算。在 A 股交易时段，持仓和详情页在前台每分钟刷新一次，也可点右上角刷新。时间均为北京时间。</p>
    <h3>数据源与误差</h3><p>点基金详情中的数据源可选择首选编号或自动选择。各项均为参考估算，部分只覆盖有限仓位，实际持仓变化可能造成较大偏差。首选中断时临时切换，无可用估算则显示公布净值。</p>
    <p>按基金保留收盘附近的有效估算，与同日公布涨跌幅比较。例如估算涨 1.2%、公布涨 1%，误差为 0.2 个百分点。近 20 个交易日内满 5 天的可用数据源中，优先选平均绝对误差最小的。样本不足时按编号顺序选择。</p>
    <p>系统允许时，工作日收盘后尝试在后台采样。省电限制、休市、网络中断或净值已公布时可能跳过。公布净值优先，过去的表现不保证今后准确。</p>
    <h3>交易记账</h3><p>本机记录买卖，不会向任何平台下单。普通场外基金按 15 点划分净值日，下一交易日打开或刷新时用该笔交易对应的公布净值记账。特殊基金、交易失败或确认延迟，请按原平台回单核对。待确认卖出会冻结可卖份额。</p>
    <h3>累计收益</h3><p>按公布净值计算的持有盈亏，加上历次卖出的已实现收益和期初已实现收益。买入按含手续费的总支出增加成本，卖出按移动平均成本结转。分红和平台优惠需自行核对。图上按成交净值日标记已确认交易，红买绿卖。</p>
    <h3>如何看收益</h3><p>当日净值公布后优先采用公布值。今日盈亏按当前份额与每份变动计算，持有盈亏为金额减去总成本。缺少报价时显示最近数据或横线。</p>
    <p>行情和持仓报告可能延迟或中断。调仓、费用等会造成偏差，估算仅供个人参考，实际净值以基金公司公布为准。</p>
    <p>持仓、成本、自选和误差样本仅存在本机。向第三方行情服务查询时发送基金名称、代码或搜索词，卸载会清除本机记录。</p>
    </div>`,'info');
}
function edit(row) {
  original=Object.assign({},getRow(row.code)||row);
  const base=Ledger.opening(original);
  const logged=Ledger.records(original).length;
  editMode='shares';
  sheet(logged?'期初持仓':original.shares?'修改持仓':'添加持仓',`
    <div class="sheetName">${esc(original.name)} <small>${original.code}</small></div>
    ${logged?'<div class="hint baseNote">填写第一笔记录前已有的份额和成本。保存后会重算后续所有交易，请勿重复计入已记录的买入。</div>':''}
    <div class="mode"><button data-act="shares">按份额</button><button data-act="amount">按金额</button></div>
    <div id="fields"></div>
    <details class="basisMore" ${base.realized?'open':''}><summary>期初日期与此前已实现收益（选填）</summary>
      <label>期初日期<input id="startDate" type="date" max="${Fund.today()}" value="${base.date||''}"></label>
      <label>此前已实现收益（元）<span class="signed"><input id="prior" inputmode="decimal" placeholder="如历史已卖出的净收益" value="${base.realized||''}"><button data-act="minus" data-field="prior">±</button></span></label>
    </details>
    <div class="error" id="validation" role="alert"></div>
    <button class="primary wide" data-act="save">保存持仓</button>
    ${base.shares?'<button class="remove" data-act="remove">'+(logged?'清除期初持仓':'删除持仓')+'</button>':''}`,'edit');
  fields();
  update('quote',original,60000).then(()=>{
    if (modal==='edit' && editMode==='amount') amountHint();
  });
}
function amountHint() {
  const q=current('quote'+original.code);
  const label=document.getElementById('basisHint');
  label.textContent=q?`按 ${q.navDate} 的公布净值 ${fmt(q.nav,4)} 换算，请使用该日持有金额。`:
    jobs['quote'+original.code]?'正在获取单位净值…':'暂未取得净值，请改用份额录入。';
}
function fields() {
  const shares=editMode==='shares', r={...original,...Ledger.opening(original)};
  const q=current('quote'+r.code);
  const amount=q && r.shares?q.nav*r.shares:null;
  const raw=n=>num(n)?String(Number(n.toFixed(8))):'';
  const first=shares?raw(r.shares):num(amount)?amount.toFixed(2):'';
  const second=shares?raw(r.cost):num(amount)&&num(r.cost)?(amount-r.cost*r.shares).toFixed(2):'';
  overlay.querySelectorAll('.mode button').forEach(el=>el.classList.toggle('active',el.dataset.act===editMode));
  document.getElementById('fields').innerHTML=`
    <label>${shares?'持有份额（份）':'持有金额（元）'}<input id="quantity" inputmode="decimal" value="${first}" placeholder="${shares?'例如 1000.00':'填写按公布净值计算的金额'}" autocomplete="off" maxlength="22"></label>
    <label>${shares?'单位持仓成本（元）':'持有收益（元）'} <small>选填</small><span class="signed"><input id="basis" inputmode="decimal" value="${second}" placeholder="${shares?'每份成本，例如 1.0250':'亏损请填负数'}" autocomplete="off" maxlength="22"><button data-act="minus" aria-label="切换正负号">±</button></span></label>
    <div class="hint" id="basisHint">不填成本仍可查看当日估值和涨跌。</div>`;
  document.getElementById('validation').textContent='';
  if(!shares) amountHint();
}
function saveHolding() {
  try {
    const q=current('quote'+original.code);
    const values=Fund.position(editMode,document.getElementById('quantity').value,document.getElementById('basis').value,q&&q.nav);
    const date=document.getElementById('startDate').value;
    const prior=Ledger.number(document.getElementById('prior').value||'0','此前已实现收益',2,true);
    if(date&&(!TradingDays.valid(date)||date>Fund.today()))throw Error('请选择有效的期初日期');
    if(date&&Ledger.records(original).some(t=>t.tradeDate<date))throw Error('期初日期不能晚于第一笔交易');
    const row=Ledger.rebuild(original,Ledger.records(original),{...values,realized:prior,date:date||(Ledger.records(original)[0]||{}).tradeDate||(q&&q.navDate)||Fund.today()});
    if(!storeRow(row))return;
    closeSheet();
    if(locationName==='search') {tab='held';homeY=0;goHome();}
    fetchFund(row,locationName==='detail',45000);
    draw();toast('持仓已保存');
  } catch(e){document.getElementById('validation').textContent=e.message;}
}
function toggleStar(row,el) {
  const next=Object.assign({},getRow(row.code)||row);
  next.watch=!next.watch;
  if(!storeRow(next))return;
  if(locationName==='search') {
    el.classList.toggle('starred',next.watch);
    el.innerHTML=icon('star',22,next.watch);
  } else draw();
  if(next.watch) fetchFund(next,false,60000);
  toast(next.watch?'已加入自选':'已移出自选');
}

window.goBack=()=>{
  if (modal) dismissTrade();
  else if (locationName!=='home') goHome();
  else Native.leave();
};
document.addEventListener('click',e=>{
  const el=e.target.closest('button[data-act],.shade');
  if(!el) return;
  const {act,code,word,key}=el.dataset;
  const found=searchResults.find(r=>r.code===code);
  switch(act) {
    case 'refresh':refresh(true);if(locationName==='pnl')ProfitPage.load(true);break;
    case 'profitCalendar':ProfitPage.open();break;
    case 'pnlRange':case 'pnlDate':case 'pnlPrev':case 'pnlNext':case 'pnlToday':
    case 'pnlInfo':case 'pnlView':case 'pnlPeriod':ProfitPage.act(act,el.dataset);break;
    case 'add':searchPage();break;
    case 'query':query(true);break;
    case 'quick':document.getElementById('search').value=word;query(true);break;
    case 'back':window.goBack();break;
    case 'private':persist({private:!state.private});draw();break;
    case 'info':info();break;
    case 'held':case 'history':case 'watch':tab=act;order='';draw();break;
    case 'sort':
      direction=order===el.dataset.order?-direction:-1;
      order=el.dataset.order;draw();break;
    case 'detail':openDetail(getRow(code));break;
    case 'result':openDetail(found,true);break;
    case 'record':openDetail(found,true);if(!getRow(found.code))chooseEntry();break;
    case 'chartTab':chartOptions.tab=key;draw();break;
    case 'chartRange':chartOptions.range=key;draw();break;
    case 'edit':edit(detailRow());break;
    case 'star':toggleStar(detailRow(),el);break;
    case 'watchItem':toggleStar(found,el);break;
    case 'switch':showSources();break;
    case 'pickSource':pickSource(Number(el.dataset.id));break;
    case 'amount':case 'shares':if(editMode!==act){editMode=act;fields();}break;
    case 'minus':{
      const input=document.getElementById(el.dataset.field||'basis');
      input.value=input.value.startsWith('-')?input.value.slice(1):'-'+input.value;
      input.focus();break;
    }
    case 'save':saveHolding();break;
    case 'remove':
      sheet('清除持仓数据？',`<p>将移除${esc(original.name)}的期初份额、成本和期初已实现收益，保留买卖记录与自选状态。</p>
        <div class="actions"><button data-act="dismiss">取消</button><button class="danger" data-act="confirm">确认清除</button></div>`,'remove');break;
    case 'confirm':
      try {
        const row=Ledger.rebuild(original,Ledger.records(original),{shares:0,cost:null,realized:0,date:''});
        if(storeRow(row)){closeSheet();goHome();toast('已清除期初持仓');}
      } catch(err){toast(err.message);}
      break;
    case 'dismiss':dismissTrade();break;
    default:tradeAction(act,el);
  }
});
draw();
refresh();
