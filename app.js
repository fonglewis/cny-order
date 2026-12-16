/* 匠愛家園禮盒訂購：前台邏輯（不使用任何追蹤或分析程式） */
(function () {
  'use strict';
  var C = window.SITE_CONFIG;
  var P = C.PRODUCTS;
  var PK = {};
  P.forEach(function (p) { PK[p.k] = p; });
  var MAX_QTY = 99, MAX_COMBOS = 20;
  var $ = function (id) { return document.getElementById(id); };

  var qty = {};
  var combos = [{ a: '原味', b: '原味', q: 0 }];
  var requestId = null;   // 同一張訂單重送時沿用，避免重複下單
  var sending = false;
  var lastFocus = null;

  // ---------- 小工具 ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    return '$' + String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function toInt(v) {
    var n = parseInt(String(v).replace(/\D/g, ''), 10);
    return isNaN(n) ? 0 : Math.max(0, Math.min(MAX_QTY, n));
  }
  function todo(label) { return '<span class="todo">⚠️ 待補：' + esc(label) + '</span>'; }
  function newRequestId() {
    if (window.crypto && crypto.getRandomValues) {
      var a = new Uint8Array(16); crypto.getRandomValues(a);
      return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }
  var deadlineMs = new Date(C.DEADLINE).getTime();
  function isClosed() { return Date.now() >= deadlineMs; }
  function deadlineText() {
    // 換算成香港時間（UTC+8）顯示，不依賴瀏覽器時區
    var d = new Date(deadlineMs + 8 * 3600 * 1000);
    var wk = '日一二三四五六'.charAt(d.getUTCDay());
    var h = d.getUTCHours(), m = ('0' + d.getUTCMinutes()).slice(-2);
    var part = h === 12 && m === '00' ? '中午 12:00' : h < 12 ? '上午 ' + h + ':' + m : h < 18 ? '下午 ' + (h - 12) + ':' + m : '晚上 ' + (h - 12) + ':' + m;
    return '訂購截止：' + d.getUTCFullYear() + ' 年 ' + (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日（星期' + wk + '）' + part + '（香港時間）';
  }
  function fmtPhone(p) { return '+852 ' + p.slice(0, 4) + ' ' + p.slice(4); }

  // ---------- 頁首與說明 ----------
  $('due').textContent = deadlineText();
  if (!C.LAUNCH_READY) $('previewTag').hidden = false;
  if (C.LOGOS && C.LOGOS.length) {
    $('logos').innerHTML = C.LOGOS.map(function (l) { return '<img src="' + esc(l.src) + '" alt="' + esc(l.alt) + '">'; }).join('');
    $('logos').hidden = false;
  }
  $('payment').innerHTML = C.PAYMENT_TEXT ? esc(C.PAYMENT_TEXT) : todo('付款方式');
  // WhatsApp QR Code 與連結
  function waLink(text) {
    return C.WHATSAPP_URL ? '<a class="walink" href="' + esc(C.WHATSAPP_URL) + '" target="_blank" rel="noopener">' + esc(text) + '</a>' : esc(text);
  }
  if (C.WHATSAPP_URL) {
    $('waBox').href = C.WHATSAPP_URL;
    if (C.WHATSAPP_QR) $('waQr').src = C.WHATSAPP_QR; else $('waQr').remove();
    $('waBox').hidden = false;
  }
  // 出貨與取貨日期
  if (C.SHIP_DATE_TEXT || C.PICKUP_DATE_TEXT) {
    $('ship').innerHTML =
      (C.SHIP_DATE_TEXT ? '<div><b>預計貨運日期：</b>' + esc(C.SHIP_DATE_TEXT) + '</div>' : '') +
      (C.PICKUP_DATE_TEXT ? '<div><b>取貨日期：</b>' + esc(C.PICKUP_DATE_TEXT) + '</div>' : '') +
      (C.SHIP_NOTE ? '<p>' + esc(C.SHIP_NOTE) + '</p>' : '');
  } else { $('ship').hidden = true; }
  // 所屬教會：清單＋「其他」（選其他時教會名稱選填）
  var OTHER = '其他';
  $('church').innerHTML += (C.CHURCHES || []).map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') +
    '<option value="' + OTHER + '">其他（請自行輸入）</option>';
  $('church').addEventListener('change', function () {
    var other = this.value === OTHER;
    $('churchOther').hidden = !other;
    if (other) $('churchOther').focus(); else $('churchOther').value = '';
  });
  function churchValue() {
    var v = $('church').value;
    return v === OTHER ? ($('churchOther').value.trim() || OTHER) : v;
  }
  // 收貨地點
  $('loc').innerHTML += (C.LOCATIONS || []).map(function (l) { return '<option>' + esc(l) + '</option>'; }).join('');

  // ---------- 產品卡片 ----------
  function stepper(attr, idx, value, label) {
    return '<div class="step">' +
      '<button type="button" data-' + attr + 's="' + esc(idx) + '" data-d="-1" aria-label="' + esc(label) + ' 減少"' + (value <= 0 ? ' disabled' : '') + '>−</button>' +
      '<input data-' + attr + 'q="' + esc(idx) + '" inputmode="numeric" pattern="[0-9]*" value="' + value + '" aria-label="' + esc(label) + ' 數量">' +
      '<button type="button" data-' + attr + 's="' + esc(idx) + '" data-d="1" aria-label="' + esc(label) + ' 增加"' + (value >= MAX_QTY ? ' disabled' : '') + '>＋</button></div>';
  }
  function renderProducts() {
    $('products').innerHTML = P.map(function (p) {
      var body;
      if (p.flav) {
        var opt = function (sel) { return p.flav.map(function (f) { return '<option' + (f === sel ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join(''); };
        body = '<div class="combo-head"><span>口味一</span><span>口味二</span></div>' +
          combos.map(function (c, i) {
            return '<div class="combo">' +
              '<select data-ci="' + i + '" data-f="a" aria-label="第 ' + (i + 1) + ' 組 口味一">' + opt(c.a) + '</select>' +
              '<select data-ci="' + i + '" data-f="b" aria-label="第 ' + (i + 1) + ' 組 口味二">' + opt(c.b) + '</select>' +
              stepper('c', i, c.q, p.name + ' 第 ' + (i + 1) + ' 組') +
              (combos.length > 1 ? '<button type="button" class="del" data-cr="' + i + '">刪除</button>' : '<span></span>') +
              '</div>';
          }).join('') +
          '<button type="button" class="add" id="addCombo"' + (combos.length >= MAX_COMBOS ? ' disabled' : '') + '>＋ 加一組口味搭配</button>';
      } else {
        body = p.opts.map(function (o) {
          var key = p.k + '|' + o;
          return '<div class="row"><span>' + esc(o) + '</span>' + stepper('', key, qty[key] || 0, p.name + ' ' + o) + '</div>';
        }).join('');
      }
      var head = '<div class="ph"><h3>' + esc(p.name) + '</h3><span class="price">' + money(p.price) + ' / ' + esc(p.unit) + '</span></div>';
      var note = (p.note || p.waNote) ? '<p class="note">' + esc(p.note || '') +
        (p.waNote ? (p.note ? '<br>' : '') + esc(p.waNote).replace('WhatsApp', waLink('WhatsApp')) : '') + '</p>' : '';
      var inner = p.img
        ? '<div class="pwrap"><img class="pimg" src="' + esc(p.img) + '" alt="' + esc(p.alt || p.name) + '" loading="lazy"><div>' + note + body + '</div></div>'
        : note + body;
      return '<div class="card" id="p-' + p.k + '">' + head + inner + '</div>';
    }).join('');
  }

  function lines() {
    var L = [];
    P.forEach(function (p) {
      if (p.flav) {
        combos.forEach(function (c) { if (c.q > 0) L.push({ k: p.k, label: p.name + '（' + c.a + '＋' + c.b + '）', q: c.q, amount: c.q * p.price }); });
      } else {
        p.opts.forEach(function (o) {
          var q = qty[p.k + '|' + o] || 0;
          if (q > 0) L.push({ k: p.k, label: p.name + (p.opts.length > 1 ? '（' + o + '）' : ''), q: q, amount: q * p.price });
        });
      }
    });
    return L;
  }
  function unitOf(k) { return PK[k] ? PK[k].unit : ''; }
  function updateBar() {
    var L = lines();
    var u = L.reduce(function (s, l) { return s + l.q; }, 0);
    $('total').textContent = money(L.reduce(function (s, l) { return s + l.amount; }, 0));
    $('cnt').textContent = u ? '已選 ' + L.length + ' 項、共 ' + u + ' 件' : '尚未選擇產品';
  }
  function refreshStepper(input, v) {
    var step = input.parentNode;
    var b = step.querySelectorAll('button');
    b[0].disabled = v <= 0; b[1].disabled = v >= MAX_QTY;
  }

  $('products').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button') : null;
    if (!b || b.disabled) return;
    var d = +b.getAttribute('data-d');
    if (b.hasAttribute('data-s')) {
      var k = b.getAttribute('data-s');
      qty[k] = toInt((qty[k] || 0) + d);
      var inp = b.parentNode.querySelector('input'); inp.value = qty[k]; refreshStepper(inp, qty[k]);
    } else if (b.hasAttribute('data-cs')) {
      var c = combos[+b.getAttribute('data-cs')];
      c.q = toInt(c.q + d);
      var inp2 = b.parentNode.querySelector('input'); inp2.value = c.q; refreshStepper(inp2, c.q);
    } else if (b.hasAttribute('data-cr')) {
      combos.splice(+b.getAttribute('data-cr'), 1); renderProducts();
    } else if (b.id === 'addCombo') {
      combos.push({ a: '原味', b: '原味', q: 1 }); renderProducts();
      var sels = $('p-scallop').querySelectorAll('select');
      if (sels.length) sels[sels.length - 2].focus();
    }
    clearMsg(); updateBar();
  });
  $('products').addEventListener('input', function (e) {
    var t = e.target, v;
    if (t.hasAttribute('data-q')) { v = toInt(t.value); qty[t.getAttribute('data-q')] = v; }
    else if (t.hasAttribute('data-cq')) { v = toInt(t.value); combos[+t.getAttribute('data-cq')].q = v; }
    else if (t.hasAttribute('data-ci')) { combos[+t.getAttribute('data-ci')][t.getAttribute('data-f')] = t.value; }
    if (v !== undefined) {
      if (t.value !== '' && String(v) !== t.value) t.value = v;
      refreshStepper(t, v);
    }
    clearMsg(); updateBar();
  });
  $('products').addEventListener('change', function (e) {
    var t = e.target;
    if ((t.hasAttribute('data-q') || t.hasAttribute('data-cq')) && t.value === '') t.value = '0';
  });
  $('products').addEventListener('focusin', function (e) {
    var t = e.target;
    if (t.tagName === 'INPUT' && t.select) setTimeout(function () { try { t.select(); } catch (x) {} }, 0);
  });

  // ---------- 收貨資料 ----------
  function phoneDigits() { return $('phone').value.replace(/\D/g, ''); }
  $('phone').addEventListener('input', function () {
    var d = this.value.replace(/\D/g, '').slice(0, 8);
    var f = d.length > 4 ? d.slice(0, 4) + ' ' + d.slice(4) : d;
    if (this.value !== f) this.value = f;
    setErr('phone', '');
  });
  ['name', 'church', 'loc'].forEach(function (id) {
    document.addEventListener('input', function (e) { if (e.target.id === id) setErr(id, ''); });
    document.addEventListener('change', function (e) { if (e.target.id === id) setErr(id, ''); });
  });
  function setErr(id, msg) {
    $('err-' + id).textContent = msg;
    var el = $(id);
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function validate() {
    var first = null, ok = true;
    var name = $('name').value.trim(), church = $('church').value, loc = $('loc').value, phone = phoneDigits();
    var fail = function (id, msg) { setErr(id, msg); ok = false; if (!first) first = $(id); };
    if (!name) fail('name', '請填寫收貨人。'); else setErr('name', '');
    if (!phone) fail('phone', '請填寫手機號碼。');
    else if (!/^[4-9]\d{7}$/.test(phone)) fail('phone', '手機號碼需為 8 位數字，第一位是 4–9。');
    else setErr('phone', '');
    if (!church) fail('church', '請選擇所屬教會。'); else setErr('church', '');
    if (!loc) fail('loc', '請選擇收貨地點。'); else setErr('loc', '');
    if (!lines().length) {
      showMsg('請至少選擇一項產品。');
      ok = false;
      if (!first) first = $('products');
    }
    if (first) {
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (first.focus && first.id !== 'products') setTimeout(function () { first.focus({ preventScroll: true }); }, 300);
    }
    return ok;
  }
  function showMsg(t) { $('formMsg').className = 'msg bad'; $('formMsg').textContent = t; }
  function clearMsg() { $('formMsg').className = ''; $('formMsg').textContent = ''; }

  // ---------- 截單 ----------
  function applyClosed() {
    if (!isClosed()) return false;
    $('closedMsg').hidden = false;
    $('submit').disabled = true;
    $('submit').textContent = '已截止';
    var f = $('orderForm').querySelectorAll('input,select,textarea,button');
    for (var i = 0; i < f.length; i++) f[i].disabled = true;
    closeConfirm();
    return true;
  }
  applyClosed();
  var timer = setInterval(function () { if (applyClosed()) clearInterval(timer); }, 30000);

  // ---------- 確認視窗 ----------
  function linesTable(L, total) {
    return '<table class="lines"><thead><tr><th>品項</th><th class="n">數量</th><th class="n">金額</th></tr></thead><tbody>' +
      L.map(function (l) { return '<tr><td>' + esc(l.label) + '</td><td class="n">' + l.q + ' ' + esc(l.unit || unitOf(l.k)) + '</td><td class="n">' + money(l.amount) + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td>總額</td><td></td><td class="n">' + money(total) + '</td></tr></tfoot></table>';
  }
  function payload() {
    var items = {};
    P.forEach(function (p) { if (p.opts) p.opts.forEach(function (o) { var k = p.k + '|' + o; if (qty[k]) items[k] = qty[k]; }); });
    return {
      requestId: requestId,
      name: $('name').value.trim(),
      phone: phoneDigits(),
      church: churchValue(),
      loc: $('loc').value,
      memo: $('memo').value.trim().slice(0, 200),
      items: items,
      scallop: combos.filter(function (c) { return c.q > 0; }).map(function (c) { return { a: c.a, b: c.b, q: c.q }; }),
      website: $('website').value
    };
  }
  function whoHtml(d) {
    return '<p class="who">收貨人：' + esc(d.name) + '<br>手機：' + esc(fmtPhone(d.phone)) +
      '<br>所屬教會：' + esc(d.church) + '<br>收貨地點：' + esc(d.loc) +
      (d.memo ? '<br>備註：' + esc(d.memo) : '') + '</p>';
  }
  function openConfirm() {
    var L = lines(), total = L.reduce(function (s, l) { return s + l.amount; }, 0);
    var d = payload();
    $('confirmBody').innerHTML = linesTable(L, total) + whoHtml(d);
    $('confirmMsg').className = ''; $('confirmMsg').textContent = '';
    lastFocus = document.activeElement;
    $('confirm').hidden = false;
    document.body.style.overflow = 'hidden';
    $('sendBtn').focus();
  }
  function closeConfirm() {
    if ($('confirm').hidden) return;
    $('confirm').hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $('cancelBtn').addEventListener('click', function () { if (!sending) closeConfirm(); });
  $('confirm').addEventListener('click', function (e) { if (e.target === this && !sending) closeConfirm(); });
  document.addEventListener('keydown', function (e) {
    if ($('confirm').hidden) return;
    if (e.key === 'Escape' && !sending) closeConfirm();
    if (e.key === 'Tab') { // 焦點留在視窗內
      var f = $('confirm').querySelectorAll('button:not([disabled])');
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  $('submit').addEventListener('click', function () {
    if (applyClosed()) return;
    clearMsg();
    if (!validate()) return;
    if (!requestId) requestId = newRequestId();
    openConfirm();
  });
  // 訂單內容一改，就當作新的一張訂單
  $('orderForm').addEventListener('input', function () { requestId = null; });
  $('orderForm').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('button')) requestId = null; });

  function confirmError(t) { $('confirmMsg').className = 'msg bad'; $('confirmMsg').textContent = t; }

  $('sendBtn').addEventListener('click', function () {
    if (sending) return;
    if (applyClosed()) return;
    if (!C.ENDPOINT) { confirmError('網站尚未連接後台（config.js 的 ENDPOINT 未設定），目前無法送出。'); return; }
    sending = true;
    $('sendBtn').disabled = true; $('cancelBtn').disabled = true;
    $('sendBtn').textContent = '送出中…';
    var ctrl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 30000);
    fetch(C.ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 避開 CORS 預檢
      body: JSON.stringify(payload()),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (res) {
      if (res && res.ok) return showDone(res);
      if (res && res.closed) { deadlineMs = 0; applyClosed(); showMsg(res.error); return; }
      confirmError((res && res.error) || '送出失敗，請稍後再試。');
    }).catch(function () {
      confirmError('網路連線失敗，訂單可能尚未送出。\n請確認網路後再按一次「確認送出」；重按不會產生重複訂單。');
    }).then(function () {
      clearTimeout(to);
      sending = false;
      $('sendBtn').disabled = false; $('cancelBtn').disabled = false;
      $('sendBtn').textContent = '確認送出';
    });
  });

  // ---------- 送出成功 ----------
  function showDone(res) {
    $('confirm').hidden = true;
    document.body.style.overflow = '';
    $('main').hidden = true; $('bar').hidden = true;
    $('doneId').textContent = res.orderId;
    var L = (res.lines || []).map(function (l) {
      var k = String(l.key).split('|')[0];
      return { k: k, label: l.label, q: l.q, amount: l.amount };
    });
    $('doneLines').innerHTML = linesTable(L, res.total);
    $('doneWho').innerHTML = whoHtml(payload());
    $('donePay').innerHTML = '付款方式：' + (C.PAYMENT_TEXT ? esc(C.PAYMENT_TEXT) : todo('付款方式')) +
      (C.PICKUP_DATE_TEXT ? '<br>取貨日期：' + esc(C.PICKUP_DATE_TEXT) + '（如有調整，會有專人聯絡）' : '');
    $('doneContact').innerHTML = C.CONTACT_TEXT ? waLink(C.CONTACT_TEXT) : todo('聯絡方式');
    $('done').hidden = false;
    window.scrollTo(0, 0);
    $('done').focus();
  }
  $('again').addEventListener('click', function () { location.reload(); });

  renderProducts(); updateBar();
  if (isClosed()) applyClosed();
})();
