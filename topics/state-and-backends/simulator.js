/* ==========================================================================
   Lesson 02: State & Remote Backends — Interactive Simulators
   1. 3-Way Reconciliation & Drift Sandbox (Config x State x GCP Reality)
   2. Concurrency & GCS .tflock Animation (HiDPI Canvas + PlaybackController)
   3. Modern State Surgery Decision Tool (import / moved / removed / unlock)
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
     1. 3-Way Reconciliation & Drift Sandbox
     ======================================================================== */
  var BASELINE = {
    hcl: { addr: 'google_compute_instance.web', machine: 'e2-medium', ports: '["443"]', exists: true },
    state: { addr: 'google_compute_instance.web', id: 'vm-web-8412', machine: 'e2-medium', ports: '["443"]', exists: true },
    gcp: { name: 'web-01 (vm-web-8412)', machine: 'e2-medium', ports: '["443"]', exists: true }
  };

  function initDriftSandbox() {
    var scenarioWrap = document.getElementById('tf-drift-scenarios');
    var movedToggle = document.getElementById('tf-moved-toggle');
    var btnPlan = document.getElementById('tf-btn-run-plan');
    var btnRefreshApply = document.getElementById('tf-btn-run-refresh-apply');
    var btnReset = document.getElementById('tf-btn-reset-drift');

    var cardHcl = document.getElementById('tf-card-hcl');
    var cardState = document.getElementById('tf-card-state');
    var cardGcp = document.getElementById('tf-card-gcp');
    var badgeHcl = document.getElementById('tf-badge-hcl');
    var badgeState = document.getElementById('tf-badge-state');
    var badgeGcp = document.getElementById('tf-badge-gcp');
    var kvHcl = document.getElementById('tf-kv-hcl');
    var kvState = document.getElementById('tf-kv-state');
    var kvGcp = document.getElementById('tf-kv-gcp');
    var terminalCmd = document.getElementById('tf-drift-terminal-cmd');
    var planStatus = document.getElementById('tf-drift-plan-status');
    var planOut = document.getElementById('tf-drift-plan-output');
    var callout = document.getElementById('tf-drift-callout');
    var calloutTitle = document.getElementById('tf-drift-callout-title');
    var calloutBody = document.getElementById('tf-drift-callout-body');
    if (!scenarioWrap || !kvHcl || !planOut) return;

    var state = {
      scenario: 'clean',
      hasMoved: false,
      actionMode: 'idle', // 'idle' | 'plan' | 'refresh-apply'
      tfstateVersion: 'v1', // 'v1' | 'v2'
      hcl: Object.assign({}, BASELINE.hcl),
      tfstate: Object.assign({}, BASELINE.state),
      gcp: Object.assign({}, BASELINE.gcp)
    };

    var btns = scenarioWrap.querySelectorAll('[data-drift]');

    function kvRow(k, v, tone) {
      var cls = 'tf-kv-row' + (tone ? ' tf-kv-row--' + tone : '');
      return '<div class="' + cls + '"><span class="tf-kv-row__k">' + esc(k) + '</span><span class="tf-kv-row__v">' + esc(v) + '</span></div>';
    }

    function applyScenario(name) {
      state.scenario = name;
      state.actionMode = 'idle';
      state.tfstateVersion = 'v1';
      state.hcl = Object.assign({}, BASELINE.hcl);
      state.tfstate = Object.assign({}, BASELINE.state);
      state.gcp = Object.assign({}, BASELINE.gcp);

      if (name === 'hcl-change') {
        state.hcl.machine = 'e2-standard-2';
      } else if (name === 'console-drift') {
        state.gcp.ports = '["443", "22"]';
      } else if (name === 'outband-del') {
        state.gcp.exists = false;
        state.gcp.name = '（已於 Console 刪除）';
        state.gcp.machine = 'null';
        state.gcp.ports = 'null';
      } else if (name === 'rename') {
        state.hcl.addr = 'google_compute_instance.api_v2';
      }

      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-drift') === name);
      }
      render();
    }

    function render() {
      var hclChanged = state.hcl.machine !== BASELINE.hcl.machine || state.hcl.addr !== BASELINE.hcl.addr;
      var gcpDrift = !state.gcp.exists || state.gcp.ports !== BASELINE.gcp.ports;
      var isPlan = state.actionMode === 'plan';
      var isRefreshApply = state.actionMode === 'refresh-apply';

      cardHcl.className = 'tf-world-card' + (hclChanged ? ' is-changed' : '');
      cardGcp.className = 'tf-world-card' + (!state.gcp.exists ? ' is-danger' : gcpDrift ? ' is-changed' : ' is-ok');

      var stateCardTone = '';
      var stateBadgeText = '磁碟 / GCS 帳本（v1）';
      var stateBadgeTone = 'ka-tag--info';
      var stateExtraRow = '';

      if (isPlan) {
        if (state.scenario === 'console-drift') {
          stateCardTone = ' is-changed';
          stateBadgeText = '檔案未改（記憶體偵測漂移）';
          stateBadgeTone = 'ka-tag--warn';
          stateExtraRow = kvRow('in_memory_refresh', '["443", "22"]（未寫檔）', 'warn');
        } else if (state.scenario === 'outband-del') {
          stateCardTone = ' is-danger';
          stateBadgeText = '檔案未改（記憶體標記消失）';
          stateBadgeTone = 'ka-tag--danger';
          stateExtraRow = kvRow('in_memory_refresh', 'GCP 404（未寫檔）', 'danger');
        } else if (state.scenario === 'rename' && state.hasMoved) {
          stateCardTone = ' is-ok';
          stateBadgeText = '檔案未改（Plan 預覽搬遷）';
          stateBadgeTone = 'ka-tag--accent';
          stateExtraRow = kvRow('planned_move', '→ api_v2（待 apply 改寫）', 'accent');
        } else {
          stateBadgeText = '檔案未改（v1 唯讀）';
          stateBadgeTone = 'ka-tag--info';
          stateExtraRow = kvRow('tfstate_file', '未寫入（plan 為唯讀）', 'info');
        }
      } else if (isRefreshApply) {
        if (state.scenario === 'console-drift') {
          stateCardTone = ' is-ok';
          stateBadgeText = '已寫入新帳本（v2）';
          stateBadgeTone = 'ka-tag--ok';
          stateExtraRow = kvRow('tfstate_file', '已寫入 v2（GCP 零異動）', 'ok');
        } else if (state.scenario === 'outband-del') {
          stateCardTone = ' is-danger';
          stateBadgeText = '已寫入新帳本（v2）';
          stateBadgeTone = 'ka-tag--danger';
          stateExtraRow = kvRow('tfstate_file', '已寫入 v2（帳本已移除）', 'danger');
        } else {
          stateBadgeText = '無外部漂移（維持 v1）';
          stateBadgeTone = 'ka-tag--info';
          stateExtraRow = kvRow('tfstate_file', '無需改寫（維持 v1）', 'info');
        }
      }

      cardState.className = 'tf-world-card' + stateCardTone;

      badgeHcl.textContent = hclChanged ? '已修改藍圖' : '期望藍圖';
      badgeHcl.className = 'ka-tag ' + (hclChanged ? 'ka-tag--warn' : 'ka-tag--accent');

      badgeState.textContent = stateBadgeText;
      badgeState.className = 'ka-tag ' + stateBadgeTone;

      badgeGcp.textContent = !state.gcp.exists ? '雲端資源遺失' : gcpDrift ? '發生 Drift 漂移' : '健康運作';
      badgeGcp.className = 'ka-tag ' + (!state.gcp.exists ? 'ka-tag--danger' : gcpDrift ? 'ka-tag--warn' : 'ka-tag--ok');

      kvHcl.innerHTML =
        kvRow('resource', state.hcl.addr, state.hcl.addr !== BASELINE.hcl.addr ? 'warn' : '') +
        kvRow('machine_type', state.hcl.machine, state.hcl.machine !== BASELINE.hcl.machine ? 'warn' : '') +
        kvRow('fw_ports', state.hcl.ports, '') +
        kvRow('moved_block', state.hasMoved ? 'web → api_v2' : '無', state.hasMoved ? 'ok' : '');

      kvState.innerHTML =
        kvRow('address', state.tfstate.exists ? state.tfstate.addr : '(removed in v2)', !state.tfstate.exists ? 'danger' : '') +
        kvRow('gcp_id', state.tfstate.exists ? state.tfstate.id : 'null', !state.tfstate.exists ? 'danger' : '') +
        kvRow('machine_type', state.tfstate.exists ? state.tfstate.machine : 'null', '') +
        kvRow('fw_ports', state.tfstate.exists ? state.tfstate.ports : 'null', state.tfstate.ports !== BASELINE.state.ports ? 'warn' : '') +
        stateExtraRow;

      kvGcp.innerHTML =
        kvRow('instance', state.gcp.name, !state.gcp.exists ? 'danger' : '') +
        kvRow('machine_type', state.gcp.machine, !state.gcp.exists ? 'danger' : '') +
        kvRow('fw_ports', state.gcp.ports, state.gcp.ports !== BASELINE.gcp.ports ? 'warn' : '') +
        kvRow('status', state.gcp.exists ? 'RUNNING' : 'NOT_FOUND', !state.gcp.exists ? 'danger' : 'ok');

      if (terminalCmd) {
        terminalCmd.textContent = isRefreshApply
          ? '$ terraform apply -refresh-only 模擬輸出'
          : '$ terraform plan 模擬輸出';
      }

      if (state.actionMode === 'idle') {
        planStatus.textContent = '待執行：點上方按鈕比較 plan 與 apply -refresh-only';
        planOut.innerHTML =
          '<span class="tf-diff-line tf-diff-muted"># 尚未執行任何指令。</span>' +
          '<span class="tf-diff-line tf-diff-muted"># 注意：此時磁碟／GCS 上的 .tfstate 仍停留在 v1，尚未向 GCP API 查證最新現況！</span>';
        callout.className = 'ka-callout ka-callout--info';
        calloutTitle.textContent = '事件已注入，請比較兩種執行模式';
        calloutBody.textContent =
          state.scenario === 'clean'
            ? '目前 Config、State 與 GCP 雲端實況完全一致，可分別點擊「terraform plan（唯讀預覽）」與「apply -refresh-only（只更新 .tfstate）」驗證零異動行為。'
            : '你已經改變了其中一方的狀態。先點「▶ terraform plan（唯讀預覽）」看它如何在不動帳本的情況下算出執行計畫，再點「↻ apply -refresh-only（只更新 .tfstate）」對比真正寫入帳本的差異！';
        return;
      }

      var lines = [];
      if (isPlan) {
        if (state.scenario === 'clean') {
          planStatus.textContent = 'No changes. Infrastructure is up-to-date.';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No changes. Your infrastructure matches the configuration.' }
          ];
          callout.className = 'ka-callout ka-callout--ok';
          calloutTitle.textContent = '三方一致：零異動收斂';
          calloutBody.textContent = 'Refresh 確認 GCP 實況與 State 相同，Config 也沒有新變更，Terraform 不會對 GCP 發出任何寫入請求，.tfstate 檔也維持 v1。';
        } else if (state.scenario === 'hcl-change') {
          planStatus.textContent = 'Plan: 0 to add, 1 to change, 0 to destroy.';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-chg', text: '      ~ machine_type = "e2-medium" -> "e2-standard-2"' },
            { cls: 'tf-diff-muted', text: '    }' }
          ];
          callout.className = 'ka-callout ka-callout--info';
          calloutTitle.textContent = '標準變更流程：Config 帶動雲端更新';
          calloutBody.textContent = '我們只改了 HCL，Refresh 確認雲端與 State 吻合後，Plan 精準產出原地升級計畫（已設定 allow_stopping_for_update = true）。plan 本身對帳本唯讀，待執行 terraform apply 才會升級 VM 並寫入帳本。';
        } else if (state.scenario === 'console-drift') {
          planStatus.textContent = 'Note: Objects have changed outside of Terraform · Plan: 0 to add, 1 to change, 0 to destroy.';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-muted', text: 'google_compute_firewall.https: Refreshing state... [id=allow-https]' },
            { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform（偵測到 Console 手改！）' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_firewall" "https" {' },
            { cls: 'tf-diff-chg', text: '      ~ allow { ports = ["443", "22"] -> ["443"] }  # 簡化示意；Terraform 將把偷偷開啟的 22 Port 關回藍圖規格' },
            { cls: 'tf-diff-muted', text: '    }' }
          ];
          callout.className = 'ka-callout ka-callout--warn';
          calloutTitle.textContent = '偵測到 Config Drift！Terraform 會把線上手改「拉回」藍圖規格';
          calloutBody.textContent = 'Refresh 僅在記憶體偵測到 GCP 多了人為開啟的 22 Port（磁碟／GCS 上的 .tfstate 仍是 v1）。想還原時直接執行 terraform apply 會改回 ["443"]；若確定要保留 22 Port，必須同步修改 HCL 並執行 terraform apply -refresh-only 才會把帳本正式更新（點上方綠色按鈕實測）。';
        } else if (state.scenario === 'outband-del') {
          planStatus.textContent = 'Plan: 1 to add, 0 to change, 0 to destroy.';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-del', text: 'Note: Object has been deleted outside of Terraform（GCP 回報 404 Not Found）' },
            { cls: 'tf-diff-add', text: '  + resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-add', text: '      + name         = "web-01"' },
            { cls: 'tf-diff-add', text: '      + machine_type = "e2-medium"' },
            { cls: 'tf-diff-add', text: '    }' }
          ];
          callout.className = 'ka-callout ka-callout--danger';
          calloutTitle.textContent = '雲端資源遭人誤刪：Plan 記憶體標記消失，並規劃自動補建';
          calloutBody.textContent = 'Terraform 在記憶體快照中標記 vm-web-8412 已消失（磁碟／GCS 上的 .tfstate 檔尚未改動）；比對 HCL 仍宣告需要這台主機，因此 Plan 顯示 + 1 to add。執行 terraform apply 會補建並更新帳本；若改跑 apply -refresh-only 則只會把帳本紀錄移除而不補建。';
        } else if (state.scenario === 'rename') {
          if (state.hasMoved) {
            planStatus.textContent = 'Plan: 0 to add, 0 to change, 0 to destroy.（1 resource moved in plan without downtime）';
            lines = [
              { cls: 'tf-diff-muted', text: 'google_compute_instance.api_v2: Refreshing state... [id=vm-web-8412]' },
              { cls: 'tf-diff-add', text: '  # google_compute_instance.web has moved to google_compute_instance.api_v2' },
              { cls: 'tf-diff-add', text: 'Plan: 0 to add, 0 to change, 0 to destroy. Zero GCP API write calls! 線上 VM 零停機。' }
            ];
            callout.className = 'ka-callout ka-callout--ok';
            calloutTitle.textContent = '加上 moved {} 成功化解重建！Plan 僅預覽位址搬遷';
            calloutBody.textContent = 'moved {} 是在 Plan／Apply 階段執行的位址搬遷（非 Refresh）；目前 plan 僅預覽搬遷計畫，實際執行 terraform apply 後才會把 .tfstate 內的邏輯位址改為 api_v2，對 GCP 零寫入、主機零停機。';
          } else {
            planStatus.textContent = 'Plan: 1 to add, 0 to change, 1 to destroy.（危險！改名變成砍舊建新）';
            lines = [
              { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
              { cls: 'tf-diff-add', text: '  + resource "google_compute_instance" "api_v2" { ... }' },
              { cls: 'tf-diff-del', text: '  - resource "google_compute_instance" "web" { id = "vm-web-8412" -> null }' }
            ];
            callout.className = 'ka-callout ka-callout--danger';
            calloutTitle.textContent = '重構陷阱！未寫 moved {} 導致 Terraform 以為「要刪舊機、建新機」';
            calloutBody.textContent = '因為 Terraform 認的是資源位址（web vs api_v2），直接改名會造成毀滅性停機！試著勾選上方的「加上 moved {} 區塊」再執行一次 terraform plan 看看差異。';
          }
        }
      } else if (isRefreshApply) {
        if (state.scenario === 'clean') {
          planStatus.textContent = 'No changes. Remote objects match the Terraform state.';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No changes. Remote objects match the Terraform state.' }
          ];
          callout.className = 'ka-callout ka-callout--ok';
          calloutTitle.textContent = '無外部漂移：.tfstate 維持 v1';
          calloutBody.textContent = '雲端實況與 .tfstate 完全吻合，因此無需改寫帳本檔案，GCP 也不會被更動。';
        } else if (state.scenario === 'hcl-change') {
          planStatus.textContent = 'No changes. Remote objects match the Terraform state.（略過 HCL 修改）';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No changes. Remote objects match the Terraform state.（-refresh-only 略過 HCL 資源修改）' }
          ];
          callout.className = 'ka-callout ka-callout--info';
          calloutTitle.textContent = '純對帳模式略過 HCL 升規：帳本維持 v1';
          calloutBody.textContent = '-refresh-only 只核對「舊 State vs GCP 現況」並刻意略過 HCL 升規；要升級 VM 請改跑正常 terraform plan → terraform apply。';
        } else if (state.scenario === 'console-drift') {
          planStatus.textContent = 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.（帳本已寫入 v2）';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-muted', text: 'google_compute_firewall.https: Refreshing state... [id=allow-https]' },
            { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_firewall" "https" {' },
            { cls: 'tf-diff-chg', text: '      ~ allow { ports = ["443"] -> ["443", "22"] }' },
            { cls: 'tf-diff-muted', text: '    }' },
            { cls: 'tf-diff-muted', text: 'Would you like to update the Terraform state to snapshot these changes?' },
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.' }
          ];
          callout.className = 'ka-callout ka-callout--warn';
          calloutTitle.textContent = '帳本已升級至 v2（GCP 未受更動）— 記得同步修改 HCL！';
          calloutBody.textContent = '帳本已正式寫入 ["443", "22"]（下游 output／terraform_remote_state 同步更新），GCP 未受更動；但 HCL 仍寫 ["443"]，務必同步改寫 HCL，否則下次正常 terraform apply 仍會把 22 Port 關回去！';
        } else if (state.scenario === 'outband-del') {
          planStatus.textContent = 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.（帳本已移除消失資源）';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
            { cls: 'tf-diff-del', text: '  # google_compute_instance.web has been deleted' },
            { cls: 'tf-diff-muted', text: 'Would you like to update the Terraform state to snapshot these changes?' },
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.' }
          ];
          callout.className = 'ka-callout ka-callout--danger';
          calloutTitle.textContent = '帳本已確認移除消失的 vm-web-8412（GCP 不會自動補建）';
          calloutBody.textContent = 'v2 帳本已正式反映雲端資源不存在。要復原主機可接著跑正常 terraform apply 補建，不再需要則刪除對應 HCL 區塊。';
        } else if (state.scenario === 'rename') {
          planStatus.textContent = 'No changes. Remote objects match the Terraform state.（維持 v1）';
          lines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No drift detected on GCP object vm-web-8412.' }
          ];
          callout.className = 'ka-callout ka-callout--info';
          calloutTitle.textContent = '資源改名非外部雲端漂移：維持 v1 帳本';
          calloutBody.textContent = '資源改名屬於 HCL 結構重構而非外部雲端漂移，請勾選 moved {} 並以正常 terraform plan → terraform apply 完成零停機帳本搬遷。';
        }
      }

      planOut.innerHTML = lines
        .map(function (ln) {
          return '<span class="tf-diff-line ' + esc(ln.cls) + '">' + esc(ln.text) + '</span>';
        })
        .join('');
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          applyScenario(btn.getAttribute('data-drift'));
        });
      })(btns[i]);
    }

    if (movedToggle) {
      movedToggle.addEventListener('change', function () {
        state.hasMoved = movedToggle.checked;
        render();
      });
    }

    if (btnPlan) {
      btnPlan.addEventListener('click', function () {
        state.actionMode = 'plan';
        state.tfstateVersion = 'v1';
        state.tfstate = Object.assign({}, BASELINE.state);
        render();
      });
    }

    if (btnRefreshApply) {
      btnRefreshApply.addEventListener('click', function () {
        state.actionMode = 'refresh-apply';
        state.tfstateVersion = 'v1';
        state.tfstate = Object.assign({}, BASELINE.state);
        if (state.scenario === 'console-drift') {
          state.tfstate.ports = state.gcp.ports;
          state.tfstateVersion = 'v2';
        } else if (state.scenario === 'outband-del') {
          state.tfstate.exists = false;
          state.tfstateVersion = 'v2';
        }
        render();
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', function () {
        state.hasMoved = false;
        if (movedToggle) movedToggle.checked = false;
        applyScenario('clean');
      });
    }

    applyScenario('clean');
  }

  /* ========================================================================
     2. GCS Remote Backend Concurrency & Lock Animation
     ======================================================================== */
  var LOCK_STEPS = {
    unsafe: [
      {
        title: 'Step 1 · 兩位工程師同時從本機/無鎖 State 讀取 v1',
        badge: '1 / 5 · 併發起點',
        tone: '',
        desc: '工程師 A 要新增 Firewall 規則，工程師 B 同時要建一個 GCS Bucket。兩人在同一個時間點讀取了「還沒有鎖定保護」的 State v1。',
        impact: '隱患開始：兩邊手上的基準狀態（Base State）都是 v1，彼此完全不知道對方也在跑 apply。',
        log: '[t=0s] Engineer A & B both read state v1 (3 resources). No lock acquired!'
      },
      {
        title: 'Step 2 · 兩人各自呼叫 GCP API 建立資源',
        badge: '2 / 5 · 各自寫入雲端',
        tone: 'warn',
        desc: 'A 在 GCP 上建好了 Firewall；幾乎同一時間，B 也在 GCP 上建好了新的 Bucket。GCP 雲端現在其實有 5 個資源了。',
        impact: '危機逼近：GCP 上的真實資源與兩人接下來要寫回的 State 準備脫鉤。',
        log: '[t=4s] A created fw-rule on GCP; B created gcs-bucket on GCP.'
      },
      {
        title: 'Step 3 · 工程師 A 率先寫回 State v2（含 Firewall）',
        badge: '3 / 5 · 第一筆寫入',
        tone: '',
        desc: '工程師 A 執行結束，把「原有 3 個 ＋ Firewall」共 4 個資源寫進 State 成為 v2。到這一秒為止看似一切正常。',
        impact: '此時 State v2 記錄了 4 個資源，但工程師 B 記憶體裡的舊帳本只有「原有 3 個」。',
        log: '[t=7s] A wrote state v2 (3 base + fw-rule = 4 resources).'
      },
      {
        title: 'Step 4 · 工程師 B 完成後直接覆寫成 State v3（遺失 Firewall！）',
        badge: '4 / 5 · State Corruption',
        tone: 'danger',
        desc: '工程師 B 拿著舊基準 v1 加上自己的 Bucket 寫回檔案，直接把 A 剛寫進去的 Firewall 紀錄徹底覆寫抹除！',
        impact: '災難發生：GCP 裡明明有 Firewall，但 State 帳本完全不記得它了——變成無法追蹤管理的孤兒資源！',
        log: '[t=9s] ERROR: B overwrote state with (3 base + bucket). A\'s fw-rule LOST from state!'
      },
      {
        title: 'Step 5 · 後續協作全面錯亂：撞名失敗與資源失控',
        badge: '5 / 5 · 無法復原風險',
        tone: 'danger',
        desc: '下一次 A 再跑 apply 時，Terraform 看帳本以為 Firewall 不存在又試圖重開（因名稱重複發生錯誤）；更糟的是若兩人互刪資源，會把關鍵帳本永久洗掉。',
        impact: '結論：只要超過 1 個人或有 CI/CD，就絕對不能使用沒有 Lock 保護的本機或無鎖定儲存。',
        log: '[t=15s] Next plan fails: google_compute_firewall already exists (orphaned in GCP).'
      }
    ],
    gcs: [
      {
        title: 'Step 1 · 工程師 A 執行 apply，GCS 原生產生 default.tflock',
        badge: '1 / 5 · 原子取得鎖定',
        tone: '',
        desc: '工程師 A 發起 terraform apply，GCS Backend 利用 GCS 物件寫入的「ifGenerationMatch=0」（XML API 標頭為 x-goog-if-generation-match: 0）強一致性條件，在 Bucket 內原子性建立 default.tflock。',
        impact: '優勢：Google Cloud Storage 原生支援鎖定，完全不需額外維護 DynamoDB 或其他資料庫！',
        log: '[t=0s] A acquired GCS lock: gs://tf-state-prod/app/default.tflock (Lock ID: 98f1-4a2b)'
      },
      {
        title: 'Step 2 · 工程師 B 同時執行 apply，立即被 GCS Lock 擋下',
        badge: '2 / 5 · 併發安全阻擋',
        tone: 'warn',
        desc: '2 秒後工程師 B 也執行 apply。Terraform Core 嘗試寫入同一顆 default.tflock 時遭 GCS 拒絕，B 立刻看到 Error acquiring the state lock 與鎖定者資訊（誰、何時鎖的）並安全退出。',
        impact: '零碰撞：B 還沒碰觸 GCP API 也不會覆寫檔案，徹底阻絕 Race Condition。',
        log: '[t=2s] B blocked: Error acquiring the state lock (Locked by: engineer-a@corp, ID: 98f1-4a2b)'
      },
      {
        title: 'Step 3 · A 套用完成寫入 State v2，GCS Versioning 自動保留 v1',
        badge: '3 / 5 · 版本留存與寫入',
        tone: 'ok',
        desc: 'A 安全在 GCP 建立 Firewall 後，將完整 State v2 寫入 GCS。因為 Bucket 開啟了 Object Versioning，舊版 v1 也會自動被封存保留以備隨時復原。',
        impact: '雙重保險：鎖定防止寫入衝突，Versioning 則防止人為誤刪或毀損時能快速復原。',
        log: '[t=7s] A committed state v2 (v1 archived by GCS Object Versioning).'
      },
      {
        title: 'Step 4 · A 結束後自動刪除 .tflock 釋放鎖定',
        badge: '4 / 5 · 自動解鎖',
        tone: 'ok',
        desc: 'apply 流程結束，Terraform 自動移除 gs://tf-state-prod/app/default.tflock，通知 Bucket 目前已開放下一位成員或 CI Job 存取。',
        impact: '提醒：正常狀況下絕對禁止隨意人工強制刪除 .tflock，必須等鎖定持有者結束。',
        log: '[t=8s] A released GCS lock (default.tflock deleted cleanly).'
      },
      {
        title: 'Step 5 · B 重新執行，讀到最新 State v2 並安全疊加為 v3',
        badge: '5 / 5 · 一致性流程',
        tone: 'ok',
        desc: 'B 重新發起 apply 並成功取得新鎖定，這次他讀到的是包含 Firewall 的最新 v2！接著安全建置 Bucket 並產出完美的 State v3（完整追蹤所有 5 個資源）。',
        impact: '結果：團隊與 CI/CD 排隊依序收斂，GCP 實況與 State 帳本 100% 吻合。',
        log: '[t=14s] B acquired lock, read v2, added bucket -> committed clean state v3 (5 resources)!'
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

  function drawLineArrow(ctx, x1, y1, x2, y2, color, label, palette) {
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
      ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
      var tw = Math.ceil(ctx.measureText(label).width);
      var pw = tw + 10;
      var ph = 18;
      var mx = (x1 + x2) / 2 - pw / 2;
      var my = (y1 + y2) / 2 - ph / 2;
      drawRoundedRect(ctx, mx, my, pw, ph, 4);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx + pw / 2, my + ph / 2 + 0.5);
    }
    ctx.restore();
  }

  function initGcsLockPlayer() {
    var modeGroup = document.getElementById('tf-lock-mode-group');
    var playbackEl = document.getElementById('tf-lock-playback');
    var canvas = document.getElementById('tf-lock-canvas');
    var narBox = document.getElementById('tf-lock-nar-box');
    var narStep = document.getElementById('tf-lock-nar-step');
    var narTitle = document.getElementById('tf-lock-nar-title');
    var narBadge = document.getElementById('tf-lock-nar-badge');
    var narDesc = document.getElementById('tf-lock-nar-desc');
    var narImpact = document.getElementById('tf-lock-nar-impact');
    var logEl = document.getElementById('tf-lock-log');
    if (!playbackEl || !canvas || !window.KA) return;

    var mode = 'gcs';
    var currentStep = 0;

    function drawStage(stepIdx) {
      var parentW = (canvas.parentElement && canvas.parentElement.clientWidth) || canvas.clientWidth || 640;
      var isMobile = parentW < 620;
      var logicalH = isMobile ? 350 : 255;
      var setup = window.KA.setupHiDPICanvas(canvas, logicalH);
      if (!setup || !setup.ctx) return;
      var ctx = setup.ctx;
      var w = setup.width;
      var h = setup.height;
      var p = window.KA.getPalette();

      ctx.clearRect(0, 0, w, h);

      var isGcs = mode === 'gcs';

      // Node labels by step & mode
      var aSub = isGcs
        ? stepIdx === 0
          ? '取得 .tflock 鎖定'
          : stepIdx <= 2
          ? '持有鎖定 · 套用中'
          : '已釋放鎖定 ✓'
        : stepIdx === 0
        ? '讀取 State v1'
        : stepIdx === 1
        ? '在 GCP 建立 Firewall'
        : stepIdx === 2
        ? '寫回 State v2（含 Firewall）'
        : '已被 B 覆寫紀錄！';

      var bSub = isGcs
        ? stepIdx === 1 || stepIdx === 2
          ? '遭 Lock 拒絕（Block）'
          : stepIdx === 3
          ? '等待解鎖重試'
          : stepIdx === 4
          ? '讀 v2 → 寫 v3 ✓'
          : '準備執行 apply'
        : stepIdx === 0
        ? '同時讀取 State v1'
        : stepIdx <= 2
        ? '拿舊 v1 建 Bucket'
        : '覆寫 v2 造成毀損！';

      var stateSub = isGcs
        ? stepIdx < 2
          ? 'v1 (Locked by A)'
          : stepIdx === 2
          ? 'v2（v1 已進 Versioning）'
          : stepIdx === 3
          ? 'v2（.tflock 已移除）'
          : 'v3 · 完整 5 資源 ✓'
        : stepIdx < 2
        ? 'v1（3 資源 · 無鎖保護）'
        : stepIdx === 2
        ? 'v2（暫含 fw-rule）'
        : 'v3 毀損！（遺失 fw-rule）';

      if (isMobile) {
        var mPad = 12;
        var mW = w - mPad * 2;
        var mAStroke = !isGcs && stepIdx >= 3 ? p.warn : p.ok;
        var mAFill = !isGcs && stepIdx >= 3 ? p.warnSoft : p.okSoft;
        var mBStroke = isGcs ? (stepIdx === 1 || stepIdx === 2 ? p.danger : stepIdx === 4 ? p.ok : p.warn) : stepIdx >= 3 ? p.danger : p.warn;
        var mBFill = isGcs ? (stepIdx === 1 || stepIdx === 2 ? p.dangerSoft : stepIdx === 4 ? p.okSoft : p.warnSoft) : stepIdx >= 3 ? p.dangerSoft : p.warnSoft;
        var boxes = [
          { title: 'Engineer A（新增 Firewall）', sub: aSub, stroke: mAStroke, fill: mAFill },
          {
            title: isGcs ? 'GCS Backend（default.tflock）' : '無鎖 State 檔案（覆寫危機）',
            sub: stateSub,
            stroke: !isGcs && stepIdx >= 3 ? p.danger : p.accent,
            fill: !isGcs && stepIdx >= 3 ? p.dangerSoft : p.accentSoft
          },
          {
            title: 'Engineer B（新增 GCS Bucket）',
            sub: bSub,
            stroke: mBStroke,
            fill: mBFill
          }
        ];

        for (var i = 0; i < boxes.length; i++) {
          var by = 14 + i * 108;
          drawRoundedRect(ctx, mPad, by, mW, 76, 8);
          ctx.fillStyle = boxes[i].fill;
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = boxes[i].stroke;
          ctx.stroke();

          ctx.fillStyle = p.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.font = '700 12.5px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
          ctx.fillText(boxes[i].title, mPad + 12, by + 28, mW - 24);

          ctx.fillStyle = boxes[i].stroke;
          ctx.font = '600 11px "JetBrains Mono", "Noto Sans TC", sans-serif';
          ctx.fillText(boxes[i].sub, mPad + 12, by + 52, mW - 24);
        }

        drawLineArrow(ctx, w / 2, 90, w / 2, 122, mAStroke, 'A', p);
        drawLineArrow(ctx, w / 2, 230, w / 2, 198, mBStroke, 'B', p);
        return;
      }

      // Desktop layout: Engineer A (top-left), Engineer B (bottom-left), Backend Box (right)
      var pad = 20;
      var leftW = Math.floor(w * 0.34);
      var rightX = pad + leftW + Math.max(88, Math.floor(w * 0.14));
      var rightW = w - rightX - pad;

      // Engineer A
      var aStroke = !isGcs && stepIdx >= 3 ? p.warn : p.ok;
      var aFill = !isGcs && stepIdx >= 3 ? p.warnSoft : p.okSoft;
      drawRoundedRect(ctx, pad, 24, leftW, 82, 8);
      ctx.fillStyle = aFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = aStroke;
      ctx.stroke();

      ctx.fillStyle = p.ink;
      ctx.textAlign = 'left';
      ctx.font = '700 13px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
      ctx.fillText('Engineer A（新增 Firewall）', pad + 14, 52, leftW - 24);
      ctx.fillStyle = aStroke;
      ctx.font = '600 11px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(aSub, pad + 14, 78, leftW - 24);

      // Engineer B
      var bBlocked = isGcs && (stepIdx === 1 || stepIdx === 2);
      var bDone = isGcs && stepIdx === 4;
      var bCrash = !isGcs && stepIdx >= 3;
      var bStroke = bBlocked || bCrash ? p.danger : bDone ? p.ok : p.warn;
      var bFill = bBlocked || bCrash ? p.dangerSoft : bDone ? p.okSoft : p.warnSoft;
      drawRoundedRect(ctx, pad, 140, leftW, 82, 8);
      ctx.fillStyle = bFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = bStroke;
      ctx.stroke();

      ctx.fillStyle = p.ink;
      ctx.font = '700 13px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
      ctx.fillText('Engineer B（新增 Bucket）', pad + 14, 168, leftW - 24);
      ctx.fillStyle = bStroke;
      ctx.font = '600 11px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(bSub, pad + 14, 194, leftW - 24);

      // Right Backend Box
      var rStroke = !isGcs && stepIdx >= 3 ? p.danger : p.accent;
      var rFill = !isGcs && stepIdx >= 3 ? p.dangerSoft : p.surface;
      drawRoundedRect(ctx, rightX, 24, rightW, 198, 10);
      ctx.fillStyle = rFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rStroke;
      ctx.stroke();

      ctx.fillStyle = p.ink;
      ctx.textAlign = 'center';
      ctx.font = '700 13.5px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
      ctx.fillText(isGcs ? 'GCS Remote Backend' : '無鎖共享 State 檔', rightX + rightW / 2, 54, rightW - 24);

      ctx.fillStyle = rStroke;
      ctx.font = '600 11px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(stateSub, rightX + rightW / 2, 76, rightW - 24);

      // Inner sub-boxes in Backend
      var subX = rightX + 16;
      var subW = rightW - 32;
      drawRoundedRect(ctx, subX, 96, subW, 44, 6);
      ctx.fillStyle = isGcs ? (stepIdx <= 2 ? p.warnSoft : p.okSoft) : p.dangerSoft;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = isGcs ? (stepIdx <= 2 ? p.warnBorder : p.okBorder) : p.dangerBorder;
      ctx.stroke();
      ctx.fillStyle = p.ink;
      ctx.font = '600 11px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(
        isGcs
          ? stepIdx <= 2
            ? '🔒 default.tflock（A 持有）'
            : '🔓 .tflock 已釋放'
          : '⚠️ 沒有 .tflock 鎖機制',
        rightX + rightW / 2,
        122,
        subW - 14
      );

      drawRoundedRect(ctx, subX, 152, subW, 50, 6);
      ctx.fillStyle = p.recessed;
      ctx.fill();
      ctx.strokeStyle = p.border;
      ctx.stroke();
      ctx.fillStyle = p.ink2;
      ctx.font = '500 10.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(
        isGcs
          ? stepIdx >= 2
            ? 'GCS Versioning：保留 v1 歷史快照'
            : 'GCS Versioning：待寫入新世代'
          : stepIdx >= 3
          ? 'v2 紀錄遭 B 蓋掉 · 無法復原！'
          : '無歷史版本保護',
        rightX + rightW / 2,
        181,
        subW - 14
      );

      // Arrows
      drawLineArrow(
        ctx,
        pad + leftW + 4,
        65,
        rightX - 4,
        85,
        aStroke,
        isGcs ? (stepIdx === 0 ? 'lock' : stepIdx === 2 ? 'write v2' : stepIdx >= 3 ? 'unlock' : 'apply') : stepIdx === 0 ? 'read v1' : stepIdx === 1 ? 'apply GCP' : 'write v2',
        p
      );
      drawLineArrow(
        ctx,
        pad + leftW + 4,
        181,
        rightX - 4,
        165,
        bStroke,
        isGcs ? (bBlocked ? '✕ locked' : bDone ? 'write v3' : 'try lock') : stepIdx === 0 ? 'read v1' : stepIdx <= 2 ? 'apply GCP' : 'overwrite!',
        p
      );
    }

    function onStep(idx) {
      currentStep = idx;
      var list = LOCK_STEPS[mode] || LOCK_STEPS.gcs;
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
      stepCount: 5,
      intervalMs: 3200,
      speeds: [0.75, 1, 1.5],
      onStep: onStep
    });

    if (modeGroup) {
      var modeBtns = modeGroup.querySelectorAll('[data-lock-mode]');
      for (var i = 0; i < modeBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            mode = btn.getAttribute('data-lock-mode');
            for (var j = 0; j < modeBtns.length; j++) {
              modeBtns[j].classList.toggle('is-active', modeBtns[j] === btn);
            }
            ctrl.pause();
            ctrl.goTo(0, 'mode');
          });
        })(modeBtns[i]);
      }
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
     3. Modern State Surgery Decision Tool
     ======================================================================== */
  var SURGERY_CASES = {
    import: {
      title: '1. 把 GCP Console 早就存在的資源納管進 Terraform',
      badge: '推薦：import {} 宣告式納管（Terraform 1.5+）',
      badgeClass: 'ka-tag--ok',
      desc: '過去只能跑終端機指令 terraform import，過程無法 Code Review。現代 Terraform 只需寫一塊 import {} 區塊，搭配 plan -generate-config-out=generated.tf 還能自動產生對應的 HCL！',
      modern: 'import {} 區塊進 Git → terraform plan 預覽 → apply 完成後再刪掉 import 區塊',
      legacy: 'terraform import google_compute_network.legacy projects/demo/global/networks/default',
      filename: 'import.tf',
      code:
        'import {\n' +
        '  to = google_storage_bucket.legacy_uploads\n' +
        '  id = "my-gcp-demo-legacy-uploads"\n' +
        '}\n\n' +
        '# 執行這行可讓 Terraform 自動產生對應 HCL 供審查：\n' +
        '# $ terraform plan -generate-config-out=generated_bucket.tf'
    },
    moved: {
      title: '2. 資源改名或重構搬進 Module，但絕不能停機重建',
      badge: '推薦：moved {} 零停機搬遷（Terraform 1.1+）',
      badgeClass: 'ka-tag--ok',
      desc: '直接更改 resource 名稱或把它搬進 module.network，Terraform 預設會先刪舊再建新。寫一塊 moved {} 放在程式碼裡，團隊所有環境都會在下次 apply 時平滑無痛自動改寫 State 位址。',
      modern: 'moved {} 區塊寫進 PR → Plan 清楚顯示 "has moved to" 且 0 雲端寫入',
      legacy: 'terraform state mv google_compute_network.vpc module.network.google_compute_network.this',
      filename: 'refactoring.tf',
      code:
        'moved {\n' +
        '  from = google_compute_subnetwork.web\n' +
        '  to   = module.vpc.google_compute_subnetwork.subnets["web"]\n' +
        '}'
    },
    removed: {
      title: '3. 不再讓 Terraform 管某資源，但要「保留」GCP 雲端實體',
      badge: '推薦：removed {} 區塊（Terraform 1.7+）',
      badgeClass: 'ka-tag--warn',
      desc: '例如想把某個 GKE Workload 交棒給 Argo CD 管理，或想保留共享資料庫與 GCS Bucket 不再受特定專案週期影響。如果直接刪掉 resource 區塊會害 GCP 實體被砍！用 removed { lifecycle { destroy = false } } 可乾淨從 State 移出而不破壞雲端。',
      modern: 'removed {} ＋ lifecycle { destroy = false }，有完整 PR 審查紀錄',
      legacy: 'terraform state rm google_storage_bucket.shared_data',
      filename: 'detach.tf',
      code:
        'removed {\n' +
        '  from = google_storage_bucket.shared_data\n\n' +
        '  lifecycle {\n' +
        '    destroy = false # 關鍵：只從 State 移除，保留 GCP Bucket！\n' +
        '  }\n' +
        '}'
    },
    unlock: {
      title: '4. CI Runner 突然斷電當機，GCS 留下卡死的 .tflock',
      badge: '緊急處置：確認無執行中任務後 force-unlock',
      badgeClass: 'ka-tag--danger',
      desc: '若執行中行程意外被 kill -9 或網路斷線，來不及清除 default.tflock，後續人員就會一直被鎖住。確認所有 CI 工作流與同事都沒有在跑 apply 後，再使用錯誤訊息提供的 Lock ID 解鎖。',
      modernLabel: '前置確認步驟（緊急人工處置）',
      legacyLabel: '操作禁忌與注意事項',
      hint: '僅於終端機緊急執行（勿進 Git PR）',
      modern: '先查 GitHub Actions / Cloud Build 執行清單確認無人運作，再執行指令解鎖',
      legacy: '不可直接跑進 GCS Console 亂刪其他檔案，只透過官方 Lock ID 解鎖',
      filename: 'emergency-unlock.sh',
      code:
        '# 1. 先查看錯誤訊息顯示的 Lock Info (Who, Created, ID)\n' +
        '# 2. 再三確認該 CI Job 已經完全中止！\n' +
        'terraform force-unlock 98f1a4b2-0c3d-4e99-8871-abc123456789'
    }
  };

  function initSurgeryTool() {
    var menu = document.getElementById('tf-surgery-menu');
    var titleEl = document.getElementById('tf-surg-title');
    var badgeEl = document.getElementById('tf-surg-badge');
    var descEl = document.getElementById('tf-surg-desc');
    var modernLabelEl = document.getElementById('tf-surg-modern-label');
    var legacyLabelEl = document.getElementById('tf-surg-legacy-label');
    var hintEl = document.getElementById('tf-surg-hint');
    var modernEl = document.getElementById('tf-surg-modern');
    var legacyEl = document.getElementById('tf-surg-legacy');
    var fileEl = document.getElementById('tf-surg-filename');
    var codeEl = document.getElementById('tf-surg-code');
    if (!menu || !titleEl) return;

    var btns = menu.querySelectorAll('[data-surgery]');

    function select(key) {
      var s = SURGERY_CASES[key];
      if (!s) return;
      for (var i = 0; i < btns.length; i++) {
        var isMatch = btns[i].getAttribute('data-surgery') === key;
        btns[i].classList.toggle('is-active', isMatch);
        btns[i].setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      }
      titleEl.textContent = s.title;
      badgeEl.textContent = s.badge;
      badgeEl.className = 'ka-tag tf-wrap-tag ' + s.badgeClass;
      descEl.textContent = s.desc;
      if (modernLabelEl) modernLabelEl.textContent = s.modernLabel || '現代宣告式寫法（可進 PR Review）';
      if (legacyLabelEl) legacyLabelEl.textContent = s.legacyLabel || '傳統 CLI 對照';
      if (hintEl) hintEl.textContent = s.hint || '複製並隨 Git PR 送審';
      modernEl.textContent = s.modern;
      legacyEl.textContent = s.legacy;
      fileEl.textContent = s.filename;
      codeEl.textContent = s.code;
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          select(btn.getAttribute('data-surgery'));
        });
      })(btns[i]);
    }

    select('import');
  }

  document.addEventListener('DOMContentLoaded', function () {
    initDriftSandbox();
    initGcsLockPlayer();
    initSurgeryTool();
  });
})();
