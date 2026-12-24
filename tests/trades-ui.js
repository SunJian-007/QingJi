'use strict';
// Run by ui-smoke.py against the bundled UI, with a local substitute for the
// Android preferences and an isolated clock. Never touches an actual device.
(async()=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const pause=()=>new Promise(r=>setTimeout(r,180));
  const click=(key,where=document,attr='')=>{
    const el=where.querySelector(`[data-act="${key}"]${attr}`);
    check(el,`missing ${key} ${attr}`);
    el.click();
  };
  const set=(key,value)=>{
    const input=document.getElementById(key);
    check(input,'no input '+key);
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const row=()=>getRow('015795');
  await pause();
  if(window.phase===1){
    check(getRow('777777').shares===300&&getRow('777777').cost===1.2&&getRow('777777').watch,'legacy balance');
    click('add'); click('quick'); await pause(); click('record');click('buy',overlay);
    set('tradeQty',1000);click('early',overlay);
    check(field('schedule').textContent.includes('12-23'),'scheduled date');
    click('saveTrade',overlay);
    check(row().shares===0&&Ledger.pending(row()).length===1,'first buy pending');
    check(!document.querySelector('.qch-pin'),'pending marker');
    click('back');check(document.querySelector('.pendingChip'),'missing pending chip');
  } else if(window.phase===2){
    click('detail',document,'[data-code="777777"]');await pause();
    check(valuation(detailRow()).choice.chosen.id===1,'default source');
    click('switch');check(overlay.querySelectorAll('.pickSource').length===6,'all source options');
    check(!/天天|新浪|腾讯/.test(document.body.innerText),'source names visible');
    click('pickSource',overlay,'[data-id="4"]');
    check(valuation(detailRow()).amount===297 && getRow('777777').sourceId===4,'manual source');
    check(!row().sourceId,'preference leaked between funds');
    click('back');
    check(row().shares===1000 && row().cost===1,'buy confirmed on next open');
    click('detail',document,'[data-code="015795"]');
    await pause();
    check(document.querySelectorAll('.qch-pin').length===1,'confirmed marker');
    document.querySelector('.qch-pin').click();
    check(overlay.textContent.includes('1,000.00 份'),'receipt from marker');
    click('dismiss',overlay); click('sell');click('early',overlay);
    set('tradeQty',200);click('sellRate',overlay,'[data-rate="0.5"]');click('saveTrade',overlay);
    check(row().shares===1000&&Ledger.available(row())===800,'shares reserved');
    click('sell');set('tradeQty',801);click('sellRate',overlay,'[data-rate="0"]');click('saveTrade',overlay);
    check(field('validation').textContent.includes('可卖份额不足'),'oversold');
    click('dismiss',overlay);
  } else {
    const oldRow=getRow('777777');
    check(oldRow.sourceId===4 && valuation(oldRow).choice.chosen.id===4,'preference restored');
    check(Math.abs(valuation(oldRow).choice.stats[1].error-1)<.00001,'score from background');
    const previous=data.pulse777777;
    data.pulse777777=null;
    check(valuation(oldRow).choice.fallback && valuation(oldRow).choice.chosen.id===1,'temporary switch');
    data.pulse777777=previous;
    check(valuation(oldRow).choice.chosen.id===4,'preferred source recovery');
    click('detail',document,'[data-code="777777"]');click('switch');
    click('pickSource',overlay,'[data-id="0"]');
    check(valuation(detailRow()).choice.chosen.id===1 && getRow('777777').sourceId===0,'auto reset');
    click('back');
    check(row().shares===800&&Math.abs(row().realized-38.8)<.001,'sale confirmation');
    click('detail',document,'[data-code="015795"]');await pause();
    click('chartTab',document,'[data-key="profit"]');
    check(document.querySelector('.qch-legend').textContent.includes('+198.80'),'income excludes principal');
    check(document.querySelectorAll('.qch-pin').length===2,'two dated pins');
    click('log');click('revise',overlay);click('sellRate',overlay,'[data-rate="1.5"]');click('saveTrade',overlay);
    check(Math.abs(row().realized-36.4)<.001,'correcting receipt');
    click('sell');click('sellAll',overlay);click('orderMode',overlay,'[data-key="actual"]');
    set('orderDate','2026-12-23');click('early',overlay);set('actualNav','1.2');
    click('sellRate',overlay,'[data-rate="0"]');click('saveTrade',overlay);
    check(row().shares===0&&Math.abs(row().realized-196.4)<.001,'closing position');
    click('back');click('history');click('detail');click('log');
    click('cancelTrade',overlay);click('deleteTrade',overlay);
    check(row().shares===800&&Math.abs(row().realized-36.4)<.001,'undo from archive');
    check(getRow('777777').shares===300&&getRow('777777').watch,'legacy position retained');
    click('back');click('private');click('detail');click('chartTab',document,'[data-key="profit"]');
    check(!document.querySelector('.qch-plot'),'hidden income leaked');
  }
  document.title='Passed';
})().catch(e=>{document.title='Failed '+e.message;});
