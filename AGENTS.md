# AGENTS.md — Terraform Interactive Guide 開發規範

本 Repo 屬 **Knowledge Atlas（`framework/v1`）** 成員知識庫；全站共通規則（純靜態、統一外殼、Tier 1/2/3、嚴禁硬編碼色碼與 `validate.mjs`／`preview.mjs` 驗證）一律遵循總站 `beexify.github.io/AGENTS.md` 與 `knowledge-atlas-framework` Skill，動手前必先查閱總站 `beexify.github.io/DESIGN.md` 與 `beexify.github.io/framework/v1/COMPONENTS.md`。

## 本 Repo 專屬設定

- **主色與導覽**：`data-ka-accent="blue"`、`navMode: 'dropdown'`；導覽選單與上下頁由 [`data/topics.js`](./data/topics.js) → [`site.config.js`](./site.config.js) 驅動。
- **Tier 3 舞台與前綴**：Terraform／GCP 專屬互動舞台（宣告式 vs 命令式、工作流 Canvas、Plan Diff 診斷器、三方狀態沙盒、GCS 鎖定動畫、DAG 拓撲播放器、`count` vs `for_each` 實測室、CI/CD 管線舞台）置於 [`shared/terraform.css`](./shared/terraform.css) 與 `topics/<slug>/styles.css` / `simulator.js`，統一採 `.tf-*` 前綴，不污染 `.ka-*`、不寫裸元素重設；Plan Diff 樣式一律使用 `--ka-diff-*` 與 `--ka-tok-cmt`。
- **語言與版本慣例**：內文一律使用**台灣繁體中文**工程用語（程式碼、專案、設定、檔案、伺服器/主機、網路、叢集、呼叫、映像檔、記憶體、執行個體、元件、管線、復原、唯讀），專有名詞保持英文（Terraform、Provider、State、GCS、VPC、GCE、GKE、WIF、HCL、DAG 等）；GCP 範例程式碼以 Terraform `>= 1.9` 與 `hashicorp/google ~> 6.0` 為準。

## 新增 Terraform 主題 SOP（3 步驟）

1. 複製 [`topics/_template/index.html`](./topics/_template/index.html) 至 `topics/<new-slug>/index.html`（引入 `framework.css`、`../../shared/terraform.css`、`../../data/topics.js`、`../../site.config.js`、`registry.js`、`ka.js`；設定 `<html lang="zh-Hant" data-ka-accent="blue">` 與 `<body data-ka-base="../.." data-ka-page="<new-slug>">`）。
2. 於 [`data/topics.js`](./data/topics.js) 將目標主題設為 `status: 'live'`（或新增一筆物件）；首頁目錄、導覽選單與上下頁即會自動同步。
3. 同步更新總站 `beexify.github.io/framework/v1/registry.js` 的 `topicCount` 與 `updatedAt`，並於 `beexify.github.io` 執行 `node scripts/validate.mjs` 確認全數 `PASS`。
