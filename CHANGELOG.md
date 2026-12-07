# Changelog

所有重要版本變更皆記錄於此檔案。本專案遵循 [Semantic Versioning](https://semver.org/) 版本規範。

## [1.0.3] - 2026-12-06

### Fixed
- **修復 GitHub Actions Release 建置失敗問題**：
  - 新增 `.npmrc` (`legacy-peer-deps=true`) 並於 `.github/workflows/auto-release.yml` 使用 `npm install --legacy-peer-deps`，解決 `vite@8` 與 `esbuild@0.25` 在 CI 環境的 `ERESOLVE` 相依套件衝突。
  - 修正獨立伺服器打包腳本相容性並隔離 `@yao-pkg/pkg` 執行目錄，確保成功產出並上傳 Windows `.exe` 單一執行檔與可攜式壓縮包至 GitHub Release；同時支援 GitHub Actions 手動觸發 (`workflow_dispatch`)。

## [1.0.2] - 2026-12-06

### Added
- **Release 執行檔與可攜式打包自動化**：
  - 新增 `scripts/package-release.mjs` 與 `npm run release:package`，自動打包內嵌靜態網站的獨立執行伺服器、Windows/macOS/Linux 可攜式啟動包 (`portable.zip` / `portable.tar.gz`)、純網頁靜態建置檔 (`dist.tar.gz`) 與 `SHA256SUMS.txt`。
  - 升級 `.github/workflows/auto-release.yml`：每次 commit 推送至 `main` 後，除了建立標籤外，會自動建置並附加 **Windows 單一執行檔 (`sanxia-ward-calendar-vX.Y.Z-win-x64.exe`)** 及可攜式壓縮包至 GitHub Release 資產清單。

## [1.0.1] - 2026-12-06

### Added
- **每次 Commit 自動同步 Release 機制**：
  - 新增 `scripts/auto-tag-release.mjs` 與本機 `.git/hooks/post-commit`，每次 commit 後自動建立對應語意化版號標籤 (`vX.Y.Z`)。
  - 新增 `.github/workflows/auto-release.yml`，推送至 GitHub `main` 分支後自動驗證型別、建置並同步建立 Git Tag 與 GitHub Release。
  - 更新 `SKILL.md` 納入每次 commit 同步發行規範。

## [1.0.0] - 2026-12-06

### Added
- **Google Workspace 整合**：透過 Firebase Auth 串接 Google Sheets API 與 Google Calendar API（最小權限：`spreadsheets`、`calendar.events`），採記憶體內憑證快取。
- **台北活動一覽多工作表解析**：自動掃描來源試算表全部工作表並解析中英文日期（含西元／民國年／日期區間）、時間、地點、主辦單位與備註。
- **三峽支會 Calendar 格式化寫入**：以 Google Sheets `batchUpdate` 寫入差異比對結果，支援新增項目粉紅色底線、更新項目舊內容刪除線＋粉紅底色紅字 (`textFormatRuns`)、移除項目刪除線及台灣時區同步時間戳記。
- **三峽支會行事曆 Google 日曆同步與即時月曆**：同步活動至指定 Google 日曆並即時更新網頁月曆總覽、當日行程檢視、即將到來排程及單筆行程增刪修。
- **同步前確認視窗**：於所有試算表寫入與日曆變更前呈現詳細預覽與筆數統計，經明確確認後方執行。
- **連線與設定頁**：支援直接貼上完整 Google Sheets 與 Google Calendar 網址自動解析、異常截斷 ID 偵測提醒，以及本機同步紀錄查詢。
- **視覺設計**：套用後現代主義解構畫風的基督主題背景畫作與霧面半透明版面設計。
- **專案文件**：新增 `README.md`、`SKILL.md` 與 `CHANGELOG.md`。
