// 在 Node 中模擬 Google Apps Script 環境，測試 Code.gs 的驗證、計價、編號、彙總公式。
// 執行：node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');

function colIndex(letters) { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }

function makeEnv(deadline) {
  const sheets = {};
  function makeSheet(name) {
    const data = []; // data[r][c], 0-based
    const sh = {
      name, data, formulas: {},
      getLastRow: () => data.length,
      getRange(a, b, c, d) {
        let r, col, nr = 1, nc = 1;
        if (typeof a === 'string') { // 'B2:B' 之類，只用於格式設定
          const noop = function () { return this; };
          return { setNumberFormat: noop, setFontWeight: noop, setBackground: noop, setFontSize: noop };
        }
        r = a; col = b; nr = c || 1; nc = d || 1;
        return {
          setValues(vals) { vals.forEach((row, i) => { data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((v, j) => { data[r - 1 + i][col - 1 + j] = v; }); }); return this; },
          getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(((data[r - 1 + i] || [])[col - 1 + j]) ?? ''); out.push(row); } return out; },
          getValue() { return ((data[r - 1] || [])[col - 1]) ?? ''; },
          setFormula(f) { sh.formulas[r + ',' + col] = f; return this; },
          setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; },
          setWrap() { return this; }, setNumberFormat() { return this; }, setFontSize() { return this; }
        };
      },
      setFrozenRows() {}, setFrozenColumns() {}, hideColumns() {}, setColumnWidth() {},
      clear() { data.length = 0; }
    };
    return sh;
  }
  const ss = {
    setSpreadsheetTimeZone() {},
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n)),
    getSheets: () => Object.values(sheets),
    deleteSheet() {}
  };
  const cache = new Map();
  let locked = false;
  const ctx = {
    console,
    SpreadsheetApp: { getActive: () => ss, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock() { if (locked) return false; locked = true; return true; }, releaseLock() { locked = false; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, put: (k, v) => cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) }
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  if (deadline) vm.runInContext(`DEADLINE = ${JSON.stringify(deadline)}`, ctx);
  ctx.setup();
  return { ctx, sheets, cache };
}

const BEFORE = new Date('2026-12-10T10:00:00+08:00');
const base = () => ({ name: '測試 甲', phone: '91234567', church: '測試教會', loc: '新界', items: {}, scallop: [] });
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);

test('合法訂單：金額由伺服器重新計算，忽略前端金額', () => {
  const env = makeEnv();
  const d = base();
  d.items = { 'roll|原味、黑糖、原味魚酥': 2, 'roll|原味、黑糖、辣味魚酥': 1, 'snow|綜合口味': 1, 'chili|小辣': 3, 'sugar|黑糖薑母': 2 };
  d.scallop = [{ a: '原味', b: '堅果', q: 1 }];
  d.total = 1; d.price = 1; // 竄改的金額
  const r = env.ctx.handleOrder_(d, BEFORE);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.orderId, 'CNY-0001');
  const expected = 3 * 160 + 80 + 3 * 70 + 2 * 93 + 240;
  assert.equal(r.total, expected);
  const row = env.sheets['訂單'].data[1];
  const h = env.ctx.headers_();
  assert.equal(row[h.indexOf('總金額')], expected);
  assert.equal(row[h.indexOf('狀態')], '新訂單');
  assert.equal(row[h.indexOf('手機')], "'+852 9123 4567");
});

test('干貝醬：同口味、不同口味、順序相反的組合會合併到同一欄', () => {
  const env = makeEnv();
  const d = base();
  d.scallop = [{ a: '大辣', b: '大辣', q: 2 }, { a: '小辣', b: '原味', q: 1 }, { a: '原味', b: '小辣', q: 3 }];
  const r = env.ctx.handleOrder_(d, BEFORE);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.total, 6 * 240);
  const h = env.ctx.headers_();
  const row = env.sheets['訂單'].data[1];
  assert.equal(row[h.indexOf('干貝醬 大辣＋大辣（盒）')], 2);
  assert.equal(row[h.indexOf('干貝醬 原味＋小辣（盒）')], 4);
  assert.equal(h.filter((x) => x.startsWith('干貝醬')).length, 10);
});

for (const [phone, why] of [['9123456', '7 位數'], ['11234567', '開頭是 1'], ['9123456a', '含英文'], ['', '空白'], ['912345678', '9 位數']]) {
  test(`手機號碼錯誤會被擋下：${why}`, () => {
    const env = makeEnv();
    const d = base(); d.phone = phone; d.items = { 'snow|綜合口味': 1 };
    const r = env.ctx.handleOrder_(d, BEFORE);
    assert.equal(r.ok, false);
    assert.match(r.error, /手機/);
    assert.equal(env.sheets['訂單'].data.length, 1);
  });
}

