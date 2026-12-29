/* ==========================================================================
   Terraform Interactive Guide — Single Source of Truth Topic Registry
   新增主題時只需：
   1. 複製 topics/_template/index.html 至 topics/<new-slug>/index.html
   2. 於下方 topics 陣列將 status 改為 'live'（或新增物件），首頁目錄與導覽自動連動
   ========================================================================== */
(function (root) {
  'use strict';

  var CATEGORIES = [
    { id: 'all', label: '全部主題' },
    { id: 'fundamentals', label: '核心原理' },
    { id: 'state', label: 'State 與協作' },
    { id: 'hcl', label: 'HCL 與模組化' },
    { id: 'production', label: '生產與 CI/CD' }
  ];

  var TOPICS = [
    {
      id: 'terraform-fundamentals',
      slug: 'terraform-fundamentals',
      order: 10,
      status: 'live',
      category: 'fundamentals',
      categoryLabel: '核心原理',
      difficulty: '核心入門必讀',
      readTime: '約 12 分鐘互動圖解',
      shortTitle: '核心原理與全景',
      title: 'Terraform 核心原理與全景入門',
      enTitle: 'Terraform Fundamentals',
      zhTitle: '宣告式 IaC、Core × Provider 架構與 Init/Plan/Apply 工作流',
      subtitle: '徹底擺脫 ClickOps：看懂宣告式藍圖如何透過 Provider 與 State 協調收斂出可控的 GCP 基礎設施',
      summary:
        '從人工點擊 Console 的痛點出發，透過宣告式 HCL vs 命令式 gcloud 腳本並排模擬、5 層架構點擊檢視器、5 階段核心工作流 Canvas 動畫與 Plan Diff（+ / ~ / -/+ / -）符號診斷器，建立穩固的第一性原理心智模型。',
      path: 'topics/terraform-fundamentals/index.html',
      previewKind: 'reconcile-loop',
      tags: ['Declarative IaC', 'HCL', 'Provider gRPC', 'Plan Diff', 'GCP VPC'],
      highlights: [
        '宣告式 vs 命令式互動模擬器：實測重複執行冪等性、GCE 規格升級與規則移除的風險差異',
        'Terraform 5 層架構檢視器：拆解 HCL、Core、Google Provider Plugin、State 與 GCP API 職責',
        '5 階段工作流 HiDPI Canvas 播放器：動畫示範 Write HCL → init → plan → apply → destroy',
        'Plan Diff 符號診斷器：區分原地更新（~）與高風險強制重建（-/+）的停機邊界'
      ],
      updatedAt: '2026-12-26'
    },
    {
      id: 'state-and-backends',
      slug: 'state-and-backends',
      order: 20,
      status: 'live',
      category: 'state',
      categoryLabel: 'State 與協作',
      difficulty: '團隊協作核心',
      readTime: '約 14 分鐘互動圖解',
      shortTitle: 'State 與 GCS 協作',
      title: 'State 狀態機制、Remote Backend 與漂移治理',
      enTitle: 'State & Remote Backends',
      zhTitle: '三方比對收斂機制、Config Drift 偵測與 GCS 原生 State Lock 實戰',
      subtitle: '為什麼 Terraform 一定要有 State 帳本？多人同時 Apply 要如何靠 GCS 鎖定避免狀態毀損？',
      summary:
        '透過視覺化互動沙盒對比 terraform apply 與 terraform apply -refresh-only 在 yes 前後對 .tf、.tfstate 與 GCP Resource 的實質變化；搭配 GCS Remote Backend 原生 .tflock 鎖定動畫與現代 import / moved / removed 區塊工具箱，掌握團隊零衝突協作關鍵。',
      path: 'topics/state-and-backends/index.html',
      previewKind: 'state-lock',
      tags: ['tfstate', 'GCS Backend', 'State Lock', 'Config Drift', 'moved / import'],
      highlights: [
        'apply vs apply -refresh-only 視覺沙盒：沿著「執行前 → yes 前 → yes 後」直覺看懂 .tf、.tfstate 與 GCP Resource 的讀寫流向與變化',
        '併發寫入與 GCS 鎖定動畫：對比 Local 無鎖碰撞災難與 GCS 原生 .tflock ＋ Versioning 防護',
        'GCS Backend 與 Bootstrap 範本：含 Uniform Bucket-Level Access、Versioning 與 prevent_destroy 防誤刪',
        'State 手術決策工具：快速選用現代宣告式 import / moved / removed 區塊取代危險手動操作'
      ],
      updatedAt: '2026-12-29'
    },
    {
      id: 'hcl-and-modules',
      slug: 'hcl-and-modules',
      order: 30,
      status: 'live',
      category: 'hcl',
      categoryLabel: 'HCL 與模組化',
      difficulty: '進階架構必備',
      readTime: '約 14 分鐘互動圖解',
      shortTitle: 'HCL、DAG 與模組',
      title: 'HCL 語法、DAG 依賴圖與模組化設計',
      enTitle: 'HCL, DAG & Modules',
      zhTitle: '資源依賴圖自動平行、for_each 穩定鍵值與 GCP Module 封裝邊界',
      subtitle: '為什麼刪掉陣列中間一個 Subnet，count 會害你重蓋後面所有機器？',
      summary:
        '深入拆解 Terraform 如何自動建構 Resource Graph（DAG）並排程平行建置；親手在 count vs for_each 實測室刪除中間 Subnet 觀察索引位移災難，並掌握 lifecycle 防護條件與可重複使用的 GCP VPC Module 介面設計。',
      path: 'topics/hcl-and-modules/index.html',
      previewKind: 'dag-graph',
      tags: ['HCL', 'DAG Graph', 'count vs for_each', 'lifecycle', 'GCP Modules'],
      highlights: [
        'GCP 拓撲 DAG 平行播放器：比較隱式屬性引用自動平行 Wave 與濫用 depends_on 退化為循序執行',
        'count vs for_each 實測室：一鍵移除中間 Subnet，左右對比索引位移重建災難與穩定鍵值',
        'lifecycle 防護全解析：create_before_destroy、prevent_destroy 與 GKE Autoscaler ignore_changes',
        'Root ↔ Child Module 資料流檢視器：含 Git Tag 版本鎖定與 Thin Wrapper 反模式避雷表'
      ],
      updatedAt: '2026-12-26'
    },
    {
      id: 'production-workflows',
      slug: 'production-workflows',
      order: 40,
      status: 'live',
      category: 'production',
      categoryLabel: '生產與 CI/CD',
      difficulty: '正式環境實戰',
      readTime: '約 15 分鐘互動圖解',
      shortTitle: '多環境與 GCP CI/CD',
      title: '多環境架構、安全權限與生產 CI/CD 實戰',
      enTitle: 'Production GCP Workflows',
      zhTitle: 'Blast Radius 隔離、WIF 無金鑰驗證與 GitHub Actions PR 審核流程',
      subtitle: '告別本機手動 Apply 與 JSON 靜態金鑰：建置企業級安全、可稽核的 GCP IaC 交付管線',
      summary:
        '比較目錄隔離＋獨立 GCP Project、Workspaces 與 Terragrunt 的爆炸半徑邊界；透過 3 組 CI/CD 劇本動畫演練 OIDC → WIF 短效權杖、Trivy 資安攔截與 Cloud SQL 重建阻擋，並提供完整的 Production Readiness 檢核表。',
      path: 'topics/production-workflows/index.html',
      previewKind: 'gitops-pipeline',
      tags: ['GCP WIF', 'OIDC', 'Blast Radius', 'GitHub Actions', 'Multi-Env'],
      highlights: [
        '多環境選型模擬器：比較目錄＋獨立 GCP Project、Workspaces 與 Terragrunt 的隔離度與複雜度',
        '3 劇本 CI/CD 管線動畫：演練合規上線、公開 GCS 資安攔截與 Cloud SQL 強制重建人工擋下',
        'WIF 無靜態金鑰架構與雙 SA 分權：唯讀 Plan SA vs 受保護 main 分支專屬 Apply SA 完整範本',
        '互動式生產就緒檢核表：即時計算 8 項關鍵防線就緒分數並點出高風險缺口'
      ],
      updatedAt: '2026-12-26'
    },
    {
      id: 'terraform-testing-and-policy',
      slug: 'terraform-testing-and-policy',
      order: 50,
      status: 'planned',
      category: 'production',
      categoryLabel: '生產與 CI/CD',
      difficulty: '品質與合規進階',
      readTime: '規劃中擴充主題',
      shortTitle: '測試與政策合規',
      title: 'Terraform 自動化測試與 Policy-as-Code',
      enTitle: 'Testing & Policy-as-Code',
      zhTitle: 'terraform test 原生測試框架、Mock Provider 與 OPA / Trivy 合規把關',
      subtitle: '不用真的花錢開雲端資源，也能在 PR 階段自動驗證 Module 邏輯與資安規範',
      summary:
        '未來擴充預告：拆解 Terraform 原生 .tftest.hcl 單元與整合測試、Mock Provider 模擬技巧，以及 OPA Rego / Checkov 在 GCP 組織政策中的實戰應用。',
      path: 'topics/terraform-testing-and-policy/index.html',
      previewKind: 'roadmap',
      tags: ['terraform test', 'Mock Provider', 'OPA', 'Trivy', 'Checkov'],
      highlights: [],
      updatedAt: '2026-12-17'
    },
    {
      id: 'refactoring-and-import',
      slug: 'refactoring-and-import',
      order: 60,
      status: 'planned',
      category: 'state',
      categoryLabel: 'State 與協作',
      difficulty: '重構實戰進階',
      readTime: '規劃中擴充主題',
      shortTitle: '納管與零停機重構',
      title: '既有 GCP 資源納管與零停機重構實戰',
      enTitle: 'Import & Zero-Downtime Refactoring',
      zhTitle: '把歷史 ClickOps 資源安全收編進 Terraform，並將單一龐大 State 拆層瘦身',
      subtitle: '善用 import 區塊（搭配 plan -generate-config-out）、moved 區塊與跨 State 遷移工作流',
      summary:
        '未來擴充預告：演練如何把早期 Console 手建的 VPC 與 Cloud SQL 批次納管為 HCL，並在不中斷線上流量的前提下完成資源搬遷。',
      path: 'topics/refactoring-and-import/index.html',
      previewKind: 'roadmap',
      tags: ['import block', 'config generation', 'moved', 'State Split'],
      highlights: [],
      updatedAt: '2026-12-17'
    },
    {
      id: 'terraform-gke-gitops',
      slug: 'terraform-gke-gitops',
      order: 70,
      status: 'planned',
      category: 'production',
      categoryLabel: '生產與 CI/CD',
      difficulty: '雲原生架構銜接',
      readTime: '規劃中擴充主題',
      shortTitle: 'Terraform × GKE',
      title: 'Terraform × GKE × GitOps 分層邊界實戰',
      enTitle: 'Terraform & GKE Boundaries',
      zhTitle: 'Infrastructure 層與 Kubernetes Workload 層應該切在哪裡？',
      subtitle: '避開 Helm Provider 狀態衝突：用 Terraform 管 GKE 底座，交棒 Argo CD 管理叢集應用',
      summary:
        '未來擴充預告：深入探討 Terraform 與 Kubernetes Provider 的適用邊界，並無縫串接同站 Containers 與 Kubernetes 知識庫。',
      path: 'topics/terraform-gke-gitops/index.html',
      previewKind: 'roadmap',
      tags: ['GKE', 'VPC-native', 'Argo CD', 'GitOps', 'Kubernetes'],
      highlights: [],
      updatedAt: '2026-12-17'
    }
  ];

  var TERRAFORM_CATALOG = {
    categories: CATEGORIES,
    topics: TOPICS,
    getLiveTopics: function () {
      return TOPICS.filter(function (t) {
        return t.status === 'live';
      }).sort(function (a, b) {
        return a.order - b.order;
      });
    },
    getPlannedTopics: function () {
      return TOPICS.filter(function (t) {
        return t.status === 'planned';
      }).sort(function (a, b) {
        return a.order - b.order;
      });
    },
    getById: function (id) {
      for (var i = 0; i < TOPICS.length; i++) {
        if (TOPICS[i].id === id || TOPICS[i].slug === id) {
          return TOPICS[i];
        }
      }
      return null;
    }
  };

  root.TERRAFORM_CATEGORIES = CATEGORIES;
  root.TERRAFORM_TOPICS = TOPICS;
  root.TERRAFORM_CATALOG = TERRAFORM_CATALOG;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TERRAFORM_CATALOG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
