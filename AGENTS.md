# AGENTS.md — Terraform Interactive Guide 局部設定

- **主色與導覽**：`data-ka-accent="blue"`、`navMode: 'dropdown'`；首頁目錄、導覽選單與上下頁由 [`data/topics.js`](./data/topics.js) → [`site.config.js`](./site.config.js) 驅動。
- **頁面與註冊**：複製 [`topics/_template/index.html`](./topics/_template/index.html) 至 `topics/<slug>/index.html`（必載 `../../shared/terraform.css`、`../../data/topics.js`、`../../site.config.js`，設 `data-ka-base="../.."` 與 `data-ka-page="<slug>"`），於 [`data/topics.js`](./data/topics.js) 將主題設為 `status: 'live'`（或新增項目）。
- **Tier 3 樣式與前綴**：Terraform／GCP 專屬舞台置於 [`shared/terraform.css`](./shared/terraform.css) 與 `topics/<slug>/styles.css` / `simulator.js`，統一採 `.tf-*` 前綴；Plan Diff 樣式一律使用 `--ka-diff-*` 與 `--ka-tok-cmt`。
- **版本慣例**：GCP 範例程式碼以 Terraform `>= 1.9` 與 `hashicorp/google ~> 6.0` 為準。
