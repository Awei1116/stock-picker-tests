import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, '选股器.html'), 'utf8');
const fixturePath = process.env.PICKER_FIXTURE
  ? path.resolve(process.env.PICKER_FIXTURE)
  : path.join(root, 'tests/fixtures/base-data.js');
const fixture = fs.readFileSync(fixturePath, 'utf8');

function makeEl(id) {
  return {
    id,
    style: {},
    innerHTML: '',
    textContent: '',
    className: '',
    classList: { add() {}, remove() {} },
    addEventListener() {},
    click() {},
    files: [],
  };
}

// 模拟浏览器 FileReader：同步返回 ArrayBuffer，用宏任务触发 onload 以贴近真实异步流程
function makeFileReader() {
  return class FakeFileReader {
    readAsArrayBuffer(file) {
      const buf = file.__buffer;
      setTimeout(() => {
        this.result = buf;
        if (this.onload) this.onload({ target: { result: buf } });
      }, 0);
    }
  };
}

export function loadPicker() {
  const elements = {};
  const document = {
    getElementById(id) {
      if (!elements[id]) elements[id] = makeEl(id);
      return elements[id];
    },
  };
  const window = { addEventListener() {} };
  const ctx = { window, document, console, FileReader: makeFileReader(), TextDecoder, setTimeout };
  vm.createContext(ctx);
  vm.runInContext(fixture, ctx);

  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('未找到选股器内联脚本');
  let code = m[1];
  const end = code.lastIndexOf('})();');
  if (end < 0) throw new Error('未找到 IIFE 结束位置');
  code = code.slice(0, end)
    + 'window.__test={parseXls:parseXls,isAuction:isAuction,getPrevChgMap:getPrevChgMap,run:run,handleFiles:handleFiles,dayIndex:dayIndex,auctionMean:auctionMean};'
    + code.slice(end);
  vm.runInContext(code, ctx);

  return { api: window.__test, PD: window.PICKER_DATA, elements };
}

export function makeFile(name, text) {
  return { name, __buffer: Buffer.from(text, 'utf8') };
}

export function waitForRender(ms = 30) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function codesOf(PD) {
  return Object.keys(PD.stocks);
}

// 生成通达信制表符文本（19 列），字段位置与 parseXls 保持一致
export function makeSnapshot(date, PD, opts = {}) {
  const isAuction = opts.isAuction !== false;
  const lines = ['代码\t名称\t涨幅\t收盘\t总金额\tc5\tc6\tc7\tc8\t今竞量\tc10\tc11\t竞价额\t竞涨幅\tc14\tc15\tc16\t量比\tc18'];
  const idx = PD.days.indexOf(date);
  for (const code of codesOf(PD)) {
    const c = PD.stocks[code].c;
    const baseClose = idx >= 0 && c[idx] != null ? c[idx] : 10;
    const isCand = code === opts.candidate;
    const chg = isCand ? (opts.candidateChg ?? 0) : (opts.otherChg ?? 0);
    const close = isCand && opts.candidateClose != null ? opts.candidateClose : baseClose;
    const amt = 100;
    const tot = amt * 10000 * (isAuction ? 1 : 4);
    const jvol = isCand ? (opts.candidateJvol ?? 1) : 1;
    const jz = isAuction ? (isCand ? (opts.candidateJz ?? 0.5) : (opts.otherJz ?? 0.5)) : chg;
    const vr = isCand ? (opts.candidateVr ?? 1) : 1;
    const cols = [code, PD.stocks[code].n, chg, close, tot, 0, 0, 0, 0, jvol, 0, 0, amt, jz, 0, 0, 0, vr, 0];
    lines.push(cols.join('\t'));
  }
  return lines.join('\n');
}

export function parse(date, text, isAuctionGuess) {
  const p = loadPicker().api.parseXls(text, `全部Ａ股_${date}_1.xls`);
  if (!p || p.noDate) throw new Error('parseXls 解析失败');
  p.isAuction = isAuctionGuess;
  return p;
}
