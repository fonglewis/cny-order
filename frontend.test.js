// 前台端對端測試：用真的 Code.gs 邏輯（Node 模擬）當後台，用 Playwright 操作頁面。
// 執行：node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { chromium, devices } = require('playwright');

const DOCS = path.join(__dirname, '../docs');
const ENDPOINT = 'https://script.google.com/macros/s/TEST/exec';
const SHOTS = process.env.SHOTS_DIR || '';

function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
  const srv = http.createServer((req, res) => {
    const p = path.join(DOCS, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!p.startsWith(DOCS) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

// 最小化的 Apps Script 後台模擬（只需要 doPost 寫入的那部分）
function fakeBackend() {
  const rows = [];
  const sheet = {
    getLastRow: () => rows.length + 1,
    getRange: (r, c, nr, nc) => ({
      setValues: (v) => { rows[r - 2] = v[0]; },
      getValues: () => rows.slice(r - 2, r - 2 + nr).map((row) => [row[c - 1]]),
      getValue: () => rows[r - 2][c - 1]
    })
  };
  const cache = new Map();
  const ctx = {
    console,
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => sheet }), flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, put: (k, v) => cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  vm.runInContext('DEADLINE = "2099-01-01T00:00:00+08:00"', ctx);
  return { ctx, rows, bodies: [] };
}

async function openPage(browser, server, ctxOpts, { deadline, backend, failFirst } = {}) {
  const context = await browser.newContext(ctxOpts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text()); });
  await page.route('**/fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**/config.js', async (route) => {
    let body = fs.readFileSync(path.join(DOCS, 'config.js'), 'utf8');
    body = body.replace("ENDPOINT: ''", `ENDPOINT: '${ENDPOINT}'`);
    if (deadline) body = body.replace(/DEADLINE: '[^']+'/, `DEADLINE: '${deadline}'`);
    route.fulfill({ status: 200, contentType: 'text/javascript', body });
  });
  let calls = 0;
  await page.route(ENDPOINT, async (route) => {
    const req = route.request();
    calls++;
    assert.equal(req.method(), 'POST');
    assert.match(req.headers()['content-type'], /^text\/plain/);
    backend.bodies.push(JSON.parse(req.postData()));
    const out = backend.ctx.doPost({ postData: { contents: req.postData() } });
    if (failFirst && calls === 1) return route.abort('connectionreset'); // 後台已寫入，但回應沒送到
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: out.text });
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return { page, context, errors };
}

let browser, server;
test.before(async () => { browser = await chromium.launch(); server = await serve(); });
test.after(async () => { await browser.close(); server.close(); });

async function fillOrder(page) {
  const roll = page.locator('#p-roll .row').first();
  await roll.getByRole('button', { name: /增加/ }).click();
  await roll.getByRole('button', { name: /增加/ }).click();
  await page.locator('#p-chili .row').first().locator('input').fill('3');
  const sc = page.locator('#p-scallop');
  await sc.locator('select[data-f=a]').first().selectOption('大辣');
  await sc.locator('select[data-f=b]').first().selectOption('大辣');
  await sc.locator('input[data-cq="0"]').fill('2');
  await sc.getByRole('button', { name: '＋ 加一組口味搭配' }).click();
  await sc.locator('select[data-f=b]').nth(1).selectOption('堅果');
}
const EXPECTED = 2 * 160 + 3 * 70 + 2 * 240 + 1 * 240; // 1,250

