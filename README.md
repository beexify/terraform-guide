# Terraform Interactive Guide · Terraform 基礎設施即程式碼互動圖解（GCP 實戰）

本專案為 **Knowledge Atlas（個人知識圖譜）** 成員知識庫，採用純靜態 HTML/CSS/Vanilla JS 與中央框架 [`framework/v1`](https://beexify.github.io/showcase/) 建置，透過 GitHub Pages 發布。

- **線上閱讀**：[https://beexify.github.io/terraform-guide/](https://beexify.github.io/terraform-guide/)
- **中央知識首頁**：[https://beexify.github.io/](https://beexify.github.io/)
- **共通元件展間**：[https://beexify.github.io/showcase/](https://beexify.github.io/showcase/)

## 已上線互動章節（GCP `hashicorp/google ~> 6.0`）

1. **第 1 章：核心原理與全景入門**（`topics/terraform-fundamentals/`）：宣告式 vs 命令式模擬、5 層核心架構、Init/Plan/Apply/Destroy 動畫、Plan Diff 符號診斷。
2. **第 2 章：State 狀態機制、Remote Backend 與漂移治理**（`topics/state-and-backends/`）：三方比對與 Drift 沙盒、GCS 原生鎖定（`.tflock`）併發動畫、現代 `import`/`moved`/`removed` 手術工具箱。
3. **第 3 章：HCL 語法、DAG 依賴圖與模組化設計**（`topics/hcl-and-modules/`）：DAG 平行播放器、`count` 索引位移災難 vs `for_each` 實測室、`lifecycle` 與 GCP VPC Module 封裝。
4. **第 4 章：多環境架構、安全權限與生產 CI/CD 實戰**（`topics/production-workflows/`）：多環境選型、GitHub Actions + GCP WIF 無靜態金鑰管線動畫、Blast Radius 切分與 Production Readiness 檢核表。

## 本機預覽

```bash
python3 -m http.server 8765
```

若需要連同未發布的中央框架與跨站導覽一併進行同源整合測試，請於 `beexify/beexify.github.io` 目錄執行：

```bash
node scripts/preview.mjs --port 8780
```

然後開啟 `http://localhost:8780/terraform-guide/`。

## 擴充新 Terraform 主題（3 步驟）

1. 複製 `topics/_template/index.html` 至 `topics/<new-slug>/index.html`。
2. 於 `data/topics.js` 將對應路線圖項目的 `status` 改為 `'live'`（或新增一筆主題物件）；首頁目錄、頁首導覽與上下頁切換即會自動同步。
3. 同步更新總站 `beexify/beexify.github.io` 的 `framework/v1/registry.js`（`topicCount` 與 `updatedAt`），並於 `beexify/beexify.github.io` 目錄執行 `node scripts/validate.mjs`。
