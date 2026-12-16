/**
 * 匠愛家園新春禮盒訂購：Google Apps Script 後台
 *
 * 用法（詳見 部署說明.md）：
 *   1. 在負責人的 Google 試算表中打開「擴充功能 → Apps Script」，把本檔內容整份貼上。
 *   2. 執行一次 setup()，建立「訂單」「彙總」兩張工作表。
 *   3. 「部署 → 新增部署作業 → 網頁應用程式」，執行身分選「我」，存取權選「所有人」。
 *
 * 安全原則：
 *   - 不信任前端送來的任何金額，一律用下方 PRICES 重新計算。
 *   - 不提供任何讀取訂單、匯出名單的功能；doGet 只回報是否還在收單。
 */

// ===== 設定（改這裡）=====

// 截單時間：2027 年 1 月 3 日（星期日）晚上 11:59（香港時間 = UTC+8）。
// 前台 config.js 的 DEADLINE 要設成同一個時間。
var DEADLINE = '2027-01-03T23:59:59+08:00';

// 所屬教會：前台是下拉選單＋「其他」（選其他時可自填教會名稱），所以後台只檢查有填、不限名單。
// 收貨地點：必須是以下其中一個。前台 config.js 的 LOCATIONS 要一致。
var LOCATIONS = ['新界', '九龍', '香港島'];
var MEMO_MAX = 200;

// 價格表（港幣）。前台 config.js 也有一份，只用來顯示；以這裡為準。
var PRICES = { roll: 160, scallop: 240, snow: 80, chili: 70, sugar: 93 };

var SCALLOP_FLAVORS = ['原味', '小辣', '大辣', '堅果'];
// ⚠️ 待確認：干貝醬名稱（宣傳單包裝寫「XO 干貝醬」）。改名時前台 config.js 也要一起改。
var SCALLOP_NAME = '干貝醬禮盒';
var MAX_QTY = 99;          // 每一個選項最多 99
var MAX_COMBOS = 20;       // 干貝醬最多送 20 組搭配
var SHEET_ORDERS = '訂單';
var SHEET_SUMMARY = '彙總';
var STATUS_DEFAULT = '新訂單';
var STATUS_CANCEL = '取消';   // 狀態改成「取消」的訂單不計入彙總

// ===== 欄位定義（不要隨意改順序；改了要重新執行 setup）=====

// 一般品項：每個選項一欄
var SIMPLE_ITEMS = [
  { id: 'roll|原味、黑糖、原味魚酥', k: 'roll', title: '蛋捲①原味、黑糖、原味魚酥（盒）', label: '小口酥蛋捲禮盒（原味、黑糖、原味魚酥）' },
  { id: 'roll|原味、黑糖、辣味魚酥', k: 'roll', title: '蛋捲②原味、黑糖、辣味魚酥（盒）', label: '小口酥蛋捲禮盒（原味、黑糖、辣味魚酥）' },
  { id: 'snow|綜合口味',             k: 'snow', title: '雪Q餅（盒）', label: '雪Q餅禮盒' },
  { id: 'chili|小辣',                k: 'chili', title: '鵝油辣椒醬 小辣（罐）', label: '鵝油辣椒醬（小辣）' },
  { id: 'chili|大辣',                k: 'chili', title: '鵝油辣椒醬 大辣（罐）', label: '鵝油辣椒醬（大辣）' },
  { id: 'sugar|桂圓紅棗',            k: 'sugar', title: '黑糖磚 桂圓紅棗（包）', label: '黑糖磚（桂圓紅棗）' },
  { id: 'sugar|黑糖薑母',            k: 'sugar', title: '黑糖磚 黑糖薑母（包）', label: '黑糖磚（黑糖薑母）' }
];

// 干貝醬：口味一＋口味二不分先後，共 10 種組合，各一欄
function scallopPairs_() {
  var out = [];
  for (var i = 0; i < SCALLOP_FLAVORS.length; i++) {
    for (var j = i; j < SCALLOP_FLAVORS.length; j++) {
      out.push({ a: SCALLOP_FLAVORS[i], b: SCALLOP_FLAVORS[j] });
    }
  }
  return out;
}

function headers_() {
  var h = ['訂單編號', '送出時間（香港）', '收貨人', '手機', '所屬教會', '收貨地點'];
  // 蛋捲兩欄
  h.push(SIMPLE_ITEMS[0].title, SIMPLE_ITEMS[1].title);
  scallopPairs_().forEach(function (p) { h.push('干貝醬 ' + p.a + '＋' + p.b + '（盒）'); });
  for (var i = 2; i < SIMPLE_ITEMS.length; i++) h.push(SIMPLE_ITEMS[i].title);
  h.push('總金額', '狀態', '明細', '備註', '請求ID');
  return h;
}

