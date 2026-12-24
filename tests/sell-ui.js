'use strict';
// Synthetic shares deliberately round up to more than the available balance.
(()=>{
  Date.now=()=>Date.parse('2026-12-23T10:30:00+08:00');
  const row={code:'900111',name:'示例持仓',shares:100.12789,cost:1,
    opening:{date:'2026-12-21',shares:100.12789,cost:1,realized:0},trades:[]};
  let stored={rows:[row]};
  const history=[{date:'2026-12-22',nav:2}];
  const responses={batch:{},indices:[],history900111:history,
    quote900111:{code:row.code,name:row.name,nav:2,navDate:'2026-12-22',history}};
  const packet=value=>value?JSON.stringify({at:Date.now(),value}):null;
  window.Native={
    read:()=>JSON.stringify(stored),
    save:json=>{stored=JSON.parse(json);return true;},
    cached:key=>packet(responses[key]),
    request:(id,method,arg)=>setTimeout(()=>window.receive(id,
      packet(responses[method==='batch'?method:method+arg])),5)
  };
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const find=selector=>{
    const el=document.querySelector(selector);
    check(el,'missing '+selector);
    return el;
  };
  const click=(key,attr='')=>find('[data-act="'+key+'"]'+attr).click();
  const rate=n=>find('[data-act="sellRate"][data-rate="'+n+'"]');
  const set=(id,value)=>{
    const el=find('#'+id);
    el.value=value;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const sale=()=>stored.rows[0].trades[0];
  const save=()=>{
    click('saveTrade');
    const error=document.querySelector('#validation');
    check(!error,error&&error.textContent||'trade form still open');
  };
  const revise=()=>{click('log');click('revise');};
  function run() {
    click('detail');click('sell');click('sellAll');
    check(find('#tradeQty').value==='100.13','sell-all precision');
    const choices=[...document.querySelectorAll('[data-act="sellRate"]')];
    check(choices.map(el=>el.textContent.trim()).join('|')==='1.5%|0.5%|0%|自定义','rate options without holding periods');
    check(!find('.sellFields').textContent.includes('天'),'no assumed holding periods');
    check(!document.querySelector('#tradeFee')&&find('#otherRate').hidden,'typed fee should be hidden');
    click('saveTrade');
    check(find('#validation').textContent.includes('费率')&&!sale(),'missing choice must be visible');
    rate('other').click();
    check(!find('#otherRate').hidden,'custom percentage not visible');
    set('customRate','101');click('saveTrade');
    check(find('#validation').textContent.includes('100%')&&!sale(),'invalid rate accepted');
    set('customRate','0.25');
    check(find('#salePreview').textContent.includes('0.50'),'custom percent preview');
    rate(0).click();set('tradeQty','25.13');save();
    check(!sale().done&&sale().feeRate===0&&sale().shares===25.13,'partial override');
    revise();click('sellAll');
    rate(0.5).click();rate(1.5).click();save();
    check(!sale().done&&sale().shares===100.12789&&sale().feeRate===1.5,'exact reservation and rate');
    check(stored.rows[0].shares===100.12789,'pending sale changed the balance');
    revise();
    check(find('#tradeQty').value==='100.13'&&rate(1.5).getAttribute('aria-pressed')==='true',
      'pending quantity and rate not restored');
    click('orderMode','[data-key="actual"]');
    set('tradeDate','2026-12-23');set('confirmDate','2026-12-23');set('actualNav','2.5');
    check(find('#salePreview').textContent.includes('246.57'),'net preview');
    set('actual','246.56');
    check(find('#salePreview').textContent.includes('246.56'),'net receipt override');
    set('actual','');
    save();
    check(sale().done&&sale().fee===3.75&&sale().amount===246.57,'receipt fee or net proceeds');
    check(stored.rows[0].shares===0,'sell-all left fractional shares');
    revise();
    check(find('#tradeQty').value==='100.13'&&rate(1.5).getAttribute('aria-pressed')==='true',
      'cleared position cannot be revised at the original rate');
    rate(0.5).click();save();
    check(sale().fee===1.25&&sale().amount===249.07&&stored.rows[0].shares===0,
      'correction must recompute net proceeds and keep full precision');
    // A pre-upgrade sale keeps the recorded amount until a rate is chosen.
    const legacy={...sale(),fee:3,amount:247.32};
    delete legacy.feeRate;
    state.rows[0]=Ledger.rebuild(state.rows[0],[legacy]);
    revise();
    check(document.querySelectorAll('[data-act="sellRate"]').length===4,'extra legacy fee option');
    save();
    check(sale().fee===3&&sale().amount===247.32&&!('feeRate' in sale()),'legacy fee changed');
    revise();rate('other').click();set('customRate','0.25');save();
    check(sale().feeRate===0.25&&sale().fee===0.63&&sale().amount===249.69,'custom sale');
    revise();
    check(!find('#otherRate').hidden&&find('#customRate').value==='0.25','custom rate not restored');
    rate(0).click();
    check(find('#otherRate').hidden&&find('#salePreview').textContent.includes('250.32'),'custom to free');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    try {run();document.title='Passed';} catch(err) {document.title='Failed '+err.message;}
  });
})();
