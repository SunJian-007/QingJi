'use strict';

// The caller supplies Beijing civil dates. UTC arithmetic keeps them independent
// of the phone's time zone and daylight saving changes.
const TradingDays = (() => {
  // Inclusive month/day intervals from SSE notices, also closed on weekends.
  // Source https://www.sse.com.cn/disclosure/announcement/general/c/c_<id>.shtml
  const holidays = {
    // 20221227_5714458
    2023: [[101,102],[121,127],[405,405],[429,503],[622,624],[929,1006]],
    // 20231226_5733939
    2024: [[101,101],[209,217],[404,406],[501,505],[610,610],[915,917],[1001,1007]],
    // 20241223_10767108
    2025: [[101,101],[128,204],[404,406],[501,505],[531,602],[1001,1008]],
    // 20251222_10802507
    2026: [[101,103],[215,223],[404,406],[501,505],[619,621],[925,927],[1001,1007]],
    // 20261223_10841920
    2027: [[101,103],[205,213],[403,405],[501,505],[609,609],[915,915],[1001,1007]]
  };

  function valid(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000')) return false;
    const parsed = new Date(date);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date;
  }

  function status(day) {
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) return false;
    const closed = holidays[day.getUTCFullYear()];
    if (!closed) return null;
    const md = (day.getUTCMonth()+1)*100 + day.getUTCDate();
    return !closed.some(([first,last]) => md >= first && md <= last);
  }

  function open(date) {
    return valid(date) ? status(new Date(date)) : null;
  }

  function plan(date, late = false) {
    const unknown = {tradeDate:null, confirmDate:null, certain:false};
    if (!valid(date)) return unknown;
    const day = new Date(date);
    let certain = !!holidays[day.getUTCFullYear()];
    function next(increment) {
      if (increment) day.setUTCDate(day.getUTCDate()+1);
      while (status(day) === false) day.setUTCDate(day.getUTCDate()+1);
      // Never treat an unverified weekday as a confirmed trading session.
      if (status(day) === null) certain = false;
      return day.toISOString().slice(0,10);
    }
    const tradeDate = next(late);
    const confirmDate = next(true);
    if (day.getUTCFullYear() > 9999) return unknown;
    return {tradeDate, confirmDate, certain};
  }

  return {valid, open, plan};
})();
if (typeof module !== 'undefined') module.exports = TradingDays;