// ===== 入口 =====

function doGet() {
  // 只回報是否還在收單，不回傳任何訂單資料。
  return json_({ ok: true, open: !isClosed_(new Date()), deadline: DEADLINE });
}

function doPost(e) {
  var data;
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: '資料格式錯誤，請重新整理頁面再試。' });
  }
  try {
    return json_(handleOrder_(data, new Date()));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: '系統忙碌，請稍後再按一次「確認送出」。', retry: true });
  }
}

// ===== 主要邏輯（拆出來方便測試）=====

function handleOrder_(data, now) {
  if (isClosed_(now)) return { ok: false, closed: true, error: '本次訂購已截止，謝謝支持！' };

  var v = validate_(data);
  if (!v.ok) return v;
  var order = v.order;

  // 機器人陷阱欄位：真人看不到，有填就當作成功但不寫入。
  if (data.website) return { ok: true, orderId: 'CNY-0000', total: order.total, lines: order.lines };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: '目前送出的人較多，請稍後再按一次「確認送出」。', retry: true };
  try {
    var sheet = ordersSheet_();
    var cache = CacheService.getScriptCache();
    var rid = String(data.requestId || '').slice(0, 64);

    // 同一張訂單重送（例如網路斷線後再按一次）：回傳原本的編號，不重複寫入。
    if (rid) {
      var prev = cache.get('rid:' + rid) || findByRequestId_(sheet, rid);
      if (prev) return { ok: true, orderId: prev, total: order.total, lines: order.lines, duplicate: true };
    }

    var orderId = nextOrderId_(sheet);
    var row = buildRow_(orderId, now, order, rid);
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
    SpreadsheetApp.flush();
    if (rid) cache.put('rid:' + rid, orderId, 21600);
    return { ok: true, orderId: orderId, total: order.total, lines: order.lines };
  } finally {
    lock.releaseLock();
  }
}

function isClosed_(now) {
  return now.getTime() >= new Date(DEADLINE).getTime();
}

function validate_(d) {
  var errors = [];
  if (!d || typeof d !== 'object') return { ok: false, error: '資料格式錯誤。' };

  var name = clean_(d.name, 40);
  var church = clean_(d.church, 60);
  var loc = clean_(d.loc, 20);
  var memo = clean_(d.memo, MEMO_MAX);
  var phone = String(d.phone == null ? '' : d.phone).replace(/[\s-]/g, '');
  if (!name) errors.push('請填寫收貨人。');
  if (!/^[4-9]\d{7}$/.test(phone)) errors.push('手機號碼需為 8 位數字，第一位是 4–9。');
  if (!church) errors.push('請選擇所屬教會。');
  if (LOCATIONS.indexOf(loc) < 0) errors.push('請選擇收貨地點。');

  // 一般品項
  var items = (d.items && typeof d.items === 'object') ? d.items : {};
  var qty = {};
  Object.keys(items).forEach(function (key) {
    var known = SIMPLE_ITEMS.some(function (it) { return it.id === key; });
    if (!known) { errors.push('有不認得的品項。'); return; }
    var q = toQty_(items[key]);
    if (q === null) errors.push('數量需為 0–' + MAX_QTY + ' 的整數。');
    else qty[key] = q;
  });

  // 干貝醬
  var combos = Array.isArray(d.scallop) ? d.scallop : [];
  if (combos.length > MAX_COMBOS) errors.push('干貝醬搭配組數過多。');
  var pairQty = {};
  combos.slice(0, MAX_COMBOS).forEach(function (c) {
    if (!c || SCALLOP_FLAVORS.indexOf(c.a) < 0 || SCALLOP_FLAVORS.indexOf(c.b) < 0) { errors.push('干貝醬口味不正確。'); return; }
    var q = toQty_(c.q);
    if (q === null) { errors.push('數量需為 0–' + MAX_QTY + ' 的整數。'); return; }
    var key = pairKey_(c.a, c.b);
    pairQty[key] = (pairQty[key] || 0) + q;
  });
  Object.keys(pairQty).forEach(function (k) {
    if (pairQty[k] > MAX_QTY) errors.push('同一種干貝醬搭配最多 ' + MAX_QTY + ' 盒。');
  });

  // 用伺服器價格重新計算
  var lines = [];
  var total = 0;
  SIMPLE_ITEMS.forEach(function (it) {
    var q = qty[it.id] || 0;
    if (q > 0) {
      lines.push({ key: it.id, label: it.label, q: q, amount: q * PRICES[it.k] });
      total += q * PRICES[it.k];
    }
  });
  scallopPairs_().forEach(function (p) {
    var q = pairQty[pairKey_(p.a, p.b)] || 0;
    if (q > 0) {
      lines.push({ key: 'scallop|' + p.a + '＋' + p.b, label: SCALLOP_NAME + '（' + p.a + '＋' + p.b + '）', q: q, amount: q * PRICES.scallop });
      total += q * PRICES.scallop;
    }
  });
  if (!lines.length && !errors.length) errors.push('請至少選擇一項產品。');

  if (errors.length) return { ok: false, error: unique_(errors).join('\n') };
  return { ok: true, order: { name: name, phone: phone, church: church, loc: loc, memo: memo, qty: qty, pairQty: pairQty, lines: lines, total: total } };
}

