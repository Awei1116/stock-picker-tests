import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPicker, makeSnapshot, makeFile, waitForRender } from './harness.mjs';

// 端到端：模拟用户把文件拖进页面，走 handleFiles → FileReader → 自动判型 → run → DOM 渲染
test('端到端：同时拖入昨日收盘 + 今日竞价，反包腿自动选出候选', async () => {
  const { api, PD, elements } = loadPicker();
  const prior = makeFile('全部Ａ股_20261208_晚.xls', makeSnapshot('20261208', PD, {
    isAuction: false, candidate: '600000', candidateChg: 8, candidateJvol: 100,
  }));
  const today = makeFile('全部Ａ股_20261209_早.xls', makeSnapshot('20261209', PD, {
    isAuction: true, candidate: '600000', candidateJz: -3, candidateVr: 4, candidateJvol: 400, otherJz: 0.5,
  }));
  api.handleFiles([prior, today]);
  await waitForRender();
  assert.equal(elements.result.style.display, 'block');
  assert.match(elements.fbBadge.textContent, /1 只 · 开火/);
  assert.match(elements.fbBody.innerHTML, /600000/);
  assert.match(elements.fbGate.innerHTML, /今日9:25 竞价|9:25 竞价/);
  assert.match(elements.fbGate.innerHTML, /拖入的 20261208 收盘快照/);
});

test('端到端：混入无效文件时给出忽略提示，有效文件仍出结果', async () => {
  const { api, PD, elements } = loadPicker();
  const bad = makeFile('snapshot.xls', makeSnapshot('20261209', PD));
  const good = makeFile('全部Ａ股_20261209_1.xls', makeSnapshot('20261209', PD, {
    isAuction: true, otherJz: 0,
  }));
  api.handleFiles([bad, good]);
  await waitForRender();
  assert.match(elements.err.textContent, /已忽略 1 个无效文件/);
  assert.equal(elements.fbBadge.textContent, '休市');
});

test('端到端：拖入当日收盘快照，R2 腿自动触发', async () => {
  const { api, PD, elements } = loadPicker();
  const date = '20261102';
  const idx = PD.days.indexOf(date);
  const arr = PD.stocks['600105'].c;
  let s = 0, n = 0;
  for (let j = Math.max(0, idx - 4); j <= idx; j++) {
    if (arr[j] != null) { s += arr[j]; n++; }
  }
  const file = makeFile('全部Ａ股_20261102_晚.xls', makeSnapshot(date, PD, {
    isAuction: false, candidate: '600105', candidateClose: s / n, candidateChg: 4, otherChg: 0,
  }));
  api.handleFiles([file]);
  await waitForRender();
  assert.match(elements.r2Badge.textContent, /1 只 · 触发/);
  assert.match(elements.r2Body.innerHTML, /600105/);
});

test('端到端：盘中快照不会误触发 R2', async () => {
  const { api, PD, elements } = loadPicker();
  const file = makeFile('全部Ａ股_20261209_盘中.xls', makeSnapshot('20261209', PD, { isAuction: true }));
  api.handleFiles([file]);
  await waitForRender();
  assert.match(elements.r2Body.innerHTML, /盘中快照/);
});

test('端到端：文件解码后列数不足的脏行被跳过，不影响有效行', async () => {
  const { api, PD, elements } = loadPicker();
  const text = makeSnapshot('20261209', PD, { isAuction: true, otherJz: 0 })
    + '\n600999\t脏数据行\t只有三列';
  api.handleFiles([makeFile('全部Ａ股_20261209_1.xls', text)]);
  await waitForRender();
  assert.equal(elements.fbBadge.textContent, '休市');
  assert.doesNotMatch(elements.fbBody.innerHTML, /600999/);
});
