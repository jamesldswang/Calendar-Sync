---
name: sanxia-ward-calendar-sync
version: "1.0.0"
description: >-
  三峽支會行事曆同步與管理規格指南。定義「台北活動一覽」Google Sheets 多工作表解析、
  「三峽支會 Calendar」試算表差異比對與視覺標記規則（刪除線、粉紅底線、粉紅底色紅字、同步時間），
  以及「三峽支會行事曆」Google 日曆雙向排程同步與寫入前確認機制。
---

# 三峽支會行事曆管理 Skill 指南 (v1.0.0)

本文件說明「三峽支會行事曆管理」應用程式的資料同步架構、Google Workspace 權限範圍、試算表格式規則與維護注意事項。

## 1. 系統目標與資料流

```
台北活動一覽 (Google Sheets：所有工作表)
        │  1. 讀取全部工作表 metadata 與內容 (values:batchGet)
        ▼
差異比對引擎 (src/services/syncEngine.ts)
        │  2. 與「三峽支會 Calendar」現有資料比對新增／更新／移除
        │  3. 顯示確認視窗 (SyncConfirmModal)，經使用者明確確認後執行
        ▼
三峽支會 Calendar (Google Sheets：格式化寫入 batchUpdate)
        │  4. 同步至「三峽支會行事曆」Google 日曆 (POST / PATCH / DELETE)
        ▼
網頁即時月曆總覽 (重新抓取最新 Google 日曆排程並立即更新畫面)
```

## 2. Google Workspace 授權與安全規範

- **認證方式**：前端透過 Firebase Authentication (`GoogleAuthProvider`) 取得 OAuth 存取憑證，僅快取於記憶體 (`src/services/auth.ts`)，嚴禁存入 `localStorage` 或 `sessionStorage`。
- **最小權限原則 (Scopes)**：
  - `https://www.googleapis.com/auth/spreadsheets`：讀取「台北活動一覽」並寫入格式化內容至「三峽支會 Calendar」。
  - `https://www.googleapis.com/auth/calendar.events`：讀取與更新「三峽支會行事曆」Google 日曆排程。
- **寫入前強制確認**：任何會修改或刪除 Google Sheets / Google 日曆資料的操作（批次同步、單筆新增／編輯／刪除），皆必須先經過確認視窗並由使用者點擊確認後才可執行。

## 3. 目標試算表異動視覺格式規則

寫入「三峽支會 Calendar」試算表 (`src/services/googleSheets.ts`) 與網頁異動總表 (`src/components/LedgerDiffView.tsx`) 需一致遵循下列格式：

| 變更狀態 | 試算表格式規則 | 同步時間標註 |
| :--- | :--- | :--- |
| **新增 (`added`)** | 粉紅色底色 (`#FCE7F3`) ＋ 粉紅色文字 (`#DB2777`) ＋ **底線 (`underline: true`)** | 標註本次同步時間 (`Asia/Taipei`) |
| **已更新 (`updated`)** | 粉紅色底色 (`#FCE7F3`)；異動欄位以 `textFormatRuns` 呈現：**舊內容刪除線 (`strikethrough: true`)** 換行接 **新內容紅色粗體 (`#DC2626`)** | 標註本次同步時間 (`Asia/Taipei`) |
| **已移除 (`removed`)** | 淺灰底色 (`#F1F5F9`) ＋ **整列刪除線 (`strikethrough: true`)**，保留歷史紀錄不靜默消失 | 標註本次同步時間 (`Asia/Taipei`) |
| **無變更 (`unchanged`)** | 白色底色、深灰文字 | 保留原同步時間 |

## 4. Google 日曆同步規則

- **預設日曆**：`acc74bd9393dd928a6f8cb0e5177d685aacb508e7b5e819004724cedd8749410@group.calendar.google.com`（支援於「連線與設定」貼上 Base64 設定網址或日曆 ID 自動解析）。
- **冪等性與防誤刪**：同步事件皆於 `extendedProperties.private.sanxiaSyncKey` 寫入識別碼；僅在來源試算表移除已受管理的同步事件時才刪除對應日曆行程，絕不影響支會手動建立的其他日曆活動。
- **時區處理**：統一使用 `Asia/Taipei` (`+08:00`)，支援全天活動、多日區間與起迄時段。

## 5. 關鍵程式碼目錄

- `src/services/auth.ts`：Firebase Google 登入與記憶體 Token 管理
- `src/services/googleSheets.ts`：多工作表讀取、中英文欄位自動偵測、Google Sheets `batchUpdate` 富文本格式寫入
- `src/services/googleCalendar.ts`：Google Calendar v3 讀寫與單筆行程管理
- `src/services/syncEngine.ts`：唯讀差異預覽 (`prepareSyncPlan`) 與確認後執行 (`executeSyncPlan`)
- `src/utils/urlParsers.ts`：Google Sheets / Calendar 網址解析器、民國年／西元年與時段解析
- `src/components/`：月曆總覽 (`CalendarBoard`)、試算表異動 (`LedgerDiffView`)、來源分頁 (`SourceTabsView`)、設定與紀錄 (`SettingsView`)、同步與行程確認視窗 (`SyncConfirmModal`, `EventModal`)

## 6. 版本發行與自動化規範（每次 Commit 同步 Release）

- 本專案已啟用 **每次 commit 自動同步建立 Release 標籤與執行檔打包** 規則：
  - **本機 Git Hook**：`.githooks/post-commit` 會呼叫 `scripts/auto-tag-release.mjs`，於每次 `git commit` 後自動以 `package.json` 版本（若標籤已存在則自動遞增 Patch 版號）建立對應的 annotated release tag (`vX.Y.Z`)。
  - **GitHub Actions CI/CD**：`.github/workflows/auto-release.yml` 將於每次推送至 `main` 分支時自動執行 `npm run lint`、`npm run build` 與 `scripts/package-release.mjs`，打包 Windows 單一執行檔 (`sanxia-ward-calendar-vX.Y.Z-win-x64.exe`)、跨平台可攜式啟動包 (`portable.zip` / `portable.tar.gz`)、純網頁建置檔 (`dist.tar.gz`) 與 `SHA256SUMS.txt`，並自動上傳附掛至對應的 GitHub Release。
- 本機可直接執行 `npm run release:package` 測試產出 `release-artifacts/` 發行包。
- 後續若有功能變更，提交前請同步更新 `package.json` 版號與 `CHANGELOG.md`。