function buildRow_(orderId, now, o, rid) {
  var row = [
    orderId,
    now,
    text_(o.name),
    text_('+852 ' + o.phone.slice(0, 4) + ' ' + o.phone.slice(4)),
    text_(o.church),
    text_(o.loc),
    o.qty[SIMPLE_ITEMS[0].id] || 0,
    o.qty[SIMPLE_ITEMS[1].id] || 0
  ];
  scallopPairs_().forEach(function (p) { row.push(o.pairQty[pairKey_(p.a, p.b)] || 0); });
  for (var i = 2; i < SIMPLE_ITEMS.length; i++) row.push(o.qty[SIMPLE_ITEMS[i].id] || 0);
  var detail = o.lines.map(function (l) { return l.label + ' × ' + l.q; }).join('；');
  row.push(o.total, STATUS_DEFAULT, text_(detail), text_(o.memo || ''), rid);
  return row;
}

function nextOrderId_(sheet) {
  var last = sheet.getLastRow();
  var max = 0;
  if (last >= 2) {
    sheet.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      var m = /^CNY-(\d+)$/.exec(String(r[0]));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
  }
  return 'CNY-' + ('000' + (max + 1)).slice(-Math.max(4, String(max + 1).length));
}

function findByRequestId_(sheet, rid) {
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var col = headers_().length; // 最後一欄是請求ID
  var ids = sheet.getRange(2, col, last - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === rid) return String(sheet.getRange(i + 2, 1).getValue());
  }
  return null;
}

// ===== 小工具 =====

function toQty_(v) {
  if (v === '' || v == null) return 0;
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > MAX_QTY) return null;
  return n;
}
function pairKey_(a, b) {
  return SCALLOP_FLAVORS.indexOf(a) <= SCALLOP_FLAVORS.indexOf(b) ? a + '＋' + b : b + '＋' + a;
}
function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
// 防止「公式注入」：以 = + - @ 開頭的文字，前面加單引號，試算表會當成純文字。
function text_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function unique_(arr) {
  return arr.filter(function (x, i) { return arr.indexOf(x) === i; });
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function ordersSheet_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_ORDERS);
  if (!sheet) throw new Error('找不到「' + SHEET_ORDERS + '」工作表，請先執行 setup()。');
  return sheet;
}
function colLetter_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// ===== 一次性設定：建立工作表與彙總公式 =====

