'use strict';
// Deliver the responses separately, as on a slow connection. No real network.
(()=>{
  const row={code:'900123',name:'示例持仓',shares:100,cost:1};
  let now=Date.parse('2026-12-23T10:30:00+08:00'), requests=0;
  Date.now=()=>now;
  const pending=new Map();
  const quote=nav=>({nav,navDate:'2026-12-23',prevNav:1,navPct:(nav-1)*100});
  const packet=value=>JSON.stringify({at:now,value});
  window.Native={
    read:()=>JSON.stringify({rows:[row]}),
    save:()=>true,
    cached:key=>key==='quote'+row.code?packet(quote(1)):null,
    request:(id,kind)=>{
      if(kind==='indices')requests++;
      pending.set(kind,id);
    }
  };
  const find=s=>document.querySelector(s);
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,130));
  function respond(kind,value) {
    check(pending.has(kind),'missing request '+kind);
    window.receive(pending.get(kind),value?packet(value):null);
    pending.delete(kind);
  }
  const refreshButton=()=>find('.appbar .refresh');
  async function cycle(source,price) {
    await wait();
    const svg=refreshButton().querySelector('svg');
    const spin=svg.getAnimations()[0];
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    check(refreshButton().disabled,source+' refresh button still available');
    check(reduced||spin,source+' did not animate');
    respond('quote',quote(price));
    await wait();
    check(find('.balance').textContent===(price*100).toFixed(2),'new valuation not rendered');
    check(refreshButton().querySelector('svg')===svg,source+' replaced spinning icon on quote');
    respond('batch',{});
    await wait();
    check(svg.isConnected&&(reduced||svg.getAnimations()[0]===spin),source+' restarted animation on batch');
    respond('indices',[{code:'000001',price:1234,pct:1}]);
    await wait();
    check(!refreshButton().disabled,source+' did not finish');
  }
  async function run() {
    await cycle('startup',1.1);
    refreshButton().click();
    await cycle('manual',1.2);
    now+=61000;
    window.active(true);
    await cycle('automatic',1.3);
    check(requests===3,'wrong number of refreshes');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    run().then(()=>{document.title='Passed';}).catch(err=>{document.title='Failed '+err.message;});
  });
})();
