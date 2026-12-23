# Hades — 《聯盟戰棋》Set 19 陣容強度與圖鑑查詢站

[![Deploy GitHub Pages](https://github.com/EchoKong24/hadestft/actions/workflows/pages.yml/badge.svg)](https://github.com/EchoKong24/hadestft/actions/workflows/pages.yml)

一個專注於 **b-patch 快速切分** 的《聯盟戰棋 / Teamfight Tactics》Set 19「稜鏡巡演」陣容強度與圖鑑靜態網站（繁體中文介面、深淺色主題切換）。

- **Live Demo**：[https://echokong24.github.io/hadestft/](https://echokong24.github.io/hadestft/)（需於 Repo **Settings → Pages** 將 Source 設為 **GitHub Actions** 啟用）
- **Hash 路由**：首頁分層 `#/`、數據圖鑑 `#/data`、合作 40 套查詢 `#/data?s=collab`

> **目前資料狀態**：首頁與詳細頁的陣容統計目前使用預先生成的示範數據集（頁面頂部有固定提示橫幅），所有前端邏輯、分群演算法、b-patch 時間切點、Set 19 官方圖鑑與 40 套「合作」查詢均已完整實作並通過單元測試。

## 核心功能

- **S / A / B / C 相對分層與搜尋**：涵蓋台服（TW2）、韓服（KR）、美服（NA1）鑽石以上三區等權平均統計，支援樣本門檻篩選（全部 ≥20 / 寬鬆 ≥50 / 穩陣 ≥100 / 嚴格 ≥300）、小樣本收縮、「韓服／台服強勢」標示（前四率差 ≥ 8 個百分點且雙邊 ≥ 80 場），以及首頁底部的「偷分區」（出場率 < 1% 且 ≥ 50 場）。
- **陣容詳細頁**：4×7 錯位六角形推薦擺位棋盤、主 C／主坦／副 C 整套出裝勝率、可收合三服統計表、強化符文傾向、一鍵複製陣容與左右鍵／橫向滑動切換。
- **Set 19 數據圖鑑 (`#/data`)**：按費用分組的 94 名英雄（1–5 費及 7 費）、174 件裝備與消耗品／稜鏡任務道具效果、羈絆斷點、357 個分階符文、符文獎勵表與 True Damage 閃光兌現表，全數對齊官方繁體中文名稱。
- **「合作」40 套確定性查詢 (`#/data?s=collab`)**：依商店出現的合作英雄逐步縮小範圍鎖定該局所屬組合（固定排除必帶合作的索娜），並在鎖定後依核心英雄與共通羈絆推薦過渡陣容。

## 工程設計與取捨

- **b-patch 時間戳切割**：Riot `tft-match-v1` 在 b-patch / 熱修時通常不會改動 `game_version`，因此資料管線支援手動設定 `balanceCutoff` 時間戳直接切割 `game_datetime`，不需等待下一個主版本號。
- **綜合分與小樣本收縮**：
  ```text
  綜合分 = 0.6 × 前四率 + 0.4 × (3 × 冠軍率)
  ```
  三個伺服器各自計算比率後等權平均（避免對局數最多的單一伺服器主導排名）；在「全部」檢視下對小樣本陣容施加貝葉斯收縮，防止 20–49 場的偶然高勝率直接衝上 S 級。
- **每小時累積收集**：GitHub Actions 每小時跑一次。每輪只抓該小時內、符合 Riot 速率限制的翡翠以上對局，以對局編號去重後追加到 `data/accumulated-collection.json`，再用全部累積資料重算 `comps.json`。玩家 PUUID 只留在私有 Actions Cache。
- **靜態架構與金鑰安全**：瀏覽器端只讀 `public/data/*.json` 與 `public/icons/set19/`，完全不接觸 Riot API Key；離線管線缺 key 或遇 401/403 時會中止並保留上一份成功資料集，不會清空網站。
- **誠實標示資料邊界**：因官方對局 API 不提供棋盤格子座標與每回合時間軸，終局擺位與前期過渡皆明確標註為「推薦」而非統計結果。

## 技術棧

- **前端**：React 19、TypeScript、Vite 8、純 CSS（支援深色／淺色主題與無障礙鍵盤操作）
- **資料管線**：TypeScript (`tsx`) + Python 3 靜態資料建置腳本（官方名稱、費用與圖示來自 Riot Data Dragon `16.23.1`）
- **測試與部署**：Node 內建測試框架（`node:test` + `tsx`）+ GitHub Actions 自動執行測試、建置與 GitHub Pages 部署

## 本地執行

```bash
npm install
npm test
npm run dev
```

- 開發伺服器：`http://127.0.0.1:4317/hadestft/`
- 建置靜態產物：`npm run build`（輸出至 `dist/`）
- 重新產生示範資料：`npm run generate:sample`（執行 `npm run generate` 若未設定 `RIOT_API_KEY`，會直接保留現有 JSON 不呼叫 Riot）

## 免責聲明

Hades isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