for (const [q, why] of [[100, '超過 99'], [-1, '負數'], [1.5, '小數'], ['abc', '文字']]) {
  test(`數量不合法會被擋下：${why}`, () => {
    const env = makeEnv();
    const d = base(); d.items = { 'snow|綜合口味': q };
    assert.equal(env.ctx.handleOrder_(d, BEFORE).ok, false);
  });
}

test('干貝醬同一組合合併後超過 99 會被擋下', () => {
  const env = makeEnv();
  const d = base(); d.scallop = [{ a: '原味', b: '小辣', q: 60 }, { a: '小辣', b: '原味', q: 60 }];
  assert.equal(env.ctx.handleOrder_(d, BEFORE).ok, false);
});

test('必填欄位、空訂單、未知品項、錯誤口味會被擋下', () => {
  const env = makeEnv();
  const cases = [
    Object.assign(base(), { name: '  ', items: { 'snow|綜合口味': 1 } }),
    Object.assign(base(), { church: '', items: { 'snow|綜合口味': 1 } }),
    base(),
    Object.assign(base(), { items: { 'gold|bar': 1 } }),
    Object.assign(base(), { scallop: [{ a: '原味', b: '芥末', q: 1 }] })
  ];
  for (const c of cases) assert.equal(env.ctx.handleOrder_(c, BEFORE).ok, false, JSON.stringify(c));
});

test('截單後後台拒收；doGet 只回報是否收單', () => {
  const env = makeEnv('2020-01-01T00:00:00+08:00');
  const d = base(); d.items = { 'snow|綜合口味': 1 };
  const r = post(env, d);
  assert.equal(r.ok, false);
  assert.equal(r.closed, true);
  const g = JSON.parse(env.ctx.doGet().text);
  assert.deepEqual(Object.keys(g).sort(), ['deadline', 'ok', 'open']);
  assert.equal(g.open, false);
});

test('截單時間邊界：2027/1/3 23:59:59 整拒收，23:59:58 接受', () => {
  const env = makeEnv();
  const d = base(); d.items = { 'snow|綜合口味': 1 };
  assert.equal(env.ctx.handleOrder_(d, new Date('2027-01-03T23:59:58+08:00')).ok, true);
  assert.equal(env.ctx.handleOrder_(d, new Date('2027-01-03T23:59:59+08:00')).closed, true);
});

test('訂單編號遞增；相同請求ID重送不會重複寫入', () => {
  const env = makeEnv();
  const d = base(); d.items = { 'snow|綜合口味': 1 }; d.requestId = 'abc';
  const a = env.ctx.handleOrder_(d, BEFORE);
  const b = env.ctx.handleOrder_(d, BEFORE);
  assert.equal(a.orderId, 'CNY-0001');
  assert.equal(b.orderId, 'CNY-0001');
  assert.equal(b.duplicate, true);
  env.cache.clear(); // 快取過期後，仍能從試算表找到
  assert.equal(env.ctx.handleOrder_(d, BEFORE).orderId, 'CNY-0001');
  d.requestId = 'def';
  assert.equal(env.ctx.handleOrder_(d, BEFORE).orderId, 'CNY-0002');
  assert.equal(env.sheets['訂單'].data.length, 3);
});

test('防公式注入：以 = 開頭的姓名會加上單引號', () => {
  const env = makeEnv();
  const d = base(); d.name = '=IMPORTXML("http://x")'; d.church = '+教會'; d.items = { 'snow|綜合口味': 1 };
  env.ctx.handleOrder_(d, BEFORE);
  const row = env.sheets['訂單'].data[1];
  assert.equal(row[2], "'" + d.name);
  assert.equal(row[4], "'+教會");
});

test('機器人陷阱欄位有填就不寫入', () => {
  const env = makeEnv();
  const d = base(); d.items = { 'snow|綜合口味': 1 }; d.website = 'http://spam';
  assert.equal(env.ctx.handleOrder_(d, BEFORE).ok, true);
  assert.equal(env.sheets['訂單'].data.length, 1);
});

test('壞掉的 JSON 會回傳錯誤訊息而不是當掉', () => {
  const env = makeEnv();
  const r = JSON.parse(env.ctx.doPost({ postData: { contents: '{not json' } }).text);
  assert.equal(r.ok, false);
});

