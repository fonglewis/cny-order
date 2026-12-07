/*
 * 網站設定檔：上線前只需要改這個檔案。
 * 標示「⚠️ 待確認」的項目，請負責人確認後再填。留空字串 '' 時，頁面會顯示「⚠️ 待補」提醒。
 */
window.SITE_CONFIG = {
  // Apps Script 網頁應用程式網址（部署後取得，以 /exec 結尾）。
  ENDPOINT: '',

  // ⚠️ 待確認：截單時間（香港時間 +08:00）。目前依宣傳單「12 月 30 日中午 12:00」。
  // 必須和 apps-script/Code.gs 的 DEADLINE 相同。
  DEADLINE: '2026-12-30T12:00:00+08:00',

  // 全部確認完成後改成 true，頁首的「預覽版」標籤才會消失。
  LAUNCH_READY: false,

  // ⚠️ 待確認：付款方式（一段文字，例如「貨到教會時以現金付款」）。
  PAYMENT_TEXT: '',

  // ⚠️ 待確認：改單或問題的聯絡方式（例如「WhatsApp 9xxx xxxx（某某姊妹）」）。
  CONTACT_TEXT: '',

  // ⚠️ 待確認：教會名單。留空陣列 [] 用文字輸入；填了就變成下拉選單。
  // 若填寫，請把同一份名單也貼到 Code.gs 的 CHURCHES。
  CHURCHES: [],

  // ⚠️ 待提供：Logo 檔（放在 images/ 資料夾後填檔名，例如 'images/logo-jiangai.png'）。
  LOGOS: [
    // { src: 'images/logo-jiangai.png', alt: '匠愛家園' },
    // { src: 'images/logo-kongmama.png', alt: '孔媽媽' }
  ],

  // 產品資料：價格只用於畫面顯示，實際金額由後台 Code.gs 的 PRICES 計算，兩邊要一致。
  PRODUCTS: [
    { k: 'roll', name: '小口酥蛋捲禮盒', price: 160, unit: '盒', img: 'images/roll2.jpg',
      note: '一盒 3 罐組合。', opts: ['原味、黑糖、原味魚酥', '原味、黑糖、辣味魚酥'] },
    // ⚠️ 待確認：名稱（宣傳單包裝寫「XO 干貝醬」）；⚠️ 待提供：照片（提供後填 img）。
    { k: 'scallop', name: '干貝醬禮盒', price: 240, unit: '盒', img: '',
      note: '一盒 2 罐，口味任擇（可兩罐同一口味）。', flav: ['原味', '小辣', '大辣', '堅果'] },
    { k: 'snow', name: '雪Q餅禮盒', price: 80, unit: '盒', img: 'images/snow.jpg',
      note: '一盒 24 粒綜合：鹹蛋黃、巧克力、魚酥各八小包。', opts: ['綜合口味'] },
    { k: 'chili', name: '鵝油辣椒醬', price: 70, unit: '罐', img: 'images/chili.jpg',
      note: '', opts: ['小辣', '大辣'] },
    // ⚠️ 待確認：規格「一包 10 粒」。
    { k: 'sugar', name: '黑糖磚', price: 93, unit: '包', img: 'images/sugar2.jpg',
      note: '一包 10 粒。', opts: ['桂圓紅棗', '薑母黑糖'] }
  ]
};
