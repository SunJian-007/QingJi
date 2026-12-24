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
  function touch(type,dy=0,dx=0,count=1) {
    const target=find('#screen');
    const touches=Array.from({length:count},(_,i)=>new Touch({
      identifier:i,target,clientX:120+dx+i*20,clientY:150+dy
    }));
    const end=type==='touchend'||type==='touchcancel';
    const event=new TouchEvent(type,{bubbles:true,cancelable:true,
      touches:end?[]:touches,changedTouches:touches});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function drag(dy,dx=0) {
    touch('touchstart');
    const claimed=touch('touchmove',dy,dx);
    touch('touchend',dy,dx);
    return claimed;
  }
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
    check(!drag(-60)&&!drag(90,180),'intercepted normal scroll or horizontal drag');
    drag(25);
    touch('touchstart');touch('touchmove',140);touch('touchcancel',140);
    touch('touchstart');touch('touchmove',140);touch('touchmove',12);touch('touchend',12);
    touch('touchstart');touch('touchmove',140,0,2);touch('touchend',140);
    touch('touchstart');touch('touchmove',140);window.active(false);window.active(true);touch('touchend',140);
    check(!find('.homeFeed.pulling'),'pull indicator stuck after resuming');
    document.body.style.minHeight='200vh';
    scrollTo(0,150);
    check(scrollY>0&&!drag(140),'claimed gesture away from top');
    scrollTo(0,0);
    find('[data-act="info"]').click();
    check(!drag(140),'claimed gesture inside modal');
    window.goBack();
    check(requests===3,'unintended refresh');
    touch('touchstart');
    check(touch('touchmove',40),'downward pull not claimed');
    check(find('.pullHint').textContent.includes('下拉刷新'),'missing pull feedback');
    touch('touchmove',140);
    check(find('.pullHint').textContent.includes('松开刷新')&&requests===3,'release threshold');
    touch('touchend',140);
    check(requests===4,'release did not start refresh');
    check(!drag(140),'claimed gesture while already refreshing');
    refreshButton().click();
    check(requests===4,'duplicate refresh');
    await cycle('pull',1.4);
    find('[data-act="profitCalendar"]').click();
    check(!drag(140)&&requests===4,'pull should be limited to home');
    window.goBack();
    check(drag(140)&&requests===5,'pull after returning home');
    respond('quote',null);respond('batch',null);respond('indices',null);
    await wait();
    check(!refreshButton().disabled&&find('#toast').textContent.includes('未更新'),'error recovery');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    run().then(()=>{document.title='Passed';}).catch(err=>{document.title='Failed '+err.message;});
  });
})();