function setup() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Hong_Kong');
  var h = headers_();

  var orders = ss.getSheetByName(SHEET_ORDERS) || ss.insertSheet(SHEET_ORDERS);
  orders.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#B3121F').setFontColor('#ffffff').setWrap(true);
  orders.setFrozenRows(1);
  orders.setFrozenColumns(1);
  orders.getRange('B2:B').setNumberFormat('yyyy/mm/dd hh:mm:ss');
  orders.getRange(colLetter_(h.indexOf('總金額') + 1) + '2:' + colLetter_(h.indexOf('總金額') + 1)).setNumberFormat('"$"#,##0');
  orders.hideColumns(h.length); // 請求ID 欄位只給系統用

  var sum = ss.getSheetByName(SHEET_SUMMARY) || ss.insertSheet(SHEET_SUMMARY);
  sum.clear();
  var statusCol = colLetter_(h.indexOf('狀態') + 1);
  var totalCol = colLetter_(h.indexOf('總金額') + 1);
  var notCancel = '訂單!' + statusCol + ':' + statusCol + ',"<>' + STATUS_CANCEL + '"';
  var sumOf = function (col) { return '=SUMIFS(訂單!' + col + ':' + col + ',' + notCancel + ')'; };

  var rows = [];
  rows.push(['彙總（自動計算；狀態為「' + STATUS_CANCEL + '」的訂單不計入）', '', '', '']);
  rows.push(['', '', '', '']);
  rows.push(['總訂單數', '=COUNTIFS(訂單!A:A,"CNY-*",' + notCancel + ')', '', '']);
  rows.push(['總金額', sumOf(totalCol), '', '']);
  rows.push(['', '', '', '']);
  rows.push(['品項／選項', '數量', '單價', '金額']);
  var firstItemRow = rows.length + 1;
  var itemRowByHeader = {};
  // 品項欄位從第 7 欄（G）開始（F 是收貨地點），到「總金額」前一欄
  for (var c = 7; c < h.indexOf('總金額') + 1; c++) {
    var title = h[c - 1];
    var key = title.indexOf('干貝醬') === 0 ? 'scallop' : title.indexOf('蛋捲') === 0 ? 'roll' :
      title.indexOf('雪Q餅') === 0 ? 'snow' : title.indexOf('辣椒') >= 0 ? 'chili' : 'sugar';
    var r = rows.length + 1;
    rows.push([title, sumOf(colLetter_(c)), PRICES[key], '=B' + r + '*C' + r]);
    itemRowByHeader[title] = r;
  }
  var lastItemRow = rows.length;
  rows.push(['合計', '=SUM(B' + firstItemRow + ':B' + lastItemRow + ')', '', '=SUM(D' + firstItemRow + ':D' + lastItemRow + ')']);
  rows.push(['', '', '', '']);

  // 蛋捲
  var r1 = itemRowByHeader[SIMPLE_ITEMS[0].title], r2 = itemRowByHeader[SIMPLE_ITEMS[1].title];
  rows.push(['小口酥蛋捲', '', '', '']);
  var rollTotalRow = rows.length + 1;
  rows.push(['總盒數', '=B' + r1 + '+B' + r2, '', '']);
  rows.push(['原味罐數（＝總盒數）', '=B' + rollTotalRow, '', '']);
  rows.push(['黑糖罐數（＝總盒數）', '=B' + rollTotalRow, '', '']);
  rows.push(['原味魚酥罐數', '=B' + r1, '', '']);
  rows.push(['辣味魚酥罐數', '=B' + r2, '', '']);
  rows.push(['', '', '', '']);

  // 干貝醬各口味罐數：同口味組合每盒算 2 罐，不同口味各算 1 罐
  rows.push(['干貝醬各口味罐數（口味一＋口味二都計入）', '', '', '']);
  SCALLOP_FLAVORS.forEach(function (f) {
    var parts = [];
    scallopPairs_().forEach(function (p) {
      var rr = itemRowByHeader['干貝醬 ' + p.a + '＋' + p.b + '（盒）'];
      if (p.a === f && p.b === f) parts.push('2*B' + rr);
      else if (p.a === f || p.b === f) parts.push('B' + rr);
    });
    rows.push([f + '（罐）', '=' + parts.join('+'), '', '']);
  });
  rows.push(['', '', '', '']);

  rows.push(['依收貨地點統計', '', '', '']);
  var locRow = rows.length + 1;
  rows.push(['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', '', '']);
  rows.push(['依教會統計', '', '', '']);
  var churchRow = rows.length + 1;
  rows.push(['', '', '', '']);

  sum.getRange(1, 1, rows.length, 4).setValues(rows);
  // QUERY 會自己展開成多列：教會、訂單數、金額
  sum.getRange(churchRow, 1).setFormula(
    '=IFERROR(QUERY(訂單!A2:' + statusCol + ',"select E, count(A), sum(' + totalCol + ') where A starts with \'CNY-\' and ' +
    statusCol + ' <> \'' + STATUS_CANCEL + '\' group by E order by E label E \'所屬教會\', count(A) \'訂單數\', sum(' + totalCol + ') \'金額\'",0),"（尚無訂單）")');

  sum.getRange(locRow, 1).setFormula(
    '=IFERROR(QUERY(訂單!A2:' + statusCol + ',"select F, count(A), sum(' + totalCol + ') where A starts with \'CNY-\' and ' +
    statusCol + ' <> \'' + STATUS_CANCEL + '\' group by F order by F label F \'收貨地點\', count(A) \'訂單數\', sum(' + totalCol + ') \'金額\'",0),"（尚無訂單）")');
  sum.getRange(locRow, 3, 5, 1).setNumberFormat('"$"#,##0');
  sum.getRange('A1').setFontWeight('bold').setFontSize(13);
  sum.getRange('A6:D6').setFontWeight('bold').setBackground('#FDEED0');
  sum.getRange('D:D').setNumberFormat('"$"#,##0');
  sum.getRange('B4').setNumberFormat('"$"#,##0');
  sum.getRange('C:C').setNumberFormat('"$"#,##0');
  sum.setColumnWidth(1, 320);
  sum.getRange(churchRow, 3, 200, 1).setNumberFormat('"$"#,##0');
  sum.getRange(churchRow, 2, 200, 1).setNumberFormat('0');

  var def = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 2) ss.deleteSheet(def);
}
