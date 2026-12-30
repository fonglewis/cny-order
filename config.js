/*
 * 網站設定檔：上線前只需要改這個檔案。
 * 標示「⚠️ 待確認」的項目，請負責人確認後再填。留空字串 '' 時，頁面會顯示「⚠️ 待補」提醒。
 */
window.SITE_CONFIG = {
  // Apps Script 網頁應用程式網址（部署後取得，以 /exec 結尾）。
  ENDPOINT: 'https://script.google.com/macros/s/AKfycbz6dVk60WRycD4hz9yl2AML8t0Ew9xGZTJo6E539cv2wopqeCLGWeScpGT2u-MRBpld/exec',

  // 截單時間（香港時間 +08:00）：2027 年 1 月 3 日（星期日）下午 3:00。
  // 必須和 Code.gs 的 DEADLINE 相同。
  DEADLINE: '2027-01-03T15:00:00+08:00',

  // 全部確認完成後改成 true，頁首的「預覽版」標籤才會消失。
  LAUNCH_READY: true,

  // 付款方式
  PAYMENT_TEXT: '收貨後再另行公佈。',

  // 聯絡方式：匠愛家園 Colifehome WhatsApp（頁首 QR Code 與文中連結都用這個網址）
  WHATSAPP_URL: 'https://wa.me/message/Q6ETHHZWBTHPO1',
  WHATSAPP_QR: 'whatsapp-qr.png',
  CONTACT_TEXT: '匠愛家園 WhatsApp',

  // 出貨與取貨日期（顯示在「收貨資料」上方）
  SHIP_DATE_TEXT: '2027 年 1 月 20 日（星期三）',
  PICKUP_DATE_TEXT: '2027 年 1 月 23 日（星期六）',
  SHIP_NOTE: '因船運情況，日期可能會有調整；如有調整，我們會有專人聯絡。',

  // 所屬教會及收貨地址選單。最後會自動加上「其他」，選「其他」時可選填教會名稱。
  CHURCHES: ['基督教復興教會', '基督教佈道中心華恩堂', '迦密山堂', '基督教以便以謝堂', '基石教會恩盛堂',
    '基督教敬拜會802', '金巴崙長老會耀道堂', '基督教宣道會天頌堂',
    '基督教崇真會窩美堂', '基督教崇真會救恩堂', '基督教慈雲山潮人生命堂', '鑽石山浸信會'],

  // 收貨地點：訂購頁已拆除這一欄（2026/12/28），名單保留備用，目前沒有使用。
  LOCATIONS: ['新界', '九龍', '香港島'],

  // ⚠️ 待提供：Logo 檔（放在同一個資料夾後填檔名，例如 'logo-jiangai.png'）。
  LOGOS: [
    // { src: 'logo-jiangai.png', alt: '匠愛家園' },
    // { src: 'logo-kongmama.png', alt: '孔媽媽' }
  ],

  // 產品資料：價格只用於畫面顯示，實際金額由後台 Code.gs 的 PRICES 計算，兩邊要一致。
  // waNote：說明下方加一行 WhatsApp 連結文字。
  PRODUCTS: [
    { k: 'roll', name: '小口酥蛋捲禮盒', price: 160, unit: '盒', img: 'roll3.jpg',
      alt: '小口酥蛋捲禮盒外盒，旁邊是三罐裝的內盒',
      note: '一盒 3 罐組合。', waNote: '如需特別口味要求，請 WhatsApp 與我們聯絡！',
      opts: ['原味、黑糖、原味魚酥', '原味、黑糖、辣味魚酥'] },
    { k: 'scallop', name: '干貝醬禮盒', price: 240, unit: '盒', img: 'scallop.jpg',
      alt: 'XO 干貝醬禮盒，打開的盒內放兩罐干貝醬與一支木匙',
      note: '一盒 2 罐，口味任擇（可兩罐同一口味）。', flav: ['原味', '小辣', '大辣', '堅果'] },
    { k: 'snow', name: '雪Q餅禮盒', price: 80, unit: '盒', img: 'snow2.jpg',
      alt: '雪Q餅禮盒打開，金色內盒三格分裝不同口味',
      note: '一盒 24 粒綜合：鹹蛋黃、巧克力、魚酥各八小包。', opts: ['綜合口味'] },
    { k: 'chili', name: '鵝油辣椒醬', price: 70, unit: '罐', img: 'chili2.jpg',
      alt: '兩罐紙封頂的鵝油辣椒醬，米色與紅色標籤各一',
      note: '獨立玻璃瓶包裝。', opts: ['小辣', '大辣'] },
    { k: 'sugar', name: '黑糖磚', price: 93, unit: '包', img: 'sugar3.jpg',
      alt: '黑糖薑母與桂圓紅棗黑糖磚各一包',
      note: '一包 10 粒。', opts: ['桂圓紅棗', '黑糖薑母'] }
  ]
};
