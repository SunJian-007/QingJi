'use strict';

// This script is injected only into a temporary copy of the application.
(() => {
  const empty = location.search === '?empty';
  Date.now = () => Date.parse('2026-12-23T21:00:00+08:00');
  const first = {
    code:'900101', name:'示例成长', shares:160, cost:1.20, realized:5, watch:true,
    opening:{shares:100,cost:1,realized:0,date:'2025-12-30'},
    trades:[
      {id:'a',side:'buy',tradeDate:'2026-12-21',confirmDate:'2026-12-22',
        shares:100,nav:1.4,amount:140,fee:0,done:true},
      {id:'b',side:'sell',tradeDate:'2026-12-22',confirmDate:'2026-12-23',
        shares:40,nav:1.35,amount:53,fee:1,done:true},
      {id:'c',side:'buy',tradeDate:'2026-12-23',confirmDate:'2026-12-24',
        amount:999,fee:0,done:false,manual:true}
    ]
  };
  const closed = {
    code:'900102',name:'示例清仓',shares:0,cost:null,realized:8,
    opening:{shares:0,cost:null,realized:0,date:'2026-12-21'},
    trades:[
      {id:'d',side:'buy',tradeDate:'2026-12-21',confirmDate:'2026-12-22',
        shares:80,nav:1,amount:80,fee:0,done:true},
      {id:'e',side:'sell',tradeDate:'2026-12-22',confirmDate:'2026-12-23',
        shares:80,nav:1.1,amount:88,fee:0,done:true}
    ]
  };
  const rows = empty ? [] : [first,closed];
  rows.forEach(row=>row.trades.forEach(t=>{t.date=t.tradeDate;}));
  const responses = {indices:[]};
  function prices(row,changes) {
    const history=[];
    let nav;
    for(let t=Date.parse(row.opening.date);t<=Date.now();t+=86400000) {
      const date=new Date(t).toISOString().slice(0,10);
      if(!TradingDays.open(date))continue;
      const prev=nav;
      nav=changes[date]||nav;
      history.push({date,nav,pct:prev?(nav/prev-1)*100:0});
    }
    responses['history'+row.code]=history;
    responses['quote'+row.code]={name:row.name,code:row.code,history:history.slice(-90),
      nav,navDate:history.at(-1).date,navPct:history.at(-1).pct,prevNav:history.at(-2).nav};
  }
  const packet=value=>value ? JSON.stringify({at:Date.now(),value}) : null;
  window.Native={
    read:()=>{
      prices(first,{'2025-12-30':1,'2025-12-31':1.10,'2026-11-30':1.20,'2026-12-18':1.30,
        '2026-12-21':1.40,'2026-12-22':1.35,'2026-12-23':1.40});
      prices(closed,{'2026-12-21':1,'2026-12-22':1.10});
      return JSON.stringify({rows,private:false});
    },
    save:()=>true,
    // Only the short series is initially cached. The calendar must fetch the rest.
    cached:key=>key.startsWith('history')?null:packet(responses[key]),
    request:(id,method,arg)=>setTimeout(()=>{
      window.receive(id,packet(method==='batch'?{}:responses[method+arg]));
    },5)
  };
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const pause=()=>new Promise(resolve=>setTimeout(resolve,200));
  const find=selector=>{
    const el=document.querySelector(selector);
    check(el,'missing '+selector);
    return el;
  };
  const click=action=>find('[data-act="'+action+'"]').click();
  const cell=date=>find('.pnl-grid [data-act="pnlDate"][data-date="'+date+'"]');
  const period=date=>find('.pnl-grid [data-act="pnlPeriod"][data-date="'+date+'"]');
  const view=key=>find('.pnl-page [data-act="pnlView"][data-key="'+key+'"]').click();
  const range=key=>find('.pnl-page [data-act="pnlRange"][data-key="'+key+'"]').click();
  const total=()=>find('.pnl-total').textContent.trim();
  const expectTotal=(value,label)=>{
    const actual=total().replace(/[^0-9.-]/g,'');
    check(Number(actual)===value,label+' expected '+value+' got '+total());
  };
  const report=status=>{
    document.title=status;
    if(parent!==window)parent.postMessage(status,'*');
  };
  let failed=false;
  function fail(error) {
    if(failed)return;
    failed=true;
    report('Failed '+(error.message||error));
  }
  window.addEventListener('error',e=>fail(e.message));
  window.addEventListener('unhandledrejection',e=>fail(e.reason));
  async function run() {
    await pause();
    check(innerWidth===(empty?390:320),'unexpected viewport '+innerWidth);
    check(document.body.innerText.includes(first.name)===!empty,'portfolio fixture');
    for(const name of ['held','watch','history','held']) {
      click(name);
      const tabs=document.querySelectorAll('.tabs [data-act].current');
      check(tabs.length===1&&tabs[0].dataset.act===name,'home tab selection '+name);
    }
    click('profitCalendar');
    await pause();
    const page=find('.pnl-page');
    check(!/NaN|undefined|Infinity/.test(page.innerText),'bad calendar numbers');
    if(empty) {
      check(find('.pnl-empty').innerText.includes('持仓')&&total()==='—','empty state');
      click('back');
      find('[data-act="profitCalendar"]');
      return;
    }
    click('pnlInfo');
    const dialog=find('#overlay [role="dialog"]');
    check(dialog.innerText.includes('累计盈亏'),'calculation details');
    find('#overlay button[data-act="dismiss"]').click();
    check(!document.querySelector('#overlay [role="dialog"]'),'details still open');
    // 100 existing shares plus one purchase, a fee-bearing sale, a closed fund
    // and one pending order. Capital flows are not part of the expected values.
    for(const [key,value] of Object.entries({day:8,week:15,month:25,year:35,all:45})) {
      range(key);
      expectTotal(value,key);
    }
    range('day');
    check(cell('2026-12-22').textContent.includes('-3.00'),'daily net of -11 and +8');
    cell('2026-12-22').click();
    expectTotal(-3,'selected loss day');
    const details=find('.pnl-breakdown').innerText;
    check(details.includes(first.name)&&details.includes(closed.name),'detail for held and closed funds');
    check(details.includes('-11.00')&&details.includes('8.00'),'net proceeds and fee');
    click('pnlPrev');cell('2026-11-30');
    click('pnlNext');cell('2026-12-23');
    view('month');
    check(period('2026-11-30').innerText.includes('+10.00'),'November gain');
    period('2026-11-30').click();
    expectTotal(10,'November');
    cell('2026-11-30');
    view('year');
    check(period('2026-12-23').innerText.includes('+35.00'),'current year');
    period('2025-12-31').click();
    expectTotal(10,'prior year');
    find('[data-act="pnlView"][data-key="month"][aria-pressed="true"]');
    period('2025-12-31').click();
    cell('2025-12-31');
    click('pnlToday');
    expectTotal(8,'return to today');
    check(cell('2026-12-23').getAttribute('aria-pressed')==='true','today selection');
    click('back');click('private');click('profitCalendar');
    await pause();
    cell('2026-12-22').click();
    check(total().includes('••••'),'hidden total');
    const hidden=find('.pnl-page');
    check(!/(?:8|3|10|11|15|25|35|45)\.00/.test(hidden.innerText),'hidden amounts leaked');
    check(!hidden.querySelector('.rise,.fall,.pnl-track'),'hidden colors or bars leaked');
    click('private');
    expectTotal(-3,'restore selected day');
    find('.pnl-breakdown .pnl-track');
    click('back');
    find('[data-act="profitCalendar"]');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    run().then(()=>{if(!failed)report('Passed');}).catch(fail);
  });
})();
