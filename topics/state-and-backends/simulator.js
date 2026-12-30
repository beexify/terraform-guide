/* ==========================================================================
   Chapter 2: State & Remote Backends — Interactive Simulators
   1. Apply vs Apply -refresh-only Visualizer (.tf / .tfstate / Resource)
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
     1. Apply vs Apply -refresh-only Visualizer
     ======================================================================== */
  var BASE = {
    addr: 'google_compute_instance.web',
    id: 'vm-web-8412',
    newId: 'vm-web-9527',
    machine: 'e2-medium',
    upgradedMachine: 'e2-standard-2',
    tags: '["https-server"]',
    driftedTags: '["https-server", "allow-ssh"]',
    status: 'RUNNING'
  };

  var SCENARIOS = {
    'console-drift': {
      label: 'Console 手改漂移',
      tf: { machine: BASE.machine, tags: BASE.tags },
      state: { exists: true, serial: 'v1', id: BASE.id, machine: BASE.machine, tags: BASE.tags },
      gcp: { exists: true, id: BASE.id, machine: BASE.machine, tags: BASE.driftedTags, status: BASE.status }
    },
    'hcl-change': {
      label: '修改 .tf 升規',
      tf: { machine: BASE.upgradedMachine, tags: BASE.tags },
      state: { exists: true, serial: 'v1', id: BASE.id, machine: BASE.machine, tags: BASE.tags },
      gcp: { exists: true, id: BASE.id, machine: BASE.machine, tags: BASE.tags, status: BASE.status }
    },
    'outband-del': {
      label: 'Console 誤刪 VM',
      tf: { machine: BASE.machine, tags: BASE.tags },
      state: { exists: true, serial: 'v1', id: BASE.id, machine: BASE.machine, tags: BASE.tags },
      gcp: { exists: false, id: 'null', machine: 'null', tags: 'null', status: 'NOT_FOUND' }
    },
    'mixed-both': {
      label: '同時改 .tf ＋ 漂移',
      tf: { machine: BASE.upgradedMachine, tags: BASE.tags },
      state: { exists: true, serial: 'v1', id: BASE.id, machine: BASE.machine, tags: BASE.tags },
      gcp: { exists: true, id: BASE.id, machine: BASE.machine, tags: BASE.driftedTags, status: BASE.status }
    }
  };

  function getScenarioSnapshot(scenarioKey, cmd, phase) {
    var sc = SCENARIOS[scenarioKey] || SCENARIOS['console-drift'];
    var isRefreshOnly = cmd === 'refresh-only';
    var hasDrift = scenarioKey === 'console-drift' || scenarioKey === 'outband-del' || scenarioKey === 'mixed-both';
    var hasHclDiff = scenarioKey === 'hcl-change' || scenarioKey === 'mixed-both';
    var hasPrompt = isRefreshOnly ? hasDrift : true;
    var effectivePhase = phase === 'after-no' && !hasPrompt ? 'pre-yes' : phase;

    var tf = {
      machine: sc.tf.machine,
      tags: sc.tf.tags,
      cardTone: '',
      badgeText: '期望藍圖',
      badgeTone: 'ka-tag--accent',
      rowTones: { machine: hasHclDiff ? 'accent' : '', tags: '' },
      footTone: '',
      footText: hasHclDiff ? '已人工修改 machine_type 為 e2-standard-2，等待套用。' : '維持原始宣告設定，尚未執行任何指令。',
      nodeSub: hasHclDiff ? 'machine: e2-standard-2' : 'tags: ["https-server"]',
      arrow: null
    };

    var st = {
      exists: sc.state.exists,
      serial: sc.state.serial,
      id: sc.state.id,
      machine: sc.state.machine,
      tags: sc.state.tags,
      cardTone: '',
      badgeText: '磁碟 / GCS（v1）',
      badgeTone: 'ka-tag--info',
      rowTones: { id: '', machine: '', tags: '' },
      extraRow: null,
      footTone: '',
      footText: '停留在上次套用的 v1 快照，尚未查證雲端。',
      nodeSub: 'v1 · ' + sc.state.id,
      arrow: null
    };

    var gcp = {
      exists: sc.gcp.exists,
      id: sc.gcp.id,
      machine: sc.gcp.machine,
      tags: sc.gcp.tags,
      status: sc.gcp.status,
      cardTone: !sc.gcp.exists ? 'is-danger' : hasDrift ? 'is-changed' : 'is-ok',
      badgeText: !sc.gcp.exists ? '資源已消失 (404)' : hasDrift ? '發生外部漂移' : '與帳本一致',
      badgeTone: !sc.gcp.exists ? 'ka-tag--danger' : hasDrift ? 'ka-tag--warn' : 'ka-tag--ok',
      rowTones: {
        id: !sc.gcp.exists ? 'danger' : '',
        machine: !sc.gcp.exists ? 'danger' : '',
        tags: !sc.gcp.exists ? 'danger' : hasDrift ? 'warn' : '',
        status: !sc.gcp.exists ? 'danger' : 'ok'
      },
      footTone: !sc.gcp.exists ? 'danger' : hasDrift ? 'warn' : '',
      footText: !sc.gcp.exists
        ? 'VM 已在 GCP Console 誤刪，API 將回傳 404。'
        : hasDrift
        ? '工程師在 Console 手動多加了 "allow-ssh" 標籤。'
        : '雲端實體與 v1 帳本完全相符。',
      nodeSub: !sc.gcp.exists ? 'NOT_FOUND (404)' : hasDrift ? 'tags 多出 allow-ssh' : sc.gcp.machine + ' · RUNNING',
      arrow: null
    };

    var core = {
      cmdText: isRefreshOnly ? '$ terraform apply -refresh-only' : '$ terraform apply',
      badge: '尚未啟動',
      tone: 'neutral',
      showMemoryPill: false,
      memoryText: ''
    };

    var gapBadges = [];
    var terminalStatus = '執行前：尚未讀取雲端與帳本';
    var terminalLines = [];
    var calloutTone = 'info';
    var calloutTitle = '';
    var calloutBody = '';

    // BEFORE phase
    if (effectivePhase === 'before') {
      if (scenarioKey === 'console-drift') {
        gapBadges.push({ from: 1, to: 2, text: '⚠ 漂移落差', tone: 'warn' });
      } else if (scenarioKey === 'hcl-change') {
        gapBadges.push({ from: 0, to: 1, text: '✎ 藍圖差異', tone: 'accent' });
      } else if (scenarioKey === 'outband-del') {
        gapBadges.push({ from: 1, to: 2, text: '✕ 雲端消失', tone: 'danger' });
      } else if (scenarioKey === 'mixed-both') {
        gapBadges.push({ from: 0, to: 1, text: '✎ 升規差異', tone: 'accent' });
        gapBadges.push({ from: 1, to: 2, text: '⚠ 漂移落差', tone: 'warn' });
      }

      terminalLines = [
        { cls: 'tf-diff-muted', text: '# 尚未執行指令：.tf、.tfstate (v1) 與 GCP Resource 處於初始落差狀態。' },
        { cls: 'tf-diff-muted', text: '# 點擊「▶ 執行指令（進入 yes 前）」或切換指令比較兩種模式的差異。' }
      ];
      calloutTone = scenarioKey === 'outband-del' ? 'danger' : hasDrift ? 'warn' : 'info';
      calloutTitle = '初始狀態：' + sc.label;
      calloutBody =
        scenarioKey === 'console-drift'
          ? 'GCP 上的 VM 被人在 Console 多加了 "allow-ssh"，但 .tf 與 .tfstate (v1) 都還只記錄 ["https-server"]。'
          : scenarioKey === 'hcl-change'
          ? '你已在 .tf 把 machine_type 改成 e2-standard-2，但 .tfstate (v1) 與 GCP Resource 仍是 e2-medium。'
          : scenarioKey === 'outband-del'
          ? 'VM 已在 Console 被誤刪，但 .tf 仍宣告需要這台主機，.tfstate (v1) 也還留著舊紀錄 vm-web-8412。'
          : '同時發生兩件事：.tf 改了升規 (e2-standard-2)，而且 GCP Console 又多了手改標籤 "allow-ssh"。';
    }

    // PRE-YES phase
    if (effectivePhase === 'pre-yes') {
      core.showMemoryPill = true;
      if (!isRefreshOnly) {
        core.badge = 'yes 前 · 唯讀預覽中';
        core.tone = 'info';
        core.memoryText = '記憶體快照：已查雲端現況並算出變更預覽';
        tf.cardTone = 'is-info';
        tf.badgeText = '唯讀讀取';
        tf.badgeTone = 'ka-tag--info';
        tf.footTone = 'info';
        tf.footText = 'Terraform 讀取期望規格作為比對目標，不改寫檔案。';
        tf.arrow = { dir: 'up', label: '↑ 讀取藍圖', tone: 'info', dashed: false };

        st.cardTone = 'is-info';
        st.badgeText = '唯讀 v1（未寫檔）';
        st.badgeTone = 'ka-tag--info';
        st.extraRow = {
          k: 'in_memory',
          v:
            scenarioKey === 'outband-del'
              ? '標記 404（未寫檔）'
              : hasDrift
              ? '偵測 allow-ssh（未寫檔）'
              : '與雲端一致（未寫檔）',
          tone: scenarioKey === 'outband-del' ? 'danger' : hasDrift ? 'warn' : 'info'
        };
        st.footTone = 'info';
        st.footText = '輸入 yes 前磁碟／GCS 上的 .tfstate 仍維持 v1。';
        st.arrow = { dir: 'up', label: '↑ 讀取 v1', tone: 'info', dashed: false };

        gcp.cardTone = 'is-info';
        gcp.badgeText = 'GET 唯讀查詢';
        gcp.badgeTone = 'ka-tag--info';
        gcp.footTone = 'info';
        gcp.footText = '僅呼叫 API 查詢現況，等待確認前絕不動雲端資源。';
        gcp.arrow = { dir: 'up', label: !sc.gcp.exists ? '↑ GET 404' : '↑ GET 現況', tone: 'info', dashed: false };

        terminalStatus = '等待確認：輸入 yes 前為零寫入';
        if (scenarioKey === 'console-drift') {
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-chg', text: '      ~ tags = ["https-server", "allow-ssh"] -> ["https-server"]' },
            { cls: 'tf-diff-muted', text: '    }' },
            { cls: 'tf-diff-muted', text: 'Plan: 0 to add, 1 to change, 0 to destroy.' },
            { cls: 'tf-diff-muted', text: 'Do you want to perform these actions?' },
            { cls: 'tf-diff-chg', text: '  Enter a value: _' }
          ];
          calloutTone = 'info';
          calloutTitle = 'yes 前（terraform apply）：所有箭頭皆為向上唯讀';
          calloutBody = '記憶體已偵測到 Console 多了 "allow-ssh"，並規劃還原回 ["https-server"]。此時 .tfstate 仍是 v1、GCP 也尚未被改動。';
        } else if (scenarioKey === 'hcl-change') {
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-chg', text: '      ~ machine_type = "e2-medium" -> "e2-standard-2"' },
            { cls: 'tf-diff-muted', text: '    }' },
            { cls: 'tf-diff-muted', text: 'Plan: 0 to add, 1 to change, 0 to destroy.' },
            { cls: 'tf-diff-muted', text: 'Do you want to perform these actions?' },
            { cls: 'tf-diff-chg', text: '  Enter a value: _' }
          ];
          calloutTone = 'info';
          calloutTitle = 'yes 前（terraform apply）：預覽升規計畫，零寫入';
          calloutBody = '比對 .tf 與雲端現況後，規劃將 machine_type 原地升級至 e2-standard-2。輸入 yes 前，帳本與雲端都不會發生變化。';
        } else if (scenarioKey === 'outband-del') {
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-del', text: 'Note: Object has been deleted outside of Terraform (404 Not Found)' },
            { cls: 'tf-diff-add', text: '  + resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-add', text: '      + machine_type = "e2-medium"' },
            { cls: 'tf-diff-add', text: '      + tags         = ["https-server"]' },
            { cls: 'tf-diff-add', text: '    }' },
            { cls: 'tf-diff-muted', text: 'Plan: 1 to add, 0 to change, 0 to destroy.' },
            { cls: 'tf-diff-chg', text: '  Enter a value: _' }
          ];
          calloutTone = 'warn';
          calloutTitle = 'yes 前（terraform apply）：偵測 404，規劃重新建立 VM';
          calloutBody = '記憶體快照標記 vm-web-8412 已消失，但 .tf 仍宣告要這台 VM，因此變更預覽顯示 +1 to add。磁碟／GCS 的 .tfstate 仍停在 v1。';
        } else {
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
            { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "web" {' },
            { cls: 'tf-diff-chg', text: '      ~ machine_type = "e2-medium" -> "e2-standard-2"' },
            { cls: 'tf-diff-chg', text: '      ~ tags         = ["https-server", "allow-ssh"] -> ["https-server"]' },
            { cls: 'tf-diff-muted', text: '    }' },
            { cls: 'tf-diff-muted', text: 'Plan: 0 to add, 1 to change, 0 to destroy.' },
            { cls: 'tf-diff-chg', text: '  Enter a value: _' }
          ];
          calloutTone = 'info';
          calloutTitle = 'yes 前（terraform apply）：同時納入 .tf 升規與還原漂移';
          calloutBody = '正常 apply 會以 .tf 為準，計劃一次把機器升規成 e2-standard-2 並移除 Console 手加的 "allow-ssh"。輸入 yes 前皆為唯讀。';
        }
      } else {
        // refresh-only pre-yes
        core.badge = hasPrompt ? 'yes 前 · 純對帳預覽' : '無需 yes · 結束';
        core.tone = hasPrompt ? 'info' : 'ok';
        core.memoryText = hasPrompt
          ? '記憶體快照：只比對 .tfstate 與 Resource'
          : '比對完成：雲端與 v1 帳本完全相符';

        tf.cardTone = '';
        tf.badgeText = '略過資源變更';
        tf.badgeTone = 'ka-tag';
        tf.footTone = '';
        tf.footText = '-refresh-only 刻意忽略 .tf 裡對資源屬性的修改，也不改檔。';
        tf.arrow = { dir: 'none', label: '略過比對', tone: 'muted', dashed: true };

        st.cardTone = hasPrompt ? 'is-info' : 'is-ok';
        st.badgeText = '唯讀 v1（未寫檔）';
        st.badgeTone = hasPrompt ? 'ka-tag--info' : 'ka-tag--ok';
        st.extraRow = {
          k: 'in_memory',
          v:
            scenarioKey === 'outband-del'
              ? '偵測 404（待確認移除）'
              : hasDrift
              ? '偵測 allow-ssh（未寫檔）'
              : '無外部漂移',
          tone: scenarioKey === 'outband-del' ? 'danger' : hasDrift ? 'warn' : 'ok'
        };
        st.footTone = hasPrompt ? 'info' : 'ok';
        st.footText = hasPrompt ? '等待輸入 yes 前，磁碟／GCS 的 .tfstate 仍維持 v1。' : '無任何外部漂移，無需改寫 .tfstate。';
        st.arrow = { dir: 'up', label: '↑ 讀取 v1', tone: 'info', dashed: false };

        gcp.cardTone = hasPrompt ? 'is-info' : 'is-ok';
        gcp.badgeText = 'GET 唯讀查詢';
        gcp.badgeTone = hasPrompt ? 'ka-tag--info' : 'ka-tag--ok';
        gcp.footTone = 'info';
        gcp.footText = '只讀取雲端現況，此模式永遠不會呼叫雲端寫入 API。';
        gcp.arrow = { dir: 'up', label: !sc.gcp.exists ? '↑ GET 404' : '↑ GET 現況', tone: 'info', dashed: false };

        if (!hasPrompt) {
          terminalStatus = 'No changes. Remote objects match the Terraform state.';
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No changes. Your infrastructure still matches the configuration.' },
            { cls: 'tf-diff-muted', text: '# -refresh-only 略過 .tf 內的 e2-standard-2 升規，直接結束（不會詢問 yes）。' }
          ];
          calloutTone = 'ok';
          calloutTitle = '無外部漂移：直接結束，不會提示輸入 yes';
          calloutBody = '因為 .tfstate (v1) 與 GCP Resource 都是 e2-medium 且標籤一致，-refresh-only 認為沒有需要對帳的漂移，刻意略過 .tf 的升規直接結束。';
        } else {
          terminalStatus = '等待確認：輸入 yes 只更新 .tfstate，不動雲端';
          if (scenarioKey === 'outband-del') {
            terminalLines = [
              { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
              { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
              { cls: 'tf-diff-del', text: '  # google_compute_instance.web has been deleted' },
              { cls: 'tf-diff-muted', text: 'Would you like to update the Terraform state to snapshot these changes?' },
              { cls: 'tf-diff-chg', text: '  Enter a value: _' }
            ];
            calloutTone = 'warn';
            calloutTitle = 'yes 前（apply -refresh-only）：準備只從帳本移除舊紀錄';
            calloutBody = 'Terraform 只讀取到雲端 404，並詢問是否把「已刪除」同步回 .tfstate；即使你輸入 yes，也不會在 GCP 補建 VM。';
          } else {
            terminalLines = [
              { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
              { cls: 'tf-diff-rep', text: 'Note: Objects have changed outside of Terraform' },
              { cls: 'tf-diff-chg', text: '  ~ resource "google_compute_instance" "web" {' },
              { cls: 'tf-diff-chg', text: '      ~ tags = ["https-server"] -> ["https-server", "allow-ssh"]' },
              { cls: 'tf-diff-muted', text: '    }' },
              ...(scenarioKey === 'mixed-both'
                ? [{ cls: 'tf-diff-muted', text: '  # (-refresh-only 略過 .tf 的 machine_type = "e2-standard-2" 升規)' }]
                : []),
              { cls: 'tf-diff-muted', text: 'Would you like to update the Terraform state to snapshot these changes?' },
              { cls: 'tf-diff-chg', text: '  Enter a value: _' }
            ];
            calloutTone = 'info';
            calloutTitle =
              scenarioKey === 'mixed-both'
                ? 'yes 前（apply -refresh-only）：略過 .tf 升規，只準備同步漂移'
                : 'yes 前（apply -refresh-only）：所有箭頭皆為向上唯讀';
            calloutBody =
              scenarioKey === 'mixed-both'
                ? '-refresh-only 只看到「舊帳本 vs 雲端多出 allow-ssh」，刻意忽略 .tf 的升規。輸入 yes 前 .tfstate 仍是 v1。'
                : '與 terraform apply 相反，這裡準備將雲端的 "allow-ssh" 記進帳本而不是刪掉它。輸入 yes 前磁碟／GCS 的 .tfstate 仍維持 v1。';
          }
        }
      }
    }

    // AFTER-NO phase (cancelled at prompt)
    if (effectivePhase === 'after-no') {
      core.badge = '已取消 · 零寫入';
      core.tone = 'danger';

      tf.badgeText = '未改寫';
      tf.badgeTone = 'ka-tag';
      tf.footTone = '';
      tf.footText = '輸入 no 取消後，.tf 維持原狀。';
      tf.arrow = { dir: 'none', label: '✕ 未異動', tone: 'muted', dashed: true };

      st.cardTone = 'is-danger';
      st.badgeText = '維持 v1（已取消）';
      st.badgeTone = 'ka-tag--danger';
      st.footTone = 'danger';
      st.footText = '未確認寫入：記憶體快照直接丟棄，.tfstate 仍是 v1。';
      st.arrow = { dir: 'none', label: '✕ 未寫入', tone: 'danger', dashed: true };

      gcp.footText = '已取消執行：GCP 雲端實體未受任何改動。';
      gcp.arrow = { dir: 'none', label: '✕ 未異動', tone: 'muted', dashed: true };

      terminalStatus = 'Apply cancelled.（三方皆零寫入）';
      terminalLines = [
        { cls: 'tf-diff-muted', text: isRefreshOnly ? 'Would you like to update the Terraform state to snapshot these changes?' : 'Do you want to perform these actions?' },
        { cls: 'tf-diff-del', text: '  Enter a value: no' },
        { cls: 'tf-diff-del', text: 'Apply cancelled.' },
        { cls: 'tf-diff-muted', text: '# .tf、.tfstate (v1) 與 GCP Resource 全部保持原狀。' }
      ];
      calloutTone = 'danger';
      calloutTitle = '已輸入 no 取消：.tfstate 與 Resource 皆零寫入';
      calloutBody = '在提示階段取消非常安全——Terraform 會直接丟棄記憶體中的雲端查證與預覽快照，磁碟／GCS 上的 .tfstate 仍維持 v1。';
    }

    // AFTER-YES phase
    if (effectivePhase === 'after-yes') {
      if (!isRefreshOnly) {
        core.badge = 'yes 後 · 套用完成';
        core.tone = 'ok';

        tf.badgeText = '未自動改寫';
        tf.badgeTone = 'ka-tag';
        tf.footTone = '';
        tf.footText = 'Terraform 永遠不會修改 .tf 原始檔。';
        tf.arrow = { dir: 'none', label: '✕ 永不改寫', tone: 'muted', dashed: true };

        st.serial = 'v2';
        st.cardTone = 'is-ok';
        st.badgeText = '已寫入 v2';
        st.badgeTone = 'ka-tag--ok';
        st.arrow = { dir: 'down', label: '↓ WRITE v2', tone: 'ok', dashed: false };

        gcp.exists = true;
        gcp.status = BASE.status;
        gcp.cardTone = 'is-ok';
        gcp.badgeText = scenarioKey === 'outband-del' ? '已補建新 VM' : '已對齊 .tf';
        gcp.badgeTone = 'ka-tag--ok';
        gcp.rowTones = { id: '', machine: '', tags: '', status: 'ok' };
        gcp.footTone = 'ok';

        if (scenarioKey === 'console-drift') {
          st.machine = BASE.machine;
          st.tags = BASE.tags;
          st.rowTones = { id: '', machine: '', tags: 'ok' };
          st.footTone = 'ok';
          st.footText = '寫入新序號 v2：記錄還原後的 ["https-server"]。';
          st.nodeSub = 'v2 · tags 已對齊 .tf';

          gcp.machine = BASE.machine;
          gcp.tags = BASE.tags;
          gcp.rowTones.tags = 'ok';
          gcp.footText = '已呼叫 GCP API 將 Console 手加的 "allow-ssh" 移除。';
          gcp.nodeSub = 'tags 已還原 ["https-server"]';
          gcp.arrow = { dir: 'down', label: '↓ WRITE 還原', tone: 'ok', dashed: false };

          terminalStatus = 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.';
          terminalLines = [
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifying... [id=vm-web-8412]' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifications complete after 3s' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.' }
          ];
          calloutTone = 'ok';
          calloutTitle = 'yes 後（terraform apply）：雲端已強制還原，帳本寫入 v2';
          calloutBody = 'GCP Resource 的 "allow-ssh" 已被移除並對齊 .tf，.tfstate 寫入新版本 v2，而 .tf 本身維持不變。';
        } else if (scenarioKey === 'hcl-change') {
          st.machine = BASE.upgradedMachine;
          st.tags = BASE.tags;
          st.rowTones = { id: '', machine: 'ok', tags: '' };
          st.footTone = 'ok';
          st.footText = '寫入新序號 v2：machine_type 更新為 e2-standard-2。';
          st.nodeSub = 'v2 · e2-standard-2';

          gcp.machine = BASE.upgradedMachine;
          gcp.tags = BASE.tags;
          gcp.rowTones.machine = 'ok';
          gcp.footText = '已完成 GCP VM 原地升級為 e2-standard-2。';
          gcp.nodeSub = 'e2-standard-2 · RUNNING';
          gcp.arrow = { dir: 'down', label: '↓ WRITE 升規', tone: 'ok', dashed: false };

          terminalStatus = 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.';
          terminalLines = [
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifying... [id=vm-web-8412]' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifications complete after 12s' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.' }
          ];
          calloutTone = 'ok';
          calloutTitle = 'yes 後（terraform apply）：Resource 與 .tfstate 同步升規';
          calloutBody = 'GCP 主機已升級為 e2-standard-2，.tfstate 同步寫入 v2，三方再次完全一致。';
        } else if (scenarioKey === 'outband-del') {
          st.id = BASE.newId;
          st.machine = BASE.machine;
          st.tags = BASE.tags;
          st.rowTones = { id: 'ok', machine: 'ok', tags: '' };
          st.footTone = 'ok';
          st.footText = '寫入新序號 v2：已綁定補建後的新 ID ' + BASE.newId + '。';
          st.nodeSub = 'v2 · ' + BASE.newId;

          gcp.id = BASE.newId;
          gcp.machine = BASE.machine;
          gcp.tags = BASE.tags;
          gcp.rowTones.id = 'ok';
          gcp.footText = '已在 GCP 補建全新的 VM 實體（ID: ' + BASE.newId + '）。';
          gcp.nodeSub = '已補建 ' + BASE.newId;
          gcp.arrow = { dir: 'down', label: '↓ CREATE 新 VM', tone: 'ok', dashed: false };

          terminalStatus = 'Apply complete! Resources: 1 added, 0 changed, 0 destroyed.';
          terminalLines = [
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Creating...' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Creation complete after 18s [id=' + BASE.newId + ']' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 1 added, 0 changed, 0 destroyed.' }
          ];
          calloutTone = 'ok';
          calloutTitle = 'yes 後（terraform apply）：已補建新 VM 並更新帳本 v2';
          calloutBody = 'Terraform 在 GCP 重新建立主機並取得新 ID ' + BASE.newId + '，同時寫入 .tfstate v2。舊 ID vm-web-8412 已徹底汰換。';
        } else {
          // mixed-both apply after-yes
          st.machine = BASE.upgradedMachine;
          st.tags = BASE.tags;
          st.rowTones = { id: '', machine: 'ok', tags: 'ok' };
          st.footTone = 'ok';
          st.footText = '寫入 v2：同時記錄 e2-standard-2 與還原後的 tags。';
          st.nodeSub = 'v2 · e2-standard-2';

          gcp.machine = BASE.upgradedMachine;
          gcp.tags = BASE.tags;
          gcp.rowTones.machine = 'ok';
          gcp.rowTones.tags = 'ok';
          gcp.footText = '一次完成兩項寫入：升規至 e2-standard-2 並移除 "allow-ssh"。';
          gcp.nodeSub = 'e2-standard-2 · 已還原';
          gcp.arrow = { dir: 'down', label: '↓ WRITE 兩項', tone: 'ok', dashed: false };

          terminalStatus = 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.';
          terminalLines = [
            { cls: 'tf-diff-add', text: '  Enter a value: yes' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifying... [id=vm-web-8412]' },
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Modifications complete after 14s' },
            { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed.' }
          ];
          calloutTone = 'ok';
          calloutTitle = 'yes 後（terraform apply）：升規與漂移還原一次收斂';
          calloutBody = 'GCP Resource 已完全對齊 .tf（e2-standard-2 + ["https-server"]），.tfstate 寫入 v2，三方一致。';
        }
      } else {
        // refresh-only after-yes
        if (!hasPrompt) {
          // hcl-change + refresh-only
          core.badge = '已結束 · 無需 yes';
          core.tone = 'ok';

          tf.cardTone = 'is-changed';
          tf.badgeText = '升規尚未套用';
          tf.badgeTone = 'ka-tag--warn';
          tf.footTone = 'warn';
          tf.footText = '-refresh-only 略過了 .tf 裡的 e2-standard-2 升規。';
          tf.arrow = { dir: 'none', label: '○ 未異動', tone: 'muted', dashed: true };

          st.cardTone = 'is-info';
          st.badgeText = '維持 v1（無寫入）';
          st.badgeTone = 'ka-tag--info';
          st.footTone = 'info';
          st.footText = '無外部漂移，帳本無需改寫仍維持 v1。';
          st.arrow = { dir: 'none', label: '○ 無變更', tone: 'muted', dashed: true };

          gcp.cardTone = 'is-info';
          gcp.badgeText = '零異動';
          gcp.badgeTone = 'ka-tag--info';
          gcp.footTone = 'info';
          gcp.footText = '雲端維持 e2-medium，完全沒有寫入請求。';
          gcp.arrow = { dir: 'none', label: '○ 無變更', tone: 'muted', dashed: true };

          terminalStatus = 'No changes. Remote objects match the Terraform state.';
          terminalLines = [
            { cls: 'tf-diff-muted', text: 'google_compute_instance.web: Refreshing state... [id=vm-web-8412]' },
            { cls: 'tf-diff-add', text: 'No changes. Remote objects match the Terraform state.' },
            { cls: 'tf-diff-muted', text: '# 此情境未出現 yes 提示；若要套用升規請切換回 terraform apply。' }
          ];
          calloutTone = 'info';
          calloutTitle = '結束（無需 yes）：三方檔案與雲端皆零寫入';
          calloutBody = '因為雲端實況與 .tfstate (v1) 一致，-refresh-only 直接結束不改寫帳本；若你想讓 e2-standard-2 生效，請切回 terraform apply。';
        } else {
          core.badge = 'yes 後 · 僅寫入帳本';
          core.tone = 'ok';

          tf.cardTone = 'is-changed';
          tf.badgeText = '仍為舊藍圖（待人工同步）';
          tf.badgeTone = 'ka-tag--warn';
          tf.footTone = 'warn';
          tf.footText =
            scenarioKey === 'outband-del'
              ? '仍宣告需要 VM！請決定要刪除此 .tf 區塊或改跑 apply 補建。'
              : scenarioKey === 'mixed-both'
              ? '升規未套用且 tags 仍為舊值！若要保留 allow-ssh 須人工補改 .tf。'
              : '未自動改寫！若要永久保留 "allow-ssh"，必須人工同步修改 .tf。';
          tf.arrow = { dir: 'none', label: '⚠ 仍為舊值', tone: 'warn', dashed: true };

          st.serial = 'v2';
          st.arrow = { dir: 'down', label: '↓ WRITE v2', tone: 'ok', dashed: false };

          gcp.cardTone = 'is-info';
          gcp.badgeText = '零異動（未寫入）';
          gcp.badgeTone = 'ka-tag--info';
          gcp.footTone = 'info';
          gcp.footText = '-refresh-only 絕不呼叫 GCP 寫入 API，雲端維持原狀。';
          gcp.arrow = { dir: 'none', label: '✕ 零寫入', tone: 'info', dashed: true };

          if (scenarioKey === 'outband-del') {
            st.exists = false;
            st.id = 'null';
            st.machine = 'null';
            st.tags = 'null';
            st.cardTone = 'is-danger';
            st.badgeText = '已寫入 v2（紀錄已移除）';
            st.badgeTone = 'ka-tag--danger';
            st.rowTones = { id: 'danger', machine: 'danger', tags: 'danger' };
            st.footTone = 'danger';
            st.footText = '寫入新序號 v2：已把消失的 vm-web-8412 從帳本移除。';
            st.nodeSub = 'v2 · 已移除紀錄';
            gcp.badgeText = '維持 NOT_FOUND';
            gcp.badgeTone = 'ka-tag--danger';
            gcp.cardTone = 'is-danger';
            gcp.footTone = 'danger';
            gcp.footText = '沒有補建 VM，雲端實體依然不存在。';

            terminalStatus = 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.';
            terminalLines = [
              { cls: 'tf-diff-add', text: '  Enter a value: yes' },
              { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.' },
              { cls: 'tf-diff-muted', text: '# .tfstate 已寫入 v2（移除舊紀錄），GCP 未補建任何主機。' }
            ];
            calloutTone = 'warn';
            calloutTitle = 'yes 後（apply -refresh-only）：帳本已移除紀錄，雲端零動作';
            calloutBody = '.tfstate (v2) 已承認 VM 被刪除了，但 GCP 不會自動補建，而 .tf 裡仍留著 resource 區塊（下次正常 apply 才會重開）。';
          } else {
            st.cardTone = 'is-ok';
            st.badgeText = '已寫入 v2（同步漂移）';
            st.badgeTone = 'ka-tag--ok';
            st.tags = BASE.driftedTags;
            st.rowTones = { id: '', machine: '', tags: 'ok' };
            st.footTone = 'ok';
            st.footText =
              scenarioKey === 'mixed-both'
                ? '寫入 v2：同步 allow-ssh，但 machine_type 仍維持 e2-medium。'
                : '寫入 v2：已將 GCP 的 "allow-ssh" 標籤同步回帳本。';
            st.nodeSub = 'v2 · 含 allow-ssh';

            terminalStatus = 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.';
            terminalLines = [
              { cls: 'tf-diff-add', text: '  Enter a value: yes' },
              { cls: 'tf-diff-add', text: 'Apply complete! Resources: 0 added, 0 changed, 0 destroyed.' },
              { cls: 'tf-diff-muted', text: '# 寫入目標只有 .tfstate (v2)；GCP Resource 與 .tf 皆未變動。' }
            ];
            calloutTone = 'warn';
            calloutTitle =
              scenarioKey === 'mixed-both'
                ? 'yes 後（apply -refresh-only）：只同步漂移到帳本，升規未執行'
                : 'yes 後（apply -refresh-only）：帳本已寫入 v2，記得補改 .tf！';
            calloutBody =
              scenarioKey === 'mixed-both'
                ? '.tfstate (v2) 已記錄 allow-ssh，但 GCP 機器仍是 e2-medium、.tf 仍是 e2-standard-2＋舊 tags；想收斂成一致狀態仍需人工整理 .tf 並執行正常 apply。'
                : '.tfstate (v2) 已與雲端同步（含 "allow-ssh"），但 GCP 未異動且 .tf 仍寫 ["https-server"]——別忘了人工補改 .tf，否則下次正常 apply 會把 22 埠關掉。';
          }
        }
      }
    }

    return enrichWorkbenchSnapshot({
      scenarioKey: scenarioKey,
      cmd: cmd,
      phase: effectivePhase,
      hasPrompt: hasPrompt,
      core: core,
      tf: tf,
      state: st,
      gcp: gcp,
      gapBadges: gapBadges,
      terminalStatus: terminalStatus,
      terminalLines: terminalLines,
      calloutTone: calloutTone,
      calloutTitle: calloutTitle,
      calloutBody: calloutBody
    });
  }

  function enrichWorkbenchSnapshot(snap) {
    var scenarioKey = snap.scenarioKey;
    var isRefreshOnly = snap.cmd === 'refresh-only';
    var hasDrift = scenarioKey === 'console-drift' || scenarioKey === 'outband-del' || scenarioKey === 'mixed-both';
    var hasHclDiff = scenarioKey === 'hcl-change' || scenarioKey === 'mixed-both';

    // Concise Core waiting text when memory pill is hidden
    snap.core.waitingText =
      snap.phase === 'before'
        ? '等待啟動：執行後讀取並比對下方三方'
        : snap.phase === 'after-no'
        ? '記憶體快照已丟棄，三方皆零寫入'
        : !snap.hasPrompt
        ? '無外部漂移，已直接結束'
        : isRefreshOnly
        ? '已將雲端實況寫回帳本 v2'
        : '已對齊雲端並寫入帳本 v2';

    // .tf file_write row & concise 1-line footers
    snap.tf.fileWrite = '永不自動改寫';
    snap.tf.fileWriteTone = '';

    if (snap.phase === 'before') {
      snap.tf.footText = hasHclDiff ? '已人工改為 e2-standard-2' : '維持原始宣告設定';
      snap.state.footText = '停留於上次套用 v1 快照';
      snap.gcp.footText = !snap.gcp.exists
        ? 'Console 誤刪，API 回傳 404'
        : hasDrift
        ? 'Console 手動多加 allow-ssh'
        : '與 v1 帳本完全相符';
    } else if (snap.phase === 'pre-yes') {
      snap.tf.footText = isRefreshOnly ? '略過資源變更，不改檔' : '僅讀取期望藍圖，不改檔';
      if (scenarioKey === 'outband-del') {
        snap.state.footText = '磁碟仍 v1｜記憶體標記 404';
      } else if (hasDrift) {
        snap.state.footText = '磁碟仍 v1｜記憶體偵測 allow-ssh';
      } else {
        snap.state.footText = isRefreshOnly ? '磁碟仍 v1｜記憶體比對無漂移' : '磁碟仍 v1｜記憶體與雲端一致';
      }
      snap.gcp.footText = isRefreshOnly ? '僅 GET 查詢，絕不動雲端' : '僅 GET 查詢，等待 yes 確認';
    } else if (snap.phase === 'after-no') {
      snap.tf.footText = '輸入 no 取消，維持原狀';
      snap.state.footText = '丟棄記憶體快照，維持 v1';
      snap.gcp.footText = '已取消，雲端零異動';
    } else {
      // after-yes
      if (!isRefreshOnly) {
        snap.tf.footText = '指令永不自動改寫 .tf';
        if (scenarioKey === 'console-drift') {
          snap.state.footText = '寫入 v2：已記錄還原後 tags';
          snap.gcp.footText = '已移除 allow-ssh 對齊 .tf';
        } else if (scenarioKey === 'hcl-change') {
          snap.state.footText = '寫入 v2：e2-standard-2';
          snap.gcp.footText = '已原地升規 e2-standard-2';
        } else if (scenarioKey === 'outband-del') {
          snap.state.footText = '寫入 v2：綁定 ' + BASE.newId;
          snap.gcp.footText = '已補建新 VM（' + BASE.newId + '）';
        } else {
          snap.state.footText = '寫入 v2：升規＋還原 tags';
          snap.gcp.footText = '已升規並移除 allow-ssh';
        }
      } else if (!snap.hasPrompt) {
        snap.tf.fileWrite = '升規未套用';
        snap.tf.fileWriteTone = 'warn';
        snap.tf.footText = '-refresh-only 略過升規';
        snap.state.footText = '無外部漂移，維持 v1';
        snap.gcp.footText = '零異動，未呼叫寫入 API';
      } else {
        snap.tf.fileWrite = '⚠ 須人工補改 .tf';
        snap.tf.fileWriteTone = 'warn';
        if (scenarioKey === 'outband-del') {
          snap.tf.footText = '仍宣告 VM，請手動決定去留';
          snap.state.footText = '寫入 v2：移除消失的紀錄';
          snap.gcp.footText = '零異動，未自動補建 VM';
        } else if (scenarioKey === 'mixed-both') {
          snap.tf.footText = '升規未套用，須補改 tags';
          snap.state.footText = '寫入 v2：同步 allow-ssh';
          snap.gcp.footText = '零異動，維持 e2-medium';
        } else {
          snap.tf.footText = '須人工同步 allow-ssh';
          snap.state.footText = '寫入 v2：同步 allow-ssh';
          snap.gcp.footText = '零異動，未呼叫寫入 API';
        }
      }
    }

    // Concise badge text for card headers on narrow desktop columns
    if (snap.phase === 'before' && snap.state.badgeText === '磁碟 / GCS（v1）') {
      snap.state.badgeText = 'v1 快照';
    }
    if (snap.phase === 'pre-yes' && isRefreshOnly && snap.hasPrompt) {
      snap.tf.badgeText = '略過變更';
    }
    if (snap.phase === 'after-yes' && isRefreshOnly && snap.hasPrompt) {
      snap.tf.badgeText = '待人工同步';
      snap.gcp.badgeText = !snap.gcp.exists ? '維持 404' : '零異動';
      snap.state.badgeText = !snap.state.exists ? 'v2 已移除' : 'v2 已同步';
    }

    // 3 net-effect chips for bottom-right verdict panel
    if (snap.phase === 'before') {
      snap.impactChips = [
        { key: '.tf', text: hasHclDiff ? '已改升規' : '待命', tone: hasHclDiff ? 'warn' : 'muted' },
        { key: '.tfstate', text: 'v1 舊帳本', tone: 'muted' },
        { key: 'Resource', text: !snap.gcp.exists ? '404 消失' : hasDrift ? '有漂移' : '一致', tone: !snap.gcp.exists ? 'danger' : hasDrift ? 'warn' : 'ok' }
      ];
    } else if (snap.phase === 'pre-yes') {
      snap.impactChips = [
        { key: '.tf', text: isRefreshOnly ? '略過變更' : '唯讀', tone: isRefreshOnly ? 'muted' : 'info' },
        { key: '.tfstate', text: '維持 v1', tone: 'info' },
        { key: 'Resource', text: !snap.gcp.exists ? 'GET 404' : 'GET 唯讀', tone: 'info' }
      ];
    } else if (snap.phase === 'after-no') {
      snap.impactChips = [
        { key: '.tf', text: '零異動', tone: 'muted' },
        { key: '.tfstate', text: '維持 v1', tone: 'danger' },
        { key: 'Resource', text: '零異動', tone: 'muted' }
      ];
    } else if (!isRefreshOnly) {
      snap.impactChips = [
        { key: '.tf', text: '未改寫', tone: 'muted' },
        { key: '.tfstate', text: '寫入 v2', tone: 'ok' },
        { key: 'Resource', text: scenarioKey === 'outband-del' ? '已補建' : '已對齊 .tf', tone: 'ok' }
      ];
    } else if (!snap.hasPrompt) {
      snap.impactChips = [
        { key: '.tf', text: '升規未套用', tone: 'warn' },
        { key: '.tfstate', text: '維持 v1', tone: 'info' },
        { key: 'Resource', text: '零異動', tone: 'info' }
      ];
    } else {
      snap.impactChips = [
        { key: '.tf', text: '須人工補改', tone: 'warn' },
        { key: '.tfstate', text: !snap.state.exists ? 'v2 移除紀錄' : '寫入 v2', tone: !snap.state.exists ? 'danger' : 'ok' },
        { key: 'Resource', text: '零異動', tone: 'info' }
      ];
    }

    return snap;
  }

  function renderArrowSvg(dir, dashed) {
    var dashAttr = dashed ? ' stroke-dasharray="4 3"' : '';
    var body = '';
    if (dir === 'up') {
      body =
        '<line x1="12" y1="8" x2="12" y2="47" stroke="currentColor" stroke-width="2"' + dashAttr + ' />' +
        '<polygon points="12,1 7,9 17,9" fill="currentColor" />';
    } else if (dir === 'down') {
      body =
        '<line x1="12" y1="1" x2="12" y2="40" stroke="currentColor" stroke-width="2"' + dashAttr + ' />' +
        '<polygon points="12,47 7,39 17,39" fill="currentColor" />';
    } else {
      body = '<line x1="12" y1="2" x2="12" y2="46" stroke="currentColor" stroke-width="1.6"' + dashAttr + ' />';
    }
    return '<svg class="tf-flow-svg" viewBox="0 0 24 48" aria-hidden="true">' + body + '</svg>';
  }

  function initApplyVisualizer() {
    var workbench = document.getElementById('tf-apply-workbench');
    var scenarioWrap = document.getElementById('tf-drift-scenarios');
    var cmdGroup = document.getElementById('tf-cmd-group');
    var stepper = document.getElementById('tf-phase-stepper');
    var afterLabel = document.getElementById('tf-phase-after-label');
    var btnPrimary = document.getElementById('tf-btn-primary-step');
    var btnCancel = document.getElementById('tf-btn-cancel-no');
    var btnAutoplay = document.getElementById('tf-btn-autoplay');

    var coreBar = document.getElementById('tf-core-bar');
    var coreCmd = document.getElementById('tf-core-cmd');
    var coreNote = document.getElementById('tf-core-note');
    var coreBadge = document.getElementById('tf-core-badge');
    var flowLane = document.getElementById('tf-flow-lane');
    var mobileGapNote = document.getElementById('tf-mobile-gap-note');

    var cardHcl = document.getElementById('tf-card-hcl');
    var cardState = document.getElementById('tf-card-state');
    var cardGcp = document.getElementById('tf-card-gcp');
    var badgeHcl = document.getElementById('tf-badge-hcl');
    var badgeState = document.getElementById('tf-badge-state');
    var badgeGcp = document.getElementById('tf-badge-gcp');
    var mflowHcl = document.getElementById('tf-mflow-hcl');
    var mflowState = document.getElementById('tf-mflow-state');
    var mflowGcp = document.getElementById('tf-mflow-gcp');
    var kvHcl = document.getElementById('tf-kv-hcl');
    var kvState = document.getElementById('tf-kv-state');
    var kvGcp = document.getElementById('tf-kv-gcp');
    var footHcl = document.getElementById('tf-foot-hcl');
    var footState = document.getElementById('tf-foot-state');
    var footGcp = document.getElementById('tf-foot-gcp');

    var terminalCmd = document.getElementById('tf-drift-terminal-cmd');
    var planStatus = document.getElementById('tf-drift-plan-status');
    var planOut = document.getElementById('tf-drift-plan-output');
    var callout = document.getElementById('tf-drift-callout');
    var calloutTitle = document.getElementById('tf-drift-callout-title');
    var calloutBody = document.getElementById('tf-drift-callout-body');
    var impactPills = document.getElementById('tf-drift-impact-pills');

    if (!scenarioWrap || !cmdGroup || !stepper || !coreBar || !flowLane) return;

    var state = {
      scenario: 'console-drift',
      cmd: 'apply',
      phase: 'before' // 'before' | 'pre-yes' | 'after-yes' | 'after-no'
    };
    var autoTimer = null;

    var scenarioBtns = scenarioWrap.querySelectorAll('[data-scenario]');
    var cmdBtns = cmdGroup.querySelectorAll('[data-cmd]');
    var phaseBtns = stepper.querySelectorAll('[data-phase]');

    function stopAutoplay() {
      if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
      }
      if (btnAutoplay) {
        btnAutoplay.textContent = '▶ 自動演示';
        btnAutoplay.classList.remove('is-active');
      }
    }

    function startAutoplay() {
      stopAutoplay();
      state.phase = 'before';
      render();
      if (btnAutoplay) {
        btnAutoplay.textContent = '⏸ 暫停';
        btnAutoplay.classList.add('is-active');
      }
      autoTimer = setInterval(function () {
        var snap = getScenarioSnapshot(state.scenario, state.cmd, state.phase);
        if (state.phase === 'before') {
          state.phase = 'pre-yes';
          render();
        } else if (state.phase === 'pre-yes' && snap.hasPrompt) {
          state.phase = 'after-yes';
          render();
          stopAutoplay();
        } else {
          stopAutoplay();
        }
      }, 2400);
    }

    function kvRow(k, v, tone) {
      var cls = 'tf-kv-row' + (tone ? ' tf-kv-row--' + tone : '');
      return (
        '<div class="' + cls + '">' +
        '<span class="tf-kv-row__k">' + esc(k) + '</span>' +
        '<span class="tf-kv-row__v" title="' + esc(v) + '">' + esc(v) + '</span>' +
        '</div>'
      );
    }

    function setMobileFlow(el, arrow) {
      if (!el) return;
      if (!arrow || !arrow.label) {
        el.textContent = '';
        el.className = 'tf-mobile-flow tf-is-hidden';
        return;
      }
      el.textContent = arrow.label;
      el.className = 'tf-mobile-flow tf-mobile-flow--' + (arrow.tone || 'muted');
    }

    function renderCoreAndFlow(snap) {
      var cTone = snap.core.tone;
      coreBar.className =
        'tf-core-bar' +
        (cTone === 'info' ? ' tf-core-bar--info' : cTone === 'ok' ? ' tf-core-bar--ok' : cTone === 'danger' ? ' tf-core-bar--danger' : '');
      coreCmd.textContent = snap.core.cmdText;

      if (snap.core.showMemoryPill) {
        coreNote.textContent = snap.core.memoryText;
        coreNote.className = 'tf-core-bar__note is-memory';
      } else {
        coreNote.textContent = snap.core.waitingText;
        coreNote.className = 'tf-core-bar__note';
      }

      coreBadge.textContent = snap.core.badge;
      coreBadge.className =
        'ka-tag ' +
        (cTone === 'info' ? 'ka-tag--info' : cTone === 'ok' ? 'ka-tag--ok' : cTone === 'danger' ? 'ka-tag--danger' : '');

      if (snap.phase === 'before') {
        var guides =
          '<div class="tf-flow-slot tf-flow-slot--muted">' + renderArrowSvg('none', true) + '</div>' +
          '<div class="tf-flow-slot tf-flow-slot--muted">' + renderArrowSvg('none', true) + '</div>' +
          '<div class="tf-flow-slot tf-flow-slot--muted">' + renderArrowSvg('none', true) + '</div>';
        var bridges = snap.gapBadges
          .map(function (gb) {
            var posCls = gb.from === 0 && gb.to === 1 ? 'tf-gap-bridge--01' : 'tf-gap-bridge--12';
            return '<span class="tf-gap-bridge ' + posCls + ' tf-gap-bridge--' + esc(gb.tone) + '">' + esc(gb.text) + '</span>';
          })
          .join('');
        flowLane.innerHTML = guides + bridges;

        if (mobileGapNote) {
          if (snap.gapBadges.length > 0) {
            mobileGapNote.textContent =
              '初始落差：' +
              snap.gapBadges.map(function (g) { return g.text; }).join('  ·  ');
            mobileGapNote.classList.remove('tf-is-hidden');
          } else {
            mobileGapNote.classList.add('tf-is-hidden');
          }
        }
      } else {
        if (mobileGapNote) {
          mobileGapNote.classList.add('tf-is-hidden');
        }
        var arrows = [snap.tf.arrow, snap.state.arrow, snap.gcp.arrow];
        flowLane.innerHTML = arrows
          .map(function (a) {
            var tone = a && a.tone ? a.tone : 'muted';
            var dir = a && a.dir ? a.dir : 'none';
            var dashed = !!(a && a.dashed);
            var label = a && a.label ? a.label : '待命';
            return (
              '<div class="tf-flow-slot tf-flow-slot--' + esc(tone) + '">' +
              renderArrowSvg(dir, dashed) +
              '<span class="tf-flow-pill tf-flow-pill--' + esc(tone) + '">' + esc(label) + '</span>' +
              '</div>'
            );
          })
          .join('');
      }

      setMobileFlow(mflowHcl, snap.tf.arrow);
      setMobileFlow(mflowState, snap.state.arrow);
      setMobileFlow(mflowGcp, snap.gcp.arrow);
    }

    function render() {
      var snap = getScenarioSnapshot(state.scenario, state.cmd, state.phase);

      // Sync buttons
      for (var i = 0; i < scenarioBtns.length; i++) {
        scenarioBtns[i].classList.toggle('is-active', scenarioBtns[i].getAttribute('data-scenario') === state.scenario);
      }
      for (var j = 0; j < cmdBtns.length; j++) {
        cmdBtns[j].classList.toggle('is-active', cmdBtns[j].getAttribute('data-cmd') === state.cmd);
      }

      if (afterLabel) {
        afterLabel.textContent = snap.hasPrompt ? 'yes 後（完成）' : '結束（無需 yes）';
      }

      for (var k = 0; k < phaseBtns.length; k++) {
        var ph = phaseBtns[k].getAttribute('data-phase');
        phaseBtns[k].classList.remove('is-active', 'is-passed', 'is-cancelled');
        if (snap.phase === 'before') {
          if (ph === 'before') phaseBtns[k].classList.add('is-active');
        } else if (snap.phase === 'pre-yes') {
          if (ph === 'before') phaseBtns[k].classList.add('is-passed');
          if (ph === 'pre-yes') phaseBtns[k].classList.add('is-active');
        } else if (snap.phase === 'after-yes') {
          if (ph === 'before' || ph === 'pre-yes') phaseBtns[k].classList.add('is-passed');
          if (ph === 'after-yes') phaseBtns[k].classList.add('is-active');
        } else if (snap.phase === 'after-no') {
          if (ph === 'before') phaseBtns[k].classList.add('is-passed');
          if (ph === 'pre-yes') phaseBtns[k].classList.add('is-cancelled');
        }
      }

      // Primary action button & Cancel button
      if (btnPrimary) {
        btnPrimary.classList.remove('ka-btn--primary', 'ka-btn--ok');
        if (snap.phase === 'before') {
          btnPrimary.textContent = '▶ 執行指令';
          btnPrimary.classList.add('ka-btn--primary');
        } else if (snap.phase === 'pre-yes') {
          if (snap.hasPrompt) {
            btnPrimary.textContent = '✓ 輸入 yes';
            btnPrimary.classList.add('ka-btn--ok');
          } else {
            btnPrimary.textContent = '→ 查看結果';
            btnPrimary.classList.add('ka-btn--primary');
          }
        } else {
          btnPrimary.textContent = '↺ 回到執行前';
        }
      }

      if (btnCancel) {
        var showCancel = snap.phase === 'pre-yes' && snap.hasPrompt;
        btnCancel.classList.toggle('tf-is-hidden', !showCancel);
      }

      // Core engine bar & vector flow lane
      renderCoreAndFlow(snap);

      // Update 3 world cards (strictly 3 KV rows + 1-line foot)
      cardHcl.className = 'tf-world-card' + (snap.tf.cardTone ? ' ' + snap.tf.cardTone : '');
      badgeHcl.textContent = snap.tf.badgeText;
      badgeHcl.className = 'ka-tag ' + snap.tf.badgeTone;
      kvHcl.innerHTML =
        kvRow('machine', snap.tf.machine, snap.tf.rowTones.machine) +
        kvRow('tags', snap.tf.tags, snap.tf.rowTones.tags) +
        kvRow('file_write', snap.tf.fileWrite, snap.tf.fileWriteTone);
      footHcl.className = 'tf-world-card__foot' + (snap.tf.footTone ? ' tf-world-card__foot--' + snap.tf.footTone : '');
      footHcl.textContent = snap.tf.footText;
      footHcl.title = snap.tf.footText;

      cardState.className = 'tf-world-card' + (snap.state.cardTone ? ' ' + snap.state.cardTone : '');
      badgeState.textContent = snap.state.badgeText;
      badgeState.className = 'ka-tag ' + snap.state.badgeTone;
      var stateSerialId = snap.state.serial + ' · ' + (snap.state.exists ? snap.state.id : '(removed)');
      var stateSerialTone = snap.state.rowTones.id || (snap.state.serial === 'v2' ? 'ok' : '');
      kvState.innerHTML =
        kvRow('serial / id', stateSerialId, stateSerialTone) +
        kvRow('machine', snap.state.machine, snap.state.rowTones.machine) +
        kvRow('tags', snap.state.tags, snap.state.rowTones.tags);
      footState.className = 'tf-world-card__foot' + (snap.state.footTone ? ' tf-world-card__foot--' + snap.state.footTone : '');
      footState.textContent = snap.state.footText;
      footState.title = snap.state.footText;

      cardGcp.className = 'tf-world-card' + (snap.gcp.cardTone ? ' ' + snap.gcp.cardTone : '');
      badgeGcp.textContent = snap.gcp.badgeText;
      badgeGcp.className = 'ka-tag ' + snap.gcp.badgeTone;
      var gcpIdStatus = snap.gcp.exists ? snap.gcp.id + ' · ' + snap.gcp.status : 'NOT_FOUND (404)';
      var gcpIdTone = !snap.gcp.exists ? 'danger' : snap.gcp.rowTones.id || snap.gcp.rowTones.status || '';
      kvGcp.innerHTML =
        kvRow('id / status', gcpIdStatus, gcpIdTone) +
        kvRow('machine', snap.gcp.machine, snap.gcp.rowTones.machine) +
        kvRow('tags', snap.gcp.tags, snap.gcp.rowTones.tags);
      footGcp.className = 'tf-world-card__foot' + (snap.gcp.footTone ? ' tf-world-card__foot--' + snap.gcp.footTone : '');
      footGcp.textContent = snap.gcp.footText;
      footGcp.title = snap.gcp.footText;

      // Update terminal
      terminalCmd.textContent = snap.core.cmdText;
      planStatus.textContent = snap.terminalStatus;
      planOut.innerHTML = snap.terminalLines
        .map(function (ln) {
          return '<span class="tf-diff-line ' + esc(ln.cls) + '">' + esc(ln.text) + '</span>';
        })
        .join('');

      // Update verdict callout + impact pills
      callout.className = 'ka-callout ka-callout--' + snap.calloutTone + ' tf-verdict-box';
      calloutTitle.textContent = snap.calloutTitle;
      calloutBody.textContent = snap.calloutBody;
      if (impactPills) {
        impactPills.innerHTML = (snap.impactChips || [])
          .map(function (chip) {
            return (
              '<span class="tf-impact-pill tf-impact-pill--' + esc(chip.tone || 'muted') + '">' +
              '<strong>' + esc(chip.key) + '</strong> ' + esc(chip.text) +
              '</span>'
            );
          })
          .join('');
      }
    }

    for (var s = 0; s < scenarioBtns.length; s++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          stopAutoplay();
          state.scenario = btn.getAttribute('data-scenario');
          state.phase = 'before';
          render();
        });
      })(scenarioBtns[s]);
    }

    for (var c = 0; c < cmdBtns.length; c++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          stopAutoplay();
          state.cmd = btn.getAttribute('data-cmd');
          var nextSnap = getScenarioSnapshot(state.scenario, state.cmd, state.phase);
          if (state.phase === 'after-no' && !nextSnap.hasPrompt) {
            state.phase = 'pre-yes';
          }
          render();
        });
      })(cmdBtns[c]);
    }

    for (var pIdx = 0; pIdx < phaseBtns.length; pIdx++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          stopAutoplay();
          state.phase = btn.getAttribute('data-phase');
          render();
        });
      })(phaseBtns[pIdx]);
    }

    if (btnPrimary) {
      btnPrimary.addEventListener('click', function () {
        stopAutoplay();
        if (state.phase === 'before') {
          state.phase = 'pre-yes';
        } else if (state.phase === 'pre-yes') {
          state.phase = 'after-yes';
        } else {
          state.phase = 'before';
        }
        render();
      });
    }

    if (btnCancel) {
      btnCancel.addEventListener('click', function () {
        stopAutoplay();
        state.phase = 'after-no';
        render();
      });
    }

    if (btnAutoplay) {
      btnAutoplay.addEventListener('click', function () {
        if (autoTimer) {
          stopAutoplay();
        } else {
          startAutoplay();
        }
      });
    }

    if (workbench) {
      workbench.addEventListener('ka:tabchange', function (e) {
        if (e.detail && e.detail.tab !== 'tf-panel-sandbox') {
          stopAutoplay();
        }
      });
    }

    render();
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
    initApplyVisualizer();
    initGcsLockPlayer();
    initSurgeryTool();
  });
})();