for (const [label, opts] of [['電腦', { viewport: { width: 1280, height: 900 } }], ['手機', devices['iPhone 13']]]) {
  test(`${label}：完整下單流程`, async () => {
    const backend = fakeBackend();
    const { page, context, errors } = await openPage(browser, server, opts, { backend });

    await assert.doesNotReject(page.getByText('2027 年 1 月 3 日（星期日）晚上 11:59（香港時間）').waitFor());
    assert.equal(await page.locator('#previewTag').isVisible(), true);
    assert.equal(await page.locator('#payment').textContent(), '收貨後再另行公佈。');
    assert.equal(await page.locator('#waBox').isVisible(), true);
    assert.match(await page.locator('#ship').textContent(), /2027 年 1 月 23 日/);

    await fillOrder(page);
    assert.equal(await page.locator('#total').textContent(), '$1,250');
    assert.equal(await page.locator('#cnt').textContent(), '已選 4 項、共 8 件');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-頁面.png`), fullPage: true });

    // 沒填資料：被擋下
    await page.locator('#submit').click();
    assert.equal(await page.locator('#err-name').textContent(), '請填寫收貨人。');
    assert.equal(await page.locator('#confirm').isHidden(), true);

    // 手機錯誤：7 位數、開頭 1、含英文
    await page.locator('#name').fill('測試 甲');
    await page.locator('#church').selectOption('基督教復興教會');
    await page.locator('#loc').selectOption('新界');
    await page.locator('#memo').fill('測試備註');
    for (const bad of ['9123456', '11234567']) {
      await page.locator('#phone').fill(bad);
      await page.locator('#submit').click();
      assert.match(await page.locator('#err-phone').textContent(), /8 位數字/);
    }
    await page.locator('#phone').fill('9a12b3456');
    assert.equal(await page.locator('#phone').inputValue(), '9123 456'); // 英文自動濾掉
    await page.locator('#submit').click();
    assert.match(await page.locator('#err-phone').textContent(), /8 位數字/);
    await page.locator('#phone').fill('91234567');
    assert.equal(await page.locator('#phone').inputValue(), '9123 4567');

    await page.locator('#submit').click();
    await page.locator('#confirm').waitFor();
    const body = await page.locator('#confirmBody').textContent();
    assert.match(body, /\$1,250/);
    assert.match(body, /干貝醬禮盒（大辣＋大辣）/);
    assert.match(body, /\+852 9123 4567/);
    assert.match(body, /所屬教會：基督教復興教會/);
    assert.match(body, /收貨地點：新界/);
    assert.match(body, /備註：測試備註/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-確認.png`) });
    assert.equal(backend.rows.length, 0); // 還沒按確認，不會送出

    await page.getByRole('button', { name: '確認送出' }).click();
    await page.locator('#done').waitFor();
    assert.equal(await page.locator('#doneId').textContent(), 'CNY-0001');
    assert.match(await page.locator('#doneLines').textContent(), /\$1,250/);
    assert.equal(await page.locator('#bar').isHidden(), true);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-完成.png`) });

    assert.equal(backend.rows.length, 1);
    assert.equal(backend.bodies[0].total, undefined); // 前端不送金額
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('網路斷線後重按確認送出：只產生一筆訂單', async () => {
  const backend = fakeBackend();
  const { page, context } = await openPage(browser, server, { viewport: { width: 1280, height: 900 } }, { backend, failFirst: true });
  await fillOrder(page);
  await page.locator('#name').fill('測試 乙');
  await page.locator('#phone').fill('61234567');
  await page.locator('#church').selectOption('其他');
  await page.locator('#loc').selectOption('九龍');
  await page.locator('#submit').click();
  await page.getByRole('button', { name: '確認送出' }).click();
  await page.getByText(/網路連線失敗/).waitFor();
  await page.getByRole('button', { name: '確認送出' }).click();
  await page.locator('#done').waitFor();
  assert.equal(await page.locator('#doneId').textContent(), 'CNY-0001');
  assert.equal(backend.rows.length, 1);
  assert.equal(backend.bodies[0].requestId, backend.bodies[1].requestId);
  assert.equal(backend.bodies[0].church, '其他'); // 選其他但沒填名稱
  assert.equal(backend.bodies[0].loc, '九龍');
  await context.close();
});

test('截單後：按鈕停用並顯示截止訊息', async () => {
  const backend = fakeBackend();
  const { page, context } = await openPage(browser, server, devices['Pixel 7'], { backend, deadline: '2020-01-01T00:00:00+08:00' });
  assert.equal(await page.locator('#closedMsg').textContent(), '本次訂購已截止，謝謝支持！');
  assert.equal(await page.locator('#closedMsg').isVisible(), true);
  assert.equal(await page.locator('#submit').isDisabled(), true);
  assert.equal(await page.locator('#p-roll button').first().isDisabled(), true);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '截單後.png') });
  await context.close();
});

test('後台回報已截止（前台時間未到）：顯示截止訊息', async () => {
  const backend = fakeBackend();
  vm.runInContext('DEADLINE = "2020-01-01T00:00:00+08:00"', backend.ctx);
  const { page, context } = await openPage(browser, server, { viewport: { width: 1280, height: 900 } }, { backend });
  await page.locator('#p-snow .row input').fill('1');
  await page.locator('#name').fill('測試');
  await page.locator('#phone').fill('51234567');
  await page.locator('#church').selectOption('迦密山堂');
  await page.locator('#loc').selectOption('香港島');
  await page.locator('#submit').click();
  await page.getByRole('button', { name: '確認送出' }).click();
  await page.locator('#closedMsg').waitFor();
  assert.equal(await page.locator('#submit').isDisabled(), true);
  assert.equal(backend.rows.length, 0);
  await context.close();
});