// ---- 彙總公式：用簡易求值器對照手算結果 ----
function evalSummary(env) {
  const h = env.ctx.headers_();
  const orders = env.sheets['訂單'].data.slice(1);
  const sum = env.sheets['彙總'].data;
  const statusIdx = h.indexOf('狀態');
  const cache = {};
  function cell(ref) { // 'B12'
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    const key = ref;
    if (key in cache) return cache[key];
    const v = sum[+m[2] - 1][colIndex(m[1]) - 1];
    return (cache[key] = evalF(v));
  }
  function evalF(v) {
    if (typeof v !== 'string' || !v.startsWith('=')) return v === '' ? 0 : v;
    let f = v.slice(1);
    let m = /^SUMIFS\(訂單!([A-Z]+):\1,訂單![A-Z]+:[A-Z]+,"<>取消"\)$/.exec(f);
    if (m) return orders.filter((r) => r[statusIdx] !== '取消').reduce((s, r) => s + (Number(r[colIndex(m[1]) - 1]) || 0), 0);
    m = /^COUNTIFS\(訂單!A:A,"CNY-\*",訂單![A-Z]+:[A-Z]+,"<>取消"\)$/.exec(f);
    if (m) return orders.filter((r) => /^CNY-/.test(r[0]) && r[statusIdx] !== '取消').length;
    m = /^SUM\(([A-Z])(\d+):\1(\d+)\)$/.exec(f);
    if (m) { let s = 0; for (let i = +m[2]; i <= +m[3]; i++) s += Number(cell(m[1] + i)) || 0; return s; }
    if (/^[\dA-Z+*]+$/.test(f)) return Function('return ' + f.replace(/[A-Z]+\d+/g, (r) => Number(cell(r)) || 0))();
    throw new Error('不支援的公式：' + v);
  }
  const out = {};
  sum.forEach((row, i) => { if (row && typeof row[0] === 'string' && row[0] && row[1] !== '') out[row[0]] = { qty: cell('B' + (i + 1)), amount: row[3] ? cell('D' + (i + 1)) : undefined }; });
  return out;
}

test('彙總：品項數量金額、蛋捲罐數、干貝醬各口味罐數，取消的訂單不計入', () => {
  const env = makeEnv();
  const o1 = base(); o1.items = { 'roll|原味、黑糖、原味魚酥': 2, 'roll|原味、黑糖、辣味魚酥': 1 }; o1.scallop = [{ a: '大辣', b: '大辣', q: 2 }, { a: '原味', b: '堅果', q: 1 }];
  const o2 = base(); o2.items = { 'chili|大辣': 1 }; o2.scallop = [{ a: '堅果', b: '大辣', q: 1 }];
  const o3 = base(); o3.items = { 'roll|原味、黑糖、原味魚酥': 50 }; o3.scallop = [{ a: '原味', b: '原味', q: 9 }];
  for (const o of [o1, o2, o3]) assert.equal(env.ctx.handleOrder_(o, BEFORE).ok, true);
  const h = env.ctx.headers_();
  env.sheets['訂單'].data[3][h.indexOf('狀態')] = '取消'; // 第三筆取消

  const s = evalSummary(env);
  assert.equal(s['總訂單數'].qty, 2);
  assert.equal(s['總金額'].qty, (3 * 160 + 3 * 240) + (70 + 240));
  assert.equal(s['合計'].amount, s['總金額'].qty);
  assert.equal(s['總盒數'].qty, 3);
  assert.equal(s['原味罐數（＝總盒數）'].qty, 3);
  assert.equal(s['黑糖罐數（＝總盒數）'].qty, 3);
  assert.equal(s['原味魚酥罐數'].qty, 2);
  assert.equal(s['辣味魚酥罐數'].qty, 1);
  assert.equal(s['原味（罐）'].qty, 1);
  assert.equal(s['大辣（罐）'].qty, 4 + 1);
  assert.equal(s['堅果（罐）'].qty, 1 + 1);
  assert.equal(s['小辣（罐）'].qty, 0);
  assert.equal(s['干貝醬 大辣＋大辣（盒）'].amount, 2 * 240);
  // 依教會統計使用 QUERY 公式
  const fs = Object.values(env.sheets['彙總'].formulas);
  assert.ok(fs.some((q) => /^=IFERROR\(QUERY\(訂單!A2:[A-Z]+,"select E, count\(A\), sum\([A-Z]+\) where A starts with 'CNY-' and [A-Z]+ <> '取消' group by E/.test(q)));
  // 依收貨地點統計（F 欄）
  assert.ok(fs.some((q) => /group by F order by F label F '收貨地點'/.test(q)));
});

test('收貨地點必選且只能是新界／九龍／香港島；備註會寫入', () => {
  const env = makeEnv();
  const bad1 = base(); bad1.loc = ''; bad1.items = { 'snow|綜合口味': 1 };
  const bad2 = base(); bad2.loc = '澳門'; bad2.items = { 'snow|綜合口味': 1 };
  for (const b of [bad1, bad2]) { const r = env.ctx.handleOrder_(b, BEFORE); assert.equal(r.ok, false); assert.match(r.error, /收貨地點/); }
  const ok = base(); ok.loc = '香港島'; ok.church = '其他'; ok.memo = '請於週六下午送到'; ok.items = { 'snow|綜合口味': 1 };
  assert.equal(env.ctx.handleOrder_(ok, BEFORE).ok, true);
  const h = env.ctx.headers_();
  const row = env.sheets['訂單'].data[1];
  assert.equal(row[h.indexOf('收貨地點')], '香港島');
  assert.equal(row[h.indexOf('所屬教會')], '其他');
  assert.equal(row[h.indexOf('備註')], '請於週六下午送到');
  assert.equal(h[h.length - 1], '請求ID');
});
