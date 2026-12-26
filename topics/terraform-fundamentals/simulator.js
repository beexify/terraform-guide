/* ==========================================================================
   Lesson 01: Terraform Fundamentals — Interactive Simulators
   1. Declarative (HCL) vs. Imperative (gcloud CLI) Side-by-Side Lab
   2. 5-Layer Architecture Stack Inspector
   3. Core Workflow HiDPI Canvas Playback (Write -> init -> plan -> apply -> destroy)
   4. Plan Diff Symbol Diagnostic (+ / ~ / -/+ / +/- / -)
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
     1. Declarative vs Imperative Simulator
     ======================================================================== */
  var PARADIGM_SCENARIOS = {
    first: {
      title: '情境 1：從零建立一台 GCP Compute Engine 主機（web-01）',
      desc: '第一次執行時兩者都能順利建立資源；但命令式腳本已經隱含「假設主機目前不存在」的前提。',
      impBadge: '初次成功',
      impBadgeClass: 'ka-tag--ok',
      impCode:
        'gcloud compute instances create web-01 \\\n' +
        '  --zone=asia-east1-a \\\n' +
        '  --machine-type=e2-medium \\\n' +
        '  --image-family=debian-12 \\\n' +
        '  --image-project=debian-cloud',
      impTone: 'ok',
      impResultTitle: '執行結果：Created [web-01]',
      impResult: 'GCP 成功建立 e2-medium 主機。但腳本本身沒有保留任何狀態帳本，執行完就忘了自己建過什麼。',
      decBadge: '冪等建立',
      decBadgeClass: 'ka-tag--ok',
      decCode:
        'resource "google_compute_instance" "web" {\n' +
        '  name         = "web-01"\n' +
        '  machine_type = "e2-medium"\n' +
        '  zone         = "asia-east1-a"\n' +
        '  boot_disk { initialize_params { image = "debian-cloud/debian-12" } }\n' +
        '  network_interface { subnetwork = google_compute_subnetwork.web.id }\n' +
        '}',
      decTone: 'ok',
      decResultTitle: 'terraform apply：+ 1 to add',
      decResult: '比對 State 為空，透過 Provider 建立 web-01，並把 GCP 回傳的 instance_id 寫入 State 帳本。'
    },
    rerun: {
      title: '情境 2：同一個部署腳本／設定檔「不小心重複執行第二次」',
      desc: 'CI/CD 重試或同事再次執行指令時，IaC 是否具備「冪等性（Idempotency）」立刻決定系統穩不穩。',
      impBadge: '指令衝突失敗',
      impBadgeClass: 'ka-tag--danger',
      impCode:
        '$ ./deploy.sh  # 再跑一次相同的 create 指令\n' +
        'ERROR: (gcloud.compute.instances.create)\n' +
        'Could not fetch resource:\n' +
        " - The resource 'projects/.../web-01' already exists",
      impTone: 'danger',
      impResultTitle: '執行失敗：Exit Code 1（需手寫大量 if-else 判斷）',
      impResult: 'gcloud create 遇到同名資源直接發生錯誤中斷。若改寫腳本去查「是否存在，存在就跳過」，程式碼會迅速膨脹且難以維護。',
      decBadge: '冪等無異動',
      decBadgeClass: 'ka-tag--ok',
      decCode:
        '$ terraform apply\n' +
        'google_compute_instance.web: Refreshing state...\n\n' +
        'No changes. Your infrastructure matches the configuration.',
      decTone: 'ok',
      decResultTitle: '執行結果：0 to add, 0 to change, 0 to destroy',
      decResult: '無論重複跑 1 次還是 100 次，只要目標狀態已經達成，Terraform 就會安全收斂並回報 No changes。'
    },
    upgrade: {
      title: '情境 3：業務成長，將 VM 規格從 e2-medium 升級為 e2-standard-2',
      desc: '基礎設施會隨時間演進。看命令式與宣告式在「修改既有資源」時的處理差異。',
      impBadge: '忘記先關機 / 指令迥異',
      impBadgeClass: 'ka-tag--warn',
      impCode:
        '# 不能只改 create 腳本，必須另外記住完全不同的 update 指令順序：\n' +
        'gcloud compute instances stop web-01 --zone=asia-east1-a\n' +
        'gcloud compute instances set-machine-type web-01 \\\n' +
        '  --machine-type=e2-standard-2 --zone=asia-east1-a\n' +
        'gcloud compute instances start web-01 --zone=asia-east1-a',
      impTone: 'warn',
      impResultTitle: '維護分裂：建置腳本與升級腳本越寫越亂',
      impResult: '若忘記先 stop 就執行 set-machine-type 會失敗；且原始 deploy.sh 若沒同步修改，下次開新環境又會開回舊規格。',
      decBadge: '自動算 Diff 執行',
      decBadgeClass: 'ka-tag--ok',
      decCode:
        'resource "google_compute_instance" "web" {\n' +
        '  name                      = "web-01"\n' +
        '- machine_type              = "e2-medium"\n' +
        '+ machine_type              = "e2-standard-2"\n' +
        '  allow_stopping_for_update = true  # 允許更新規格時自動短暫停機\n' +
        '}',
      decTone: 'ok',
      decResultTitle: 'terraform plan：~ 1 to change（自動停機升規再啟動）',
      decResult: '只改一行目標規格，Provider 自動依序執行 stop → setMachineType → start，且藍圖永遠與真實環境同步。'
    },
    cleanup: {
      title: '情境 4：專案不再需要某條舊的測試防火牆規則（allow-temp-ssh）',
      desc: '當某個資源從需求中移除時，誰能幫你找出雲端上多出來的殘留資源？',
      impBadge: '極易留下孤兒資源',
      impBadgeClass: 'ka-tag--danger',
      impCode:
        '# 就算把 deploy.sh 裡的 firewall create 那段刪掉：\n' +
        '# 腳本不會「記得」以前曾經建過 allow-temp-ssh！\n' +
        '# 結果：GCP 上的 22 Port 依然敞開，變成孤兒資源與資安破口。',
      impTone: 'danger',
      impResultTitle: '安全風險：腳本刪除 ≠ 雲端刪除',
      impResult: '必須人工另外寫 delete 指令或進 Console 手動刪除，很容易遺忘而持續產生安全風險與費用。',
      decBadge: '自動偵測移除',
      decBadgeClass: 'ka-tag--ok',
      decCode:
        '# 從 main.tf 刪除該 resource 區塊後執行 plan：\n' +
        '  # google_compute_firewall.temp_ssh will be destroyed\n' +
        '  - resource "google_compute_firewall" "temp_ssh" {\n' +
        '      - name = "allow-temp-ssh" -> null\n' +
        '    }',
      decTone: 'ok',
      decResultTitle: 'terraform plan：- 1 to destroy（清楚列出即將回收）',
      decResult: '因為 State 帳本記得「曾經管理過 temp_ssh」，只要程式碼刪掉它，Terraform 就會主動提醒並幫你乾淨移除。'
    }
  };

  function initParadigmSimulator() {
    var group = document.getElementById('tf-paradigm-group');
    var titleEl = document.getElementById('tf-para-scenario-title');
    var descEl = document.getElementById('tf-para-scenario-desc');
    var impBadge = document.getElementById('tf-para-imp-badge');
    var impCode = document.getElementById('tf-para-imp-code');
    var impRes = document.getElementById('tf-para-imp-result');
    var decBadge = document.getElementById('tf-para-dec-badge');
    var decCode = document.getElementById('tf-para-dec-code');
    var decRes = document.getElementById('tf-para-dec-result');
    if (!group || !titleEl) return;

    var btns = group.querySelectorAll('[data-paradigm]');

    function select(key) {
      var s = PARADIGM_SCENARIOS[key];
      if (!s) return;
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-paradigm') === key);
      }
      titleEl.textContent = s.title;
      descEl.textContent = s.desc;

      impBadge.textContent = s.impBadge;
      impBadge.className = 'ka-tag ' + s.impBadgeClass;
      impCode.textContent = s.impCode;
      impRes.className = 'tf-compare-result tf-compare-result--' + s.impTone;
      impRes.innerHTML = '<strong>' + esc(s.impResultTitle) + '</strong>' + esc(s.impResult);

      decBadge.textContent = s.decBadge;
      decBadge.className = 'ka-tag ' + s.decBadgeClass;
      decCode.textContent = s.decCode;
      decRes.className = 'tf-compare-result tf-compare-result--' + s.decTone;
      decRes.innerHTML = '<strong>' + esc(s.decResultTitle) + '</strong>' + esc(s.decResult);
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          select(btn.getAttribute('data-paradigm'));
        });
      })(btns[i]);
    }

    select('first');
  }

  /* ========================================================================
     2. 5-Layer Architecture Stack Inspector
     ======================================================================== */
  var ARCH_LAYERS = {
    hcl: {
      title: '1. HCL Configuration（.tf 宣告式藍圖）',
      badge: 'Desired State · 期望狀態',
      badgeClass: 'ka-tag--accent',
      desc: '工程師閱讀與撰寫的人機友善宣告語言（HashiCorp Configuration Language）。Terraform 在執行時會自動讀取同一資料夾內所有 .tf 檔案並合併解析，因此把程式碼拆分到 versions.tf、network.tf、compute.tf 並不會影響執行順序。',
      proto: 'HCL2 語法（亦支援 JSON .tf.json）',
      artifact: 'main.tf / variables.tf / outputs.tf',
      chips: ['需納入 Git 版控', '與檔名拆分無關', '宣告目標而非步驟']
    },
    core: {
      title: '2. Terraform Core（核心圖論與協調引擎）',
      badge: '執行大腦 · DAG & Diff',
      badgeClass: 'ka-tag--info',
      desc: '由 Go 編譯而成的 terraform 單一執行檔。負責四大核心任務：讀取並插值變數、向遠端 State 取得上次紀錄並重新同步雲端狀態、建立資源依賴圖（DAG）以決定平行順序，以及計算出要給工程師審核的 Execution Plan。',
      proto: '透過本機 gRPC IPC 驅動各個 Provider',
      artifact: 'terraform 二進位檔（>= 1.9）',
      chips: ['不直接寫死各家雲端 API', '負責計算 + / ~ / -/+ Diff', '自動平行無相依資源']
    },
    provider: {
      title: '3. Provider Plugin（例如 hashicorp/google）',
      badge: '雲端翻譯官 · gRPC 外掛',
      badgeClass: 'ka-tag--accent',
      desc: '每個雲端平台（GCP、AWS、Kubernetes、Cloudflare）都是一個獨立的 Provider 二進位外掛，執行 terraform init 時才會依 versions.tf 需求下載。Core 把抽象的 CRUD 操作透過 gRPC 傳給 Google Provider，由它翻譯成 GCP REST/gRPC API 呼叫與重試邏輯。',
      proto: 'HashiCorp Plugin Protocol (gRPC)',
      artifact: '.terraform/ + .terraform.lock.hcl',
      chips: ['.terraform.lock.hcl 必進 Git', '.terraform/ 忽略不進 Git', '版本鎖定 ~> 6.0 防突發大改版']
    },
    state: {
      title: '4. State Ledger（terraform.tfstate 狀態帳本）',
      badge: 'Recorded State · 記憶核心',
      badgeClass: 'ka-tag--warn',
      desc: 'Terraform 唯一知道「HCL 裡的 google_compute_network.app_vpc 對應到 GCP 上哪一條實際資源路徑（self_link）」的帳本。缺少這份對應表，Terraform 就無法判斷要原地修改還是新建資源，也無法得知哪些過時資源需要刪除。',
      proto: 'JSON 格式（團隊必存 GCS Remote Backend）',
      artifact: 'terraform.tfstate / GCS default.tflock',
      chips: ['絕對不可放進 Git（含明文敏感資料）', '團隊需用 GCS Backend 原生鎖定', '第 2 課深入拆解']
    },
    gcp: {
      title: '5. GCP Cloud APIs（雲端基礎設施實況）',
      badge: 'Actual State · 雲端實況',
      badgeClass: 'ka-tag--ok',
      desc: '真實運作在 Google Cloud 機房（如台灣 asia-east1）的資源實體。每次 plan 階段 Terraform Core 都會透過 Google Provider 呼叫 GCP GET API 進行 Refresh，藉此偵測是否有人偷偷進 GCP Console 手動改過設定（Config Drift）。',
      proto: 'HTTPS REST / Cloud APIs（ADC 或 WIF 驗證）',
      artifact: 'VPC / Subnet / GCE / GCS / GKE / Cloud SQL',
      chips: ['需預先啟用對應 GCP API', '建議使用 WIF 無靜態金鑰驗證', '支援 Drift 偵測']
    }
  };

  function initArchInspector() {
    var stack = document.getElementById('tf-arch-stack');
    var filterGroup = document.getElementById('tf-arch-filter-group');
    var titleEl = document.getElementById('tf-arch-title');
    var badgeEl = document.getElementById('tf-arch-badge');
    var descEl = document.getElementById('tf-arch-desc');
    var protoEl = document.getElementById('tf-arch-proto');
    var artifactEl = document.getElementById('tf-arch-artifact');
    var chipsEl = document.getElementById('tf-arch-chips');
    if (!stack || !titleEl) return;

    var layerBtns = stack.querySelectorAll('[data-arch-layer]');
    var filterBtns = filterGroup ? filterGroup.querySelectorAll('[data-arch-filter]') : [];

    function selectLayer(key) {
      var info = ARCH_LAYERS[key];
      if (!info) return;
      for (var i = 0; i < layerBtns.length; i++) {
        var btn = layerBtns[i];
        var match = btn.getAttribute('data-arch-layer') === key;
        btn.classList.toggle('is-active', match);
        btn.setAttribute('aria-pressed', match ? 'true' : 'false');
      }
      titleEl.textContent = info.title;
      badgeEl.className = 'ka-tag ' + info.badgeClass;
      badgeEl.textContent = info.badge;
      descEl.textContent = info.desc;
      protoEl.textContent = info.proto;
      artifactEl.textContent = info.artifact;
      chipsEl.innerHTML = info.chips
        .map(function (c) {
          return '<span class="tf-tag-chip">' + esc(c) + '</span>';
        })
        .join('');
    }

    for (var i = 0; i < layerBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          selectLayer(btn.getAttribute('data-arch-layer'));
        });
      })(layerBtns[i]);
    }

    for (var f = 0; f < filterBtns.length; f++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var mode = btn.getAttribute('data-arch-filter');
          for (var j = 0; j < filterBtns.length; j++) {
            filterBtns[j].classList.toggle('is-active', filterBtns[j] === btn);
          }
          var firstMatch = null;
          for (var k = 0; k < layerBtns.length; k++) {
            var grp = layerBtns[k].getAttribute('data-arch-group');
            var dim = mode !== 'all' && grp !== mode;
            layerBtns[k].classList.toggle('is-dimmed', dim);
            if (!dim && !firstMatch) firstMatch = layerBtns[k];
          }
          if (firstMatch && mode !== 'all') {
            selectLayer(firstMatch.getAttribute('data-arch-layer'));
          }
        });
      })(filterBtns[f]);
    }

    selectLayer('hcl');
  }

  /* ========================================================================
     3. Core Workflow HiDPI Canvas Playback
     ======================================================================== */
  var WORKFLOW_STEPS = [
    {
      title: 'Step 1 · Write HCL（撰寫藍圖與格式檢查）',
      badge: '1 / 5 · 定義期望狀態',
      tone: '',
      desc: '在版本控制的 Git 目錄下撰寫 versions.tf 與 main.tf，宣告所需的 GCP VPC、Subnet 與 GCS Bucket，並以 terraform fmt 統一縮排風格。此時尚未下載 Provider，也還沒碰觸任何雲端資源。',
      impact: '好習慣：先把 required_providers 寫成 version = "~> 6.0"，避免未來主版本升級無預警破壞設定。',
      log: '$ terraform fmt -check   # 檢查 .tf 語法縮排；GCP 雲端零變動'
    },
    {
      title: 'Step 2 · terraform init（初始化 Backend 與 Google Provider）',
      badge: '2 / 5 · 下載外掛與鎖版',
      tone: '',
      desc: 'Terraform 讀取 required_providers 與 backend 區塊，從 Terraform Registry 下載 hashicorp/google 外掛至 .terraform/，並產生或驗證 .terraform.lock.hcl 雜湊值，確保全團隊使用完全相同的 Plugin 位元組。',
      impact: '關鍵檔案：.terraform.lock.hcl 必須 commit 進 Git；新增 Module 或切換 Provider 版本後需重新執行 init -upgrade。',
      log: '$ terraform init   # Installing hashicorp/google v6.12.0... Signed & locked in .terraform.lock.hcl'
    },
    {
      title: 'Step 3 · terraform plan（Refresh ＋ 計算執行計畫）',
      badge: '3 / 5 · 預覽 Diff 不寫入',
      tone: '',
      desc: 'Core 先透過 Google Provider 向 GCP API 查詢現況（Refresh）並於記憶體中暫時校準 State 狀態（不會改寫遠端帳本），再將 Config 與其比對，產出清楚的變更計畫（+ 新增、~ 修改、-/+ 強制重建、- 刪除）。建議搭配 -out=tfplan 輸出計畫檔。',
      impact: '黃金安全原則：Plan 階段對 GCP 資源完全唯讀（Read-Only）；務必先檢查是否有非預期的 -/+ 重建。',
      log: '$ terraform plan -out=tfplan   # Refreshing state... Plan: 3 to add, 0 to change, 0 to destroy.'
    },
    {
      title: 'Step 4 · terraform apply（依 DAG 平行執行並寫入 State）',
      badge: '4 / 5 · 套用變更生效',
      tone: 'ok',
      desc: '確認 Plan 無誤後，Core 依照 DAG 依賴圖自動平行呼叫 Google Provider API：先平行建立彼此不相依的 VPC 與 GCS Bucket，待 VPC 完成後再建立 Subnet，最後把每個資源的真實 GCP ID 與屬性完整寫回 State 帳本。',
      impact: '在正式 CI/CD 流程中，執行 terraform apply "tfplan" 能確保套用的內容與剛才 PR 審查的 Plan 100% 一致。',
      log: '$ terraform apply "tfplan"   # Apply complete! Resources: 3 added, 0 changed, 0 destroyed. (State v1 written)'
    },
    {
      title: 'Step 5 · Day-2 持續更新與 terraform destroy（安全退場）',
      badge: '5 / 5 · 生命週期循環',
      tone: 'warn',
      desc: '日常維運就是不斷重複「修改 HCL → plan → Review → apply」。當測試環境任務結束時，執行 terraform destroy 會由 DAG 逆序拆除（先砍 Subnet 裡的資源，最後才刪 VPC），把所有由 State 追蹤的資源歸零。',
      impact: '高風險防護：destroy 會摧毀全部納管資源！正式環境（Production）務必加上 prevent_destroy 與權限保護。',
      log: '$ terraform destroy   # Plan: 0 to add, 0 to change, 3 to destroy. -> Destroy complete!'
    }
  ];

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

  function drawArrow(ctx, x1, y1, x2, y2, color, label, palette, vertical) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    var angle = Math.atan2(y2 - y1, x2 - x1);
    var headLen = 7;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    if (label) {
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      var textW = Math.ceil(ctx.measureText(label).width);
      var pillW = textW + 10;
      var pillH = 18;
      var mx = (x1 + x2) / 2;
      var my = (y1 + y2) / 2;
      var px = vertical ? mx + 10 : mx - pillW / 2;
      var py = vertical ? my - pillH / 2 : my - pillH - 6;

      drawRoundedRect(ctx, px, py, pillW, pillH, 4);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.ink;
      ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
    }
    ctx.restore();
  }

  function initWorkflowPlayer() {
    var playbackEl = document.getElementById('tf-wf-playback');
    var canvas = document.getElementById('tf-wf-canvas');
    var narBox = document.getElementById('tf-wf-nar-box');
    var narStep = document.getElementById('tf-wf-nar-step');
    var narTitle = document.getElementById('tf-wf-nar-title');
    var narBadge = document.getElementById('tf-wf-nar-badge');
    var narDesc = document.getElementById('tf-wf-nar-desc');
    var narImpact = document.getElementById('tf-wf-nar-impact');
    var logEl = document.getElementById('tf-wf-log');
    if (!playbackEl || !canvas || !window.KA) return;

    var currentStep = 0;

    function drawStage(stepIdx) {
      var parentW = (canvas.parentElement && canvas.parentElement.clientWidth) || canvas.clientWidth || 640;
      var isMobile = parentW < 640;
      var logicalH = isMobile ? 375 : 260;
      var setup = window.KA.setupHiDPICanvas(canvas, logicalH);
      if (!setup || !setup.ctx) return;
      var ctx = setup.ctx;
      var w = setup.width;
      var h = setup.height;
      var p = window.KA.getPalette();

      ctx.clearRect(0, 0, w, h);

      // Background subtle grid
      ctx.save();
      ctx.strokeStyle = p.border;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 1;
      for (var gx = 24; gx < w; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      ctx.restore();

      var isDestroy = stepIdx === 4;
      var nodes = [
        {
          title: 'HCL Config',
          sub: 'versions.tf / main.tf',
          chip: 'Desired State',
          lines: ['vpc: app-prod-vpc', 'subnet: 10.20.1.0/24', 'bucket: app-assets'],
          activeAt: 0,
          doneFill: p.accentSoft,
          doneStroke: p.accentBorder,
          activeFill: p.accentSoft,
          activeStroke: p.accent
        },
        {
          title: 'Core + Provider',
          sub: 'hashicorp/google ~> 6.0',
          chip: stepIdx === 1 ? '鎖定 .lock.hcl' : stepIdx === 2 ? 'Diff 計算' : 'gRPC 引擎',
          lines: [
            stepIdx >= 1 ? '✓ google v6.12.0' : '等待 init 下載',
            stepIdx >= 2 ? '✓ DAG 拓撲與 Diff' : '等待 plan 解析',
            isDestroy ? '逆序拆除排程' : 'gRPC → GCP API'
          ],
          activeAt: 1,
          doneFill: p.infoSoft,
          doneStroke: p.infoBorder,
          activeFill: p.infoSoft,
          activeStroke: p.info
        },
        {
          title: 'State Ledger',
          sub: 'terraform.tfstate',
          chip: stepIdx < 3 ? '尚未寫入實體' : isDestroy ? 'Resources = 0' : 'Recorded ID ×3',
          lines: [
            stepIdx >= 3 && !isDestroy ? '✓ vpc self_link' : 'vpc: null',
            stepIdx >= 3 && !isDestroy ? '✓ subnet id' : 'subnet: null',
            stepIdx >= 3 && !isDestroy ? '✓ bucket url' : isDestroy ? '全部清除歸零' : '等待 apply 寫入'
          ],
          activeAt: 2,
          doneFill: p.warnSoft,
          doneStroke: p.warnBorder,
          activeFill: p.warnSoft,
          activeStroke: p.warn
        },
        {
          title: 'GCP Cloud',
          sub: 'asia-east1 專案',
          chip: isDestroy ? '已回收歸零' : stepIdx >= 3 ? '3 資源運作中' : '等待部署',
          lines: [
            isDestroy ? '✕ VPC 已移除' : stepIdx >= 3 ? '✓ app-prod-vpc' : '（無資源）',
            isDestroy ? '✕ Subnet 已移除' : stepIdx >= 3 ? '✓ web-asia-east1' : '（無資源）',
            isDestroy ? '✕ Bucket 已移除' : stepIdx >= 3 ? '✓ assets bucket' : '（無資源）'
          ],
          activeAt: 3,
          doneFill: isDestroy ? p.dangerSoft : p.okSoft,
          doneStroke: isDestroy ? p.dangerBorder : p.okBorder,
          activeFill: isDestroy ? p.dangerSoft : p.okSoft,
          activeStroke: isDestroy ? p.danger : p.ok
        }
      ];

      if (isMobile) {
        var mPad = 12;
        var mRowH = 60;
        var mGapY = 26;
        var mTopY = 12;
        var mBoxW = w - mPad * 2;
        var mArrows = [
          { from: 0, to: 1, showAt: 1, label: 'init', color: p.accent },
          { from: 1, to: 2, showAt: 2, label: stepIdx === 2 ? 'plan diff' : 'sync', color: p.info },
          { from: 2, to: 3, showAt: 3, label: isDestroy ? 'destroy' : 'apply', color: isDestroy ? p.danger : p.ok }
        ];

        for (var ma = 0; ma < mArrows.length; ma++) {
          var mar = mArrows[ma];
          var ay1 = mTopY + mar.from * (mRowH + mGapY) + mRowH;
          var ay2 = mTopY + mar.to * (mRowH + mGapY);
          var ax = mPad + 28;
          var mVisible = stepIdx >= mar.showAt;
          ctx.save();
          ctx.globalAlpha = mVisible ? 1 : 0.25;
          drawArrow(ctx, ax, ay1 + 2, ax, ay2 - 2, mVisible ? mar.color : p.muted, mar.label, p, true);
          ctx.restore();
        }

        for (var mi = 0; mi < nodes.length; mi++) {
          var mn = nodes[mi];
          var my = mTopY + mi * (mRowH + mGapY);
          var mReached = stepIdx >= mn.activeAt;
          var mCurrent =
            (stepIdx === 0 && mi === 0) ||
            (stepIdx === 1 && mi === 1) ||
            (stepIdx === 2 && (mi === 1 || mi === 2)) ||
            (stepIdx === 3 && (mi === 2 || mi === 3)) ||
            (stepIdx === 4 && (mi === 2 || mi === 3));

          ctx.save();
          ctx.globalAlpha = mReached ? 1 : 0.38;
          drawRoundedRect(ctx, mPad, my, mBoxW, mRowH, 8);
          ctx.fillStyle = mCurrent ? mn.activeFill : mReached ? mn.doneFill : p.recessed;
          ctx.fill();
          ctx.lineWidth = mCurrent ? 2 : 1.2;
          ctx.strokeStyle = mCurrent ? mn.activeStroke : mReached ? mn.doneStroke : p.border;
          ctx.stroke();

          ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
          var chipW = Math.min(mBoxW * 0.42, Math.ceil(ctx.measureText(mn.chip).width) + 14);
          var chipX = mPad + mBoxW - chipW - 10;
          var chipY = my + (mRowH - 24) / 2;
          var textMaxW = Math.max(60, chipX - (mPad + 12) - 8);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = p.ink;
          ctx.font = '700 12px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
          ctx.fillText(mn.title, mPad + 12, my + 24, textMaxW);

          ctx.fillStyle = mCurrent ? mn.activeStroke : p.ink2;
          ctx.font = '500 10.5px "Noto Sans TC", sans-serif';
          ctx.fillText(mn.sub, mPad + 12, my + 43, textMaxW);

          drawRoundedRect(ctx, chipX, chipY, chipW, 24, 5);
          ctx.fillStyle = p.surface;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = mCurrent ? mn.activeStroke : p.border;
          ctx.stroke();

          ctx.fillStyle = p.ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
          ctx.fillText(mn.chip, chipX + chipW / 2, chipY + 12.5, chipW - 8);
          ctx.restore();
        }

        ctx.fillStyle = p.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.font = '600 10px "JetBrains Mono", "Noto Sans TC", sans-serif';
        ctx.fillText('WORKFLOW STAGE ' + (stepIdx + 1) + ' / ' + WORKFLOW_STEPS.length, mPad, h - 10);
        return;
      }

      // Desktop 4-Box Flow
      var pad = 18;
      var gap = Math.max(62, Math.round(w * 0.07));
      var boxW = Math.floor((w - pad * 2 - gap * 3) / 4);
      var boxH = 172;
      var topY = 38;

      var arrows = [
        { from: 0, to: 1, showAt: 1, label: 'init', color: p.accent },
        { from: 1, to: 2, showAt: 2, label: stepIdx === 2 ? 'plan diff' : 'sync', color: p.info },
        { from: 2, to: 3, showAt: 3, label: isDestroy ? 'destroy' : 'apply', color: isDestroy ? p.danger : p.ok }
      ];

      for (var a = 0; a < arrows.length; a++) {
        var ar = arrows[a];
        var x1 = pad + ar.from * (boxW + gap) + boxW;
        var x2 = pad + ar.to * (boxW + gap);
        var ym = topY + boxH / 2;
        var visible = stepIdx >= ar.showAt;
        ctx.save();
        ctx.globalAlpha = visible ? 1 : 0.24;
        drawArrow(ctx, x1 + 4, ym, x2 - 4, ym, visible ? ar.color : p.muted, ar.label, p, false);
        ctx.restore();
      }

      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var x = pad + i * (boxW + gap);
        var isReached = stepIdx >= n.activeAt;
        var isCurrent =
          (stepIdx === 0 && i === 0) ||
          (stepIdx === 1 && i === 1) ||
          (stepIdx === 2 && (i === 1 || i === 2)) ||
          (stepIdx === 3 && (i === 2 || i === 3)) ||
          (stepIdx === 4 && (i === 2 || i === 3));

        ctx.save();
        ctx.globalAlpha = isReached ? 1 : 0.36;
        drawRoundedRect(ctx, x, topY, boxW, boxH, 8);
        ctx.fillStyle = isCurrent ? n.activeFill : isReached ? n.doneFill : p.recessed;
        ctx.fill();
        ctx.lineWidth = isCurrent ? 2.2 : 1.2;
        ctx.strokeStyle = isCurrent ? n.activeStroke : isReached ? n.doneStroke : p.border;
        ctx.stroke();

        ctx.fillStyle = p.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = '700 13px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
        ctx.fillText(n.title, x + boxW / 2, topY + 24, boxW - 14);

        ctx.fillStyle = isCurrent ? n.activeStroke : p.muted;
        ctx.font = '600 10px "JetBrains Mono", "Noto Sans TC", sans-serif';
        ctx.fillText(n.sub, x + boxW / 2, topY + 41, boxW - 14);

        var chipY = topY + 56;
        var chipH = 25;
        for (var l = 0; l < n.lines.length; l++) {
          drawRoundedRect(ctx, x + 8, chipY + l * (chipH + 6), boxW - 16, chipH, 4);
          ctx.fillStyle = p.surface;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = isCurrent ? n.activeStroke : p.border;
          ctx.stroke();

          ctx.fillStyle = p.ink2;
          ctx.font = '500 10px "JetBrains Mono", "Noto Sans TC", sans-serif';
          ctx.fillText(n.lines[l], x + boxW / 2, chipY + l * (chipH + 6) + 16, boxW - 22);
        }
        ctx.restore();
      }

      ctx.fillStyle = p.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '600 10.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(
        isDestroy
          ? 'DESTROY：依 DAG 逆序拆除所有受 State 追蹤的 GCP 資源'
          : 'LIFECYCLE STAGE ' + (stepIdx + 1) + ' / ' + WORKFLOW_STEPS.length + ' · Core 透過 gRPC 驅動 Provider',
        pad,
        h - 14
      );
    }

    function onStep(idx) {
      currentStep = idx;
      var info = WORKFLOW_STEPS[idx] || WORKFLOW_STEPS[0];
      narStep.textContent = 'STEP ' + (idx + 1) + ' / ' + WORKFLOW_STEPS.length;
      narTitle.textContent = info.title;
      narBadge.textContent = info.badge;
      var tagCls = info.tone === 'ok' ? 'ka-tag--ok' : info.tone === 'warn' ? 'ka-tag--warn' : 'ka-tag--accent';
      narBadge.className = 'ka-tag ' + tagCls;
      narBox.className = 'ka-narrative' + (info.tone ? ' ka-narrative--' + info.tone : '');
      narDesc.textContent = info.desc;
      narImpact.textContent = info.impact;
      logEl.textContent = info.log;
      drawStage(idx);
    }

    window.KA.createPlaybackController({
      container: playbackEl,
      stepCount: WORKFLOW_STEPS.length,
      intervalMs: 3200,
      speeds: [0.75, 1, 1.5],
      onStep: onStep
    });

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
     4. Plan Diff Diagnostic
     ======================================================================== */
  var PLAN_DIFFS = {
    create: {
      summary: 'Plan: 1 to add, 0 to change, 0 to destroy.',
      title: '+ 新增資源（Create）',
      risk: '低風險 · 無影響既有服務',
      riskClass: 'ka-tag--ok',
      explain:
        'Terraform 偵測到 State 中尚無 google_storage_bucket.assets 紀錄，因此計劃呼叫 GCS API 新建一個 GCS Bucket。',
      advice:
        'GCS Bucket 名稱是全域唯一的，實務上建議加上 "${var.project_id}-" 前綴或 random_id 避免撞名導致 apply 失敗。',
      lines: [
        { cls: 'tf-diff-muted', text: '  # google_storage_bucket.assets will be created' },
        { cls: 'tf-diff-add', text: '  + resource "google_storage_bucket" "assets" {' },
        { cls: 'tf-diff-add', text: '      + id                          = (known after apply)' },
        { cls: 'tf-diff-add', text: '      + location                    = "ASIA-EAST1"' },
        { cls: 'tf-diff-add', text: '      + name                        = "my-gcp-demo-app-assets"' },
        { cls: 'tf-diff-add', text: '      + public_access_prevention    = "enforced"' },
        { cls: 'tf-diff-add', text: '      + uniform_bucket_level_access = true' },
        { cls: 'tf-diff-add', text: '    }' }
      ]
    },
    update: {
      summary: 'Plan: 0 to add, 1 to change, 0 to destroy.',
      title: '~ 原地更新（Update in-place）',
      risk: '低風險 · 零停機',
      riskClass: 'ka-tag--ok',
      explain:
        '修改 GCE 主機的 labels 標籤不會改變其底層硬體或磁碟位置，Google Provider 會直接呼叫 PATCH API 原地更新，主機不重開、流量不中斷。',
      advice:
        'PR Review 時看到僅有 ~ 且標示 update in-place 通常最安全；仍要留意如 Firewall rule 或 IAM binding 的即時權限生效影響。',
      lines: [
        { cls: 'tf-diff-muted', text: '  # google_compute_instance.api will be updated in-place' },
        { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "api" {' },
        { cls: 'tf-diff-muted', text: '        id           = "projects/demo/zones/asia-east1-a/instances/api-01"' },
        { cls: 'tf-diff-chg', text: '      ~ labels       = {' },
        { cls: 'tf-diff-chg', text: '          ~ "tier" = "staging" -> "production"' },
        { cls: 'tf-diff-add', text: '          + "team" = "platform"' },
        { cls: 'tf-diff-muted', text: '        }' },
        { cls: 'tf-diff-muted', text: '    }' }
      ]
    },
    replace: {
      summary: 'Plan: 1 to add, 0 to change, 1 to destroy.',
      title: '-/+ 先刪再建（Destroy & Replace）',
      risk: '高風險 · 必定停機且磁碟可能遺失',
      riskClass: 'ka-tag--danger',
      explain:
        'GCP VM 的 zone（可用區）一旦建立就無法原地移動。注意右側的 # forces replacement 標記：Terraform 預設會先徹底刪除舊 VM，再於新 Zone 建出新 VM！',
      advice:
        '只要在 PR 看到非預期的 -/+（特別是在資料庫或有狀態 VM 上），請立刻攔阻並確認是否可改用快照遷移或藍綠切換。',
      lines: [
        { cls: 'tf-diff-rep', text: '  # google_compute_instance.api must be replaced' },
        { cls: 'tf-diff-rep', text: '-/+ resource "google_compute_instance" "api" {' },
        { cls: 'tf-diff-del', text: '      ~ id   = "projects/.../zones/asia-east1-a/instances/api-01" -> (known after apply)' },
        { cls: 'tf-diff-rep', text: '      ~ zone = "asia-east1-a" -> "asia-east1-b" # forces replacement' },
        { cls: 'tf-diff-muted', text: '        name = "api-01"' },
        { cls: 'tf-diff-muted', text: '    }' }
      ]
    },
    cbd: {
      summary: 'Plan: 1 to add, 0 to change, 1 to destroy.',
      title: '+/- 先建新再刪舊（Create Before Destroy）',
      risk: '中風險 · 降低切換中斷時間',
      riskClass: 'ka-tag--warn',
      explain:
        '當資源加上 lifecycle { create_before_destroy = true } 時，替換順序會反轉：Terraform 先建出新版本 Instance Template（搭配 name_prefix 避免同名衝突），待 MIG 切換完成後再刪舊版。',
      advice:
        '注意：若資源名稱寫死（例如 name = "web-01"），先建新資源時會因名稱重複而發生錯誤，必須搭配 name_prefix 使用！',
      lines: [
        { cls: 'tf-diff-rep', text: '  # google_compute_instance_template.api must be replaced' },
        { cls: 'tf-diff-add', text: '+/- resource "google_compute_instance_template" "api" {' },
        { cls: 'tf-diff-del', text: '      ~ id   = "projects/.../global/instanceTemplates/api-20261201" -> (known after apply)' },
        { cls: 'tf-diff-rep', text: '      ~ machine_type = "e2-medium" -> "e2-standard-2" # forces replacement' },
        { cls: 'tf-diff-muted', text: '        name_prefix  = "api-"' },
        { cls: 'tf-diff-muted', text: '    }' }
      ]
    },
    destroy: {
      summary: 'Plan: 0 to add, 0 to change, 1 to destroy.',
      title: '- 刪除資源（Destroy）',
      risk: '注意影響面 · 不可逆移除',
      riskClass: 'ka-tag--danger',
      explain:
        '當某個 resource 區塊從 HCL 被移除或註解掉時，Terraform 會計劃向 GCP 刪除該實體並從 State 移除該條目。',
      advice:
        '若只是「不想讓 Terraform 繼續管它，但想保留 GCP 雲端實體」，千萬別直接刪程式碼，請用第 2 課教的 removed { lifecycle { destroy = false } } 區塊！',
      lines: [
        { cls: 'tf-diff-del', text: '  # google_compute_firewall.legacy_ssh will be destroyed' },
        { cls: 'tf-diff-del', text: '  - resource "google_compute_firewall" "legacy_ssh" {' },
        { cls: 'tf-diff-del', text: '      - allow {' },
        { cls: 'tf-diff-del', text: '          - protocol = "tcp" -> null' },
        { cls: 'tf-diff-del', text: '          - ports    = ["22"] -> null' },
        { cls: 'tf-diff-del', text: '        }' },
        { cls: 'tf-diff-del', text: '      - name = "allow-legacy-ssh" -> null' },
        { cls: 'tf-diff-del', text: '    }' }
      ]
    }
  };

  function initPlanDiffDiagnostic() {
    var btnsWrap = document.getElementById('tf-diff-buttons');
    var summaryEl = document.getElementById('tf-diff-summary-line');
    var codeEl = document.getElementById('tf-diff-code');
    var titleEl = document.getElementById('tf-diff-title');
    var riskEl = document.getElementById('tf-diff-risk-tag');
    var explainEl = document.getElementById('tf-diff-explain');
    var adviceEl = document.getElementById('tf-diff-advice');
    if (!btnsWrap || !codeEl) return;

    var btns = btnsWrap.querySelectorAll('[data-diff]');

    function select(key) {
      var d = PLAN_DIFFS[key];
      if (!d) return;
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-diff') === key);
      }
      summaryEl.textContent = d.summary;
      titleEl.textContent = d.title;
      riskEl.textContent = d.risk;
      riskEl.className = 'ka-tag ' + d.riskClass;
      explainEl.textContent = d.explain;
      adviceEl.textContent = d.advice;
      codeEl.innerHTML = d.lines
        .map(function (ln) {
          return '<span class="tf-diff-line ' + esc(ln.cls) + '">' + esc(ln.text) + '</span>';
        })
        .join('');
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          select(btn.getAttribute('data-diff'));
        });
      })(btns[i]);
    }

    select('create');
  }

  document.addEventListener('DOMContentLoaded', function () {
    initParadigmSimulator();
    initArchInspector();
    initWorkflowPlayer();
    initPlanDiffDiagnostic();
  });
})();
