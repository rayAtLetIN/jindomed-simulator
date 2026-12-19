(function () {
  var A = window.ARCADE;
  function T(tw, cn, en) { return A.t({ tw: tw, cn: cn, en: en }); }

  /* =========================================================
   * CH 1: Hospital Network Architect (Graphs & Connectivity)
   * ========================================================= */
  A.registerGame('ch1', function (root, api) {
    var nodes = [
      { id: 'W2A', x: 100, y: 145, lblPos: 'top', type: 'bed', name: { tw: '2A 病房', cn: '2A 病房', en: 'Ward 2A' } },
      { id: 'W3B', x: 100, y: 295, lblPos: 'bottom', type: 'bed', name: { tw: '3B 病房', cn: '3B 病房', en: 'Ward 3B' } },
      { id: 'J1', x: 285, y: 145, lblPos: 'top', type: 'junc', name: { tw: '北走廊路口', cn: '北走廊路口', en: 'North Junction' } },
      { id: 'J2', x: 285, y: 295, lblPos: 'bottom', type: 'junc', name: { tw: '南走廊路口', cn: '南走廊路口', en: 'South Junction' } },
      { id: 'CT', x: 485, y: 145, lblPos: 'top', type: 'dept', name: { tw: 'CT 檢查室', cn: 'CT 检查室', en: 'CT Room' } },
      { id: 'OR', x: 485, y: 295, lblPos: 'bottom', type: 'dept', name: { tw: '2F 手術室', cn: '2F 手术室', en: 'OR-2F' } },
      { id: 'CHG', x: 685, y: 220, lblPos: 'bottom', type: 'chg', name: { tw: '機械人充電站', cn: '机器人充电站', en: 'Charge Station' } }
    ];
    var cand = [
      { id: 'e1', a: 'W2A', b: 'J1', cost: 10, oneWay: false },
      { id: 'e2', a: 'W3B', b: 'J2', cost: 10, oneWay: false },
      { id: 'e3', a: 'J1', b: 'J2', cost: 10, oneWay: false },
      { id: 'e4', a: 'J1', b: 'CT', cost: 10, oneWay: false },
      { id: 'e5', a: 'J2', b: 'OR', cost: 10, oneWay: false },
      { id: 'e6', a: 'CT', b: 'CHG', cost: 12, oneWay: false },
      { id: 'e7', a: 'OR', b: 'CHG', cost: 12, oneWay: false },
      { id: 'e8', a: 'CT', b: 'OR', cost: 6, oneWay: true },
      { id: 'e9', a: 'J1', b: 'CHG', cost: 18, oneWay: false, curve: { cx: 495, cy: -55, bx: 490, by: 64 } },
      { id: 'e10', a: 'J2', b: 'CHG', cost: 18, oneWay: false, curve: { cx: 495, cy: 495, bx: 490, by: 376 } },
      { id: 'e11', a: 'W2A', b: 'W3B', cost: 14, oneWay: false }
    ];
    var optimal = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'];
    var active = { e8: true };
    var result = null;
    var badNodes = {};

    function nodeById(id) {
      for (var i = 0; i < nodes.length; i++) if (nodes[i].id === id) return nodes[i];
      return null;
    }

    function totalCost() {
      var sum = 0;
      for (var i = 0; i < cand.length; i++) if (active[cand[i].id]) sum += cand[i].cost;
      return sum;
    }

    function validate() {
      var dir = {}, rev = {}, undir = {};
      nodes.forEach(function (n) { dir[n.id] = []; rev[n.id] = []; undir[n.id] = []; });
      cand.forEach(function (e) {
        if (!active[e.id]) return;
        dir[e.a].push(e.b);
        rev[e.b].push(e.a);
        undir[e.a].push(e.b);
        undir[e.b].push(e.a);
        if (!e.oneWay) {
          dir[e.b].push(e.a);
          rev[e.a].push(e.b);
        }
      });
      function bfs(start, adj) {
        var vis = {}, q = [start];
        vis[start] = true;
        while (q.length) {
          var u = q.shift();
          adj[u].forEach(function (v) { if (!vis[v]) { vis[v] = true; q.push(v); } });
        }
        return vis;
      }
      badNodes = {};
      var isolated = nodes.filter(function (n) { return undir[n.id].length === 0; });
      if (isolated.length) {
        isolated.forEach(function (n) { badNodes[n.id] = true; });
        return { ok: false, msg: T('還有孤立節點未連接：', '还有孤立节点未连接：', 'Isolated node(s) not connected: ') + isolated.map(function (n) { return A.t(n.name); }).join(', ') };
      }
      var fwd = bfs('W2A', dir);
      var bwd = bfs('W2A', rev);
      var notStrong = nodes.filter(function (n) { return !fwd[n.id] || !bwd[n.id]; });
      if (notStrong.length) {
        notStrong.forEach(function (n) { badNodes[n.id] = true; });
        return { ok: false, msg: T('偵測到單行道死胡同或斷連！以下節點無法雙向往返全院：', '检测到单行道死胡同或断连！以下节点无法双向往返全院：', 'One-way trap or disconnected component! Cannot round-trip: ') + notStrong.map(function (n) { return A.t(n.name); }).join(', ') };
      }
      var cost = totalCost();
      var stars = cost <= 62 ? 3 : cost <= 76 ? 2 : 1;
      api.awardStars(stars);
      return {
        ok: true,
        stars: stars,
        cost: cost,
        msg: cost <= 62
          ? T('完美！全院 7 節點強連通且僅花費最佳成本 62（獲得 ★★★）！', '完美！全院 7 节点强连通且仅花费最佳成本 62（获得 ★★★）！', 'Perfect! All 7 nodes strongly connected at optimal cost 62 (★★★)!')
          : T('全院已暢通！總成本 ' + cost + '（試試壓到 62 以下拿 ★★★！）', '全院已畅通！总成本 ' + cost + '（试试压到 62 以下拿 ★★★！）', 'All connected! Cost ' + cost + ' (try ≤ 62 for ★★★!).')
      };
    }

    function render() {
      var cost = totalCost();
      var svgEdges = cand.map(function (e) {
        var na = nodeById(e.a), nb = nodeById(e.b);
        var on = !!active[e.id];
        var stroke = on ? (e.oneWay ? '#d97706' : '#1f6fd0') : '#94a3b8';
        var dash = on ? '' : 'stroke-dasharray="7 6"';
        var sw = on ? 6 : 3;
        var geom, mx, my, bw = 42, lbl = String(e.cost);

        if (e.curve) {
          var d = 'M ' + na.x + ' ' + na.y + ' Q ' + e.curve.cx + ' ' + e.curve.cy + ' ' + nb.x + ' ' + nb.y;
          mx = e.curve.bx; my = e.curve.by;
          geom = '<path d="' + d + '" fill="none" stroke="transparent" stroke-width="22"/>' +
                 '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round" ' + dash + ' opacity="' + (on ? '1' : '0.58') + '"/>';
        } else if (e.oneWay) {
          var y1 = na.y + 26, y2 = nb.y - 30;
          mx = na.x; my = (na.y + nb.y) / 2;
          bw = 72;
          lbl = T('單行 ↓' + e.cost, '单行 ↓' + e.cost, '1-way ↓' + e.cost);
          geom = '<line x1="' + na.x + '" y1="' + y1 + '" x2="' + nb.x + '" y2="' + y2 + '" stroke="transparent" stroke-width="26"/>' +
                 '<line x1="' + na.x + '" y1="' + y1 + '" x2="' + nb.x + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round" ' + dash + ' marker-end="url(#arrCh1)" opacity="' + (on ? '1' : '0.7') + '"/>';
        } else {
          mx = (na.x + nb.x) / 2; my = (na.y + nb.y) / 2;
          geom = '<line x1="' + na.x + '" y1="' + na.y + '" x2="' + nb.x + '" y2="' + nb.y + '" stroke="transparent" stroke-width="22"/>' +
                 '<line x1="' + na.x + '" y1="' + na.y + '" x2="' + nb.x + '" y2="' + nb.y + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round" ' + dash + ' opacity="' + (on ? '1' : '0.58') + '"/>';
        }

        return '<g class="ch1-edge" data-eid="' + e.id + '" style="cursor:pointer">' +
          geom +
          '<rect x="' + (mx - bw / 2) + '" y="' + (my - 12) + '" width="' + bw + '" height="24" rx="8" fill="' + (on ? (e.oneWay ? '#fef3c7' : '#e0f2fe') : '#f8fafc') + '" stroke="' + stroke + '" stroke-width="1.5"/>' +
          '<text x="' + mx + '" y="' + (my + 4) + '" text-anchor="middle" font-size="11.5" font-weight="800" fill="' + (on ? '#0c1b33' : '#475569') + '">' + lbl + '</text>' +
          '</g>';
      }).join('');

      var svgNodes = nodes.map(function (n) {
        var fill = n.type === 'bed' ? '#059669' : n.type === 'dept' ? '#1f6fd0' : n.type === 'chg' ? '#d97706' : '#475569';
        var ring = badNodes[n.id] ? '<circle cx="' + n.x + '" cy="' + n.y + '" r="31" fill="none" stroke="#dc2626" stroke-width="4" stroke-dasharray="6 4"/>' : '';
        var ly = n.lblPos === 'top' ? n.y - 38 : n.y + 42;
        return ring +
          '<circle cx="' + n.x + '" cy="' + n.y + '" r="24" fill="' + fill + '" stroke="#fff" stroke-width="3"/>' +
          '<text x="' + n.x + '" y="' + (n.y + 4) + '" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff">' + n.id + '</text>' +
          '<text x="' + n.x + '" y="' + ly + '" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">' + A.t(n.name) + '</text>';
      }).join('');

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="leg-dot" style="background:#059669"></span>' + T('病房起點 (W2A / W3B)', '病房起点 (W2A / W3B)', 'Wards (W2A / W3B)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#475569"></span>' + T('走廊路口 (J1 / J2)', '走廊路口 (J1 / J2)', 'Junctions (J1 / J2)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#1f6fd0"></span>' + T('檢查/手術室 (CT / OR)', '检查/手术室 (CT / OR)', 'Depts (CT / OR)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#d97706"></span>' + T('充電站 (CHG)', '充电站 (CHG)', 'Charge Station (CHG)') + '</span>' +
          '<span class="legend-item"><span class="leg-line" style="color:#1f6fd0"></span>' + T('已鋪設雙向走廊', '已铺设双向走廊', 'Built 2-way') + '</span>' +
          '<span class="legend-item"><span class="leg-line" style="color:#d97706"></span>' + T('單行道（只進不出小心！）', '单行道（只进不出小心！）', '1-way trap') + '</span>' +
          '<span class="legend-item"><span class="leg-line dash" style="color:#94a3b8"></span>' + T('候選走廊（數字＝建設成本）', '候选走廊（数字＝建设成本）', 'Candidate (number = cost)') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="goal-bar">' +
          '<span><strong>' + T('任務：', '任务：', 'Goal: ') + '</strong>' +
            T('點擊虛線鋪設走廊（已預置一條超便宜但危險的單行道 CT→OR，小心！）。讓全部 7 個節點都能雙向連通到充電站 CHG，成本 ≤ 62 拿 ★★★！',
              '点击虚线铺设走廊（已预置一条超便宜但危险的单行道 CT→OR，小心！）。让全部 7 个节点都能双向连通到充电站 CHG，成本 ≤ 62 拿 ★★★！',
              'Click dashed corridors to build/remove roads (beware the cheap 1-way trap CT→OR!). Connect all 7 nodes with strong connectivity; cost ≤ 62 earns ★★★.') +
          '</span>' +
        '</div>' +
        '<div class="status-row">' +
          '<span class="metric-chip ' + (cost <= 62 ? 'ok' : cost <= 76 ? 'warn' : '') + '">' + T('目前總成本：', '当前总成本：', 'Total Cost: ') + cost + ' / 62 ★</span>' +
          '<button class="btn btn-primary btn-sm" id="ch1Check">' + T('🔍 檢查路網連通性', '🔍 检查路网连通性', '🔍 Validate Network') + '</button>' +
          '<button class="btn btn-sm" id="ch1Opt">' + T('💡 顯示最佳解', '💡 显示最佳解', '💡 Show Optimal') + '</button>' +
          '<button class="btn btn-sm" id="ch1Clear">' + T('清空重鋪', '清空重铺', 'Clear All') + '</button>' +
        '</div>' +
        '<div class="play-box">' +
          legend +
          '<svg class="game-svg" viewBox="0 0 780 440">' +
            '<defs><marker id="arrCh1" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" refX="10" refY="7" orient="auto"><path d="M 1 1 L 12 7 L 1 13 z" fill="#d97706"/></marker></defs>' +
            svgEdges + svgNodes +
          '</svg>' +
        '</div>' +
        (result ? '<div class="feedback ' + (result.ok ? 'ok' : 'danger') + '">' + result.msg + '</div>' : '');

      var edgeEls = root.querySelectorAll('.ch1-edge');
      for (var i = 0; i < edgeEls.length; i++) {
        edgeEls[i].addEventListener('click', function () {
          var id = this.getAttribute('data-eid');
          active[id] = !active[id];
          result = null;
          badNodes = {};
          render();
        });
      }
      root.querySelector('#ch1Check').addEventListener('click', function () { result = validate(); render(); });
      root.querySelector('#ch1Opt').addEventListener('click', function () {
        active = {};
        optimal.forEach(function (id) { active[id] = true; });
        result = { ok: true, msg: T('這就是最小生成樹（MST）最佳解：6 條雙向走廊，總成本 62，全院零死胡同！', '这就是最小生成树（MST）最佳解：6 条双向走廊，总成本 62，全院零死胡同！', 'Optimal spanning-tree solution: 6 bidirectional corridors, total cost 62, zero dead ends!') };
        badNodes = {};
        render();
      });
      root.querySelector('#ch1Clear').addEventListener('click', function () { active = {}; result = null; badNodes = {}; render(); });
    }
    render();
  });

  /* =========================================================
   * CH 2: ER Triage Captain (Priority Queue & Aging)
   * ========================================================= */
  A.registerGame('ch2', function (root, api) {
    var BASE = { P1: 500, P2: 200, P3: 100, P4: 10 };
    var LIMIT = { P1: 2, P2: 3, P3: 4, P4: 6 };
    var SCHEDULE = [
      { id: 'T1', prio: 'P3', label: { tw: '2A 轉床', cn: '2A 转床', en: '2A Transfer' }, arr: 0 },
      { id: 'T2', prio: 'P2', label: { tw: '3B CT 檢查', cn: '3B CT 检查', en: '3B CT Scan' }, arr: 0 },
      { id: 'T3', prio: 'P4', label: { tw: '4A 空床調撥', cn: '4A 空床调拨', en: '4A Empty Bed' }, arr: 0 },
      { id: 'T4', prio: 'P1', label: { tw: '急診手術轉運', cn: '急诊手术转运', en: 'ER Surgery' }, arr: 1 },
      { id: 'T5', prio: 'P2', label: { tw: '2B 超聲檢查', cn: '2B 超声检查', en: '2B Ultrasound' }, arr: 2 },
      { id: 'T6', prio: 'P1', label: { tw: '心導管急症', cn: '心导管急症', en: 'Cath Lab Urgent' }, arr: 3 },
      { id: 'T7', prio: 'P3', label: { tw: '3A 出院轉運', cn: '3A 出院转运', en: '3A Discharge' }, arr: 4 },
      { id: 'T8', prio: 'P2', label: { tw: '4B MRI 檢查', cn: '4B MRI 检查', en: '4B MRI Scan' }, arr: 5 }
    ];

    function simStrategy(mode) {
      var waits = {}, overdue = 0, p1Max = 0, p3Max = 0;
      var served = {};
      for (var t = 0; t < SCHEDULE.length; t++) {
        var avail = SCHEDULE.filter(function (x) { return x.arr <= t && !served[x.id]; });
        avail.sort(function (a, b) {
          var wa = t - a.arr, wb = t - b.arr;
          var sa = BASE[a.prio], sb = BASE[b.prio];
          if (mode === 'aging') {
            if (a.prio !== 'P1') sa = Math.min(495, sa + 60 * wa);
            if (b.prio !== 'P1') sb = Math.min(495, sb + 60 * wb);
          }
          if (sb !== sa) return sb - sa;
          return a.arr - b.arr;
        });
        var pick = avail[0];
        var w = t - pick.arr;
        waits[pick.id] = w;
        served[pick.id] = true;
        if (w > LIMIT[pick.prio]) overdue++;
        if (pick.prio === 'P1' && w > p1Max) p1Max = w;
        if (pick.prio === 'P3' && w > p3Max) p3Max = w;
      }
      return { overdue: overdue, p1Max: p1Max, p3Max: p3Max };
    }

    var turn = 0, served = {}, pOverdue = 0, p1Max = 0, p3Max = 0, lastLog = '', done = false;

    function render() {
      var agingRes = simStrategy('aging');
      var staticRes = simStrategy('static');
      if (turn >= SCHEDULE.length && !done) {
        done = true;
        var stars = (pOverdue === 0 && p1Max <= 1) ? 3 : (pOverdue <= 1) ? 2 : 1;
        api.awardStars(stars);
      }

      var avail = SCHEDULE.filter(function (x) { return x.arr <= turn && !served[x.id]; });
      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="prio-tag prio-P1">P1</span>' + T('急症基礎 500（上限 2t）', '急症基础 500（上限 2t）', 'Urgent base 500 (limit 2t)') + '</span>' +
          '<span class="legend-item"><span class="prio-tag prio-P2">P2</span>' + T('檢查基礎 200（上限 3t）', '检查基础 200（上限 3t）', 'Exam base 200 (limit 3t)') + '</span>' +
          '<span class="legend-item"><span class="prio-tag prio-P3">P3</span>' + T('轉床/出院 100（上限 4t）', '转床/出院 100（上限 4t）', 'Transfer 100 (limit 4t)') + '</span>' +
          '<span class="legend-item"><span class="prio-tag prio-P4">P4</span>' + T('空床 10（上限 6t）', '空床 10（上限 6t）', 'Empty 10 (limit 6t)') + '</span>' +
          '<span class="legend-item">' + T('💡 P2–P4 每等 1 回合 +60 分（封頂 495 < P1）', '💡 P2–P4 每等 1 回合 +60 分（封顶 495 < P1）', '💡 P2–P4 +60/turn aging (capped 495 < P1)') + '</span>' +
        '</div>';

      var html =
        '<div class="goal-bar">' +
          '<span><strong>' + T('回合 ', '回合 ', 'Turn ') + Math.min(turn + 1, SCHEDULE.length) + '/' + SCHEDULE.length + '：</strong>' +
            T('每回合只有 1 台機械人空閒！點擊你要先派的病床（耐心條滿了就算超時）。', '每回合只有 1 台机器人空闲！点击你要先派的病床（耐心条满了就算超时）。', 'One robot frees up each turn. Click which patient to dispatch first before their patience runs out!') +
          '</span>' +
        '</div>' +
        '<div class="status-row">' +
          '<span class="metric-chip ' + (pOverdue === 0 ? 'ok' : 'danger') + '">' + T('超時單數：', '超时单数：', 'Overdue: ') + pOverdue + '</span>' +
          '<span class="metric-chip">' + T('P1 最大等待：', 'P1 最大等待：', 'P1 Max Wait: ') + p1Max + T(' 回合', ' 回合', 't') + '</span>' +
          '<span class="metric-chip">' + T('P3 最大等待：', 'P3 最大等待：', 'P3 Max Wait: ') + p3Max + T(' 回合', ' 回合', 't') + '</span>' +
          '<button class="btn btn-sm" id="ch2Reset">' + T('重來', '重来', 'Restart') + '</button>' +
        '</div>' + legend;

      if (!done) {
        html += '<div class="triage-grid">' + avail.map(function (tk) {
          var w = turn - tk.arr;
          var lim = LIMIT[tk.prio];
          var pct = Math.min(100, Math.round((w / lim) * 100));
          var over = w > lim;
          var barCol = over ? '#dc2626' : pct >= 66 ? '#f59e0b' : '#059669';
          var ageBoost = tk.prio === 'P1' ? 0 : Math.min(495 - BASE[tk.prio], 60 * w);
          var dynScore = BASE[tk.prio] + ageBoost;
          return '<button class="triage-card ' + (over ? 'overdue' : '') + '" data-tid="' + tk.id + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center">' +
              '<span class="prio-tag prio-' + tk.prio + '">' + tk.prio + '</span>' +
              '<span style="font-size:12px;font-weight:700;color:var(--mute)">' + T('動態分 ', '动态分 ', 'Score ') + dynScore + '</span>' +
            '</div>' +
            '<strong style="font-size:15px">' + tk.id + ' · ' + A.t(tk.label) + '</strong>' +
            '<div style="font-size:12.5px;color:var(--mute)">' + T('已等 ' + w + ' / 上限 ' + lim + ' 回合', '已等 ' + w + ' / 上限 ' + lim + ' 回合', 'Wait ' + w + ' / Limit ' + lim) + (over ? ' ⚠️' : '') + '</div>' +
            '<div class="patience-bar"><div class="patience-fill" style="width:' + pct + '%;background:' + barCol + '"></div></div>' +
          '</button>';
        }).join('') + '</div>';
        if (lastLog) html += '<div class="feedback">' + lastLog + '</div>';
      } else {
        html +=
          '<div class="feedback ok"><strong>' + T('🎉 8 張訂單全數處理完畢！來看看三種策略的對決：', '🎉 8 张订单全数处理完毕！来看看三种策略的对决：', '🎉 All 8 orders dispatched! Compare your score vs. the algorithms:') + '</strong></div>' +
          '<div class="compare-grid">' +
            '<div class="compare-box you"><div class="cb-lbl">' + T('你的成績', '你的成绩', 'Your Result') + '</div><div class="cb-val">' + pOverdue + ' ' + T('超時', '超时', 'Late') + '</div><div class="cb-sub">P1 max ' + p1Max + 't · P3 max ' + p3Max + 't</div></div>' +
            '<div class="compare-box"><div class="cb-lbl">' + T('純靜態等級（無老化）', '纯静态等级（无老化）', 'Static (No Aging)') + '</div><div class="cb-val">' + staticRes.overdue + ' ' + T('超時', '超时', 'Late') + '</div><div class="cb-sub">P1 max ' + staticRes.p1Max + 't · P3 max ' + staticRes.p3Max + 't</div></div>' +
            '<div class="compare-box best"><div class="cb-lbl">' + T('JindoCloud 老化佇列', 'JindoCloud 老化队列', 'JindoCloud Aging') + '</div><div class="cb-val">' + agingRes.overdue + ' ' + T('超時', '超时', 'Late') + '</div><div class="cb-sub">P1 max ' + agingRes.p1Max + 't · P3 max ' + agingRes.p3Max + 't</div></div>' +
          '</div>';
      }

      root.innerHTML = html;
      var btns = root.querySelectorAll('.triage-card');
      for (var i = 0; i < btns.length; i++) {
        btns[i].addEventListener('click', function () {
          var tid = this.getAttribute('data-tid');
          var tk = SCHEDULE.filter(function (x) { return x.id === tid; })[0];
          var w = turn - tk.arr;
          served[tid] = true;
          if (w > LIMIT[tk.prio]) pOverdue++;
          if (tk.prio === 'P1' && w > p1Max) p1Max = w;
          if (tk.prio === 'P3' && w > p3Max) p3Max = w;
          lastLog = T('已派遣 ', '已派遣 ', 'Dispatched ') + '<strong>' + tk.id + ' (' + tk.prio + ')</strong> — ' + T('等待了 ', '等待了 ', 'waited ') + w + T(' 回合。', ' 回合。', ' turn(s).');
          turn++;
          render();
        });
      }
      root.querySelector('#ch2Reset').addEventListener('click', function () {
        turn = 0; served = {}; pOverdue = 0; p1Max = 0; p3Max = 0; lastLog = ''; done = false; render();
      });
    }
    render();
  });

  /* =========================================================
   * CH 3: Ripple Explorer (Dijkstra Step-by-Step)
   * ========================================================= */
  A.registerGame('ch3', function (root, api) {
    var nodes = [
      { id: 'Y', x: 65, y: 135, pos: 'top', role: { tw: '反方向尾端', cn: '反方向尾端', en: 'Opposite End' } },
      { id: 'X', x: 145, y: 260, pos: 'bottom', role: { tw: '反方向走廊', cn: '反方向走廊', en: 'Back Corridor' } },
      { id: 'S', x: 255, y: 260, pos: 'bottom', role: { tw: '起點病房', cn: '起点病房', en: 'Start Ward' } },
      { id: 'A', x: 365, y: 135, pos: 'top', role: { tw: '北路口', cn: '北路口', en: 'North Junc' } },
      { id: 'B', x: 365, y: 260, pos: 'bottom', role: { tw: '南路口', cn: '南路口', en: 'South Junc' } },
      { id: 'C', x: 525, y: 135, pos: 'top', role: { tw: '電梯前廳', cn: '电梯前厅', en: 'Lift Lobby' } },
      { id: 'D', x: 595, y: 260, pos: 'bottom', role: { tw: '東側通道', cn: '东侧通道', en: 'East Hall' } },
      { id: 'T', x: 705, y: 135, pos: 'top', role: { tw: 'CT 終點', cn: 'CT 终点', en: 'CT Goal' } }
    ];
    var edges = [
      ['S', 'A', 4], ['S', 'B', 2], ['B', 'A', 1], ['A', 'C', 5],
      ['B', 'C', 8], ['B', 'D', 9], ['C', 'D', 2], ['C', 'T', 6],
      ['D', 'T', 3], ['S', 'X', 3], ['X', 'Y', 2]
    ];
    var adj = {};
    nodes.forEach(function (n) { adj[n.id] = []; });
    edges.forEach(function (e) { adj[e[0]].push([e[1], e[2]]); adj[e[1]].push([e[0], e[2]]); });

    var dist, prev, doneSet, mistakes, msg, finished, bestPath;

    function reset() {
      dist = {}; prev = {}; doneSet = {}; mistakes = 0; finished = false; bestPath = [];
      nodes.forEach(function (n) { dist[n.id] = Infinity; });
      dist.S = 0;
      msg = T('從起點 S（d=0）開始！請點擊下一個「暫定距離 d 最小」的未鎖定路口。', '从起点 S（d=0）开始！请点击下一个“暂定距离 d 最小”的未锁定路口。', 'Start at S (d=0)! Click the unsettled node with the smallest tentative distance.');
      render();
    }

    function pick(id) {
      if (finished || doneSet[id]) return;
      var minD = Infinity;
      nodes.forEach(function (n) {
        if (!doneSet[n.id] && dist[n.id] < minD) minD = dist[n.id];
      });
      if (dist[id] !== minD) {
        mistakes++;
        var minNode = nodes.filter(function (n) { return !doneSet[n.id] && dist[n.id] === minD; })[0];
        msg = T('❌ 還不是最近喔！目前 ' + id + ' 距離是 ' + (dist[id] === Infinity ? '∞' : dist[id]) + '，但 ' + minNode.id + ' 只有 ' + minD + '。',
                '❌ 还不是最近哦！当前 ' + id + ' 距离是 ' + (dist[id] === Infinity ? '∞' : dist[id]) + '，但 ' + minNode.id + ' 只有 ' + minD + '。',
                '❌ Not the closest yet! ' + id + ' is at ' + (dist[id] === Infinity ? '∞' : dist[id]) + ', whereas ' + minNode.id + ' is only ' + minD + '.');
        render();
        return;
      }
      doneSet[id] = true;
      var relaxed = [];
      adj[id].forEach(function (pair) {
        var v = pair[0], w = pair[1];
        if (!doneSet[v] && dist[id] + w < dist[v]) {
          var old = dist[v] === Infinity ? '∞' : dist[v];
          dist[v] = dist[id] + w;
          prev[v] = id;
          relaxed.push(v + ': ' + old + '→' + dist[v]);
        }
      });
      if (id === 'T') {
        finished = true;
        var cur = 'T';
        while (cur) { bestPath.unshift(cur); cur = prev[cur]; }
        var stars = mistakes <= 1 ? 3 : mistakes <= 3 ? 2 : 1;
        api.awardStars(stars);
        msg = T('🎉 抵達終點 T！最短路徑：' + bestPath.join(' → ') + '（共 13 秒）。注意到嗎？算法也白白去看了反方向的 X、Y 呢！',
                '🎉 抵达终点 T！最短路径：' + bestPath.join(' → ') + '（共 13 秒）。注意到了吗？算法也白白去看了反方向的 X、Y 呢！',
                '🎉 Goal T locked! Shortest path: ' + bestPath.join(' → ') + ' (13s). Notice Dijkstra still wasted steps checking opposite nodes X & Y!');
      } else {
        msg = T('✅ 鎖定 ' + id + '（d=' + dist[id] + '）' + (relaxed.length ? '｜鬆弛更新：' + relaxed.join('、') : '｜無更短鄰居'),
                '✅ 锁定 ' + id + '（d=' + dist[id] + '）' + (relaxed.length ? '｜松弛更新：' + relaxed.join('、') : '｜无更短邻居'),
                '✅ Locked ' + id + ' (d=' + dist[id] + ')' + (relaxed.length ? ' | Relaxed: ' + relaxed.join(', ') : ' | No updates'));
      }
      render();
    }

    function nById(id) { return nodes.filter(function (n) { return n.id === id; })[0]; }

    function render() {
      var pathPairs = {};
      for (var k = 0; k < bestPath.length - 1; k++) {
        pathPairs[bestPath[k] + '-' + bestPath[k + 1]] = true;
        pathPairs[bestPath[k + 1] + '-' + bestPath[k]] = true;
      }
      var svgE = edges.map(function (e) {
        var na = nById(e[0]), nb = nById(e[1]);
        var hi = pathPairs[e[0] + '-' + e[1]];
        var mx = (na.x + nb.x) / 2, my = (na.y + nb.y) / 2;
        return '<line x1="' + na.x + '" y1="' + na.y + '" x2="' + nb.x + '" y2="' + nb.y + '" stroke="' + (hi ? '#059669' : '#94a3b8') + '" stroke-width="' + (hi ? 6 : 3) + '"/>' +
          '<circle cx="' + mx + '" cy="' + my + '" r="12" fill="#fff" stroke="' + (hi ? '#059669' : '#64748b') + '" stroke-width="1.5"/>' +
          '<text x="' + mx + '" y="' + (my + 4) + '" text-anchor="middle" font-size="11" font-weight="800" fill="#0c1b33">' + e[2] + '</text>';
      }).join('');

      var svgN = nodes.map(function (n) {
        var isDone = !!doneSet[n.id];
        var dTxt = 'd=' + (dist[n.id] === Infinity ? '∞' : String(dist[n.id]));
        var fill = isDone ? '#059669' : (dist[n.id] < Infinity ? '#1f6fd0' : '#64748b');
        if (n.id === 'T' && !isDone) fill = '#d97706';
        var rectY = n.pos === 'top' ? n.y - 54 : n.y + 32;
        var textY = rectY + 15;
        var roleY = n.pos === 'top' ? n.y - 64 : n.y + 72;
        return '<g class="ch3-node" data-nid="' + n.id + '" style="cursor:' + (isDone || finished ? 'default' : 'pointer') + '">' +
          '<circle cx="' + n.x + '" cy="' + n.y + '" r="25" fill="' + fill + '" stroke="#fff" stroke-width="3"/>' +
          '<text x="' + n.x + '" y="' + (n.y + 5) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">' + n.id + '</text>' +
          '<rect x="' + (n.x - 26) + '" y="' + rectY + '" width="52" height="22" rx="6" fill="' + (isDone ? '#d1fae5' : '#e0f2fe') + '" stroke="' + fill + '" stroke-width="1.5"/>' +
          '<text x="' + n.x + '" y="' + textY + '" text-anchor="middle" font-size="11.5" font-weight="800" fill="#0c1b33">' + dTxt + '</text>' +
          '<text x="' + n.x + '" y="' + roleY + '" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor" opacity="0.82">' + A.t(n.role) + '</text>' +
        '</g>';
      }).join('');

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="leg-dot" style="background:#059669"></span>' + T('已鎖定最短距離', '已锁定最短距离', 'Locked (shortest known)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#1f6fd0"></span>' + T('候選中（可點擊）', '候选中（可点击）', 'Frontier (clickable)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#64748b"></span>' + T('尚未探索 (d=∞)', '尚未探索 (d=∞)', 'Unvisited (d=∞)') + '</span>' +
          '<span class="legend-item"><span class="leg-dot" style="background:#d97706"></span>' + T('終點 T', '终点 T', 'Goal T') + '</span>' +
          '<span class="legend-item"><code>d=</code> ' + T('距起點累計秒數 · 小圓圈＝走廊耗時', '距起点累计秒数 · 小圆圈＝走廊耗时', 'Cumulative dist · circle = edge seconds') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="status-row">' +
          '<span class="metric-chip">' + T('已鎖定：', '已锁定：', 'Locked: ') + Object.keys(doneSet).length + ' / ' + nodes.length + '</span>' +
          '<span class="metric-chip ' + (mistakes === 0 ? 'ok' : mistakes <= 1 ? 'warn' : 'danger') + '">' + T('選錯次數：', '选错次数：', 'Mistakes: ') + mistakes + '</span>' +
          '<button class="btn btn-sm" id="ch3Reset">' + T('重新開始', '重新开始', 'Restart') + '</button>' +
        '</div>' +
        '<div class="play-box">' + legend + '<svg class="game-svg" viewBox="0 0 780 370">' + svgE + svgN + '</svg></div>' +
        '<div class="feedback ' + (finished ? 'ok' : '') + '">' + msg + '</div>';

      var gs = root.querySelectorAll('.ch3-node');
      for (var i = 0; i < gs.length; i++) {
        gs[i].addEventListener('click', function () { pick(this.getAttribute('data-nid')); });
      }
      root.querySelector('#ch3Reset').addEventListener('click', reset);
    }
    reset();
  });

  /* =========================================================
   * CH 4: Compass Search Duel (A* vs Dijkstra vs Greedy)
   * ========================================================= */
  A.registerGame('ch4', function (root, api) {
    var W = 9, H = 6;
    var S = [1, 2], G = [7, 2];
    var walls = { '4,1': 1, '4,2': 1, '4,3': 1, '3,1': 1, '3,3': 1, '6,0': 1, '6,4': 1, '2,5': 1 };
    var path = [S.slice()];
    var showH = true;
    var weight = 1;
    var raceRes = null;
    var exploredMap = {};
    var algPathMap = {};

    function key(x, y) { return x + ',' + y; }
    function h(x, y) { return Math.abs(G[0] - x) + Math.abs(G[1] - y); }

    function runSearch(w) {
      var open = [{ x: S[0], y: S[1], g: 0, f: w * h(S[0], S[1]) }];
      var gScore = {}, prev = {}, closed = {};
      gScore[key(S[0], S[1])] = 0;
      var expanded = 0;
      while (open.length) {
        open.sort(function (a, b) { return a.f - b.f || a.g - b.g; });
        var cur = open.shift();
        var ck = key(cur.x, cur.y);
        if (closed[ck]) continue;
        closed[ck] = true;
        expanded++;
        if (cur.x === G[0] && cur.y === G[1]) {
          var p = [], k = ck;
          while (k) { p.unshift(k); k = prev[k]; }
          return { expanded: expanded, len: p.length - 1, closed: closed, path: p };
        }
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(function (d) {
          var nx = cur.x + d[0], ny = cur.y + d[1];
          var nk = key(nx, ny);
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || walls[nk] || closed[nk]) return;
          var ng = cur.g + 1;
          if (gScore[nk] === undefined || ng < gScore[nk]) {
            gScore[nk] = ng;
            prev[nk] = ck;
            open.push({ x: nx, y: ny, g: ng, f: ng + w * h(nx, ny) });
          }
        });
      }
      return { expanded: expanded, len: 999, closed: closed, path: [] };
    }

    var optimalLen = runSearch(0).len;

    function clickCell(x, y) {
      if (walls[key(x, y)]) return;
      var head = path[path.length - 1];
      if (path.length >= 2 && path[path.length - 2][0] === x && path[path.length - 2][1] === y) {
        path.pop();
        render();
        return;
      }
      if (Math.abs(head[0] - x) + Math.abs(head[1] - y) !== 1) return;
      path.push([x, y]);
      if (x === G[0] && y === G[1]) {
        var myLen = path.length - 1;
        var stars = myLen <= optimalLen ? 3 : myLen <= optimalLen + 2 ? 2 : 1;
        api.awardStars(stars);
      }
      render();
    }

    function render() {
      var head = path[path.length - 1];
      var reached = head[0] === G[0] && head[1] === G[1];
      var pSet = {};
      path.forEach(function (pt) { pSet[key(pt[0], pt[1])] = true; });
      var gridHtml = '';
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          var k = key(x, y);
          var cls = 'maze-cell';
          var txt = '';
          if (walls[k]) { cls += ' wall'; txt = '🧱'; }
          else if (x === S[0] && y === S[1]) { cls += ' start'; txt = 'S'; }
          else if (x === G[0] && y === G[1]) { cls += ' goal'; txt = 'CT'; }
          else if (x === head[0] && y === head[1]) { cls += ' player-head'; txt = '🤖'; }
          else if (algPathMap[k]) { cls += ' alg-path'; txt = '•'; }
          else if (pSet[k]) { cls += ' player'; txt = '•'; }
          else if (exploredMap[k]) { cls += ' visited'; }
          var sub = (!walls[k] && showH && !(x === S[0] && y === S[1]) && !(x === G[0] && y === G[1]))
            ? '<span class="h-val">h=' + h(x, y) + '</span>' : '';
          gridHtml += '<div class="' + cls + '" data-x="' + x + '" data-y="' + y + '">' + txt + sub + '</div>';
        }
      }

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item"><span class="leg-sq" style="background:#2563eb"></span>' + T('S 起點病房', 'S 起点病房', 'S Start') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#059669"></span>' + T('CT 終點', 'CT 终点', 'CT Goal') + '</span>' +
          '<span class="legend-item">🧱 ' + T('牆壁／障礙', '墙壁/障碍', 'Wall') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#fef3c7;border-color:#f59e0b"></span>' + T('黃格＝演算法翻開區域', '黄格＝算法翻开区域', 'Yellow = Explored') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#bbf7d0;border-color:#059669"></span>' + T('綠格＝最短路徑', '绿格＝最短路径', 'Green = Route') + '</span>' +
          '<span class="legend-item"><code>h=</code> ' + T('距終點直線估算步數', '距终点直线估算步数', 'Estimated steps to CT') + '</span>' +
        '</div>';

      var r0 = runSearch(0), r1 = runSearch(1), r3 = runSearch(3);
      var resHtml = '';
      if (raceRes) {
        resHtml = '<div class="compare-grid">' +
          '<div class="compare-box"><div class="cb-lbl">Dijkstra (w=0)</div><div class="cb-val">' + r0.expanded + '</div><div class="cb-sub">' + T('探索格數 · 長度 ', '探索格数 · 长度 ', 'cells · len ') + r0.len + '</div></div>' +
          '<div class="compare-box best"><div class="cb-lbl">A* (w=1.0)</div><div class="cb-val">' + r1.expanded + '</div><div class="cb-sub">' + T('探索格數 · 長度 ', '探索格数 · 长度 ', 'cells · len ') + r1.len + '</div></div>' +
          '<div class="compare-box"><div class="cb-lbl">Greedy-ish (w=3.0)</div><div class="cb-val">' + r3.expanded + '</div><div class="cb-sub">' + T('探索格數 · 長度 ', '探索格数 · 长度 ', 'cells · len ') + r3.len + '</div></div>' +
        '</div>' +
        '<div class="feedback ok">' + T('黃色格子為權重 w=' + weight + ' 時演算法翻開過的區域；綠色為路線。目前翻開 ' + raceRes.expanded + ' 格、長度 ' + raceRes.len + ' 步。',
                                       '黄色格子为权重 w=' + weight + ' 时算法翻开过的区域；绿色为路线。当前翻开 ' + raceRes.expanded + ' 格、长度 ' + raceRes.len + ' 步。',
                                       'Yellow cells = explored with w=' + weight + '; green = final route. Expanded ' + raceRes.expanded + ' cells, length ' + raceRes.len + '.') + '</div>';
      }

      root.innerHTML =
        '<div class="goal-bar">' +
          '<span>' + T('點擊相鄰格子從 <strong>S</strong> 走到 <strong>CT</strong>（最短需要 <strong>' + optimalLen + '</strong> 步），或拖動權重滑桿觀察 A* 怎麼比 Dijkstra 少翻好幾倍格子！',
                       '点击相邻格子从 <strong>S</strong> 走到 <strong>CT</strong>（最短需要 <strong>' + optimalLen + '</strong> 步），或拖动权重滑块观察 A* 怎么比 Dijkstra 少翻好几倍格子！',
                       'Click adjacent cells from <strong>S</strong> to <strong>CT</strong> (optimal = <strong>' + optimalLen + '</strong> steps), then run the w-slider race!') + '</span>' +
        '</div>' +
        '<div class="status-row">' +
          '<span class="metric-chip ' + (reached ? 'ok' : '') + '">' + T('你的步數：', '你的步数：', 'Steps: ') + (path.length - 1) + ' / ' + optimalLen + '</span>' +
          '<label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700"><input type="checkbox" id="ch4H" ' + (showH ? 'checked' : '') + '> ' + T('顯示指南針 h(n)', '显示指南针 h(n)', 'Show h(n)') + '</label>' +
          '<label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700">w=<span id="ch4Wv">' + weight + '</span><input type="range" id="ch4W" min="0" max="3" step="1" value="' + weight + '" style="width:90px"></label>' +
          '<button class="btn btn-primary btn-sm" id="ch4Race">' + T('🏁 三方演算法對決', '🏁 三方算法对决', '🏁 Run Race') + '</button>' +
          '<button class="btn btn-sm" id="ch4Reset">' + T('重置路線', '重置路线', 'Reset Path') + '</button>' +
        '</div>' +
        '<div class="play-box">' + legend + '<div class="maze-grid">' + gridHtml + '</div></div>' +
        (reached ? '<div class="feedback ok">🎉 ' + T('抵達 CT！你的步數：' + (path.length - 1) + '（最佳 ' + optimalLen + ' 步）！試試點擊「三方演算法對決」看搜尋差異。',
                                                       '抵达 CT！你的步数：' + (path.length - 1) + '（最佳 ' + optimalLen + ' 步）！试试点击“三方算法对决”看搜索差异。',
                                                       'Reached CT in ' + (path.length - 1) + ' steps (optimal ' + optimalLen + ')! Now click Run Race to compare search footprints.') + '</div>' : '') +
        resHtml;

      var cells = root.querySelectorAll('.maze-cell');
      for (var i = 0; i < cells.length; i++) {
        cells[i].addEventListener('click', function () {
          clickCell(Number(this.getAttribute('data-x')), Number(this.getAttribute('data-y')));
        });
      }
      root.querySelector('#ch4H').addEventListener('change', function () { showH = this.checked; render(); });
      root.querySelector('#ch4W').addEventListener('input', function () {
        weight = Number(this.value);
        root.querySelector('#ch4Wv').textContent = weight;
      });
      root.querySelector('#ch4Race').addEventListener('click', function () {
        raceRes = runSearch(weight);
        exploredMap = raceRes.closed;
        algPathMap = {};
        raceRes.path.forEach(function (k) { algPathMap[k] = true; });
        render();
      });
      root.querySelector('#ch4Reset').addEventListener('click', function () {
        path = [S.slice()]; exploredMap = {}; algPathMap = {}; raceRes = null; render();
      });
    }
    render();
  });

  /* =========================================================
   * CH 5: Lift Forecast Challenge (Time-Varying Cost & W_wait)
   * ========================================================= */
  A.registerGame('ch5', function (root, api) {
    var rounds = [
      {
        title: { tw: '第 1 關：早高峰門診', cn: '第 1 关：早高峰门诊', en: 'Round 1: Morning Peak' },
        a: { name: 'L1', walk: 22, queueBeds: 4, crowd: 'ρ=0.4', wait: 155 },
        b: { name: 'L2', walk: 48, queueBeds: 0, crowd: 'ρ=0.2', wait: 28 }
      },
      {
        title: { tw: '第 2 關：走廊擁擠潮汐', cn: '第 2 关：走廊拥挤潮汐', en: 'Round 2: Crowd Surge' },
        a: { name: 'L1 (Main)', walk: 30, queueBeds: 2, crowd: 'ρ=0.9 (+58s)', wait: 118 },
        b: { name: 'L2 (East)', walk: 52, queueBeds: 1, crowd: 'ρ=0.2 (+6s)', wait: 48 }
      },
      {
        title: { tw: '第 3 關：排隊剛清空！別盲選 B', cn: '第 3 关：排队刚清空！别盲选 B', en: 'Round 3: Queue Cleared!' },
        a: { name: 'L1', walk: 24, queueBeds: 0, crowd: 'ρ=0.2', wait: 25 },
        b: { name: 'L2', walk: 50, queueBeds: 2, crowd: 'ρ=0.6', wait: 85 }
      }
    ];
    var idx = 0, correct = 0, picked = null;

    function render() {
      if (idx >= rounds.length) {
        api.awardStars(correct === 3 ? 3 : correct === 2 ? 2 : 1);
        root.innerHTML =
          '<div class="feedback ok"><strong>' + T('🏆 挑戰完成！答對 ', '🏆 挑战完成！答对 ', '🏆 Finished! Score: ') + correct + ' / 3</strong><br>' +
          T('這就是為什麼 JindoCloud 不看「距離最近」，而是計算「步行 + 擁擠 + 等梯預測 W_wait」的總時間！',
            '这就是为什么 JindoCloud 不看“距离最近”，而是计算“步行 + 拥挤 + 候梯预测 W_wait”的总时间！',
            'That is why JindoCloud minimizes walk + crowd penalty + predicted wait W_wait instead of raw distance!') + '</div>' +
          '<div class="status-row"><button class="btn btn-primary btn-sm" id="ch5Retry">' + T('再玩一次', '再玩一次', 'Play Again') + '</button></div>';
        root.querySelector('#ch5Retry').addEventListener('click', function () { idx = 0; correct = 0; picked = null; render(); });
        return;
      }
      var r = rounds[idx];
      var totA = r.a.walk + r.a.wait;
      var totB = r.b.walk + r.b.wait;
      var best = totA <= totB ? 'a' : 'b';
      var maxT = Math.max(totA, totB);

      function cardHtml(key, data, tot) {
        var isPicked = picked === key;
        var isWin = picked && best === key;
        var barW = picked ? Math.round((tot / maxT) * 100) : 0;
        return '<button class="route-card ' + (isWin ? 'winner' : isPicked ? 'chosen' : '') + '" data-k="' + key + '" ' + (picked ? 'disabled' : '') + '>' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
            '<strong style="font-size:18px;color:var(--navy-ink)">🛗 ' + data.name + '</strong>' +
            '<span class="metric-chip">' + T('步行 ', '步行 ', 'Walk ') + data.walk + 's</span>' +
          '</div>' +
          '<div style="margin-top:8px;font-size:14px">' +
            '🛏 ' + T('梯廳排隊：', '梯厅排队：', 'Hall Queue: ') + '<strong>' + data.queueBeds + ' ' + T('床', '床', 'beds') + '</strong><br>' +
            '👥 ' + T('走廊擁擠：', '走廊拥挤：', 'Crowd: ') + '<strong>' + data.crowd + '</strong>' +
          '</div>' +
          (picked ? '<div style="margin-top:10px;font-size:13px;font-weight:800">' + T('總時間：', '总时间：', 'Total: ') + tot + 's (' + T('等梯與擁擠 ', '候梯与拥挤 ', 'wait+crowd ') + data.wait + 's)</div>' +
            '<div class="race-track"><div class="race-bar" style="width:' + barW + '%;background:' + (best === key ? '#059669' : '#f59e0b') + '"></div></div>' : '') +
        '</button>';
      }

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item">🚶 ' + T('步行＝走到電梯口的時間', '步行＝走到电梯口的时间', 'Walk = travel to lift lobby') + '</span>' +
          '<span class="legend-item">🛏 ' + T('梯廳排隊＝前面等電梯的病床數', '梯厅排队＝前面等电梯的病床数', 'Hall queue = beds waiting ahead') + '</span>' +
          '<span class="legend-item">👥 <code>ρ</code> ' + T('走廊擁擠度（0 空曠 → 1 極擠）', '走廊拥挤度（0 空旷 → 1 极挤）', 'Crowd density (0 empty → 1 packed)') + '</span>' +
        '</div>';

      root.innerHTML =
        '<div class="goal-bar"><span><strong>' + A.t(r.title) + '</strong> — ' + T('哪一條路線更快抵達 1/F CT 室？點選你的預測！', '哪一条路线更快抵达 1/F CT 室？点选你的预测！', 'Which lift gets to CT-1 faster? Pick your forecast!') + '</span></div>' +
        '<div class="status-row"><span class="metric-chip">' + T('答對：', '答对：', 'Correct: ') + correct + ' / ' + rounds.length + '</span></div>' +
        legend +
        '<div class="route-grid">' + cardHtml('a', r.a, totA) + cardHtml('b', r.b, totB) + '</div>' +
        (picked ? '<div class="feedback ' + (picked === best ? 'ok' : 'warn') + '">' +
          (picked === best
            ? T('✅ 神預測！省下了 ', '✅ 神预测！省下了 ', '✅ Spot on! Saved ') + Math.abs(totA - totB) + 's！'
            : T('😮 哎呀，距離近的陷阱！這局最快的是 ', '😮 哎呀，距离近的陷阱！这局最快的是 ', '😮 Distance trap! Faster route was ') + (best === 'a' ? r.a.name : r.b.name) + '（' + Math.min(totA, totB) + 's vs ' + Math.max(totA, totB) + 's）。') +
          '<div style="margin-top:10px"><button class="btn btn-primary btn-sm" id="ch5Next">' + (idx === 2 ? T('看總結果', '看总结果', 'See Results') : T('下一關 →', '下一关 →', 'Next →')) + '</button></div>' +
        '</div>' : '');

      var bs = root.querySelectorAll('.route-card');
      for (var i = 0; i < bs.length; i++) {
        bs[i].addEventListener('click', function () {
          picked = this.getAttribute('data-k');
          if (picked === best) correct++;
          render();
        });
      }
      var nx = root.querySelector('#ch5Next');
      if (nx) nx.addEventListener('click', function () { idx++; picked = null; render(); });
    }
    render();
  });

  /* =========================================================
   * CH 6: Global Dispatch Matcher (Hungarian Algorithm)
   * ========================================================= */
  A.registerGame('ch6', function (root, api) {
    var puzzles = [
      {
        name: { tw: '熱身賽 3×3', cn: '热身赛 3×3', en: 'Warmup 3×3' },
        mat: [[18, 22, 45], [20, 40, 50], [35, 38, 60]]
      },
      {
        name: { tw: '魔王關 4×4（經典貪心陷阱）', cn: '魔王关 4×4（经典贪心陷阱）', en: 'Boss 4×4 (Greedy Trap)' },
        mat: [[10, 14, 40, 55], [11, 52, 48, 60], [35, 22, 15, 45], [42, 46, 16, 44]]
      }
    ];
    var pIdx = 0, picks = {}, submitted = false;

    function solveExact(mat) {
      var n = mat.length, used = {}, bestSum = Infinity, bestAssign = [];
      function dfs(r, curSum, cur) {
        if (r === n) {
          if (curSum < bestSum) { bestSum = curSum; bestAssign = cur.slice(); }
          return;
        }
        for (var c = 0; c < n; c++) {
          if (used[c]) continue;
          used[c] = true; cur.push(c);
          dfs(r + 1, curSum + mat[r][c], cur);
          cur.pop(); used[c] = false;
        }
      }
      dfs(0, 0, []);
      return { sum: bestSum, assign: bestAssign };
    }

    function solveGreedy(mat) {
      var n = mat.length, usedR = {}, usedC = {}, assign = new Array(n), sum = 0;
      for (var k = 0; k < n; k++) {
        var br = -1, bc = -1, bv = Infinity;
        for (var r = 0; r < n; r++) {
          if (usedR[r]) continue;
          for (var c = 0; c < n; c++) {
            if (!usedC[c] && mat[r][c] < bv) { bv = mat[r][c]; br = r; bc = c; }
          }
        }
        usedR[br] = true; usedC[bc] = true; assign[br] = bc; sum += bv;
      }
      return { sum: sum, assign: assign };
    }

    function render() {
      var pz = puzzles[pIdx], mat = pz.mat, n = mat.length;
      var opt = solveExact(mat), grd = solveGreedy(mat);
      var curSum = 0, cnt = 0;
      for (var r = 0; r < n; r++) {
        if (picks[r] !== undefined) { curSum += mat[r][picks[r]]; cnt++; }
      }
      var th = '<tr><th></th>';
      for (var c = 0; c < n; c++) th += '<th>🛏 Bed ' + (c + 1) + '</th>';
      th += '</tr>';
      var rows = '';
      for (var r2 = 0; r2 < n; r2++) {
        rows += '<tr><th>🤖 JB-0' + (r2 + 1) + '</th>';
        for (var c2 = 0; c2 < n; c2++) {
          var cls = 'matrix-cell';
          if (picks[r2] === c2) cls += ' picked';
          if (submitted && opt.assign[r2] === c2) cls += ' opt-hl';
          else if (submitted && grd.assign[r2] === c2) cls += ' greedy-hl';
          rows += '<td><button class="' + cls + '" data-r="' + r2 + '" data-c="' + c2 + '">' + mat[r2][c2] + 's</button></td>';
        }
        rows += '</tr>';
      }

      var legend =
        '<div class="legend-bar">' +
          '<span class="legend-item">' + T('每格數字＝該機械人到該病床的 ETA 秒數', '每格数字＝该机器人到该病床的 ETA 秒数', 'Cell = ETA seconds (robot → bed)') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:#1f6fd0;border-color:#05306f"></span>' + T('藍底＝你的指派', '蓝底＝你的指派', 'Blue = Your pick') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:transparent;border:2px solid #059669"></span>' + T('綠框＝匈牙利最優解', '绿框＝匈牙利最优解', 'Green outline = Hungarian optimal') + '</span>' +
          '<span class="legend-item"><span class="leg-sq" style="background:transparent;border:2px solid #f59e0b"></span>' + T('橘框＝貪心法選擇', '橘框＝贪心法选择', 'Orange outline = Greedy pick') + '</span>' +
        '</div>';

      var resHtml = '';
      if (submitted) {
        var win = curSum === opt.sum;
        if (win && pIdx === 1) api.awardStars(3);
        else if (win) api.awardStars(2);
        else if (curSum <= grd.sum) api.awardStars(1);
        resHtml = '<div class="compare-grid">' +
          '<div class="compare-box you"><div class="cb-lbl">' + T('你的總耗時', '你的总耗时', 'Your Total') + '</div><div class="cb-val">' + curSum + 's</div><div class="cb-sub">' + (win ? T('🎯 全局最優！', '🎯 全局最优！', '🎯 Optimal!') : T('差最佳 ', '差最佳 ', 'gap ') + (curSum - opt.sum) + 's') + '</div></div>' +
          '<div class="compare-box"><div class="cb-lbl">' + T('貪心最近優先', '贪心最近优先', 'Greedy Nearest') + '</div><div class="cb-val">' + grd.sum + 's</div><div class="cb-sub">' + T('橘框配對', '橘框配对', 'Orange outline') + '</div></div>' +
          '<div class="compare-box best"><div class="cb-lbl">' + T('匈牙利演算法', '匈牙利算法', 'Hungarian Optimal') + '</div><div class="cb-val">' + opt.sum + 's</div><div class="cb-sub">' + T('綠框 · 省下 ', '绿框 · 省下 ', 'Green · saves ') + (grd.sum - opt.sum) + 's</div></div>' +
        '</div>';
      }

      root.innerHTML =
        '<div class="goal-bar"><span><strong>' + A.t(pz.name) + '</strong> — ' + T('為每台機械人選 1 張病床（每行每列各 1 個），讓總秒數越小越好！', '为每台机器人选 1 张病床（每行每列各 1 个），让总秒数越小越好！', 'Assign 1 unique bed per robot to minimize total travel seconds!') + '</span></div>' +
        '<div class="status-row">' +
          '<button class="btn btn-sm ' + (pIdx === 0 ? 'btn-navy' : '') + '" id="ch6P0">3×3</button>' +
          '<button class="btn btn-sm ' + (pIdx === 1 ? 'btn-navy' : '') + '" id="ch6P1">4×4 Boss</button>' +
          '<span class="metric-chip">' + T('已選：', '已选：', 'Picked: ') + cnt + '/' + n + ' · ' + T('目前總計 ', '当前总计 ', 'Total ') + curSum + 's</span>' +
          '<button class="btn btn-primary btn-sm" id="ch6Sub" ' + (cnt < n ? 'disabled' : '') + '>' + T('✅ 提交並比對演算法', '✅ 提交并比对算法', '✅ Submit & Compare') + '</button>' +
          '<button class="btn btn-sm" id="ch6Clr">' + T('重選', '重选', 'Clear') + '</button>' +
        '</div>' +
        '<div class="play-box">' + legend + '<table class="matrix-table">' + th + rows + '</table></div>' +
        resHtml;

      var cells = root.querySelectorAll('.matrix-cell');
      for (var i = 0; i < cells.length; i++) {
        cells[i].addEventListener('click', function () {
          var r = Number(this.getAttribute('data-r')), c = Number(this.getAttribute('data-c'));
          for (var rr in picks) if (picks[rr] === c) delete picks[rr];
          picks[r] = c;
          submitted = false;
          render();
        });
      }
      root.querySelector('#ch6P0').addEventListener('click', function () { pIdx = 0; picks = {}; submitted = false; render(); });
      root.querySelector('#ch6P1').addEventListener('click', function () { pIdx = 1; picks = {}; submitted = false; render(); });
      root.querySelector('#ch6Sub').addEventListener('click', function () { submitted = true; render(); });
      root.querySelector('#ch6Clr').addEventListener('click', function () { picks = {}; submitted = false; render(); });
    }
    render();
  });
})();
