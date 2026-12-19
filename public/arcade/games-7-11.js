(function () {
  var A = window.ARCADE;
  function T(tw, cn, en) { return A.t({ tw: tw, cn: cn, en: en }); }

  /* =========================================================
   * CH 7: Space-Time Corridor Scheduler (ST-A*)
   * ========================================================= */
  A.registerGame('ch7', function (root, api) {
    var POS = ['N0', 'N1', 'N2', 'BAY', 'N3', 'N4'];
    var MAX_T = 8;
    var rA = { 0: 'N0', 1: 'N1', 2: 'N2', 3: 'N3', 4: 'N4' };
    var OPT_B = ['N4', 'N3', 'BAY', 'BAY', 'N2', 'N1', 'N0'];
    var adj = {
      N4: ['N3', 'N4'],
      N3: ['N2', 'BAY', 'N4', 'N3'],
      BAY: ['N2', 'N3', 'BAY'],
      N2: ['N1', 'BAY', 'N3', 'N2'],
      N1: ['N0', 'N2', 'N1'],
      N0: ['N0']
    };

    var pathB = ['N4'];
    var showSol = false;
    var crashMsg = '';

    function checkCrash(tPrev, pPrev, tNext, pNext) {
      if (rA[tNext] === pNext) {
        return T('頂點碰撞！t=' + tNext + ' 時 P1 急診車 A 正好佔用 ' + pNext + '！',
                 '顶点碰撞！t=' + tNext + ' 时 P1 急诊车 A 正好占用 ' + pNext + '！',
                 'Vertex collision! P1 Robot A occupies ' + pNext + ' at t=' + tNext + '!');
      }
      if (rA[tPrev] === pNext && rA[tNext] === pPrev) {
        return T('正面交換對撞！t=' + tPrev + '→' + tNext + ' 你和 A 在 ' + pPrev + '↔' + pNext + ' 迎面相撞！',
                 '正面交换对撞！t=' + tPrev + '→' + tNext + ' 你和 A 在 ' + pPrev + '↔' + pNext + ' 迎面相撞！',
                 'Head-on edge swap! You and Robot A swapped ' + pPrev + '↔' + pNext + ' at t=' + tPrev + '→' + tNext + '!');
      }
      return '';
    }

    function moveTo(nextPos) {
      var t = pathB.length - 1;
      var cur = pathB[t];
      if (cur === 'N0' || t >= MAX_T) return;
      var err = checkCrash(t, cur, t + 1, nextPos);
      if (err) { crashMsg = err; render(); return; }
      crashMsg = '';
      pathB.push(nextPos);
      if (nextPos === 'N0') {
        var usedT = pathB.length - 1;
        api.awardStars(usedT <= 6 ? 3 : usedT <= 8 ? 2 : 1);
      }
      render();
    }

    function render() {
      var t = pathB.length - 1;
      var cur = pathB[t];
      var won = cur === 'N0';

      var thead = '<tr><th>' + T('位置 \\ 秒數', '位置 \\ 秒数', 'Node \\ t') + '</th>';
      for (var s = 0; s <= MAX_T; s++) thead += '<th>t=' + s + '</th>';
      thead += '</tr>';

      var tbody = '';
      POS.forEach(function (p) {
        var rowLbl = p === 'BAY' ? T('🅿 BAY 避讓點', '🅿 BAY 避让点', '🅿 BAY')
          : p === 'N0' ? T('N0 (B 終點)', 'N0 (B 终点)', 'N0 (Goal)')
          : p === 'N4' ? T('N4 (B 起點)', 'N4 (B 起点)', 'N4 (Start)')
          : p;
        tbody += '<tr><th>' + rowLbl + '</th>';
        for (var s = 0; s <= MAX_T; s++) {
          var isA = rA[s] === p;
          var isB = pathB[s] === p;
          var isSol = showSol && OPT_B[s] === p;
          var cls = 'st-cell' + (p === 'BAY' ? ' bay-row' : '') + (isA ? ' r-a' : '') + (isB ? ' r-b' : '') + (isA && isB ? ' crash' : '') + (isSol ? ' sol' : '');
          var txt = isA ? 'A(P1)' : isB ? 'B(P3)' : isSol ? '·' : '';
          tbody += '<td class="' + cls + '">' + txt + '</td>';
        }
        tbody += '</tr>';
      });

      var moves = '';
      if (!won && t < MAX_T) {
        moves = adj[cur].map(function (np) {
          var lbl = np === cur ? T('⏸ 原地等待 (', '⏸ 原地等待 (', '⏸ Wait (') + np + ')'
            : np === 'BAY' ? T('↗ 躲進避讓點 BAY', '↗ 躲进避让点 BAY', '↗ Pull into BAY')
            : T('→ 移動到 ', '→ 移动到 ', '→ Move to ') + np;
          return '<button class="btn btn-sm ' + (np === 'BAY' ? 'btn-ok' : 'btn-primary') + '" data-mv="' + np + '">' + lbl + '</button>';
        }).join('');
      }

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="leg-sq" style="background:#dbeafe;border-color:#1e3a8a"></span>' + T('藍 A(P1)＝已預約急診車 (N0→N4)', '蓝 A(P1)＝已预约急诊车 (N0→N4)', 'Blue A(P1) = Reserved (N0→N4)') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#fef3c7;border-color:#92400e"></span>' + T('黃 B(P3)＝你的車 (N4→N0)', '黄 B(P3)＝你的车 (N4→N0)', 'Amber B(P3) = Your robot (N4→N0)') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#f0fdf4;border-color:#059669"></span>' + T('🅿 BAY＝側邊避讓停車位（連接 N2/N3）', '🅿 BAY＝侧边避让停车位（连接 N2/N3）', '🅿 BAY = Passing pocket (linked to N2/N3)') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:transparent;border:2px dashed #059669"></span>' + T('綠虛線＝ST-A* 解答', '绿虚线＝ST-A* 解答', 'Green dashed = ST-A* solution') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="goal-bar">' +
          '<span>' + T('<strong>藍色 A(P1)</strong> 已預約 <code>N0→N4</code>（t=0..4）。請排程 <strong>黃色 B(P3)</strong> 從 <code>N4</code> 安全抵達 <code>N0</code>，6 秒內無碰撞拿 ★★★！',
                       '<strong>蓝色 A(P1)</strong> 已预约 <code>N0→N4</code>（t=0..4）。请排程 <strong>黄色 B(P3)</strong> 从 <code>N4</code> 安全抵达 <code>N0</code>，6 秒内无碰撞拿 ★★★！',
                       '<strong>Blue A(P1)</strong> reserved <code>N0→N4</code> (t=0..4). Guide <strong>Amber B(P3)</strong> from <code>N4</code> to <code>N0</code> with zero collisions in ≤6 ticks for ★★★!') + '</span>' +
        '</div>' +
        '<div class="status-row">' +
          '<span class="metric-chip">t=' + t + ' / ' + MAX_T + ' · ' + T('目前在 ', '当前在 ', 'At ') + cur + '</span>' +
          moves +
          '<button class="btn btn-sm" id="ch7Undo" ' + (pathB.length <= 1 ? 'disabled' : '') + '>' + T('↩ 上一步', '↩ 上一步', '↩ Undo') + '</button>' +
          '<button class="btn btn-sm" id="ch7Sol">' + T('💡 顯示 ST-A* 解答', '💡 显示 ST-A* 解答', '💡 ST-A* Solution') + '</button>' +
          '<button class="btn btn-sm" id="ch7Rst">' + T('重置', '重置', 'Reset') + '</button>' +
        '</div>' +
        '<div class="play-box">' + legend + '<table class="st-table"><thead>' + thead + '</thead><tbody>' + tbody + '</tbody></table></div>' +
        (crashMsg ? '<div class="feedback danger">💥 ' + crashMsg + '</div>' : '') +
        (won ? '<div class="feedback ok">🎉 ' + T('成功抵達 N0！總共耗時 ' + t + ' 秒，零碰撞！這就是「躲進避讓點讓高優先級車先行」的時空預約！',
                                                   '成功抵达 N0！总共耗时 ' + t + ' 秒，零碰撞！这就是“躲进避让点让高优先级车先行”的时空预约！',
                                                   'Arrived at N0 in ' + t + ' ticks with ZERO collisions! Pulling into BAY lets P1 pass cleanly.') + '</div>' : '');

      var mvs = root.querySelectorAll('[data-mv]');
      for (var i = 0; i < mvs.length; i++) {
        mvs[i].addEventListener('click', function () { moveTo(this.getAttribute('data-mv')); });
      }
      root.querySelector('#ch7Undo').addEventListener('click', function () { if (pathB.length > 1) { pathB.pop(); crashMsg = ''; render(); } });
      root.querySelector('#ch7Sol').addEventListener('click', function () { showSol = !showSol; render(); });
      root.querySelector('#ch7Rst').addEventListener('click', function () { pathB = ['N4']; crashMsg = ''; render(); });
    }
    render();
  });

  /* =========================================================
   * CH 8: Deadlock Rescue (Wait-For Graph Cycle & Yield)
   * ========================================================= */
  A.registerGame('ch8', function (root, api) {
    var puzzles = [
      {
        title: { tw: '關卡 1：三人轉盤死鎖（小心旁觀者！）', cn: '关卡 1：三人转盘死锁（小心旁观者！）', en: 'Puzzle 1: 3-Robot Ring (+ Bystander)' },
        nodes: [
          { id: 'R1', prio: 'P1', x: 315, y: 100, lblPos: 'top', note: { tw: '急診手術', cn: '急诊手术', en: 'Surgery' } },
          { id: 'R2', prio: 'P2', x: 520, y: 195, lblPos: 'right', note: { tw: 'CT 檢查', cn: 'CT 检查', en: 'CT Scan' } },
          { id: 'R3', prio: 'P4', x: 315, y: 280, lblPos: 'bottom', note: { tw: '空床（旁有避讓點）', cn: '空床（旁有避让点）', en: 'Empty + Bay' } },
          { id: 'R4', prio: 'P3', x: 105, y: 100, lblPos: 'top', note: { tw: '轉床（旁觀者）', cn: '转床（旁观者）', en: 'Transfer (Bystander)' } }
        ],
        edges: [['R1', 'R2'], ['R2', 'R3'], ['R3', 'R1'], ['R4', 'R1']],
        cycle: ['R1', 'R2', 'R3'],
        bestYield: 'R3'
      },
      {
        title: { tw: '關卡 2：窄道迎面對鎖', cn: '关卡 2：窄道迎面对锁', en: 'Puzzle 2: Head-On Lock' },
        nodes: [
          { id: 'R1', prio: 'P2', x: 105, y: 185, lblPos: 'bottom', note: { tw: 'CT（旁觀者）', cn: 'CT（旁观者）', en: 'CT (Bystander)' } },
          { id: 'R2', prio: 'P3', x: 280, y: 185, lblPos: 'bottom', note: { tw: '轉床（旁有避讓點）', cn: '转床（旁有避让点）', en: 'Transfer + Bay' } },
          { id: 'R3', prio: 'P1', x: 460, y: 185, lblPos: 'bottom', note: { tw: '急診手術', cn: '急诊手术', en: 'Surgery' } },
          { id: 'R4', prio: 'P4', x: 635, y: 185, lblPos: 'bottom', note: { tw: '空床（旁觀者）', cn: '空床（旁观者）', en: 'Empty (Bystander)' } }
        ],
        edges: [['R1', 'R2'], ['R2', 'R3'], ['R3', 'R2'], ['R4', 'R3']],
        cycle: ['R2', 'R3'],
        bestYield: 'R2'
      }
    ];
    var pIdx = 0, phase = 1, sel = {}, solved = 0, msg = '';

    function nById(pz, id) { return pz.nodes.filter(function (n) { return n.id === id; })[0]; }

    function render() {
      var pz = puzzles[pIdx];
      var svgE = pz.edges.map(function (e) {
        var a = nById(pz, e[0]), b = nById(pz, e[1]);
        var inCyc = phase >= 2 && pz.cycle.indexOf(e[0]) >= 0 && pz.cycle.indexOf(e[1]) >= 0;
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        var ux = dx / len, uy = dy / len;
        var ox = -uy * 11, oy = ux * 11;
        var both = pz.edges.some(function (x) { return x[0] === e[1] && x[1] === e[0]; });
        var x1 = a.x + ux * 36 + (both ? ox : 0);
        var y1 = a.y + uy * 36 + (both ? oy : 0);
        var x2 = b.x - ux * 40 + (both ? ox : 0);
        var y2 = b.y - uy * 40 + (both ? oy : 0);
        var markerId = inCyc ? 'arrCh8Red' : 'arrCh8';
        return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + (inCyc ? '#dc2626' : '#64748b') + '" stroke-width="' + (inCyc ? 4.5 : 3) + '" marker-end="url(#' + markerId + ')"/>';
      }).join('');

      var svgN = pz.nodes.map(function (n) {
        var picked = !!sel[n.id];
        var isY = phase === 3 && n.id === pz.bestYield;
        var fill = isY ? '#059669' : picked ? '#d97706' : n.prio === 'P1' ? '#dc2626' : '#1f6fd0';
        var lx = n.x, ly = n.y + 54, anchor = 'middle';
        if (n.lblPos === 'top') { ly = n.y - 46; }
        else if (n.lblPos === 'right') { lx = n.x + 48; ly = n.y + 5; anchor = 'start'; }
        else if (n.lblPos === 'left') { lx = n.x - 48; ly = n.y + 5; anchor = 'end'; }
        return '<g class="ch8-node" data-nid="' + n.id + '" style="cursor:pointer">' +
          '<circle cx="' + n.x + '" cy="' + n.y + '" r="34" fill="' + fill + '" stroke="' + (picked ? '#fef3c7' : '#fff') + '" stroke-width="' + (picked ? 5 : 3) + '"/>' +
          '<text x="' + n.x + '" y="' + (n.y - 3) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">' + n.id + '</text>' +
          '<text x="' + n.x + '" y="' + (n.y + 14) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">' + n.prio + '</text>' +
          '<text x="' + lx + '" y="' + ly + '" text-anchor="' + anchor + '" font-size="12" font-weight="700" fill="currentColor">' + A.t(n.note) + '</text>' +
        '</g>';
      }).join('');

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item">' + T('箭頭 A→B ＝「A 正在等 B 讓路」', '箭头 A→B ＝“A 正在等 B 让路”', 'Arrow A→B = "A waits for B"') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#dc2626"></span>' + T('P1 急診（盡量別退讓）', 'P1 急诊（尽量别退让）', 'P1 Urgent (avoid yielding)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#d97706"></span>' + T('已選取', '已选取', 'Selected') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#059669"></span>' + T('最佳退讓解鎖車', '最佳退让解锁车', 'Optimal yielder') + '</span>' +
        '</div>';

      var prompt = phase === 1
        ? T('<strong>步驟 1/2：</strong>點選所有「形成循環等待（死鎖環）」的機械人（旁觀者不算喔！）。',
            '<strong>步骤 1/2：</strong>点选所有“形成循环等待（死锁环）”的机器人（旁观者不算哦！）。',
            '<strong>Step 1/2:</strong> Click ALL robots inside the Wait-For Cycle (exclude bystanders!).')
        : phase === 2
          ? T('<strong>步驟 2/2：</strong>環路已抓出！現在點選<strong>最應該退讓進避讓點 (Bay)</strong> 的那 1 台機械人（優先級最低且旁邊有避讓點）。',
              '<strong>步骤 2/2：</strong>环路已抓出！现在点选<strong>最应该退让进避让点 (Bay)</strong> 的那 1 台机器人（优先级最低且旁边有避让点）。',
              '<strong>Step 2/2:</strong> Cycle found! Now click the ONE best robot to yield into a passing bay (lowest priority + near bay).')
          : T('🎉 成功解除死鎖！全隊恢復通行！', '🎉 成功解除死锁！全队恢复通行！', '🎉 Deadlock resolved! Fleet unblocked!');

      root.innerHTML =
        '<div class="goal-bar"><span><strong>' + A.t(pz.title) + '</strong> — ' + prompt + '</span></div>' +
        '<div class="status-row">' +
          '<button class="btn btn-sm ' + (pIdx === 0 ? 'btn-navy' : '') + '" id="ch8P0">' + T('關卡 1', '关卡 1', 'Puzzle 1') + '</button>' +
          '<button class="btn btn-sm ' + (pIdx === 1 ? 'btn-navy' : '') + '" id="ch8P1">' + T('關卡 2', '关卡 2', 'Puzzle 2') + '</button>' +
          (phase === 1 ? '<button class="btn btn-primary btn-sm" id="ch8Check">' + T('確認死鎖環', '确认死锁环', 'Check Cycle') + '</button>' : '') +
          (phase === 3 && pIdx === 0 ? '<button class="btn btn-ok btn-sm" id="ch8Next">' + T('前往關卡 2 →', '前往关卡 2 →', 'Next Puzzle →') + '</button>' : '') +
        '</div>' +
        '<div class="play-box">' + legend + '<svg class="game-svg" viewBox="0 0 740 365">' +
          '<defs>' +
            '<marker id="arrCh8" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" refX="10" refY="7" orient="auto"><path d="M 1 1 L 12 7 L 1 13 z" fill="#64748b"/></marker>' +
            '<marker id="arrCh8Red" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" refX="10" refY="7" orient="auto"><path d="M 1 1 L 12 7 L 1 13 z" fill="#dc2626"/></marker>' +
          '</defs>' +
          svgE + svgN +
        '</svg></div>' +
        (msg ? '<div class="feedback ' + (phase === 3 ? 'ok' : msg.indexOf('❌') === 0 ? 'danger' : 'ok') + '">' + msg + '</div>' : '');

      var ns = root.querySelectorAll('.ch8-node');
      for (var i = 0; i < ns.length; i++) {
        ns[i].addEventListener('click', function () {
          var id = this.getAttribute('data-nid');
          if (phase === 1) { sel[id] = !sel[id]; msg = ''; }
          else if (phase === 2) {
            if (id === pz.bestYield) {
              phase = 3; solved++;
              api.awardStars(solved >= 2 ? 3 : 2);
              msg = T('✅ 太棒了！讓 ' + id + ' 退入避讓點，整個等待環立刻打開，P1 急診車完全不必倒車！',
                      '✅ 太棒了！让 ' + id + ' 退入避让点，整个等待环立刻打开，P1 急诊车完全不必倒车！',
                      '✅ Great call! Yielding ' + id + ' breaks the cycle immediately so P1 keeps moving!');
            } else {
              msg = T('❌ 選 ' + id + ' 不夠理想：優先級較高或不在環路中（提示：找旁邊有避讓點且等級最低的車）。',
                      '❌ 选 ' + id + ' 不够理想：优先级较高或不在环路中（提示：找旁边有避让点且等级最低的车）。',
                      '❌ ' + id + ' is not optimal (hint: pick the lowest-priority robot inside the cycle next to a Bay).');
            }
          }
          render();
        });
      }
      var chk = root.querySelector('#ch8Check');
      if (chk) chk.addEventListener('click', function () {
        var picked = Object.keys(sel).filter(function (k) { return sel[k]; }).sort();
        var want = pz.cycle.slice().sort();
        if (picked.join(',') === want.join(',')) {
          phase = 2; sel = {};
          msg = T('✅ 正確找出死鎖環 [' + want.join(' → ') + ']！請進入步驟 2 挑出退讓車輛。',
                  '✅ 正确找出死锁环 [' + want.join(' → ') + ']！请进入步骤 2 挑出退让车辆。',
                  '✅ Exact cycle found [' + want.join(' → ') + ']! Now proceed to Step 2.');
        } else {
          msg = T('❌ 還不對喔！提示：真正的環必須能「沿箭頭走回自己」，單向指向別人的旁觀者不算。',
                  '❌ 还不对哦！提示：真正的环必须能“沿箭头走回自己”，单向指向别人的旁观者不算。',
                  '❌ Not quite! Every node in a cycle must be able to follow arrows back to itself.');
        }
        render();
      });
      root.querySelector('#ch8P0').addEventListener('click', function () { pIdx = 0; phase = 1; sel = {}; msg = ''; render(); });
      root.querySelector('#ch8P1').addEventListener('click', function () { pIdx = 1; phase = 1; sel = {}; msg = ''; render(); });
      var nx = root.querySelector('#ch8Next');
      if (nx) nx.addEventListener('click', function () { pIdx = 1; phase = 1; sel = {}; msg = ''; render(); });
    }
    render();
  });

  /* =========================================================
   * CH 9: Foggy Tracker (Kalman Filter Gain K)
   * ========================================================= */
  A.registerGame('ch9', function (root, api) {
    var N = 24, K = 0.5, revealed = false;
    var truth = [], odo = [], radar = [], kalman = [];

    function genRun() {
      truth = [0]; odo = [0]; radar = [];
      var drift = 0.28 + Math.random() * 0.16;
      for (var t = 1; t < N; t++) {
        var step = 1.6 + 0.55 * Math.sin(t * 0.45);
        truth.push(truth[t - 1] + step);
        odo.push(odo[t - 1] + step + drift);
      }
      for (var t2 = 0; t2 < N; t2++) {
        var n = ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 14;
        radar.push(truth[t2] + n);
      }
      kalman = [radar[0]];
      var p = 4.0, Q = 0.5, R = 6.5;
      for (var t3 = 1; t3 < N; t3++) {
        var pred = kalman[t3 - 1] + (odo[t3] - odo[t3 - 1]);
        p = p + Q;
        var kg = p / (p + R);
        kalman.push(pred + kg * (radar[t3] - pred));
        p = (1 - kg) * p;
      }
      revealed = false;
    }

    function fuse(gain) {
      var out = [odo[0]];
      for (var t = 1; t < N; t++) {
        var pred = out[t - 1] + (odo[t] - odo[t - 1]);
        out.push(pred * (1 - gain) + radar[t] * gain);
      }
      return out;
    }

    function rmse(arr) {
      var s = 0;
      for (var i = 0; i < N; i++) { var d = arr[i] - truth[i]; s += d * d; }
      return Math.sqrt(s / N);
    }

    function draw(canvas) {
      var ctx = canvas.getContext('2d');
      var W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      ctx.fillStyle = dark ? '#0b1426' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);
      var padL = 46, padR = 20, padT = 18, padB = 34;

      var allVals = odo.concat(radar, truth);
      var minY = Math.floor(Math.min.apply(null, allVals) / 10) * 10 - 2;
      var maxY = Math.ceil(Math.max.apply(null, allVals) / 10) * 10 + 2;
      function px(t) { return padL + (t / (N - 1)) * (W - padL - padR); }
      function py(v) { return H - padB - ((v - minY) / (maxY - minY)) * (H - padT - padB); }

      ctx.strokeStyle = dark ? '#1e293b' : '#e2e8f0';
      ctx.lineWidth = 1;
      for (var g = Math.ceil(minY / 10) * 10; g <= maxY; g += 10) {
        ctx.beginPath(); ctx.moveTo(padL, py(g)); ctx.lineTo(W - padR, py(g)); ctx.stroke();
        ctx.fillStyle = '#64748b'; ctx.font = '11px monospace'; ctx.fillText(g + 'm', 6, py(g) + 4);
      }
      [0, 6, 12, 18, 23].forEach(function (tk) {
        ctx.fillStyle = '#64748b'; ctx.font = '11px monospace';
        ctx.fillText(tk + 's', px(tk) - 8, H - 10);
      });

      function line(arr, col, lw, dash) {
        ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        for (var i = 0; i < N; i++) {
          if (i === 0) ctx.moveTo(px(i), py(arr[i])); else ctx.lineTo(px(i), py(arr[i]));
        }
        ctx.stroke(); ctx.restore();
      }

      line(odo, '#2563eb', 2.2, [6, 4]);
      for (var i = 0; i < N; i++) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath(); ctx.arc(px(i), py(radar[i]), 3.5, 0, Math.PI * 2); ctx.fill();
      }
      line(fuse(K), '#7c3aed', 3.2);
      if (revealed) {
        line(truth, '#059669', 3.2);
        line(kalman, '#f59e0b', 2.4, [4, 3]);
      }
    }

    function render() {
      var user = fuse(K);
      var rOdo = rmse(odo), rRad = rmse(radar), rUser = rmse(user), rKal = rmse(kalman);
      if (revealed) {
        var stars = rUser <= rKal * 1.2 ? 3 : (rUser < rOdo && rUser < rRad) ? 2 : 1;
        api.awardStars(stars);
      }
      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="leg-line dash" style="color:#2563eb"></span>' + T('藍虛線＝里程計（會漂偏）', '蓝虚线＝里程计（会漂偏）', 'Odometry (drifts)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#ef4444"></span>' + T('紅點＝雷達觀測（雜訊大）', '红点＝雷达观测（噪声大）', 'Radar (noisy)') + '</span>' +
          '<span class="legend-item"><span class="leg-line" style="color:#7c3aed"></span>' + T('紫實線＝你的融合估計', '紫实线＝你的融合估计', 'Your fused estimate') + '</span>' +
          '<span class="legend-item"><span class="leg-line" style="color:#059669"></span>' + T('綠實線＝真實位置（揭曉後）', '绿实线＝真实位置（揭晓后）', 'Ground truth (after reveal)') + '</span>' +
          '<span class="legend-item"><span class="leg-line dash" style="color:#f59e0b"></span>' + T('黃虛線＝卡爾曼最優', '黄虚线＝卡尔曼最优', 'Optimal Kalman') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="goal-bar">' +
          '<span>' + T('拖動滑桿決定「相信雷達紅點多少（增益 K）」，看看把兩個都不準的數據混合後能不能抓出更準的軌跡！',
                       '拖动滑块决定“相信雷达红点多少（增益 K）”，看看把两个都不准的数据混合后能不能抓出更准的轨迹！',
                       'Drag gain K to blend drifting odometry with noisy radar dots — can you beat both sensors?') + '</span>' +
        '</div>' +
        '<div class="status-row">' +
          '<label style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:14px">' +
            T('信任里程計 ←', '信任里程计 ←', 'Odometry ←') +
            '<input type="range" id="ch9K" min="0" max="1" step="0.05" value="' + K.toFixed(2) + '" style="width:170px">' +
            '<span>K = <code id="ch9Kv">' + K.toFixed(2) + '</code></span>' +
            T('→ 信任雷達', '→ 信任雷达', '→ Radar') +
          '</label>' +
          '<button class="btn btn-primary btn-sm" id="ch9Rev">' + T('🌫 撥開迷霧揭曉真值', '🌫 拨开迷雾揭晓真值', '🌫 Lift the Fog!') + '</button>' +
          '<button class="btn btn-sm" id="ch9New">' + T('換一局', '换一局', 'New Run') + '</button>' +
        '</div>' +
        '<div class="play-box">' + legend + '<canvas id="ch9Cv" class="game-canvas" width="760" height="275"></canvas></div>' +
        (revealed ? '<div class="compare-grid">' +
          '<div class="compare-box"><div class="cb-lbl">' + T('純里程計 (K=0)', '纯里程计 (K=0)', 'Odometry (K=0)') + '</div><div class="cb-val">' + rOdo.toFixed(2) + 'm</div><div class="cb-sub">RMSE</div></div>' +
          '<div class="compare-box"><div class="cb-lbl">' + T('純雷達 (K=1)', '纯雷达 (K=1)', 'Radar (K=1)') + '</div><div class="cb-val">' + rRad.toFixed(2) + 'm</div><div class="cb-sub">RMSE</div></div>' +
          '<div class="compare-box you"><div class="cb-lbl">' + T('你的融合 (K=' + K.toFixed(2) + ')', '你的融合 (K=' + K.toFixed(2) + ')', 'Yours (K=' + K.toFixed(2) + ')') + '</div><div class="cb-val">' + rUser.toFixed(2) + 'm</div><div class="cb-sub">' + (rUser < Math.min(rOdo, rRad) ? T('贏過兩個感測器！', '赢过两个传感器！', 'Beats both sensors!') : 'RMSE') + '</div></div>' +
          '<div class="compare-box best"><div class="cb-lbl">' + T('卡爾曼最優', '卡尔曼最优', 'Optimal Kalman') + '</div><div class="cb-val">' + rKal.toFixed(2) + 'm</div><div class="cb-sub">RMSE</div></div>' +
        '</div>' : '');

      draw(root.querySelector('#ch9Cv'));
      root.querySelector('#ch9K').addEventListener('input', function () {
        K = Number(this.value);
        root.querySelector('#ch9Kv').textContent = K.toFixed(2);
        draw(root.querySelector('#ch9Cv'));
      });
      root.querySelector('#ch9Rev').addEventListener('click', function () { revealed = true; render(); });
      root.querySelector('#ch9New').addEventListener('click', function () { genRun(); render(); });
    }
    genRun();
    render();
  });

  /* =========================================================
   * CH 10: CCTV to Floorplan (Homography Perspective Map)
   * ========================================================= */
  A.registerGame('ch10', function (root, api) {
    var TARGET = [[112, 72], [288, 72], [356, 232], [44, 232]];
    var DST = [[36, 40], [364, 40], [364, 240], [36, 240]];
    var PEDS = [
      { id: 1, x: 145, y: 108 }, { id: 2, x: 245, y: 120 }, { id: 3, x: 195, y: 158 },
      { id: 4, x: 105, y: 192 }, { id: 5, x: 295, y: 205 }, { id: 6, x: 215, y: 222 }
    ];
    var pins = [[90, 96], [312, 92], [334, 212], [72, 208]];
    var scanned = {};
    var dragIdx = -1;

    function solve8(A_mat, b) {
      var n = 8, M = [];
      for (var i = 0; i < n; i++) M.push(A_mat[i].slice().concat([b[i]]));
      for (var col = 0; col < n; col++) {
        var piv = col;
        for (var r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
        var tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
        if (Math.abs(M[col][col]) < 1e-9) return null;
        for (var r2 = col + 1; r2 < n; r2++) {
          var f = M[r2][col] / M[col][col];
          for (var c = col; c <= n; c++) M[r2][c] -= f * M[col][c];
        }
      }
      var x = new Array(n);
      for (var i2 = n - 1; i2 >= 0; i2--) {
        var s = M[i2][n];
        for (var c2 = i2 + 1; c2 < n; c2++) s -= M[i2][c2] * x[c2];
        x[i2] = s / M[i2][i2];
      }
      return x;
    }

    function computeH(src, dst) {
      var M = [], b = [];
      for (var i = 0; i < 4; i++) {
        var sx = src[i][0], sy = src[i][1], dx = dst[i][0], dy = dst[i][1];
        M.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]); b.push(dx);
        M.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]); b.push(dy);
      }
      var h = solve8(M, b);
      if (!h) return null;
      h.push(1);
      return h;
    }

    function project(H, x, y) {
      if (!H) return [0, 0];
      var w = H[6] * x + H[7] * y + H[8];
      return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
    }

    function avgErr() {
      var s = 0;
      for (var i = 0; i < 4; i++) s += Math.hypot(pins[i][0] - TARGET[i][0], pins[i][1] - TARGET[i][1]);
      return s / 4;
    }

    function drawAll() {
      var cL = root.querySelector('#ch10L'), cR = root.querySelector('#ch10R');
      var ctxL = cL.getContext('2d'), ctxR = cR.getContext('2d');
      var err = avgErr(), H = computeH(pins, DST), lbls = ['A', 'B', 'C', 'D'];

      ctxL.clearRect(0, 0, 400, 280);
      ctxL.fillStyle = '#1e293b'; ctxL.fillRect(0, 0, 400, 280);
      ctxL.fillStyle = '#334155';
      ctxL.beginPath(); ctxL.moveTo(TARGET[0][0], TARGET[0][1]);
      for (var i = 1; i < 4; i++) ctxL.lineTo(TARGET[i][0], TARGET[i][1]);
      ctxL.closePath(); ctxL.fill();
      ctxL.strokeStyle = '#38bdf8'; ctxL.lineWidth = 2; ctxL.setLineDash([6, 4]); ctxL.stroke(); ctxL.setLineDash([]);

      TARGET.forEach(function (pt) {
        ctxL.strokeStyle = '#34d399'; ctxL.lineWidth = 2;
        ctxL.beginPath(); ctxL.arc(pt[0], pt[1], 11, 0, Math.PI * 2); ctxL.stroke();
      });

      ctxL.strokeStyle = '#fbbf24'; ctxL.lineWidth = 2.5;
      ctxL.beginPath(); ctxL.moveTo(pins[0][0], pins[0][1]);
      for (var j = 1; j < 4; j++) ctxL.lineTo(pins[j][0], pins[j][1]);
      ctxL.closePath(); ctxL.stroke();

      PEDS.forEach(function (pd) {
        var on = !!scanned[pd.id];
        ctxL.fillStyle = on ? '#34d399' : '#fb7185';
        ctxL.beginPath(); ctxL.arc(pd.x, pd.y - 14, 7, 0, Math.PI * 2); ctxL.fill();
        ctxL.fillRect(pd.x - 5, pd.y - 7, 10, 12);
        ctxL.fillStyle = '#fff'; ctxL.font = 'bold 10px sans-serif'; ctxL.fillText('P' + pd.id, pd.x - 6, pd.y - 24);
      });

      pins.forEach(function (pt, idx) {
        ctxL.fillStyle = '#f59e0b';
        ctxL.beginPath(); ctxL.arc(pt[0], pt[1], 9, 0, Math.PI * 2); ctxL.fill();
        ctxL.fillStyle = '#0c1b33'; ctxL.font = 'bold 11px sans-serif'; ctxL.fillText(lbls[idx], pt[0] - 4, pt[1] + 4);
      });

      ctxR.clearRect(0, 0, 400, 280);
      ctxR.fillStyle = '#f8fafc'; ctxR.fillRect(0, 0, 400, 280);
      ctxR.fillStyle = '#e0f2fe'; ctxR.fillRect(36, 40, 328, 200);
      ctxR.strokeStyle = '#05306f'; ctxR.lineWidth = 2; ctxR.strokeRect(36, 40, 328, 200);
      ctxR.fillStyle = '#05306f'; ctxR.font = 'bold 12px monospace';
      ctxR.fillText('Top-Down Corridor (12m × 4m)', 94, 24);

      ctxR.strokeStyle = '#bae6fd'; ctxR.lineWidth = 1;
      for (var gx = 36; gx <= 364; gx += 328 / 6) {
        ctxR.beginPath(); ctxR.moveTo(gx, 40); ctxR.lineTo(gx, 240); ctxR.stroke();
      }
      ctxR.beginPath(); ctxR.moveTo(36, 140); ctxR.lineTo(364, 140); ctxR.stroke();

      // Matching A, B, C, D corner pins on floorplan
      DST.forEach(function (pt, idx) {
        ctxR.fillStyle = '#05306f';
        ctxR.beginPath(); ctxR.arc(pt[0], pt[1], 9, 0, Math.PI * 2); ctxR.fill();
        ctxR.fillStyle = '#fff'; ctxR.font = 'bold 10px sans-serif';
        ctxR.fillText(lbls[idx], pt[0] - 3.5, pt[1] + 3.5);
      });

      var count = 0;
      PEDS.forEach(function (pd) {
        if (!scanned[pd.id]) return;
        count++;
        var p = project(H, pd.x, pd.y);
        var mx = (((p[0] - 36) / 328) * 12).toFixed(1);
        var my = (((p[1] - 40) / 200) * 4).toFixed(1);
        ctxR.fillStyle = '#059669';
        ctxR.beginPath(); ctxR.arc(p[0], p[1], 7, 0, Math.PI * 2); ctxR.fill();
        var lx = Math.max(40, Math.min(286, p[0] - 30));
        var ly = Math.max(54, Math.min(228, p[1] - 11));
        ctxR.fillStyle = '#0c1b33'; ctxR.font = 'bold 10px monospace';
        ctxR.fillText('P' + pd.id + '(' + mx + ',' + my + 'm)', lx, ly);
      });

      var rho = Math.min(1, count / 6).toFixed(2);
      var stat = root.querySelector('#ch10Stat');
      if (stat) stat.textContent = T('對位誤差 ', '对位误差 ', 'Error ') + err.toFixed(1) + 'px · ' + T('已標記 ', '已标记 ', 'Scanned ') + count + '/6 · ρ=' + rho;
      if (err < 12 && count === 6) api.awardStars(3);
      else if (count >= 4) api.awardStars(2);
    }

    function canvasPt(canvas, e) {
      var r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
    }

    var legend =
      '<div class="legend-bar">' +
        '<span class="legend-item"><span class="leg-dot" style="background:#34d399"></span>' + T('綠圈＝地板實際基準角點', '绿圈＝地板实际基准角点', 'Green ring = True floor corner') + '</span>' +
        '<span class="legend-item"><span class="leg-dot" style="background:#f59e0b"></span>' + T('黃點 A–D＝可拖曳對齊點（對應右圖四角）', '黄点 A–D＝可拖拽对齐点（对应右图四角）', 'Amber A–D = Drag pins (match right corners)') + '</span>' +
        '<span class="legend-item"><span class="leg-dot" style="background:#fb7185"></span>' + T('紅人＝未掃描', '红人＝未扫描', 'Red = Unscanned') + '</span>' +
        '<span class="legend-item"><span class="leg-dot" style="background:#059669"></span>' + T('綠點＝換算後真實 (x,y) 公尺座標', '绿点＝换算后真实 (x,y) 米坐标', 'Green = Projected metric (x,y)') + '</span>' +
      '</div>';

    root.innerHTML =
      '<div class="goal-bar">' +
        '<span>' + T('<strong>步驟 1：</strong>拖動黃點 A–D 對齊綠圈地磚角（誤差 &lt;12px）。<strong>步驟 2：</strong>點擊畫面中的紅衣行人，即時投影到右側真實公尺平面圖！',
                     '<strong>步骤 1：</strong>拖动黄点 A–D 对齐绿圈地砖角（误差 &lt;12px）。<strong>步骤 2：</strong>点击画面中的红衣行人，实时投影到右侧真实米制平面图！',
                     '<strong>Step 1:</strong> Drag yellow pins A–D onto green floor rings (&lt;12px error). <strong>Step 2:</strong> Click pedestrians to project their coordinates onto the metric floorplan!') + '</span>' +
      '</div>' +
      '<div class="status-row">' +
        '<span class="metric-chip" id="ch10Stat"></span>' +
        '<button class="btn btn-sm" id="ch10Align">' + T('✨ 自動對齊角點', '✨ 自动对齐角点', '✨ Auto-Align') + '</button>' +
        '<button class="btn btn-primary btn-sm" id="ch10Scan">' + T('👥 掃描全部行人', '👥 扫描全部行人', '👥 Scan All') + '</button>' +
      '</div>' +
      '<div class="play-box">' + legend +
        '<div class="dual-canvas">' +
          '<div><div style="font-size:12px;font-weight:700;margin-bottom:4px;color:var(--mute)">' + T('左：斜拍 CCTV 監視畫面', '左：斜拍 CCTV 监视画面', 'Left: Perspective CCTV') + '</div><canvas id="ch10L" class="game-canvas" width="400" height="280"></canvas></div>' +
          '<div><div style="font-size:12px;font-weight:700;margin-bottom:4px;color:var(--mute)">' + T('右：單應性換算平面圖', '右：单应性换算平面图', 'Right: Rectified Floorplan') + '</div><canvas id="ch10R" class="game-canvas" width="400" height="280"></canvas></div>' +
        '</div>' +
      '</div>';

    var cL = root.querySelector('#ch10L');
    cL.addEventListener('pointerdown', function (e) {
      var pt = canvasPt(cL, e);
      for (var i = 0; i < 4; i++) {
        if (Math.hypot(pt[0] - pins[i][0], pt[1] - pins[i][1]) < 18) { dragIdx = i; cL.setPointerCapture(e.pointerId); return; }
      }
      for (var j = 0; j < PEDS.length; j++) {
        if (Math.hypot(pt[0] - PEDS[j].x, pt[1] - (PEDS[j].y - 6)) < 22) { scanned[PEDS[j].id] = true; drawAll(); return; }
      }
    });
    cL.addEventListener('pointermove', function (e) {
      if (dragIdx < 0) return;
      var pt = canvasPt(cL, e);
      pins[dragIdx] = [Math.max(12, Math.min(388, pt[0])), Math.max(12, Math.min(268, pt[1]))];
      drawAll();
    });
    cL.addEventListener('pointerup', function () { dragIdx = -1; });
    root.querySelector('#ch10Align').addEventListener('click', function () {
      pins = TARGET.map(function (p) { return p.slice(); }); drawAll();
    });
    root.querySelector('#ch10Scan').addEventListener('click', function () {
      PEDS.forEach(function (p) { scanned[p.id] = true; }); drawAll();
    });
    drawAll();
  });

  /* =========================================================
   * CH 11: Science Judge Challenge (Controlled Experiments)
   * ========================================================= */
  A.registerGame('ch11', function (root, api) {
    var cases = [
      {
        title: { tw: '報告 A：「Smart 完勝基線 45%！」', cn: '报告 A：“Smart 完胜基线 45%！”', en: 'Report A: "Smart Crushes Baseline by 45%!"' },
        stats: { tw: '樣本數 n = 1 個隨機種子｜Smart 等待 3.2 分 vs Baseline 5.8 分｜違規 0', cn: '样本数 n = 1 个随机种子｜Smart 等待 3.2 分 vs Baseline 5.8 分｜违规 0', en: 'n = 1 seed | Smart wait 3.2 min vs Baseline 5.8 min | Violations: 0' },
        bars: [55, 100], barLbls: ['3.2m', '5.8m'],
        answer: 0,
        opts: [
          { tw: '❌ 無效：只跑 1 個種子可能是運氣', cn: '❌ 无效：只跑 1 个种子可能是运气', en: '❌ Flawed: Only 1 seed (could be luck)' },
          { tw: '❌ 無效：兩組題目不同', cn: '❌ 无效：两组题目不同', en: '❌ Flawed: Different workloads' },
          { tw: '❌ 無效：出現安全違規', cn: '❌ 无效：出现安全违规', en: '❌ Flawed: Safety violation' },
          { tw: '✅ 有效：科學證據充分', cn: '✅ 有效：科学证据充分', en: '✅ Valid scientific proof' }
        ],
        exp: {
          tw: '只跑 1 個種子可能剛好抽中對 Smart 有利的訂單流！必須跑多種子（如 30 個）再看統計顯著性。',
          cn: '只跑 1 个种子可能刚好抽中对 Smart 有利的订单流！必须跑多种子（如 30 个）再看统计显著性。',
          en: 'A single seed can be pure luck! Always run multiple paired seeds (e.g., 30) and check consistency.'
        }
      },
      {
        title: { tw: '報告 B：「新演算法讓醫院完全不塞車！」', cn: '报告 B：“新算法让医院完全不塞车！”', en: 'Report B: "New Algorithm Eliminates Congestion!"' },
        stats: { tw: 'Smart 測於離峰下午（2 單/時）｜Baseline 測於早高峰（18 單/時）｜n = 20', cn: 'Smart 测于离峰下午（2 单/时）｜Baseline 测于早高峰（18 单/时）｜n = 20', en: 'Smart: quiet afternoon (2/hr) | Baseline: morning peak (18/hr) | n = 20' },
        bars: [22, 95], barLbls: ['1.4m', '6.1m'],
        answer: 1,
        opts: [
          { tw: '❌ 無效：樣本數太少', cn: '❌ 无效：样本数太少', en: '❌ Flawed: Too few seeds' },
          { tw: '❌ 無效：沒有使用相同負載對照', cn: '❌ 无效：没有使用相同负载对照', en: '❌ Flawed: Unfair mismatched workload' },
          { tw: '❌ 無效：出現安全違規', cn: '❌ 无效：出现安全违规', en: '❌ Flawed: Safety violation' },
          { tw: '✅ 有效：科學證據充分', cn: '✅ 有效：科学证据充分', en: '✅ Valid scientific proof' }
        ],
        exp: {
          tw: '這就像「考小學卷 vs 考大學卷」一樣不公平！JindoCloud 使用共用 ExogenousStream 確保兩組題目一模一樣。',
          cn: '这就像“考小学卷 vs 考大学卷”一样不公平！JindoCloud 使用共用 ExogenousStream 确保两组题目一模一样。',
          en: 'Comparing quiet hours against rush hour is unfair! Always replay identical ExogenousStream inputs.'
        }
      },
      {
        title: { tw: '報告 C：「平均耗時創下歷史新低！」', cn: '报告 C：“平均耗时创下历史新低！”', en: 'Report C: "All-Time Lowest Average Wait!"' },
        stats: { tw: '同種子 n = 30｜平均等待 4.1→3.6 分｜invariantViolationCount = 2 次（對撞）', cn: '同种子 n = 30｜平均等待 4.1→3.6 分｜invariantViolationCount = 2 次（对撞）', en: 'Paired n = 30 | Mean wait 4.1→3.6 min | invariantViolationCount = 2' },
        bars: [78, 88], barLbls: ['3.6m ⚠️', '4.1m'],
        answer: 2,
        opts: [
          { tw: '❌ 無效：樣本數太少', cn: '❌ 无效：样本数太少', en: '❌ Flawed: Too few seeds' },
          { tw: '❌ 無效：沒有使用相同負載對照', cn: '❌ 无效：没有使用相同负载对照', en: '❌ Flawed: Unfair workload' },
          { tw: '❌ 無效：違反硬性安全不變量', cn: '❌ 无效：违反硬性安全不变量', en: '❌ Flawed: Hard safety invariant violated' },
          { tw: '✅ 有效：科學證據充分', cn: '✅ 有效：科学证据充分', en: '✅ Valid scientific proof' }
        ],
        exp: {
          tw: '醫院系統中「安全永遠排第一」！只要 invariantViolationCount > 0，速度再快也不能上線。',
          cn: '医院系统中“安全永远排第一”！只要 invariantViolationCount > 0，速度再快也不能上线。',
          en: 'Safety comes first in hospitals! Any non-zero invariantViolationCount disqualifies a candidate immediately.'
        }
      },
      {
        title: { tw: '報告 D：「Smart 顯著縮短 P2–P4 尾端等待！」', cn: '报告 D：“Smart 显著缩短 P2–P4 尾端等待！”', en: 'Report D: "Smart Significantly Cuts Tail Wait!"' },
        stats: { tw: '同種子配對 n = 30｜安全違規 0｜p95 等待 18.4→11.2 分｜p < 0.01', cn: '同种子配对 n = 30｜安全违规 0｜p95 等待 18.4→11.2 分｜p < 0.01', en: 'Paired n = 30 | Violations: 0 | p95 wait 18.4→11.2 min | p < 0.01' },
        bars: [60, 100], barLbls: ['11.2m', '18.4m'],
        answer: 3,
        opts: [
          { tw: '❌ 無效：樣本數太少', cn: '❌ 无效：样本数太少', en: '❌ Flawed: Too few seeds' },
          { tw: '❌ 無效：沒有使用相同負載對照', cn: '❌ 无效：没有使用相同负载对照', en: '❌ Flawed: Unfair workload' },
          { tw: '❌ 無效：違反硬性安全不變量', cn: '❌ 无效：违反硬性安全不变量', en: '❌ Flawed: Hard safety invariant violated' },
          { tw: '✅ 有效：嚴謹可信的科學結論', cn: '✅ 有效：严谨可信的科学结论', en: '✅ Valid, rigorous scientific proof' }
        ],
        exp: {
          tw: '具備「多種子、同任務流、零安全違規、中位數與 p95 雙指標」與統計顯著性（p<0.01），完全符合對照實驗標準！',
          cn: '具备“多种子、同任务流、零安全违规、中位数与 p95 双指标”与统计显著性（p<0.01），完全符合对照实验标准！',
          en: 'Paired large-sample seeds, zero safety violations, tail p95 reporting, and p < 0.01 meet rigorous scientific standards!'
        }
      }
    ];

    var idx = 0, score = 0, picked = -1;

    function render() {
      if (idx >= cases.length) {
        api.awardStars(score === 4 ? 3 : score >= 3 ? 2 : 1);
        root.innerHTML =
          '<div class="feedback ok"><strong>' + T('🏅 評審完成！答對 ', '🏅 评审完成！答对 ', '🏅 Judging Complete! Score: ') + score + ' / 4</strong><br>' +
          T('以後寫專題報告或參加科展，記住檢查「同種子、多種子、零違規、中位數＋p95」這四大鐵律！',
            '以后写专题报告或参加科展，记住检查“同种子、多种子、零违规、中位数＋p95”这四大铁律！',
            'Remember the 4 rules for fair benchmarks: paired seeds, enough runs, zero safety violations, and median + p95!') + '</div>' +
          '<div class="status-row"><button class="btn btn-primary btn-sm" id="ch11Retry">' + T('再審一次', '再审一次', 'Judge Again') + '</button></div>';
        root.querySelector('#ch11Retry').addEventListener('click', function () { idx = 0; score = 0; picked = -1; render(); });
        return;
      }
      var cs = cases[idx];
      var w0 = cs.bars[0] * 2.1, w1 = cs.bars[1] * 2.1;
      var svg = '<svg viewBox="0 0 380 108" style="max-width:380px;display:block;margin:8px auto">' +
        '<rect x="55" y="18" width="' + w0 + '" height="24" rx="6" fill="#1f6fd0"/>' +
        '<text x="8" y="35" font-size="12" font-weight="800" fill="currentColor">Smart</text>' +
        '<text x="' + (63 + w0) + '" y="35" font-size="12" font-weight="800" fill="currentColor">' + cs.barLbls[0] + '</text>' +
        '<rect x="55" y="58" width="' + w1 + '" height="24" rx="6" fill="#94a3b8"/>' +
        '<text x="8" y="75" font-size="12" font-weight="800" fill="currentColor">Base</text>' +
        '<text x="' + (63 + w1) + '" y="75" font-size="12" font-weight="800" fill="currentColor">' + cs.barLbls[1] + '</text>' +
      '</svg>';

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><code>n</code> ' + T('＝測試隨機種子數', '＝测试随机种子数', '= number of random seeds') + '</span>' +
          '<span class="legend-item"><code>invariantViolationCount</code> ' + T('＝安全違規次數（必須為 0）', '＝安全违规次数（必须为 0）', '= hard safety violations (must be 0)') + '</span>' +
          '<span class="legend-item"><code>p95</code> ' + T('＝最慢 5% 的尾端等待時間', '＝最慢 5% 的尾端等待时间', '= worst 5% tail wait') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="status-row"><span class="metric-chip">' + T('案件 ', '案件 ', 'Case ') + (idx + 1) + ' / 4 · ' + T('答對 ', '答对 ', 'Correct ') + score + '</span></div>' +
        '<div class="play-box">' + legend +
          '<h3 style="margin:0 0 6px;color:var(--navy-ink)">' + A.t(cs.title) + '</h3>' +
          '<div style="font-size:13.5px;color:var(--mute);margin-bottom:6px">' + A.t(cs.stats) + '</div>' +
          svg +
        '</div>' +
        '<div class="judge-opts">' + cs.opts.map(function (o, i) {
          var cls = 'judge-opt';
          if (picked >= 0) {
            if (i === cs.answer) cls += ' right';
            else if (i === picked) cls += ' wrong';
          }
          return '<button class="' + cls + '" data-oi="' + i + '" ' + (picked >= 0 ? 'disabled' : '') + '>' + A.t(o) + '</button>';
        }).join('') + '</div>' +
        (picked >= 0 ? '<div class="feedback ' + (picked === cs.answer ? 'ok' : 'warn') + '">' +
          '<strong>' + (picked === cs.answer ? T('✅ 判斷正確！', '✅ 判断正确！', '✅ Correct! ') : T('⚠️ 差一點！', '⚠️ 差一点！', '⚠️ Good try! ')) + '</strong>' +
          A.t(cs.exp) +
          '<div style="margin-top:10px"><button class="btn btn-primary btn-sm" id="ch11Next">' + (idx === 3 ? T('查看總成績', '查看总成绩', 'See Score') : T('下一份報告 →', '下一份报告 →', 'Next Report →')) + '</button></div>' +
        '</div>' : '');

      var bs = root.querySelectorAll('.judge-opt');
      for (var i = 0; i < bs.length; i++) {
        bs[i].addEventListener('click', function () {
          picked = Number(this.getAttribute('data-oi'));
          if (picked === cs.answer) score++;
          render();
        });
      }
      var nx = root.querySelector('#ch11Next');
      if (nx) nx.addEventListener('click', function () { idx++; picked = -1; render(); });
    }
    render();
  });
})();
