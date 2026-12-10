import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPicker, makeSnapshot, codesOf } from './harness.mjs';

function parsedWith(api, date, text, isAuction) {
  const p = api.parseXls(text, `全部Ａ股_${date}_1.xls`);
  assert.ok(p && !p.noDate, 'parseXls 应返回带日期的解析结果');
  p.isAuction = isAuction;
  return p;
}

test('parseXls: 解析通达信制表符文本并映射关键列', () => {
  const { api, PD } = loadPicker();
  const text = makeSnapshot('20261209', PD, { isAuction: true });
  const p = api.parseXls(text, '全部Ａ股_20261209_1.xls');
  assert.equal(p.date, '20261209');
  assert.equal(p.intraday, false);
  assert.equal(Object.keys(p.rows).length, codesOf(PD).length);
  const first = p.rows[codesOf(PD)[0]];
  assert.equal(first.name, PD.stocks[codesOf(PD)[0]].n);
  assert.equal(first.amt, 100);
  assert.equal(first.jz, 0.5);
  assert.equal(first.vr, 1);
});

test('parseXls: 文件名缺少 8 位日期时返回 noDate', () => {
  const { api, PD } = loadPicker();
  const p = api.parseXls(makeSnapshot('20261209', PD), 'snapshot.xls');
  assert.equal(p.noDate, true);
});

test('isAuction: 按总金额/竞价额中位数区分竞价与收盘快照', () => {
  const { api, PD } = loadPicker();
  const auction = parsedWith(api, '20261209', makeSnapshot('20261209', PD, { isAuction: true }), true);
  const close = parsedWith(api, '20261209', makeSnapshot('20261209', PD, { isAuction: false }), true);
  assert.equal(api.isAuction(auction.rows), true);
  assert.equal(api.isAuction(close.rows), false);
});

test('getPrevChgMap: 无拖入历史时回退到内置底库上一交易日', () => {
  const { api } = loadPicker();
  const prev = api.getPrevChgMap('20261209', []);
  assert.ok(prev.map, '应返回昨涨幅映射');
  assert.match(prev.src, /内置底库/);
  assert.ok(Object.keys(prev.map).length > 50);
});

test('反包腿: 日闸开启且满足三条件时选出候选，资金为 80%', () => {
  const { api, PD, elements } = loadPicker();
  const prior = parsedWith(api, '20261208', makeSnapshot('20261208', PD, {
    isAuction: false,
    candidate: '600000',
    candidateChg: 8,
    candidateJvol: 100,
  }), false);
  const today = parsedWith(api, '20261209', makeSnapshot('20261209', PD, {
    isAuction: true,
    candidate: '600000',
    candidateJz: -3,
    candidateVr: 4,
    candidateJvol: 400,
    candidateClose: 10,
    otherJz: 0.5,
  }), true);
  api.run([prior, today]);
  assert.match(elements.fbBadge.textContent, /1 只 · 开火/);
  assert.match(elements.fbBody.innerHTML, /600000/);
  assert.match(elements.fbBody.innerHTML, /\+8\.0%/);
  assert.match(elements.alloc.innerHTML, /16,000/);
  assert.match(elements.alloc.innerHTML, /4,000/);
});

test('反包腿: 爆量字段为 0 时用今昨竞价量补算', () => {
  const { api, PD, elements } = loadPicker();
  const prior = parsedWith(api, '20261208', makeSnapshot('20261208', PD, {
    isAuction: false, candidate: '600000', candidateChg: 9, candidateJvol: 100,
  }), false);
  const today = parsedWith(api, '20261209', makeSnapshot('20261209', PD, {
    isAuction: true, candidate: '600000', candidateJz: -4, candidateVr: 0, candidateJvol: 350, otherJz: 0.5,
  }), true);
  api.run([prior, today]);
  assert.match(elements.fbBody.innerHTML, /600000/);
  assert.match(elements.fbBody.innerHTML, /3\.5×/);
});

test('反包腿: 全市场竞价均涨低于 +0.3% 时休市', () => {
  const { api, PD, elements } = loadPicker();
  const today = parsedWith(api, '20261209', makeSnapshot('20261209', PD, {
    isAuction: true, candidate: '600000', candidateJz: -3, otherJz: 0,
  }), true);
  api.run([today]);
  assert.equal(elements.fbBadge.textContent, '休市');
  assert.match(elements.fbBody.innerHTML, /日闸未通过/);
});

test('R2 腿: 大盘门未过时休眠', () => {
  const { api, PD, elements } = loadPicker();
  const close = parsedWith(api, '20261209', makeSnapshot('20261209', PD, { isAuction: false }), false);
  api.run([close]);
  assert.equal(elements.r2Badge.textContent, '休眠');
  assert.match(elements.r2Body.innerHTML, /大盘门未过|深跌密集日/);
});

test('R2 腿: 大盘门与密集日门通过时选出深跌反转候选', () => {
  const { api, PD, elements } = loadPicker();
  const date = '20261102';
  const idx = PD.days.indexOf(date);
  const arr = PD.stocks['600105'].c;
  let sum = 0, n = 0;
  for (let j = Math.max(0, idx - 4); j <= idx; j++) {
    if (arr[j] != null) { sum += arr[j]; n++; }
  }
  const ma5 = sum / n;
  const close = parsedWith(api, date, makeSnapshot(date, PD, {
    isAuction: false, candidate: '600105', candidateClose: ma5, candidateChg: 4, otherChg: 0,
  }), false);
  api.run([close]);
  assert.match(elements.r2Badge.textContent, /1 只 · 触发/);
  assert.match(elements.r2Body.innerHTML, /600105/);
  assert.match(elements.r2Gate.innerHTML, /深跌密集日/);
});

test('R2 腿: 盘中快照不触发', () => {
  const { api, PD, elements } = loadPicker();
  api.run([intraday(parsedWith(api, '20261209', makeSnapshot('20261209', PD), true))]);
  assert.match(elements.r2Body.innerHTML, /盘中快照/);
});

function intraday(p) { p.intraday = true; return p; }
