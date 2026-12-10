// 确定性测试数据：不依赖外网，也不包含真实持仓/个人信息。
// 结构与选股器内置底库一致：days / market / stocks / meta。
(function () {
  var days = [];
  var d = new Date(Date.UTC(2026, 6, 15));
  var end = Date.UTC(2026, 11, 9);
  while (d.getTime() <= end) {
    var day = d.getUTCDay();
    if (day !== 0 && day !== 6) {
      days.push(String(d.getUTCFullYear()) + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0'));
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  var market = days.map(function (date) {
    if (date === '20261102') return { d: date, mkt: -1.2, mktidx: 1.28, ma20: 1.34, cum5: -3.3, deep20: 4, deepcnt: 10, ok: 1, gd: -0.3 };
    if (date === '20261209') return { d: date, mkt: -1.1, mktidx: 1.26, ma20: 1.25, cum5: -0.7, deep20: 12, deepcnt: 18, ok: 1, gd: -0.3 };
    return { d: date, mkt: 0.5, mktidx: 1.30, ma20: 1.32, cum5: -1, deep20: 8, deepcnt: 20, ok: 1, gd: 0 };
  });

  var codes = ['600000', '600105', '603115', '603823', '002384'];
  for (var i = 0; i < 115; i++) codes.push('000' + String(i + 1).padStart(3, '0'));
  var idxR2 = days.indexOf('20261102');
  var stocks = {};
  codes.forEach(function (code, k) {
    var c = [];
    for (var j = 0; j < days.length; j++) {
      if (code === '600105') c.push(j >= idxR2 - 4 ? 60 : 100);
      else c.push(100);
    }
    stocks[code] = {
      n: '测试股' + String(k + 1).padStart(3, '0'),
      c: c,
      v: c.map(function () { return 1000; }),
      g: c.map(function () { return 0; })
    };
  });

  window.PICKER_DATA = { days: days, market: market, stocks: stocks, meta: { N: codes.length, last: days[days.length - 1], generated: '2026-12-11' } };
})();
