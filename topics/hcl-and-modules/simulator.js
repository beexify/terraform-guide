/* ==========================================================================
   Chapter 3: HCL, DAG & Modules — Interactive Simulators
   1. GCP DAG Parallelism Playback (Implicit vs Overused depends_on)
   2. count Index Shift Disaster vs for_each Stability Sandbox
   3. Root <-> Child Module Data Flow Inspector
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
     1. GCP Resource Graph (DAG) Parallelism Playback
     ======================================================================== */
  var DAG_NODES = [
    {
      id: 'vpc',
      label: 'vpc',
      full: 'google_compute_network.vpc',
      waveImplicit: 0,
      waveExplicit: 0,
      col: 0,
      row: 1,
      ref: '起點資源（無上游依賴）',
      syntax: 'resource "google_compute_network" "vpc" {\n  name = "app-prod-vpc"\n  auto_create_subnetworks = false\n}'
    },
    {
      id: 'subnet_app',
      label: 'subnet_app',
      full: 'google_compute_subnetwork.app',
      waveImplicit: 1,
      waveExplicit: 1,
      col: 1,
      row: 0,
      ref: '隱式依賴 vpc.id',
      syntax: 'network = google_compute_network.vpc.id  # 隱式建立 DAG 邊'
    },
    {
      id: 'subnet_db',
      label: 'subnet_db',
      full: 'google_compute_subnetwork.db',
      waveImplicit: 1,
      waveExplicit: 2,
      col: 1,
      row: 1,
      ref: '隱式依賴 vpc.id（平行模式與 subnet_app 同時跑）',
      syntax: 'network = google_compute_network.vpc.id  # 無需等 subnet_app 完成'
    },
    {
      id: 'fw_https',
      label: 'fw_https',
      full: 'google_compute_firewall.https',
      waveImplicit: 1,
      waveExplicit: 3,
      col: 1,
      row: 2,
      ref: '隱式依賴 vpc.id（與兩個 Subnet 同時平行建立）',
      syntax: 'network = google_compute_network.vpc.id  # 3 個資源同屬 Wave 2 平行'
    },
    {
      id: 'gce_api',
      label: 'gce_api',
      full: 'google_compute_instance.api',
      waveImplicit: 2,
      waveExplicit: 4,
      col: 2,
      row: 0.4,
      ref: '隱式依賴 subnet_app.id',
      syntax: 'network_interface { subnetwork = google_compute_subnetwork.app.id }'
    },
    {
      id: 'cloudsql',
      label: 'cloudsql_pg',
      full: 'google_sql_database_instance.pg',
      waveImplicit: 2,
      waveExplicit: 5,
      col: 2,
      row: 1.6,
      ref: '隱式依賴 subnet_db.network（與 gce_api 同時部署；實務亦需先建立 PSA Peering）',
      syntax: 'settings { ip_configuration { private_network = google_compute_subnetwork.db.network } }'
    },
    {
      id: 'output',
      label: 'output.endpoints',
      full: 'output.endpoints',
      waveImplicit: 3,
      waveExplicit: 5,
      col: 3,
      row: 1,
      ref: '隱式依賴 gce_api 與 cloudsql_pg 完成後輸出連線端點',
      syntax: 'value = {\n  api_ip = google_compute_instance.api.network_interface[0].network_ip\n  db_ip  = google_sql_database_instance.pg.private_ip_address\n}'
    }
  ];

  var DAG_STEPS = {
    implicit: [
      {
        title: 'Wave 1 · 先建立唯一根節點 google_compute_network.vpc',
        badge: 'Wave 1 / 4 · 預估耗時 ~20s',
        tone: '',
        desc: 'DAG 掃描所有屬性引用後發現，只有 vpc 沒有任何上游依賴，因此第一波先建置 VPC。',
        impact: '自動推導：你完全不需要寫 depends_on，Terraform 從 .vpc.id 引用就讀懂前後關係。'
      },
      {
        title: 'Wave 2 · VPC 完成後，subnet_app、subnet_db 與 fw_https「三路同時平行」',
        badge: 'Wave 2 / 4 · 3 資源平行',
        tone: 'ok',
        desc: '三個資源都只依賴 vpc.id、彼此互不相依！Terraform Core 預設同時發出最多 10 個（-parallelism=10）gRPC API 呼叫同時建立它們。',
        impact: '時間大幅壓縮：兩個各需 30 秒的 Subnet 與 20 秒的 Firewall 平行只需約 30 秒就全部完成，而非累加 80 秒！'
      },
      {
        title: 'Wave 3 · gce_api 與 cloudsql_pg「雙路平行部署」',
        badge: 'Wave 3 / 4 · 2 資源平行',
        tone: 'ok',
        desc: '運算節點與最耗時的 Cloud SQL 資料庫同時啟動建置。兩者互不阻擋，最大化縮短整體 Apply 時間。',
        impact: '實戰效能：隱式引用讓大型基礎設施在總耗時上通常只有最長那條關鍵路徑（Critical Path）的時間。'
      },
      {
        title: 'Wave 4 · 收集真實 IP 並輸出 output.endpoints',
        badge: 'Wave 4 / 4 · 總耗時 ~4m 20s ✓',
        tone: 'ok',
        desc: '所有資源都寫入 State 後，Terraform 計算出最後的 output 並呈現於終端機或 CI 輸出。',
        impact: '黃金法則：95% 以上的情境請直接用「資源屬性引用」表達依賴；只有真的存在看不見的副作用（如 IAM 生效延遲）才偶爾使用 depends_on。'
      }
    ],
    explicit: [
      {
        title: 'Step 1 · 建立 vpc（人為加上多餘 depends_on 鏈開始退化）',
        badge: 'Step 1 / 6 · 循序排隊中',
        tone: 'warn',
        desc: '有些初學者為了「求心安」，習慣在每個資源都寫滿 depends_on = [前一個資源]，反而把漂亮的 DAG 壓扁成一條單線長龍。',
        impact: '警告：過度的 depends_on 會強制關掉平行引擎，並造成下游資源無法在 Plan 階段預先評估部分屬性。'
      },
      {
        title: 'Step 2 · 只建 subnet_app（其他兩個乾等！）',
        badge: 'Step 2 / 6 · 無法平行',
        tone: 'warn',
        desc: '因為 subnet_db 人為寫了 depends_on = [google_compute_subnetwork.app]，原本可以同時發出的 API 被迫卡住排隊。',
        impact: '原本平行建立三個網路資源只要 30 秒，現在開始一路累加等待時間。'
      },
      {
        title: 'Step 3 · 等 subnet_app 完才建 subnet_db',
        badge: 'Step 3 / 6 · 浪費等待時間',
        tone: 'warn',
        desc: 'subnet_db 明明跟 subnet_app 沒有技術相依，卻因為錯誤的 depends_on 被迫排到第三波。',
        impact: '更糟的是，若 depends_on 指向一個 Module，會導致整個 Module 的微小變更強迫下游全部重新計算 (known after apply)。'
      },
      {
        title: 'Step 4 · 等 subnet_db 完才建 fw_https',
        badge: 'Step 4 / 6 · 繼續排隊',
        tone: 'warn',
        desc: '一條原本能 20 秒內設好的防火牆規則，被迫在所有 Subnet 建完後才輪到。',
        impact: '整個部署過程從「網狀平行」退化成「逐行命令式腳本」。'
      },
      {
        title: 'Step 5 · 等前面全部完成才建 gce_api',
        badge: 'Step 5 / 6 · 關鍵路徑拉長',
        tone: 'danger',
        desc: '在 gce_api（約 40 秒）建置完成前，連後面的 Cloud SQL 都無法提前啟動初始化（Cloud SQL 建立通常需約 3.5～5 分鐘，本例以 3m 30s 估算）。',
        impact: 'CI/CD Runner 佔用時間明顯拉長，團隊每次送 PR Plan / Apply 都要多等不少時間。'
      },
      {
        title: 'Step 6 · 最後才慢吞吞建 cloudsql_pg 與 output.endpoints',
        badge: 'Step 6 / 6 · 總耗時拉長至 ~5m 50s',
        tone: 'danger',
        desc: '因為無法與 gce_api 平行，Cloud SQL 直到最後才開始建立。整體耗時比起隱式引用平白多等約 1m 30s（若專案含多組獨立資料庫或 GKE，浪費時間更會倍增）！',
        impact: '解方：移除多餘的 depends_on，改為直接引用屬性（如 network = google_compute_network.vpc.id）。'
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

  function initDagPlayer() {
    var modeGroup = document.getElementById('tf-dag-mode-group');
    var playbackEl = document.getElementById('tf-dag-playback');
    var canvas = document.getElementById('tf-dag-canvas');
    var pillsWrap = document.getElementById('tf-dag-node-pills');
    var detailBox = document.getElementById('tf-dag-node-detail');
    var narBox = document.getElementById('tf-dag-nar-box');
    var narStep = document.getElementById('tf-dag-nar-step');
    var narTitle = document.getElementById('tf-dag-nar-title');
    var narBadge = document.getElementById('tf-dag-nar-badge');
    var narDesc = document.getElementById('tf-dag-nar-desc');
    var narImpact = document.getElementById('tf-dag-nar-impact');
    if (!playbackEl || !canvas || !window.KA) return;

    var mode = 'implicit';
    var currentStep = 0;
    var selectedNodeId = 'subnet_app';

    function renderNodeDetail() {
      if (!detailBox) return;
      var node = DAG_NODES[0];
      for (var i = 0; i < DAG_NODES.length; i++) {
        if (DAG_NODES[i].id === selectedNodeId) {
          node = DAG_NODES[i];
          break;
        }
      }
      detailBox.innerHTML =
        '<div><strong>' + esc(node.full) + '</strong> — ' + esc(node.ref) + '</div>' +
        '<pre style="margin:0.45rem 0 0;padding:0.5rem 0.7rem;border-radius:5px;background:var(--ka-code-bg);color:var(--ka-code-ink);font-size:0.77rem;overflow-x:auto;"><code>' + esc(node.syntax) + '</code></pre>';

      if (pillsWrap) {
        var btns = pillsWrap.querySelectorAll('[data-dag-node]');
        for (var j = 0; j < btns.length; j++) {
          btns[j].classList.toggle('is-active', btns[j].getAttribute('data-dag-node') === selectedNodeId);
        }
      }
    }

    if (pillsWrap) {
      for (var n = 0; n < DAG_NODES.length; n++) {
        (function (node) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'ka-btn ka-btn--sm' + (node.id === selectedNodeId ? ' is-active' : '');
          b.setAttribute('data-dag-node', node.id);
          b.textContent = node.label;
          b.addEventListener('click', function () {
            selectedNodeId = node.id;
            renderNodeDetail();
            drawStage(currentStep);
          });
          pillsWrap.appendChild(b);
        })(DAG_NODES[n]);
      }
    }

    function getNodeWave(node) {
      return mode === 'implicit' ? node.waveImplicit : node.waveExplicit;
    }

    function drawStage(stepIdx) {
      var parentW = (canvas.parentElement && canvas.parentElement.clientWidth) || canvas.clientWidth || 640;
      var isMobile = parentW < 620;
      var logicalH = isMobile ? 330 : 280;
      var setup = window.KA.setupHiDPICanvas(canvas, logicalH);
      if (!setup || !setup.ctx) return;
      var ctx = setup.ctx;
      var w = setup.width;
      var h = setup.height;
      var p = window.KA.getPalette();

      ctx.clearRect(0, 0, w, h);

      // Compute node coordinates
      var coords = {};
      var boxW = isMobile ? Math.floor((w - 42) / 3) : Math.floor((w - 130) / 4);
      var boxH = isMobile ? 42 : 48;

      if (isMobile) {
        // Mobile 4-row stacked waves
        var rowY = [22, 92, 166, 240];
        var waveNodes = [[0], [1, 2, 3], [4, 5], [6]];
        for (var r = 0; r < waveNodes.length; r++) {
          var ids = waveNodes[r];
          var totalW = ids.length * boxW + (ids.length - 1) * 8;
          var startX = Math.max(12, (w - totalW) / 2);
          for (var c = 0; c < ids.length; c++) {
            var nd = DAG_NODES[ids[c]];
            coords[nd.id] = { x: startX + c * (boxW + 8), y: rowY[r], w: boxW, h: boxH };
          }
        }
      } else {
        var colGap = Math.floor((w - 40 - boxW * 4) / 3);
        for (var i = 0; i < DAG_NODES.length; i++) {
          var d = DAG_NODES[i];
          var nx = 20 + d.col * (boxW + colGap);
          var ny = 28 + d.row * 76;
          coords[d.id] = { x: nx, y: ny, w: boxW, h: boxH };
        }
      }

      // Edges
      var edges = mode === 'implicit'
        ? [
            ['vpc', 'subnet_app'],
            ['vpc', 'subnet_db'],
            ['vpc', 'fw_https'],
            ['subnet_app', 'gce_api'],
            ['subnet_db', 'cloudsql'],
            ['gce_api', 'output'],
            ['cloudsql', 'output']
          ]
        : [
            ['vpc', 'subnet_app'],
            ['subnet_app', 'subnet_db'],
            ['subnet_db', 'fw_https'],
            ['fw_https', 'gce_api'],
            ['gce_api', 'cloudsql'],
            ['cloudsql', 'output']
          ];

      for (var e = 0; e < edges.length; e++) {
        var fromC = coords[edges[e][0]];
        var toC = coords[edges[e][1]];
        if (!fromC || !toC) continue;
        var activeEdge = stepIdx >= 1;
        ctx.save();
        ctx.strokeStyle = mode === 'explicit' ? p.warnBorder : activeEdge ? p.accent : p.borderStrong;
        ctx.lineWidth = mode === 'explicit' ? 1.8 : 1.5;
        if (mode === 'explicit') ctx.setLineDash([4, 3]);
        ctx.beginPath();
        if (isMobile) {
          if (Math.abs(fromC.y - toC.y) < 1) {
            ctx.moveTo(fromC.x + fromC.w, fromC.y + fromC.h / 2);
            ctx.lineTo(toC.x, toC.y + toC.h / 2);
          } else {
            ctx.moveTo(fromC.x + fromC.w / 2, fromC.y + fromC.h);
            ctx.lineTo(toC.x + toC.w / 2, toC.y);
          }
        } else {
          if (Math.abs(fromC.x - toC.x) < 1) {
            ctx.moveTo(fromC.x + fromC.w / 2, fromC.y + fromC.h);
            ctx.lineTo(toC.x + toC.w / 2, toC.y);
          } else {
            ctx.moveTo(fromC.x + fromC.w, fromC.y + fromC.h / 2);
            ctx.lineTo(toC.x, toC.y + toC.h / 2);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw Nodes
      for (var k = 0; k < DAG_NODES.length; k++) {
        var node = DAG_NODES[k];
        var box = coords[node.id];
        var nw = getNodeWave(node);
        var isDone = stepIdx > nw || (stepIdx === nw && nw === (mode === 'implicit' ? 3 : 5));
        var isActive = stepIdx === nw && !isDone;
        var isSel = node.id === selectedNodeId;

        var fill = isDone ? p.okSoft : isActive ? (mode === 'explicit' && nw > 0 ? p.warnSoft : p.accentSoft) : p.recessed;
        var stroke = isDone ? p.ok : isActive ? (mode === 'explicit' && nw > 0 ? p.warn : p.accent) : p.border;

        ctx.save();
        drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 7);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = isSel ? 2.5 : isActive || isDone ? 1.8 : 1;
        ctx.strokeStyle = isSel ? p.ink : stroke;
        ctx.stroke();

        ctx.fillStyle = p.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = '700 ' + (isMobile ? '10.5' : '11.5') + 'px "JetBrains Mono", sans-serif';
        ctx.fillText(node.label, box.x + box.w / 2, box.y + (isMobile ? 19 : 21), box.w - 10);

        ctx.fillStyle = isDone ? p.ok : isActive ? stroke : p.muted;
        ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
        var stText = isDone ? '✓ done' : isActive ? '▶ running' : 'wait';
        ctx.fillText(stText, box.x + box.w / 2, box.y + (isMobile ? 34 : 38), box.w - 10);
        ctx.restore();
      }

      // Footer Time Counter
      ctx.fillStyle = mode === 'explicit' ? p.warn : p.accent;
      ctx.textAlign = 'left';
      ctx.font = '700 10.5px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.fillText(
        mode === 'implicit'
          ? '平行模式 · 總波次 4 Waves（預估約 4m 20s）'
          : '循序退化模式 · 被迫排成 6 步單線（預估約 5m 50s）',
        16,
        h - 10
      );
    }

    function onStep(idx) {
      currentStep = idx;
      var list = DAG_STEPS[mode] || DAG_STEPS.implicit;
      var info = list[idx] || list[0];
      narStep.textContent = (mode === 'implicit' ? 'WAVE ' : 'STEP ') + (idx + 1) + ' / ' + list.length;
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
      drawStage(idx);
    }

    var ctrl = window.KA.createPlaybackController({
      container: playbackEl,
      stepCount: DAG_STEPS.implicit.length,
      intervalMs: 3000,
      speeds: [0.75, 1, 1.5],
      onStep: onStep
    });

    if (modeGroup) {
      var modeBtns = modeGroup.querySelectorAll('[data-dag-mode]');
      for (var i = 0; i < modeBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            mode = btn.getAttribute('data-dag-mode');
            for (var j = 0; j < modeBtns.length; j++) {
              modeBtns[j].classList.toggle('is-active', modeBtns[j] === btn);
            }
            ctrl.setStepCount(DAG_STEPS[mode].length, true);
          });
        })(modeBtns[i]);
      }
    }

    renderNodeDetail();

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
     2. count Index Shift vs for_each Stability Sandbox
     ======================================================================== */
  var BASE_SUBNETS = [
    { key: 'subnet-web', cidr: '10.10.1.0/24' },
    { key: 'subnet-api', cidr: '10.10.2.0/24' },
    { key: 'subnet-worker', cidr: '10.10.3.0/24' }
  ];

  function initCountVsForeach() {
    var listEl = document.getElementById('tf-subnet-list');
    var countRowsEl = document.getElementById('tf-count-rows');
    var forEachRowsEl = document.getElementById('tf-foreach-rows');
    var countTag = document.getElementById('tf-count-summary-tag');
    var forEachTag = document.getElementById('tf-foreach-summary-tag');
    var btnRmMid = document.getElementById('tf-iter-rm-mid');
    var btnAddBatch = document.getElementById('tf-iter-add-batch');
    var btnReset = document.getElementById('tf-iter-reset');
    if (!listEl || !countRowsEl || !forEachRowsEl) return;

    var current = BASE_SUBNETS.map(function (s) {
      return Object.assign({}, s);
    });

    function render() {
      // Top removable chips
      listEl.innerHTML = current
        .map(function (s, idx) {
          return (
            '<div class="tf-subnet-chip">' +
              '<span>[' + idx + '] ' + esc(s.key) + ' (' + esc(s.cidr) + ')</span>' +
              '<button type="button" class="tf-subnet-chip__rm" data-rm-key="' + esc(s.key) + '" aria-label="移除 ' + esc(s.key) + '">移除</button>' +
            '</div>'
          );
        })
        .join('');

      var rmBtns = listEl.querySelectorAll('[data-rm-key]');
      for (var i = 0; i < rmBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            var k = btn.getAttribute('data-rm-key');
            current = current.filter(function (item) {
              return item.key !== k;
            });
            render();
          });
        })(rmBtns[i]);
      }

      // Compute count diff against BASE_SUBNETS
      var maxLen = Math.max(BASE_SUBNETS.length, current.length);
      var countHtml = '';
      var countRebuilds = 0;
      var countDestroys = 0;
      var countAdds = 0;

      for (var c = 0; c < maxLen; c++) {
        var oldItem = BASE_SUBNETS[c] || null;
        var newItem = current[c] || null;
        if (oldItem && newItem) {
          if (oldItem.key === newItem.key && oldItem.cidr === newItem.cidr) {
            countHtml +=
              '<div class="tf-iter-row tf-iter-row--ok">' +
                '<span class="tf-iter-row__addr">s[' + c + '] = ' + esc(newItem.key) + '</span>' +
                '<span class="tf-iter-row__status">✓ 無變動（與基準吻合）</span>' +
              '</div>';
          } else {
            countRebuilds += 1;
            countHtml +=
              '<div class="tf-iter-row tf-iter-row--danger">' +
                '<span class="tf-iter-row__addr">-/+ s[' + c + '] : ' + esc(oldItem.key) + ' → ' + esc(newItem.key) + '</span>' +
                '<span class="tf-iter-row__status">💥 索引位移！被迫先刪除 ' + esc(oldItem.key) + ' 再重建 ' + esc(newItem.key) + '（原本上面跑的機器全部受波及）</span>' +
              '</div>';
          }
        } else if (oldItem && !newItem) {
          countDestroys += 1;
          countHtml +=
            '<div class="tf-iter-row tf-iter-row--warn">' +
              '<span class="tf-iter-row__addr">- s[' + c + '] (' + esc(oldItem.key) + ')</span>' +
              '<span class="tf-iter-row__status">− 陣列變短，末尾索引 [' + c + '] 被刪除</span>' +
            '</div>';
        } else if (!oldItem && newItem) {
          countAdds += 1;
          countHtml +=
            '<div class="tf-iter-row tf-iter-row--info">' +
              '<span class="tf-iter-row__addr">+ s[' + c + '] (' + esc(newItem.key) + ')</span>' +
              '<span class="tf-iter-row__status">+ 新增索引 [' + c + ']</span>' +
            '</div>';
        }
      }
      countRowsEl.innerHTML = countHtml;

      if (countRebuilds > 0) {
        countTag.textContent = '災難！' + countRebuilds + ' 受波及重建 / ' + countDestroys + ' 刪除';
        countTag.className = 'ka-tag ka-tag--danger';
      } else if (countDestroys > 0 || countAdds > 0) {
        countTag.textContent = '+' + countAdds + ' 新增 / -' + countDestroys + ' 刪除';
        countTag.className = 'ka-tag ka-tag--warn';
      } else {
        countTag.textContent = '0 變動';
        countTag.className = 'ka-tag ka-tag--ok';
      }

      // Compute for_each diff by stable Map key
      var allKeys = [];
      BASE_SUBNETS.forEach(function (s) {
        if (allKeys.indexOf(s.key) === -1) allKeys.push(s.key);
      });
      current.forEach(function (s) {
        if (allKeys.indexOf(s.key) === -1) allKeys.push(s.key);
      });

      var feHtml = '';
      var feAdds = 0;
      var feDestroys = 0;
      for (var k = 0; k < allKeys.length; k++) {
        var key = allKeys[k];
        var inBase = BASE_SUBNETS.some(function (x) { return x.key === key; });
        var curObj = null;
        for (var m = 0; m < current.length; m++) {
          if (current[m].key === key) {
            curObj = current[m];
            break;
          }
        }
        if (inBase && curObj) {
          feHtml +=
            '<div class="tf-iter-row tf-iter-row--ok">' +
              '<span class="tf-iter-row__addr">s["' + esc(key) + '"]</span>' +
              '<span class="tf-iter-row__status">✓ 鍵值鎖定，完全不受其他項目增刪波及</span>' +
            '</div>';
        } else if (inBase && !curObj) {
          feDestroys += 1;
          feHtml +=
            '<div class="tf-iter-row tf-iter-row--warn">' +
              '<span class="tf-iter-row__addr">- s["' + esc(key) + '"]</span>' +
              '<span class="tf-iter-row__status">− 精準只刪除 "' + esc(key) + '"，其他子網路 0 影響！</span>' +
            '</div>';
        } else if (!inBase && curObj) {
          feAdds += 1;
          feHtml +=
            '<div class="tf-iter-row tf-iter-row--info">' +
              '<span class="tf-iter-row__addr">+ s["' + esc(key) + '"] (' + esc(curObj.cidr) + ')</span>' +
              '<span class="tf-iter-row__status">+ 精準新增 "' + esc(key) + '"</span>' +
            '</div>';
        }
      }
      forEachRowsEl.innerHTML = feHtml;

      if (feDestroys > 0 || feAdds > 0) {
        forEachTag.textContent = '+' + feAdds + ' 新增 / -' + feDestroys + ' 精準移除（0 波及）';
        forEachTag.className = 'ka-tag ka-tag--ok';
      } else {
        forEachTag.textContent = '0 變動';
        forEachTag.className = 'ka-tag ka-tag--ok';
      }
    }

    if (btnRmMid) {
      btnRmMid.addEventListener('click', function () {
        current = BASE_SUBNETS.filter(function (s) {
          return s.key !== 'subnet-api';
        });
        render();
      });
    }

    if (btnAddBatch) {
      btnAddBatch.addEventListener('click', function () {
        if (!current.some(function (s) { return s.key === 'subnet-batch'; })) {
          current.push({ key: 'subnet-batch', cidr: '10.10.4.0/24' });
          render();
        }
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', function () {
        current = BASE_SUBNETS.map(function (s) {
          return Object.assign({}, s);
        });
        render();
      });
    }

    render();
  }

  /* ========================================================================
     3. Root <-> Child Module Data Flow Inspector
     ======================================================================== */
  var MODULE_STEPS = {
    call: {
      title: 'Step 1 · Root Module 呼叫子模組並鎖定 Git 版本',
      badge: 'Caller 呼叫端',
      desc: 'Root Module（例如 envs/prod）只傳入商業意圖與參數，不需關心內部到底建了幾個 Router 或防火牆細節。若引用跨 Repo 模組，務必以 ?ref=v1.2.0 鎖定 Tag。',
      tree:
        'infra-gcp/\n' +
        '├── envs/prod/[▶ main.tf]  ──(傳入參數)──▶\n' +
        '└── modules/gcp-vpc/\n' +
        '    ├── variables.tf\n' +
        '    ├── main.tf\n' +
        '    └── outputs.tf',
      file: 'envs/prod/main.tf',
      code:
        'module "network" {\n' +
        '  # 跨團隊模組建議鎖定語意版號：\n' +
        '  source = "git::https://github.com/org/tf-gcp-vpc.git?ref=v1.2.0"\n\n' +
        '  network_name = "core-prod-vpc"\n' +
        '  subnets = {\n' +
        '    subnet-web = { cidr = "10.10.1.0/24", region = "asia-east1" }\n' +
        '  }\n' +
        '}'
    },
    vars: {
      title: 'Step 2 · Child Module variables.tf 接收並做前置驗證',
      badge: 'Input Contract',
      desc: '子模組透過 variable validation 在 Plan 最早階段把關格式，避免等發送 GCP API 後才發生錯誤。',
      tree:
        'infra-gcp/\n' +
        '├── envs/prod/main.tf\n' +
        '└── modules/gcp-vpc/\n' +
        '    ├── [▶ variables.tf]  (驗證通過後傳入)\n' +
        '    ├── main.tf\n' +
        '    └── outputs.tf',
      file: 'modules/gcp-vpc/variables.tf',
      code:
        'variable "network_name" {\n' +
        '  type = string\n' +
        '  validation {\n' +
        '    condition     = can(regex("^[a-z][a-z0-9-]{1,39}[a-z0-9]$", var.network_name))\n' +
        '    error_message = "VPC 名稱須為 3～41 字元、小寫字母開頭、小寫英數結尾"\n' +
        '  }\n' +
        '}'
    },
    impl: {
      title: 'Step 3 · Child Module main.tf 封裝實作與組織安全預設值',
      badge: 'Internal Implementation',
      desc: '子模組在內部封裝 VPC、for_each Subnets 與安全預設值（例如強制 private_ip_google_access = true，實務亦可再擴充 Cloud Router 等元件），外部無法任意竄改內部資源細節。',
      tree:
        'infra-gcp/\n' +
        '├── envs/prod/main.tf\n' +
        '└── modules/gcp-vpc/\n' +
        '    ├── variables.tf\n' +
        '    ├── [▶ main.tf]  (建置 module.network.*)\n' +
        '    └── outputs.tf',
      file: 'modules/gcp-vpc/main.tf',
      code:
        'resource "google_compute_network" "this" {\n' +
        '  name                    = var.network_name\n' +
        '  auto_create_subnetworks = false\n' +
        '}\n\n' +
        'resource "google_compute_subnetwork" "this" {\n' +
        '  for_each                 = var.subnets\n' +
        '  name                     = each.key\n' +
        '  ip_cidr_range            = each.value.cidr\n' +
        '  region                   = each.value.region\n' +
        '  network                  = google_compute_network.this.id\n' +
        '  private_ip_google_access = true\n' +
        '}'
    },
    out: {
      title: 'Step 4 · Child outputs.tf 回傳結果，直接串接下一個 GKE Module',
      badge: 'Output Contract',
      desc: '子模組內部資源預設封閉；只有明確寫進 outputs.tf 的屬性，才能被 Root Module 或其他模組（例如 module.gke）透過 module.network.vpc_id 引用，並自動形成跨模組 DAG 依賴！',
      tree:
        'infra-gcp/\n' +
        '├── envs/prod/main.tf  ◀──(vpc_id 傳給 gke)\n' +
        '└── modules/gcp-vpc/\n' +
        '    └── [▶ outputs.tf]',
      file: 'envs/prod/main.tf + modules/gcp-vpc/outputs.tf',
      code:
        '# modules/gcp-vpc/outputs.tf\n' +
        'output "vpc_id"     { value = google_compute_network.this.id }\n' +
        'output "subnet_ids" { value = { for k, s in google_compute_subnetwork.this : k => s.id } }\n\n' +
        '# envs/prod/main.tf 串接至 GKE：\n' +
        'module "gke" {\n' +
        '  source     = "../../modules/gke-cluster"\n' +
        '  network    = module.network.vpc_id\n' +
        '  subnetwork = module.network.subnet_ids["subnet-web"]\n' +
        '}'
    }
  };

  function initModuleFlowInspector() {
    var stepsWrap = document.getElementById('tf-mod-steps');
    var titleEl = document.getElementById('tf-mod-title');
    var badgeEl = document.getElementById('tf-mod-badge');
    var descEl = document.getElementById('tf-mod-desc');
    var treeEl = document.getElementById('tf-mod-tree');
    var fileEl = document.getElementById('tf-mod-file');
    var codeEl = document.getElementById('tf-mod-code');
    if (!stepsWrap || !titleEl) return;

    var btns = stepsWrap.querySelectorAll('[data-mod-step]');

    function select(key) {
      var s = MODULE_STEPS[key];
      if (!s) return;
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-mod-step') === key);
      }
      titleEl.textContent = s.title;
      badgeEl.textContent = s.badge;
      descEl.textContent = s.desc;
      treeEl.textContent = s.tree;
      fileEl.textContent = s.file;
      codeEl.textContent = s.code;
    }

    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          select(btn.getAttribute('data-mod-step'));
        });
      })(btns[i]);
    }

    select('call');
  }

  document.addEventListener('DOMContentLoaded', function () {
    initDagPlayer();
    initCountVsForeach();
    initModuleFlowInspector();
  });
})();
