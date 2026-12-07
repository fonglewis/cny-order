# 匠愛家園新春禮盒訂購網站

- `docs/`：訂購網頁（GitHub Pages 從這個資料夾發佈）。上線前只需改 `docs/config.js`。
- `apps-script/Code.gs`：Google Apps Script 收單程式，貼到訂單試算表中使用。
- `部署說明.md`：負責人逐步操作說明。
- `待確認清單.md`：需要負責人確認的項目。
- `tests/`：自動測試（`node --test tests/*.test.js`；前台測試需要 Playwright）。

價格表在 `config.js`（只用於顯示）與 `Code.gs`（實際計價）各一份，修改時兩邊都要改。
