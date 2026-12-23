'use strict';

// All market dates are in Shanghai time, even if the phone uses a different zone.
const Fund = (() => {
  const number = v => typeof v === 'number' && Number.isFinite(v);
  const positive = v => number(v) && v > 0;
  const day = ms => new Date(ms + 8 * 3600000).toISOString().slice(0,16).replace('T',' ');
  const today = () => day(Date.now()).slice(0,10);
  const gap = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
  const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
  const quoteToday = (time, date) => typeof time === 'string' && time.slice(0,10) === date &&
      /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(time) && time.slice(11,16) >= '09:15';
  const reasonable = pct => number(pct) && pct > -100 && pct <= 100;

  // Only the covered part of a fund is marked to market. Never extrapolate the
  // top ten to 100%. Missing stocks and the residual portfolio contribute zero.
  function basket(q, ex, date) {
    if (!ex || !Array.isArray(ex.stocks) || !(gap(ex.date,date) >= 0 && gap(ex.date,date) <= 180) ||
        /债券|货币|海外|QDII|FOF|理财|稳健养老|美元|港股|全球|美股/i.test((q.type||'') + q.name)) return null;
    let pct = 0, weight = 0, count = 0, time = '';
    const used = new Set();
    ex.stocks.slice(0,10).forEach(s => {
      if (!s.code || used.has(s.code) || !quoteToday(s.quoteTime,date) ||
          !reasonable(s.pct) || !positive(s.weight) || s.weight > 100) return;
      used.add(s.code);
      count++;
      weight += s.weight;
      pct += s.weight * s.pct / 100;
      if (s.quoteTime > time) time = s.quoteTime;
    });
    if (weight < 10 || weight > 100.1 || count < 3) return null;
    return {pct, time, weight, count, source:'重仓股加权 · 覆盖 ' + weight.toFixed(1) + '%'};
  }

  function evaluate(row, q, ex, date = today(), choice) {
    q = q || {};
    const result = {row, q, ex};
    if (!positive(q.nav) || !validDate(q.navDate) || q.navDate > date) return result;
    const stocks = basket(q, ex, date);
    const proxy = quoteToday(q.estimateTime,date) && positive(q.estimate) && reasonable(q.estimatePct) ?
      {time:q.estimateTime,pct:q.estimatePct,source:q.estimateSource || '跟踪指数', nav:q.estimate} : null;
    const gapDays = gap(q.navDate,date);
    const estimate = choice ? choice.chosen : gapDays > 0 && gapDays <= 8 ?
        (row.method === 'stocks' ? stocks || proxy : proxy || stocks) : null;
    const nav = estimate ? (estimate.nav || q.nav * (1+estimate.pct/100)) : q.nav;
    const pct = estimate ? estimate.pct : (reasonable(q.navPct) ? q.navPct :
        (positive(q.prevNav) ? (nav/q.prevNav-1)*100 : null));
    const time = estimate ? estimate.time : q.navDate;
    Object.assign(result, {nav,pct,time,estimate,stocks,proxy,choice});
    if (!positive(row.shares)) return result;
    result.amount = nav * row.shares;
    if (number(row.cost)) {
      result.gain = (nav - row.cost) * row.shares;
      if (positive(row.cost)) result.rate = (nav/row.cost-1)*100;
    }
    // Prefer the exact NAV difference. On ex-dividend days use the fund's
    // published return because the difference alone would omit the dividend.
    if (time.slice(0,10) === date) {
      if (estimate) result.daily = (nav - q.nav) * row.shares;
      else if (positive(q.prevNav)) {
        const delta = nav - q.prevNav;
        result.daily = row.shares * (number(pct) && Math.abs(delta/q.prevNav*100 - pct) > .011 ?
            q.prevNav * pct/100 : delta);
      } else if (number(pct)) result.daily = result.amount * pct/(100+pct);
    }
    return result;
  }

  function total(values) {
    const held = values.filter(v => positive(v.row.shares));
    const sum = key => held.reduce((a,v) => a + (number(v[key]) ? v[key] : 0),0);
    const count = key => held.filter(v => number(v[key])).length;
    const n = held.length, priced = count('amount'), known = count('gain'), dailyCount = count('daily');
    const amount = n === priced ? sum('amount') : null;
    const gain = n && n === known ? sum('gain') : null;
    const cost = number(gain) ? amount - gain : null;
    return {n,priced,known,dailyCount,amount,gain,rate:positive(cost) ? gain/cost*100 : null,
      daily:dailyCount ? sum('daily') : null, estimates:held.filter(v => v.estimate).length};
  }

  // Convert an account's confirmed balance, never the intraday projection.
  function position(mode, quantity, basis, nav) {
    const parse = s => /^-?(?:\d+(?:\.\d{0,8})?|\.\d{1,8})$/.test(s.trim()) ? Number(s) : NaN;
    const qty = parse(quantity);
    const second = basis.trim() ? parse(basis) : null;
    if (!positive(qty) || qty > 1e12) throw Error(mode === 'amount' ? '请输入有效的持有金额' : '请输入有效的持有份额');
    if (second !== null && (!number(second) || Math.abs(second) > 1e12)) throw Error('请检查第二项数值');
    if (mode === 'amount') {
      if (!positive(nav)) throw Error('暂未取得单位净值，请改用份额录入');
      return {shares:qty/nav, cost:second === null ? null : (qty-second)*nav/qty};
    }
    return {shares:qty, cost:second};
  }
  return {number, positive, today, day, evaluate, total, position, basket};
})();
if (typeof module !== 'undefined') module.exports = Fund;
