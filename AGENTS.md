# AGENTS.md — Terraform Interactive Guide 開發規範

本 Repo 已接入 **Knowledge Atlas 統一靜態知識頁框架（`framework/v1`）**（`https://beexify.github.io/framework/v1/`）。

## AI 開發與擴充強制規則

1. **三層元件決策順序**：
   - **Tier 1（優先）**：頁面外殼（`#ka-header-mount`、`#ka-pager-mount`、`#ka-footer-mount`）、Hero（`.ka-hero`）、Sticky TOC（`.ka-toc[data-ka-toc]`）、卡片、公式橫幅、Callout、標籤、指標卡、比較表、摺疊問答、程式碼複製面板（`.ka-code[data-ka-copy]`）、按鈕、分段切換、宣告式分頁（`[data-ka-tabs]`）、滑桿與播放控制列（`KA.createPlaybackController`）一律優先取用 `framework/v1` 的 `.ka-*` 共通元件。
   - **Tier 2（跨領域通用新元件）**：若環境有掛載 `beexify/beexify.github.io`，先收編進 `framework/v1/` 與 `/showcase/`；若未掛載，先以 `.tf-*` 前綴實作並加註 `/* TODO(ka-tier2): 待收編至 framework/v1/ */`，交付時附上待收編補丁清單。
   - **Tier 3（局部領域模擬器）**：Terraform 與 GCP 專屬互動舞台（宣告式 vs 命令式模擬器、工作流 Canvas、Plan Diff 診斷器、三方狀態沙盒、GCS 鎖定動畫、DAG 拓撲播放器、`count` vs `for_each` 實測室、CI/CD 管線舞台）樣式置於 [`shared/terraform.css`](./shared/terraform.css) 與 `topics/<slug>/styles.css` / `simulator.js`，統一採用 `.tf-*` 前綴，不得污染 `.ka-*` 命名空間，且不得撰寫裸元素重設規則覆蓋框架 `@layer`。所有顏色必讀 `--ka-*` Token 與 `KA.getPalette()`（同時支援淺色與深色模式）。
2. **嚴禁硬編碼色碼與色票規範**：
   - 異動樣式或新增視覺元素前，先查閱總站 [`DESIGN.md`](https://github.com/beexify/beexify.github.io/blob/main/DESIGN.md)（本機已掛載總站時直接讀取 `beexify.github.io/DESIGN.md`）。
   - 禁止於 CSS、HTML 行內樣式、SVG 或 JS（Canvas／圖表）中硬編碼 hex（`#...`）、`rgb()`/`rgba()`、`hsl()` 或具名色碼；Plan Diff 樣式一律使用 `--ka-diff-*` 與 `--ka-tok-cmt`，其餘色彩必讀 `--ka-*` Token 與 `KA.getPalette()`（同時支援淺色與深色模式）。若現有 Token 不敷使用，依 Tier 2 流程回填總站 `framework/v1/`，切勿直接寫死色碼。
   - 於總站執行 `node scripts/validate.mjs` 會自動掃描全部已掛載 Repo 的硬編碼色碼，提交前須全數 `PASS`。
3. **嚴格全站統一外殼與語言慣例**：
   - 不自訂 Header 客製按鈕或插槽；導覽選單與上下頁一律透過 `data/topics.js` → `site.config.js` 驅動（`navMode: 'dropdown'`）。
   - 內文一律使用**台灣繁體中文**工程用語（程式碼、專案、設定、檔案、伺服器/主機、網路、叢集、呼叫、映像檔、記憶體、執行個體、元件、管線、復原、唯讀），專有名詞保持英文（Terraform、Provider、State、GCS、VPC、GCE、GKE、WIF、HCL、DAG 等）。
   - GCP 範例程式碼以 Terraform `>= 1.9` 與 `hashicorp/google ~> 6.0` 為準。
4. **新增 Terraform 主題 SOP（3 步驟）**：
   - 複製 [`topics/_template/index.html`](./topics/_template/index.html) 至 `topics/<new-slug>/index.html`（引入 `framework.css`、`../../shared/terraform.css`、`../../data/topics.js`、`../../site.config.js`、`registry.js`、`ka.js`；設定 `<html lang="zh-Hant" data-ka-accent="blue">` 與 `<body data-ka-base="../.." data-ka-page="<new-slug>">`）。
   - 於 [`data/topics.js`](./data/topics.js) 將目標主題設為 `status: 'live'`（或新增一筆物件）；首頁目錄、`site.config.js` 導覽選單與上下頁切換即會自動同步。
   - 同步確認總站 [`beexify/beexify.github.io`](https://github.com/beexify/beexify.github.io) 的 `framework/v1/registry.js` 中 `topicCount` 與 `updatedAt`，並於 `beexify/beexify.github.io` 目錄執行 `node scripts/validate.mjs` 確認全數 `PASS`。
