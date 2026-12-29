/* ==========================================================================
   Lesson 04: Production GCP Workflows — Interactive Simulators
   1. Multi-Environment Strategy & Blast Radius Selector
   2. Production GCP CI/CD Pipeline Animation (3 Scenarios, HiDPI Canvas)
   3. Blast Radius State Layering Inspector
   4. Interactive 8-Item Production Readiness Checklist
   ========================================================================== */
(function () {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ========================================================================
     1. Multi-Environment Strategy Selector
     ======================================================================== */
  var ENV_STRATEGIES = {
    dirs: {
      title: '1. 目錄隔離 ＋ 獨立 GCP Project（官方與實務最推薦）',
      badge: '生產級首選',
      badgeClass: 'ka-tag--ok',
      blast: '極小（單環境隔離）',
      blastSub: '改壞 dev 完全不碰 prod State',
      iam: '實體層級 Project 隔離',
      iamSub: '各環境不同 WIF SA 與 GCS 前綴',
      complex: '低～中（易讀易懂）',
      complexSub: '共用邏輯抽進 modules/，環境寫在 envs/',
      tree:
        'infra-gcp/\n' +
        '├── modules/           # 共用標準模組（VPC, GKE, SQL）\n' +
        '│   ├── gcp-vpc/\n' +
        '│   └── gke-cluster/\n' +
        '└── envs/              # 各環境完全獨立的 Root 與 State\n' +
        '    ├── dev/           → gs://tf-state-dev/default.tfstate\n' +
        '    ├── staging/       → gs://tf-state-stg/default.tfstate\n' +
        '    └── prod/          → gs://tf-state-prod/default.tfstate',
      projects: [
        { name: 'my-app-dev', detail: 'dev SA · 寬鬆權限' },
        { name: 'my-app-staging', detail: 'stg SA · 預備環境測試' },
        { name: 'my-app-prod', detail: 'prod SA · 需 PR Review' }
      ],
      desc: '每個環境都有各自獨立的資料夾、backend.tf、GCP Project ID 與 CI 權限閘門。透過呼叫同一組 modules/ 確保結構一致，同時讓 dev 與 prod 在程式碼、State 與 IAM 上徹底分家。',
      points: [
        '爆炸半徑最小：在 envs/dev/ 誤跑 terraform destroy 絕對不可能影響 prod。',
        '環境差異清楚可見：prod 多了 Regional HA Cloud SQL（availability_type = "REGIONAL"）或更大節點，可透過目錄內的參數一目了然，不會塞滿 if var.env == "prod" 判斷。',
        '天然搭配 GitHub CODEOWNERS，讓特定 SRE 才能核准 envs/prod/ 的修改。'
      ],
      verdict: '90% 以上使用 GCP 的工程團隊都應該從這個架構起步：清晰、安全、容易接入 WIF 分權。'
    },
    workspaces: {
      title: '2. Terraform Workspaces（同一份程式碼切換不同 State）',
      badge: '僅適合短期實驗環境',
      badgeClass: 'ka-tag--warn',
      blast: '偏高（共目錄易選錯）',
      blastSub: '同一資料夾跑錯 workspace 就危及線上',
      iam: '需靠外部參數切換',
      iamSub: '同份 backend 檔，所有 State 共用同一個 Bucket',
      complex: '中（HCL 充斥三元運算）',
      complexSub: '程式碼易出現 terraform.workspace == "prod" 分支',
      tree:
        'infra-single/\n' +
        '├── main.tf            # 內含大量 count / 三元判斷不同環境\n' +
        '├── backend.tf         # 同一個 GCS Bucket prefix\n' +
        '└── (State 切換靠指令)\n' +
        '    ├── workspace: dev  → prefix/dev.tfstate\n' +
        '    └── workspace: prod → prefix/prod.tfstate',
      projects: [
        { name: '共目錄 · dev 狀態', detail: 'terraform workspace select dev' },
        { name: '共目錄 · pr-108', detail: '適合動態開臨時 PR 預覽環境' },
        { name: '⚠️ 共目錄 · prod', detail: '容易因為下錯指令或看錯終端機誤改' }
      ],
      desc: '同一份 HCL 資料夾搭配 terraform workspace new/select 切換不同狀態檔。聽起來可以減少「複製檔案」，但在正式環境往往弊大於利。',
      points: [
        '高操作風險：同一組程式碼與相同 GCS Backend，若在 CI 或本機忘記確認目前所在 Workspace，很容易把 prod 當成 dev 套用。',
        'HCL 可維護性迅速惡化：當 prod 需要 HA Cloud SQL 而 dev 不需要時，程式碼會長滿 terraform.workspace == "prod" ? 1 : 0，可讀性大降。',
        '最適合的情境：非常適合幫每個 Pull Request 動態開一套「一模一樣、用完即刪」的臨時預覽環境（如 pr-108）。'
      ],
      verdict: '不建議拿 Workspaces 區分 dev / staging / prod 長期正式環境；多環境隔離請優先用目錄＋獨立 GCP Project。'
    },
    terragrunt: {
      title: '3. Terragrunt / 分層管理工具（DRY 統一管理大批模組）',
      badge: '大型多團隊企業級',
      badgeClass: 'ka-tag--info',
      blast: '小（細分層 State 切分）',
      blastSub: '依層與環境自動切分多個小 State',
      iam: '可程式化產生獨立 Backend',
      iamSub: '自動帶入各環境 Project 與 State prefix',
      complex: '高（多一層工具學習）',
      complexSub: '需維護 terragrunt.hcl 與版本相容性',
      tree:
        'live-gcp/\n' +
        '├── root.hcl           # 統一自動產生各層 backend.tf 與 provider.tf\n' +
        '├── dev/\n' +
        '│   ├── vpc/terragrunt.hcl\n' +
        '│   └── gke/terragrunt.hcl\n' +
        '└── prod/\n' +
        '    ├── vpc/terragrunt.hcl\n' +
        '    └── gke/terragrunt.hcl',
      projects: [
        { name: 'dev（自動分層）', detail: '自動產生 gs://.../dev/vpc/default.tfstate' },
        { name: 'prod（自動分層）', detail: '自動產生 gs://.../prod/vpc/default.tfstate' },
        { name: 'run-all 依賴管理', detail: '自動處理 vpc → gke 跨 State 順序' }
      ],
      desc: '在純目錄隔離的基礎上加上一層薄薄的 Orchestrator，解決跨多個環境與細分層 State 時重複寫 backend "gcs" 與 provider 樣板檔的痛點，並支援跨 State 依賴執行。',
      points: [
        '徹底 DRY Backend：因為原生 Terraform backend 區塊不能用變數，Terragrunt 可自動產生各環境專屬 GCS prefix。',
        '支援跨模組 run-all plan/apply，把 00-vpc 與 10-gke 串成有順序的執行流程。',
        '導入門檻：團隊必須額外學習 Terragrunt HCL 語法與除錯（近年原生 Terraform Stacks 也正在往這塊演進）。'
      ],
      verdict: '若團隊已有超過 5 個環境與 10+ 層細分層 State，覺得重複樣板過多再導入；中小型團隊先用純目錄隔離即可。'
    }
  };

  function initEnvSelector() {
    var group = document.getElementById('tf-env-strategy-group');
    var mBlast = document.getElementById('tf-env-m-blast');
    var mBlastSub = document.getElementById('tf-env-m-blast-sub');
    var mIam = document.getElementById('tf-env-m-iam');
    var mIamSub = document.getElementById('tf-env-m-iam-sub');
    var mComplex = document.getElementById('tf-env-m-complex');
    var mComplexSub = document.getElementById('tf-env-m-complex-sub');
    var treeEl = document.getElementById('tf-env-tree');
    var projectsEl = document.getElementById('tf-env-projects');
    var titleEl = document.getElementById('tf-env-title');
    var badgeEl = document.getElementById('tf-env-badge');
    var descEl = document.getElementById('tf-env-desc');
    var pointsEl = document.getElementById('tf-env-points');
    var verdictEl = document.getElementById('tf-env-verdict');
    if (!group || !titleEl) return;

    var btns = group.querySelectorAll('[data-env-strat]');

    function select(key) {
      var s = ENV_STRATEGIES[key];
      if (!s) return;
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-env-strat') === key);
      }
      mBlast.textContent = s.blast;
      mBlastSub.textContent = s.blastSub;
      mIam.textContent = s.iam;
      mIamSub.textContent = s.iamSub;
      mComplex.textContent = s.complex;
      mComplexSub.textContent = s.complexSub;

      treeEl.textContent = s.tree;
      projectsEl.innerHTML = s.projects
        .map(function (p) {
          return '<div class="tf-gcp-proj"><strong>' + esc(p.name) + '</strong><span>' + esc(p.detail) + '</span></div>';
        })
        .join('');

      titleEl.textContent = s.title;
      badgeEl.textContent = s.badge;
      badgeEl.className = 'ka-tag ' + s.badgeClass;
      descEl.textContent = s.desc;
      pointsEl.innerHTML = s.points
        .map(function (pt) {
          return '<li>' + esc(pt) + '</li>';
        })
        .join('');
      verdictEl.textContent = s.verdict;
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          select(btn.getAttribute('data-env-strat'));
        });
      })(btns[i]);
    }

    select('dirs');
  }

  /* ========================================================================
     2. Production GCP CI/CD Pipeline Animation (3 Scenarios)
     ======================================================================== */
  var CICD_STAGES = [
    { id: 'pr', title: '1. PR & Lint', sub: 'fmt / validate' },
    { id: 'scan', title: '2. Trivy Scan', sub: 'Policy / CIS 檢查' },
    { id: 'plan', title: '3. WIF + Plan', sub: '唯讀 SA 產 Diff' },
    { id: 'review', title: '4. PR Review', sub: '人工審核把關' },
    { id: 'apply', title: '5. Main Apply', sub: '寫入 GCP & State' }
  ];

  var CICD_SCENARIOS = {
    happy: [
      {
        activeIdx: 0,
        blockedAt: -1,
        title: 'Step 1 · 工程師開立 Pull Request，觸發 fmt 與 validate 檢查',
        badge: '1 / 5 · 靜態格式檢查',
        tone: '',
        desc: '工程師在分支新增 GCP Subnet 後開立 PR。GitHub Actions 率先執行 terraform fmt -check 與 terraform validate，確保 HCL 縮排與基本型別無誤。',
        impact: '快速回饋：連 GCP API 都還沒打，10 秒內抓出拼字與語法錯誤。',
        log: '[PR #142] terraform fmt -check -recursive -> PASS | terraform validate -> Success!'
      },
      {
        activeIdx: 1,
        blockedAt: -1,
        title: 'Step 2 · Trivy / Checkov 靜態資安掃描通過',
        badge: '2 / 5 · Policy 合規過關',
        tone: 'ok',
        desc: '靜態掃描工具驗證所有新增資源：GCS 已封鎖公開存取、Firewall 未對 0.0.0.0/0 敞開 22 Port、Cloud SQL 強制開啟 SSL。',
        impact: '左移防線（Shift-Left）：還沒進 Plan 階段就把明顯安全漏洞擋在門外。',
        log: '[Trivy IaC] Scanned 14 resources -> 0 HIGH/CRITICAL misconfigurations found.'
      },
      {
        activeIdx: 2,
        blockedAt: -1,
        title: 'Step 3 · GitHub OIDC 向 GCP WIF 換取唯讀短效權杖，產出 Plan Diff',
        badge: '3 / 5 · 無金鑰唯讀 Plan',
        tone: '',
        desc: 'Runner 透過 OIDC JWT 向 GCP Workload Identity Federation 交換短效權杖（扮演唯讀 tf-plan-ro SA；預設效期 1 小時，搭配 token_format: \'access_token\' 時可透過 access_token_lifetime 縮短），執行 terraform plan 並把完整 Diff 自動留言回 PR。',
        impact: '零靜態金鑰：Repo Secret 裡完全沒有任何 JSON 私鑰可供竊取。',
        log: '[WIF Auth] Exchanged OIDC token for tf-plan-ro -> Plan: +1 to add (subnet-ml), 0 destroy.'
      },
      {
        activeIdx: 3,
        blockedAt: -1,
        title: 'Step 4 · 團隊 Reviewer 審查 PR 中的 Plan Diff 並按 Approve',
        badge: '4 / 5 · 人工雙重確認',
        tone: 'ok',
        desc: '資深工程師不用本機跑指令，直接在 GitHub PR 留言區確認「只新增 1 個 Subnet、沒有任何 -/+ 破壞性重建」後核准合併。',
        impact: '完整稽核軌跡：誰改的、Plan 計劃了什麼、誰核准的，全部永久留在 Git 紀錄。',
        log: '[Review] Approved by @platform-lead · PR #142 merged to main.'
      },
      {
        activeIdx: 4,
        blockedAt: -1,
        title: 'Step 5 · main 分支觸發受保護 Apply SA，套用 GCP 並寫回 GCS State',
        badge: '5 / 5 · 正式環境同步完成 ✓',
        tone: 'ok',
        desc: '合併至 main 後觸發 production Environment 閘門，WIF 換取具寫入權限的 tf-apply-rw SA，取得 GCS .tflock 後建置資源並更新 State。',
        impact: '理想流程：開發者全程免碰生產權限，卻能順暢且安全地交付雲端變更。',
        log: '[Apply] GCS lock acquired -> google_compute_subnetwork.ml created -> State v18 committed!'
      }
    ],
    'sec-block': [
      {
        activeIdx: 0,
        blockedAt: -1,
        title: 'Step 1 · 工程師開立 PR（在 GCS Bucket 誤開了 allUsers 公開讀取）',
        badge: '1 / 3 · PR 觸發檢查',
        tone: '',
        desc: '一位工程師在開發急著測試靜態檔案下載時，不小心對 GCS Bucket 加上 member = "allUsers" 且未開啟 public_access_prevention，送出 PR。',
        impact: '雖然語法格式正確（fmt / validate 會過關），但藏有嚴重的資料外洩風險。',
        log: '[PR #143] terraform fmt & validate PASS (syntax valid, checking security policies...)'
      },
      {
        activeIdx: 1,
        blockedAt: 1,
        title: 'Step 2 · Trivy 資安掃描抓到 HIGH 違規，立刻紅燈阻斷 PR！',
        badge: '2 / 3 · Policy 阻擋失敗 ✕',
        tone: 'danger',
        desc: 'Trivy 掃描出 AVD-GCP-0001（GCS Bucket 允許 allUsers 公開存取）與未啟用 Uniform Bucket-Level Access，Workflow 直接以 Exit Code 1 失敗並封鎖 Merge 按鈕。',
        impact: '自動止血：根本不需要人工緊盯，CI 在還沒取得任何 GCP 權杖前就擋下破口。',
        log: '[Trivy FAIL] HIGH AVD-GCP-0001: Bucket IAM exposes "allUsers"! Pipeline aborted.'
      },
      {
        activeIdx: 1,
        blockedAt: 1,
        title: 'Step 3 · 後續 Plan / Review / Apply 全部中止，等待工程師修正重送',
        badge: '3 / 3 · 安全中止（未碰觸雲端）',
        tone: 'danger',
        desc: '工程師依據 PR 內的明確掃描錯誤訊息，補上 public_access_prevention = "enforced" 並移除 allUsers 後再次 push，才會重新啟動後續 Plan 流程。',
        impact: '合規價值：將組織資安規範程式碼化（Policy-as-Code），不讓一個疏忽流到線上。',
        log: '[Blocked] Merge blocked by branch protection rule (required check "Trivy Scan" failed).'
      }
    ],
    'review-block': [
      {
        activeIdx: 0,
        blockedAt: -1,
        title: 'Step 1 · 工程師開立 PR（在模組中不小心改了 Cloud SQL instance 名稱）',
        badge: '1 / 4 · PR 啟動檢查',
        tone: '',
        desc: '工程師重構變數名稱時，意外讓正式環境的 google_sql_database_instance 實體名稱（name 字串）跟著變動，送出 PR。',
        impact: '語法完全合法！這就是為什麼光靠 Lint 與資安掃描還不夠，必須看 Plan。',
        log: '[PR #144] terraform fmt & validate PASS.'
      },
      {
        activeIdx: 1,
        blockedAt: -1,
        title: 'Step 2 · Trivy 資安掃描通過（參數重構本身無公開漏洞）',
        badge: '2 / 4 · 資安掃描通過',
        tone: '',
        desc: 'Trivy 檢查網路與加密設定皆合規，管線進入下一步向 GCP 查詢真實 State 並計算 Plan。',
        impact: '提醒：靜態工具看的是「屬性安不安全」，無法判斷「是否會造成資料庫重建」。',
        log: '[Trivy IaC] 0 policy violations. Proceeding to WIF Plan...'
      },
      {
        activeIdx: 2,
        blockedAt: -1,
        title: 'Step 3 · WIF Plan 算出致命結果：Cloud SQL 顯示 -/+ must be replaced！',
        badge: '3 / 4 · Plan 揭露重建警報',
        tone: 'warn',
        desc: 'tf-plan-ro SA 比對 GCS State 後在 PR 貼出醒目警告：google_sql_database_instance.main # forces replacement（Plan: 1 to add, 1 to destroy）！',
        impact: '關鍵一幕：如果這是本機盲跑 apply -auto-approve，正式資料庫現在已經在被刪除的路上了！',
        log: '[Plan Comment] WARNING: -/+ google_sql_database_instance.main # forces replacement! (1 to destroy)'
      },
      {
        activeIdx: 3,
        blockedAt: 3,
        title: 'Step 4 · Reviewer 看到 PR 裡的「1 to destroy」立刻擋下，要求改回原名稱並補上防呆',
        badge: '4 / 4 · 人工審查成功擋災 ✕',
        tone: 'danger',
        desc: 'Reviewer 要求 Request Changes 禁止合併！工程師將 Cloud SQL instance 名稱改回原設定（並為資源加上 prevent_destroy）後重新產出 0 changes 的 Plan，成功守住線上資料庫。',
        impact: '結論：「PR Plan 留言審查 ＋ 受保護 Main Apply」是保護有狀態基礎設施最重要的一道人工＋自動化雙保險。',
        log: '[Review] Changes Requested by @dba-lead: Destroy on Cloud SQL blocked! Merge halted.'
      }
    ]
  };

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function initCicdPlayer() {
    var scenWrap = document.getElementById('tf-cicd-scenarios');
    var playbackEl = document.getElementById('tf-cicd-playback');
    var canvas = document.getElementById('tf-cicd-canvas');
    var narBox = document.getElementById('tf-cicd-nar-box');
    var narStep = document.getElementById('tf-cicd-nar-step');
    var narTitle = document.getElementById('tf-cicd-nar-title');
    var narBadge = document.getElementById('tf-cicd-nar-badge');
    var narDesc = document.getElementById('tf-cicd-nar-desc');
    var narImpact = document.getElementById('tf-cicd-nar-impact');
    var logEl = document.getElementById('tf-cicd-log');
    if (!scenWrap || !playbackEl || !canvas || !window.KA) return;

    var scenarioKey = 'happy';
    var currentStep = 0;

    function drawStage(stepIdx) {
      var list = CICD_SCENARIOS[scenarioKey] || CICD_SCENARIOS.happy;
      var info = list[stepIdx] || list[0];
      var parentW = (canvas.parentElement && canvas.parentElement.clientWidth) || canvas.clientWidth || 640;
      var isMobile = parentW < 640;
      var logicalH = isMobile ? 390 : 255;
      var setup = window.KA.setupHiDPICanvas(canvas, logicalH);
      if (!setup || !setup.ctx) return;
      var ctx = setup.ctx;
      var w = setup.width;
      var h = setup.height;
      var p = window.KA.getPalette();

      ctx.clearRect(0, 0, w, h);

      var activeIdx = info.activeIdx;
      var blockedAt = info.blockedAt;

      function getNodeStyle(i) {
        if (blockedAt !== -1 && i === blockedAt) {
          return { fill: p.dangerSoft, stroke: p.danger, textColor: p.danger, state: '✕ 攔截中止', alpha: 1 };
        }
        if (blockedAt !== -1 && i > blockedAt) {
          return { fill: p.recessed, stroke: p.border, textColor: p.muted, state: '— 已中止', alpha: 0.65 };
        }
        if (i < activeIdx || (i === 4 && activeIdx === 4 && blockedAt === -1)) {
          return { fill: p.okSoft, stroke: p.ok, textColor: p.ok, state: '✓ 通過', alpha: 1 };
        }
        if (i === activeIdx) {
          return { fill: p.accentSoft, stroke: p.accent, textColor: p.accent, state: '▶ 執行中', alpha: 1 };
        }
        return { fill: p.recessed, stroke: p.border, textColor: p.muted, state: '等待中', alpha: 0.75 };
      }

      if (isMobile) {
        var mPad = 12;
        var mW = w - mPad * 2;
        var mH = 54;
        var mGap = 16;

        for (var mi = 0; mi < CICD_STAGES.length; mi++) {
          var st = CICD_STAGES[mi];
          var sty = getNodeStyle(mi);
          var my = 14 + mi * (mH + mGap);

          if (mi < CICD_STAGES.length - 1) {
            ctx.save();
            ctx.strokeStyle = blockedAt !== -1 && mi >= blockedAt ? p.dangerBorder : mi < activeIdx ? p.ok : p.borderStrong;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(mPad + 24, my + mH);
            ctx.lineTo(mPad + 24, my + mH + mGap);
            ctx.stroke();
            ctx.restore();
          }

          ctx.save();
          ctx.globalAlpha = sty.alpha;
          drawRoundedRect(ctx, mPad, my, mW, mH, 7);
          ctx.fillStyle = sty.fill;
          ctx.fill();
          ctx.lineWidth = mi === activeIdx || mi === blockedAt ? 2 : 1.2;
          ctx.strokeStyle = sty.stroke;
          ctx.stroke();

          ctx.fillStyle = p.ink;
          ctx.textAlign = 'left';
          ctx.font = '700 12px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
          ctx.fillText(st.title, mPad + 12, my + 22, mW - 110);

          ctx.fillStyle = p.ink2;
          ctx.font = '500 10.5px "Noto Sans TC", sans-serif';
          ctx.fillText(st.sub, mPad + 12, my + 40, mW - 110);

          ctx.fillStyle = sty.textColor;
          ctx.textAlign = 'right';
          ctx.font = '700 10px "JetBrains Mono", "Noto Sans TC", sans-serif';
          ctx.fillText(sty.state, mPad + mW - 12, my + 31);
          ctx.restore();
        }
        return;
      }

      // Desktop 5-Stage Horizontal Pipeline
      var pad = 16;
      var gap = 18;
      var boxW = Math.floor((w - pad * 2 - gap * 4) / 5);
      var boxH = 148;
      var topY = 42;

      for (var i = 0; i < CICD_STAGES.length; i++) {
        var stage = CICD_STAGES[i];
        var stStyle = getNodeStyle(i);
        var x = pad + i * (boxW + gap);

        if (i < CICD_STAGES.length - 1) {
          var ax1 = x + boxW;
          var ax2 = x + boxW + gap;
          var ym = topY + boxH / 2;
          ctx.save();
          ctx.strokeStyle = blockedAt !== -1 && i >= blockedAt ? p.dangerBorder : i < activeIdx ? p.ok : p.borderStrong;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ax1 + 2, ym);
          ctx.lineTo(ax2 - 2, ym);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha = stStyle.alpha;
        drawRoundedRect(ctx, x, topY, boxW, boxH, 8);
        ctx.fillStyle = stStyle.fill;
        ctx.fill();
        ctx.lineWidth = i === activeIdx || i === blockedAt ? 2.2 : 1.2;
        ctx.strokeStyle = stStyle.stroke;
        ctx.stroke();

        ctx.fillStyle = p.ink;
        ctx.textAlign = 'center';
        ctx.font = '700 12px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
        ctx.fillText(stage.title, x + boxW / 2, topY + 34, boxW - 14);

        ctx.fillStyle = p.ink2;
        ctx.font = '500 10.5px "Noto Sans TC", sans-serif';
        ctx.fillText(stage.sub, x + boxW / 2, topY + 56, boxW - 14);

        drawRoundedRect(ctx, x + 10, topY + 86, boxW - 20, 32, 5);
        ctx.fillStyle = p.surface;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = stStyle.stroke;
        ctx.stroke();

        ctx.fillStyle = stStyle.textColor;
        ctx.font = '700 10.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
        ctx.fillText(stStyle.state, x + boxW / 2, topY + 106, boxW - 24);
        ctx.restore();
      }

      ctx.fillStyle = blockedAt !== -1 ? p.danger : p.muted;
      ctx.textAlign = 'left';
      ctx.font = '600 10.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(
        blockedAt !== -1
          ? 'PIPELINE HALTED：高風險變更未進入受保護 Apply 階段'
          : 'GITHUB ACTIONS × GCP WIF · 無靜態金鑰安全交付流程',
        pad,
        h - 16
      );
    }

    function onStep(idx) {
      currentStep = idx;
      var list = CICD_SCENARIOS[scenarioKey] || CICD_SCENARIOS.happy;
      var info = list[idx] || list[0];
      narStep.textContent = 'STEP ' + (idx + 1) + ' / ' + list.length;
      narTitle.textContent = info.title;
      narBadge.textContent = info.badge;
      var tagCls =
        info.tone === 'ok'
          ? 'ka-tag--ok'
          : info.tone === 'warn'
          ? 'ka-tag--warn'
          : info.tone === 'danger'
          ? 'ka-tag--danger'
          : 'ka-tag--accent';
      narBadge.className = 'ka-tag ' + tagCls;
      narBox.className = 'ka-narrative' + (info.tone ? ' ka-narrative--' + info.tone : '');
      narDesc.textContent = info.desc;
      narImpact.textContent = info.impact;
      logEl.textContent = info.log;
      drawStage(idx);
    }

    var ctrl = window.KA.createPlaybackController({
      container: playbackEl,
      stepCount: CICD_SCENARIOS.happy.length,
      intervalMs: 3200,
      speeds: [0.75, 1, 1.5],
      onStep: onStep
    });

    var scenBtns = scenWrap.querySelectorAll('[data-cicd-scen]');
    for (var i = 0; i < scenBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          scenarioKey = btn.getAttribute('data-cicd-scen');
          for (var j = 0; j < scenBtns.length; j++) {
            scenBtns[j].classList.toggle('is-active', scenBtns[j] === btn);
          }
          ctrl.setStepCount(CICD_SCENARIOS[scenarioKey].length, true);
        });
      })(scenBtns[i]);
    }

    window.addEventListener('ka:themechange', function () {
      drawStage(currentStep);
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        drawStage(currentStep);
      }, 120);
    });
  }

  /* ========================================================================
     3. Blast Radius State Layering Inspector
     ======================================================================== */
  var BLAST_LAYERS = {
    foundation: {
      title: '00-foundation（地基層：VPC / Subnets / Cloud NAT / WIF / Folder IAM）',
      freq: '變動：極低（數月 1 次）· 爆炸半徑：最高',
      desc: '地基層一旦動錯，所有上層服務都會斷網或失去權限。應獨立成最穩定、Reviewer 門檻最高的一份 State（gs://tf-state-prod/00-foundation），通常由 Platform / SRE 團隊維護。',
      lookup: '下游引用方式：使用 data "google_compute_network" 與 data "google_compute_subnetwork" 唯讀查詢，無需直接依賴這份 State。'
    },
    platform: {
      title: '10-platform（平台層：GKE Cluster / Cloud SQL / Memorystore Redis）',
      freq: '變動：中低（每月／季）· 爆炸半徑：服務底座',
      desc: '承載運算與有狀態資料庫的關鍵層級。把 Cloud SQL 與 GKE 放在這層（並全面加上 deletion_protection 與 prevent_destroy），讓應用層每天頻繁改版時不會無意掃到資料庫。',
      lookup: '下游引用方式：應用層透過 data "google_container_cluster" 或 Secret Manager 取得連線位置與憑證。'
    },
    workloads: {
      title: '20-workloads（應用資源層：Cloud Run / Pub/Sub / GCS / 服務專屬 SA）',
      freq: '變動：高頻（每週異動）· 爆炸半徑：單一微服務',
      desc: '每個微服務或產品線可以各自擁有自己的 State 檔案（如 20-workloads/checkout-api），Plan 速度只要幾秒鐘，就算改壞也完全不會影響其他產品線或底層網路與資料庫！',
      lookup: '注意分工：若服務跑在 GKE 內部，Pod / Deployment / Gateway YAML 建議交由 Argo CD / GitOps 部署，而非全擠進 Terraform。'
    }
  };

  function initBlastInspector() {
    var wrap = document.getElementById('tf-blast-layers');
    var titleEl = document.getElementById('tf-blast-title');
    var freqEl = document.getElementById('tf-blast-freq');
    var descEl = document.getElementById('tf-blast-desc');
    var lookupEl = document.getElementById('tf-blast-lookup');
    if (!wrap || !titleEl) return;

    var cards = wrap.querySelectorAll('[data-blast]');

    function select(key) {
      var info = BLAST_LAYERS[key];
      if (!info) return;
      for (var i = 0; i < cards.length; i++) {
        cards[i].classList.toggle('is-active', cards[i].getAttribute('data-blast') === key);
      }
      titleEl.textContent = info.title;
      freqEl.textContent = info.freq;
      descEl.textContent = info.desc;
      lookupEl.textContent = info.lookup;
    }

    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        card.addEventListener('click', function () {
          select(card.getAttribute('data-blast'));
        });
      })(cards[i]);
    }

    select('foundation');
  }

  /* ========================================================================
     4. Production Readiness 8-Item Interactive Checklist
     ======================================================================== */
  var CHECKLIST_ITEMS = [
    {
      id: 'gcs-backend',
      title: '1. 使用 GCS Remote Backend 並開啟 Object Versioning',
      desc: '禁止本機 tfstate 協作；GCS 原生 .tflock 防併發寫入，Versioning 支援狀態誤操作復原。',
      risk: '高風險',
      defaultChecked: true
    },
    {
      id: 'lock-file',
      title: '2. 將 .terraform.lock.hcl 納入 Git（排除 .terraform/）',
      desc: '鎖定 Google Provider 精確版本與多平台雜湊碼，確保所有工程師與 CI 執行結果一致。',
      risk: '中風險',
      defaultChecked: true
    },
    {
      id: 'wif-keyless',
      title: '3. 全面改用 GCP Workload Identity Federation（WIF）無靜態金鑰驗證',
      desc: '淘汰長效 SA JSON Key；限制 attribute.repository 並分離唯讀 Plan SA 與 Apply SA。',
      risk: '極高風險',
      defaultChecked: false
    },
    {
      id: 'no-git-state',
      title: '4. 嚴格執行 .gitignore 排除 *.tfstate*，不存放明文密碼',
      desc: '搭配 GCP Secret Manager 動態管理應用金鑰與機密資訊，避免敏感資料庫密碼外洩於 Git 歷史。',
      risk: '極高風險',
      defaultChecked: true
    },
    {
      id: 'prevent-destroy',
      title: '5. 為 Cloud SQL、State Bucket 等核心資源加上 prevent_destroy 防線',
      desc: 'Cloud SQL 同時開啟 Provider 層 deletion_protection = true 與 GCP 原生 settings.deletion_protection_enabled = true；State Bucket 則維持 force_destroy = false 並搭配 Object Versioning，多層阻擋手誤刪除。',
      risk: '極高風險',
      defaultChecked: false
    },
    {
      id: 'pr-gate',
      title: '6. PR 自動執行 fmt / validate / Trivy + Plan Diff 留言，並鎖定 main 分支人工審核',
      desc: '禁止本機直接對 prod 執行 apply；每次上線都留下完整 Plan 預覽與 Reviewer 核准紀錄。',
      risk: '高風險',
      defaultChecked: true
    },
    {
      id: 'blast-split',
      title: '7. 依爆炸半徑切分 State（Foundation / Platform / Workloads 與獨立環境 Project）',
      desc: '避免單一 State 過於龐大，確保日常應用調整不波及核心 VPC 與資料庫。',
      risk: '中風險',
      defaultChecked: true
    },
    {
      id: 'drift-check',
      title: '8. 設定排程定時執行唯讀 Plan 偵測 Config Drift',
      desc: '每週或每日由 CI 跑一次唯讀 terraform plan -refresh-only（搭配 -detailed-exitcode），完整掃出是否有人進 GCP Console 手動改過設定，避免一般 plan 隱藏無關漂移。',
      risk: '中風險',
      defaultChecked: false
    }
  ];

  function initReadinessChecklist() {
    var listEl = document.getElementById('tf-check-list');
    var scoreEl = document.getElementById('tf-ready-score');
    var countEl = document.getElementById('tf-ready-count');
    var levelEl = document.getElementById('tf-ready-level');
    var adviceEl = document.getElementById('tf-ready-advice');
    var btnAll = document.getElementById('tf-check-all');
    var btnReset = document.getElementById('tf-check-reset');
    if (!listEl || !scoreEl) return;

    var checked = {};
    function resetDefaults() {
      CHECKLIST_ITEMS.forEach(function (item) {
        checked[item.id] = item.defaultChecked;
      });
    }
    resetDefaults();

    function render() {
      var done = 0;
      var missingHigh = [];
      var missingAll = [];
      CHECKLIST_ITEMS.forEach(function (item) {
        if (checked[item.id]) done += 1;
        else {
          var cleanTitle = item.title.replace(/^\d+\.\s*/, '');
          missingAll.push(cleanTitle);
          if (item.risk === '極高風險') missingHigh.push(cleanTitle);
        }
      });

      var total = CHECKLIST_ITEMS.length;
      var pct = Math.round((done / total) * 100);
      scoreEl.textContent = pct + '%';
      countEl.textContent = done + ' / ' + total;

      var priorityList = missingHigh.length ? missingHigh : missingAll;

      if (pct === 100) {
        levelEl.textContent = '生產就緒 ✓';
        levelEl.style.color = 'var(--ka-ok)';
        adviceEl.textContent = '所有關鍵安全、權限與 State 防線皆已就位！';
      } else if (pct >= 60) {
        levelEl.textContent = '部分就緒';
        levelEl.style.color = 'var(--ka-warn)';
        adviceEl.textContent = '尚餘 ' + (total - done) + ' 項缺口（優先補齊：' + priorityList.slice(0, 2).join('、') + '）';
      } else {
        levelEl.textContent = '高風險';
        levelEl.style.color = 'var(--ka-danger)';
        adviceEl.textContent = '尚餘 ' + (total - done) + ' 項防線未落實（請優先補齊：' + priorityList.slice(0, 2).join('、') + '）';
      }

      listEl.innerHTML = CHECKLIST_ITEMS.map(function (item) {
        var isOn = !!checked[item.id];
        var tagCls = isOn ? 'ka-tag--ok' : item.risk === '極高風險' ? 'ka-tag--danger' : 'ka-tag--warn';
        return (
          '<label class="tf-check-item' + (isOn ? ' is-checked' : '') + '">' +
            '<span class="tf-check-item__left">' +
              '<input type="checkbox" data-check-id="' + esc(item.id) + '"' + (isOn ? ' checked' : '') + ' />' +
              '<span>' +
                '<span class="tf-check-item__title">' + esc(item.title) + '</span>' +
                '<span class="tf-check-item__desc">' + esc(item.desc) + '</span>' +
              '</span>' +
            '</span>' +
            '<span class="ka-tag ' + tagCls + '">' + (isOn ? '已落實' : esc(item.risk)) + '</span>' +
          '</label>'
        );
      }).join('');

      var inputs = listEl.querySelectorAll('[data-check-id]');
      for (var i = 0; i < inputs.length; i++) {
        (function (inp) {
          inp.addEventListener('change', function () {
            checked[inp.getAttribute('data-check-id')] = inp.checked;
            render();
          });
        })(inputs[i]);
      }
    }

    if (btnAll) {
      btnAll.addEventListener('click', function () {
        CHECKLIST_ITEMS.forEach(function (item) {
          checked[item.id] = true;
        });
        render();
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', function () {
        resetDefaults();
        render();
      });
    }

    render();
  }

  document.addEventListener('DOMContentLoaded', function () {
    initEnvSelector();
    initCicdPlayer();
    initBlastInspector();
    initReadinessChecklist();
  });
})();
