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
    click('detail');click('sell');
    check(rate(0).getAttribute('aria-pressed')==='true','new sale should default to 0%');
    const choices=[...document.querySelectorAll('[data-act="sellRate"]')];
    check(choices.map(el=>el.textContent.trim()).join('|')==='1.5%|0.5%|0%|按金额','sale fee options');
    check(!find('.sellFields').textContent.includes('天'),'no assumed holding periods');
    check(!document.querySelector('#customRate')&&find('#fixedFee').hidden,'typed fee should be hidden');
    click('sellAll');
    check(find('#tradeQty').value==='100.13','sell-all precision');
    check(find('#salePreview').textContent.includes('200.26'),'zero fee preview');
    rate('fixed').click();
    check(!find('#fixedFee').hidden,'exact fee input not visible');
    for(const invalid of ['','-1','0.123']) {
      set('tradeFee',invalid);click('saveTrade');
      check(find('#validation').textContent&&!sale(),'invalid fee accepted '+invalid);
    }
    set('tradeFee','0.25');
    check(find('#salePreview').textContent.includes('200.01'),'fee must be in yuan');
    save();
    check(!sale().done&&sale().fee===0.25&&!('feeRate' in sale()),'pending fee should be fixed');
    revise();
    check(rate('fixed').getAttribute('aria-pressed')==='true'&&Number(find('#tradeFee').value)===0.25,
      'pending fixed fee not restored');
    rate(0).click();
    check(find('#fixedFee').hidden&&find('#salePreview').textContent.includes('200.26'),'stale fee preview');
    set('tradeQty','25.13');save();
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
    revise();rate('fixed').click();set('tradeFee','0.25');save();
    check(sale().fee===0.25&&sale().amount===250.07&&!('feeRate' in sale()),'confirmed exact fee');
    // A pre-upgrade sale keeps the recorded amount until a rate is chosen.
    const legacy={...sale(),fee:3,amount:247.32};
    delete legacy.feeRate;
    state.rows[0]=Ledger.rebuild(state.rows[0],[legacy]);
    revise();
    check(document.querySelectorAll('[data-act="sellRate"]').length===4,'extra legacy fee option');
    check(!find('#fixedFee').hidden&&Number(find('#tradeFee').value)===3,'legacy fee not restored');
    save();
    check(sale().fee===3&&sale().amount===247.32&&!('feeRate' in sale()),'legacy fee changed');
    // Do not reinterpret a previous custom percentage as a fee in yuan.
    const percentage={...sale(),feeRate:0.25,fee:0.63,amount:249.69};
    state.rows[0]=Ledger.rebuild(state.rows[0],[percentage]);
    revise();
    check(!document.querySelector('#customRate'),'legacy percentage input should be removed');
    save();
    check(sale().feeRate===0.25&&sale().fee===0.63&&sale().amount===249.69,'legacy percentage changed');
    revise();rate(0).click();save();
    check(sale().feeRate===0&&sale().amount===250.32,'percentage to free');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    try {run();document.title='Passed';} catch(err) {document.title='Failed '+err.message;}
  });
})();
