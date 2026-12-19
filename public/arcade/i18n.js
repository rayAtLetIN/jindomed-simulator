(function () {
  var STORAGE_LANG = 'jindomed_arcade_lang';
  var STORAGE_STARS = 'jindomed_arcade_stars';

  function normLang(raw) {
    if (!raw) return null;
    var v = String(raw).trim().toLowerCase();
    if (v === 'zh-tw' || v === 'zh-hant' || v === 'hant' || v === 'tw') return 'zh-TW';
    if (v === 'zh-cn' || v === 'zh-hans' || v === 'hans' || v === 'cn') return 'zh-CN';
    if (v === 'en' || v.indexOf('en-') === 0) return 'en';
    return null;
  }

  var urlLang = normLang(new URLSearchParams(window.location.search).get('lang'));
  var savedLang = null;
  try { savedLang = normLang(localStorage.getItem(STORAGE_LANG)); } catch (e) {}

  var savedStars = {};
  try {
    var rawS = localStorage.getItem(STORAGE_STARS);
    if (rawS) savedStars = JSON.parse(rawS) || {};
  } catch (e) { savedStars = {}; }

  var UI = {
    brandTitle: { tw: 'JindoCloud 演算法遊樂場', cn: 'JindoCloud 算法游乐场', en: 'JindoCloud Algorithm Arcade' },
    brandSub: { tw: '11 關互動小遊戲 · 邊玩邊懂核心演算法', cn: '11 关互动小游戏 · 边玩边懂核心算法', en: '11 Mini-Games · Learn Algorithms by Playing' },
    backSim: { tw: '返回模擬器', cn: '返回模拟器', en: 'Back to Simulator' },
    backMap: { tw: '← 關卡地圖', cn: '← 关卡地图', en: '← Level Map' },
    prevLvl: { tw: '← 上一關', cn: '← 上一关', en: '← Prev' },
    nextLvl: { tw: '下一關 →', cn: '下一关 →', en: 'Next →' },
    restart: { tw: '↺ 重玩本關', cn: '↺ 重玩本关', en: '↺ Restart' },
    resetAll: { tw: '重置進度', cn: '重置进度', en: 'Reset Progress' },
    resetConfirm: { tw: '確定要清空所有已獲得的星星進度嗎？', cn: '确定要清空所有已获得的星星进度吗？', en: 'Clear all earned star progress?' },
    heroTitle: { tw: '先靠直覺挑戰，再看演算法怎麼破關！', cn: '先靠直觉挑战，再看算法怎么破关！', en: 'Try With Intuition First — Then Beat the Algorithm!' },
    heroDesc: {
      tw: '每一關只需要 1–2 分鐘。沒有複雜公式，透過親手鋪路、搶救分診、電梯選道、防撞排程與科學抓錯，你會自然秒懂 JindoCloud 病床機械人背後的 11 個核心演算法。',
      cn: '每一关只需要 1–2 分钟。没有复杂公式，通过亲手铺路、抢救分诊、电梯选道、防撞排程与科学抓错，你会自然秒懂 JindoCloud 病床机器人背后的 11 个核心算法。',
      en: 'Each mini-game takes 1–2 minutes with zero heavy math. Build roads, triage urgent patients, pick lifts, avoid crashes, and judge experiments to truly feel how all 11 JindoCloud algorithms work.'
    },
    progressLbl: { tw: '總星數進度', cn: '总星数进度', en: 'Total Stars' },
    play: { tw: '開始挑戰', cn: '开始挑战', en: 'Play' },
    replay: { tw: '再次挑戰', cn: '再次挑战', en: 'Replay' },
    takeawayTitle: { tw: '🧠 原理解析：剛剛你其實用到了什麼演算法？', cn: '🧠 原理解析：刚刚你其实用到了什么算法？', en: '🧠 What Algorithm Did You Just Use?' },
    openLearn: { tw: '📘 閱讀學習手冊章節 ↗', cn: '📘 阅读学习手册章节 ↗', en: '📘 Read Handbook Chapter ↗' },
    openLab: { tw: '🧪 打開互動實驗室 ↗', cn: '🧪 打开交互实验室 ↗', en: '🧪 Open Interactive Lab ↗' },
    openGuide: { tw: '📖 模擬器操作手冊 ↗', cn: '📖 模拟器操作手册 ↗', en: '📖 Simulator User Manual ↗' },
    footer: {
      tw: 'JindoCloud 演算法遊樂場 · 與技術文件 v3.1 / 模擬器 v1.1 同步 · 遊戲進度自動儲存在本機瀏覽器',
      cn: 'JindoCloud 算法游乐场 · 与技术文件 v3.1 / 模拟器 v1.1 同步 · 游戏进度自动保存在本地浏览器',
      en: 'JindoCloud Algorithm Arcade · Aligned with Tech Doc v3.1 & Simulator v1.1 · Progress saved locally in browser'
    }
  };

  var LEVELS = [
    {
      id: 'ch1', ch: 1, icon: '🏗️',
      title: { tw: '醫院路網建築師', cn: '医院路网建筑师', en: 'Hospital Network Architect' },
      subtitle: { tw: '鋪設走廊與單行道，讓全院暢通又不超預算！', cn: '铺设走廊与单行道，让全院畅通又不超预算！', en: 'Build corridors under budget with zero dead ends!' },
      concept: { tw: '圖論：節點、邊與強連通', cn: '图论：节点、边与强连通', en: 'Graphs: Nodes, Edges & Connectivity' },
      takeaway: {
        tw: '電腦看不懂平面圖，必須把路口和病房變成「節點」、走廊變成「邊」。只要有一個單行道只進不出，機械人就會陷入死胡同——這正是路網發布前必做「連通性檢查」的原因。',
        cn: '电脑看不懂平面图，必须把路口和病房变成“节点”、走廊变成“边”。只要有一个单行道只进不出，机器人就会陷入死胡同——这正是路网发布前必做“连通性检查”的原因。',
        en: 'Computers cannot read floorplans directly; corridors become edges and rooms become nodes. One wrong one-way edge traps robots forever — which is why JindoCloud validates strong connectivity before publishing any map.'
      },
      learnHash: '#ch1'
    },
    {
      id: 'ch2', ch: 2, icon: '🚑',
      title: { tw: '急診分診小隊長', cn: '急诊分诊小队长', en: 'ER Triage Captain' },
      subtitle: { tw: '誰先走？不能耽誤急症，也不能讓普通病人爆氣！', cn: '谁先走？不能耽误急症，也不能让普通病人爆气！', en: 'Prioritize urgent surgery without starving routine patients!' },
      concept: { tw: '優先隊列、堆與老化 (Aging)', cn: '优先队列、堆与老化 (Aging)', en: 'Priority Queue, Heap & Aging' },
      takeaway: {
        tw: '只按「等級」排隊會讓低優先級任務永遠等不到（飢餓現象）。JindoCloud 透過「老化加分：score = B + k_age · t_wait」讓等越久的普通單分數越高，同時封頂低於 P1=500，兼顧救命與公平。',
        cn: '只按“等级”排队会让低优先级任务永远等不到（饥饿现象）。JindoCloud 通过“老化加分：score = B + k_age · t_wait”让等越久的普通单分数越高，同时封顶低于 P1=500，兼顾救命与公平。',
        en: 'Strict static priority starves routine patients. JindoCloud adds aging (score = B + k_age · t_wait, capped below P1=500) so routine tasks rise fairly over time without ever overtaking emergencies.'
      },
      learnHash: '#ch2'
    },
    {
      id: 'ch3', ch: 3, icon: '💧',
      title: { tw: '水波探路接力賽', cn: '水波探路接力赛', en: 'Ripple Explorer (Dijkstra)' },
      subtitle: { tw: '親手挑出「目前最近」的路口，體驗水波擴散！', cn: '亲手挑出“目前最近”的路口，体验水波扩散！', en: 'Lock the closest unsettled node step by step like a ripple!' },
      concept: { tw: 'Dijkstra 最短路徑與鬆弛', cn: 'Dijkstra 最短路径与松弛', en: 'Dijkstra Shortest Path & Relaxation' },
      takeaway: {
        tw: 'Dijkstra 每次只鎖定「暫定距離最小」的未確定路口，並用它更新鄰居（鬆弛）。只要沒有負權重，它保證找到最短路；缺點是它不知道終點方向，會浪費步數探索反方向的 X、Y 節點。',
        cn: 'Dijkstra 每次只锁定“暂定距离最小”的未确定路口，并用它更新邻居（松弛）。只要没有负权重，它保证找到最短路；缺点是它不知道终点方向，会浪费步数探索反方向的 X、Y 节点。',
        en: 'Dijkstra always locks the closest unsettled node and relaxes its neighbors. It guarantees the shortest route (for non-negative edges), but wastes effort exploring opposite directions like X and Y.'
      },
      learnHash: '#ch3'
    },
    {
      id: 'ch4', ch: 4, icon: '🧭',
      title: { tw: '指南針尋路對決', cn: '指南针寻路对决', en: 'Compass Search Duel (A*)' },
      subtitle: { tw: '加上「直線距離指南針」，比較 A* 比 Dijkstra 快幾倍！', cn: '加上“直线距离指南针”，比较 A* 比 Dijkstra 快几倍！', en: 'Add a distance compass and watch A* outrun Dijkstra!' },
      concept: { tw: 'A* 搜索與啟發函數 h(n)', cn: 'A* 搜索与启发函数 h(n)', en: 'A* Search & Heuristic Weight' },
      takeaway: {
        tw: 'A* = Dijkstra 加上「離終點還有多遠的估算 h(n)」。只要 h(n) 不高估真實距離，A* 就能大幅減少搜尋格數又保證最短；若把權重 w 調太大（太貪心），它雖然走得快，卻可能繞冤枉路。',
        cn: 'A* = Dijkstra 加上“离终点还有多远的估算 h(n)”。只要 h(n) 不高估真实距离，A* 就能大幅减少搜索格数又保证最短；若把权重 w 调太大（太贪心），它虽然走得快，却可能绕冤枉路。',
        en: 'A* adds an optimistic distance guess h(n) to Dijkstra. As long as h(n) never overestimates, it expands far fewer cells while staying optimal; cranking weight w too high trades optimality for speed.'
      },
      learnHash: '#ch4'
    },
    {
      id: 'ch5', ch: 5, icon: '🛗',
      title: { tw: '電梯神預測：選 A 還是 B？', cn: '电梯神预测：选 A 还是 B？', en: 'Lift Forecast Challenge' },
      subtitle: { tw: '最近的電梯排了長隊！看誰先預測到真正的最快路線。', cn: '最近的电梯排了长队！看谁先预测到真正的最快路线。', en: 'Closest lift is jammed! Predict wait time before arriving.' },
      concept: { tw: '時變代價與等梯預測 W_wait', cn: '时变代价与候梯预测 W_wait', en: 'Time-Varying Cost & Lift Forecast' },
      takeaway: {
        tw: '醫院裡「距離最短 ≠ 時間最快」。加入走廊擁擠度 ρ 與電梯排隊預測 W_wait 後，機械人能在離開病房前就主動改道較空曠的 L2 電梯，不必傻傻開到 L1 門口乾等。',
        cn: '医院里“距离最短 ≠ 时间最快”。加入走廊拥挤度 ρ 与电梯排队预测 W_wait 后，机器人能在离开病房前就主动改道较空旷的 L2 电梯，不必傻傻开到 L1 门口干等。',
        en: 'Shortest distance ≠ fastest arrival. Combining crowd density ρ and predicted lift wait W_wait lets JindoCloud reroute to L2 proactively before joining a crowded L1 lobby.'
      },
      learnHash: '#ch5'
    },
    {
      id: 'ch6', ch: 6, icon: '🤝',
      title: { tw: '30 秒全局派單挑戰', cn: '30 秒全局派单挑战', en: 'Global Dispatch Matcher' },
      subtitle: { tw: '配對機械人與病床！試著擊敗「離誰近就派誰」的貪心法。', cn: '配对机器人与病床！试着击败“离谁近就派谁”的贪心法。', en: 'Match robots to beds and beat greedy nearest-first!' },
      concept: { tw: '匈牙利演算法 (全局指派)', cn: '匈牙利算法 (全局指派)', en: 'Hungarian Optimal Assignment' },
      takeaway: {
        tw: '「貪心法」每次只挑單筆最近，常常害最後一台車跑超遠。匈牙利演算法把所有車與任務放進同一張成本矩陣，透過「互換搭檔」讓全院總耗時達到真正的全局最小。',
        cn: '“贪心法”每次只挑单笔最近，常常害最后一台车跑超远。匈牙利算法把所有车与任务放进同一张成本矩阵，通过“互换搭档”让全院总耗时达到真正的全局最小。',
        en: 'Greedy matching grabs the closest pair first and strands the last robot far away. Hungarian optimization solves the whole cost matrix at once to minimize total fleet travel time.'
      },
      learnHash: '#ch6'
    },
    {
      id: 'ch7', ch: 7, icon: '⏱️',
      title: { tw: '走廊防撞時間表', cn: '走廊防撞时间表', en: 'Space-Time Corridor Scheduler' },
      subtitle: { tw: '安排第二台車「前進 / 等待 / 進避讓點」，避開正面對撞！', cn: '安排第二台车“前进 / 等待 / 进避让点”，避开正面对撞！', en: 'Schedule move, wait, or bay pull-in to avoid head-on crashes!' },
      concept: { tw: '時空 A* 與滾動預約表', cn: '时空 A* 与滚动预约表', en: 'Space-Time A* & Reservations' },
      takeaway: {
        tw: '平面路線重疊不代表一定會撞車，只要「錯開時間」就能安全通過。把「位置 × 秒數」做成預約表後，低優先級車只要提前等 1 秒或閃進避讓點，就能消除頂點碰撞與交換對撞。',
        cn: '平面路线重叠不代表一定会撞车，只要“错开时间”就能安全通过。把“位置 × 秒数”做成预约表后，低优先级车只要提前等 1 秒或闪进避让点，就能消除顶点碰撞与交换对撞。',
        en: 'Two routes can share the same corridor safely if they occupy it at different seconds. Adding time as a third dimension prevents both vertex collisions and head-on edge swaps.'
      },
      learnHash: '#ch7'
    },
    {
      id: 'ch8', ch: 8, icon: '🔄',
      title: { tw: '解除頂牛大作戰', cn: '解除顶牛大作战', en: 'Deadlock Rescue' },
      subtitle: { tw: '找出「循環等待」的車隊，挑一台代價最小的退進避讓點！', cn: '找出“循环等待”的车队，挑一台代价最小的退进避让点！', en: 'Find the Wait-For cycle and pick the lowest-cost yielder!' },
      concept: { tw: '死鎖偵測與等待圖 (WFG)', cn: '死锁侦测与等待图 (WFG)', en: 'Deadlock & Wait-For Graph' },
      takeaway: {
        tw: '只要出現「A 等 B、B 等 C、C 又等 A」的閉環就會發生死鎖（旁觀者 D 等 A 不在環內）。交通管理用等待圖 DFS 找到環，再挑「優先級最低且離避讓點最近」的車退讓解套。',
        cn: '只要出现“A 等 B、B 等 C、C 又等 A”的闭环就会发生死锁（旁观者 D 等 A 不在环内）。交通管理用等待图 DFS 找到环，再挑“优先级最低且离避让点最近”的车退让解套。',
        en: 'A deadlock occurs when a Wait-For cycle forms (bystanders pointing into it are not part of the cycle). DFS detects the ring and yields the lowest-priority robot near a passing bay.'
      },
      learnHash: '#ch8'
    },
    {
      id: 'ch9', ch: 9, icon: '🌫️',
      title: { tw: '霧裡抓車大挑戰', cn: '雾里抓车大挑战', en: 'Foggy Tracker (Kalman Filter)' },
      subtitle: { tw: '雷達亂跳、里程計越偏越遠！調好信任拉桿把真實軌跡抓出來。', cn: '雷达乱跳、里程计越偏越远！调好信任拉杆把真实轨迹抓出来。', en: 'Fuse jumpy radar and drifting odometry to track the robot!' },
      concept: { tw: '卡爾曼濾波與增益 K', cn: '卡尔曼滤波与增益 K', en: 'Kalman Filter & Gain K' },
      takeaway: {
        tw: '單靠里程計會越走越偏、單靠雷達則到處亂跳。卡爾曼濾波透過增益 K 自動決定「該相信預測還是相信測量」，把兩個不準的數字融合出比任何單一來源都準的軌跡！',
        cn: '单靠里程计会越走越偏、单靠雷达则到处乱跳。卡尔曼滤波通过增益 K 自动决定“该相信预测还是相信测量”，把两个不准的数字融合出比任何单一来源都准的轨迹！',
        en: 'Odometry drifts slowly while radar jitters noisily. A Kalman filter computes optimal gain K to blend both imperfect sources into a trajectory more accurate than either alone.'
      },
      learnHash: '#ch9'
    },
    {
      id: 'ch10', ch: 10, icon: '📹',
      title: { tw: '斜角監視器變平面圖', cn: '斜角监视器变平面图', en: 'CCTV to Floorplan' },
      subtitle: { tw: '把斜拍走廊的 4 個地磚角拉正，即時算出人流擁擠度 ρ！', cn: '把斜拍走廊的 4 个地砖角拉正，实时算出人流拥挤度 ρ！', en: 'Calibrate 4 floor corners to map CCTV pedestrians to meters!' },
      concept: { tw: '單應性矩陣 (Homography)', cn: '单应性矩阵 (Homography)', en: 'Homography Perspective Mapping' },
      takeaway: {
        tw: '監視器鏡頭是斜拍的，近大遠小。只要標出地板上 4 個已知對應點，電腦就能解出 3×3「單應性矩陣」，把每個行人的腳底座標精準投影回醫院平面圖，算出真正的走廊擁擠度 ρ。',
        cn: '监视器镜头是斜拍的，近大远小。只要标出地板上 4 个已知对应点，电脑就能解出 3×3“单应性矩阵”，把每个行人的脚底坐标精准投影回医院平面图，算出真正的走廊拥挤度 ρ。',
        en: 'Perspective cameras distort distance. Matching 4 floor corners yields a 3×3 Homography matrix that projects every pedestrian’s feet into true floorplan meters to estimate crowd density ρ.'
      },
      learnHash: '#ch10'
    },
    {
      id: 'ch11', ch: 11, icon: '⚖️',
      title: { tw: '科學評審來找碴', cn: '科学评审来找碴', en: 'Science Judge Challenge' },
      subtitle: { tw: '別被假數據騙了！揪出 4 份實驗報告裡的統計陷阱。', cn: '别被假数据骗了！揪出 4 份实验报告里的统计陷阱。', en: 'Spot sneaky flaws in 4 benchmark reports before approving!' },
      concept: { tw: '對照實驗與統計檢定', cn: '对照实验与统计检验', en: 'Controlled Experiments & Stats' },
      takeaway: {
        tw: '只跑 1 個幸運種子、讓兩組面對不同訂單潮、或犧牲安全指標換速度，都不能證明演算法變好。嚴謹的驗證必須用「同種子成對比較、多種子、零安全違規」並同時看中位數與 p95。',
        cn: '只跑 1 个幸运种子、让两组面对不同订单潮、或牺牲安全指标换速度，都不能证明算法变好。严谨的验证必须用“同种子成对比较、多种子、零安全违规”并同时看中位数与 p95。',
        en: 'One lucky seed, mismatched workloads, or broken safety invariants invalidate claims. Real proof requires paired identical seeds, large samples, zero invariant violations, and median + p95 stats.'
      },
      learnHash: '#ch11'
    }
  ];

  var games = {};
  var listeners = [];

  window.ARCADE = {
    lang: urlLang || savedLang || 'zh-TW',
    UI: UI,
    LEVELS: LEVELS,
    stars: savedStars,
    registerGame: function (id, mountFn) {
      games[id] = mountFn;
    },
    getGame: function (id) {
      return games[id] || null;
    },
    t: function (val) {
      if (typeof val === 'string') return val;
      if (!val) return '';
      if (this.lang === 'zh-CN') return val.cn || val.tw || val.en || '';
      if (this.lang === 'en') return val.en || val.tw || val.cn || '';
      return val.tw || val.cn || val.en || '';
    },
    setLang: function (lang) {
      var safe = normLang(lang) || 'zh-TW';
      this.lang = safe;
      document.documentElement.setAttribute('data-lang', safe);
      document.documentElement.setAttribute('lang', safe === 'zh-CN' ? 'zh-Hans' : safe === 'en' ? 'en' : 'zh-Hant');
      document.title = this.t(UI.brandTitle);
      try { localStorage.setItem(STORAGE_LANG, safe); } catch (e) {}
      for (var i = 0; i < listeners.length; i++) listeners[i](safe);
    },
    onLangChange: function (fn) {
      listeners.push(fn);
    },
    awardStars: function (levelId, count) {
      var c = Math.max(0, Math.min(3, Math.round(count)));
      var prev = this.stars[levelId] || 0;
      if (c > prev) {
        this.stars[levelId] = c;
        try { localStorage.setItem(STORAGE_STARS, JSON.stringify(this.stars)); } catch (e) {}
      }
      return this.stars[levelId] || 0;
    },
    resetStars: function () {
      this.stars = {};
      try { localStorage.removeItem(STORAGE_STARS); } catch (e) {}
    },
    totalStars: function () {
      var sum = 0;
      for (var i = 0; i < LEVELS.length; i++) {
        sum += this.stars[LEVELS[i].id] || 0;
      }
      return sum;
    },
    renderStars: function (count) {
      var s = '';
      for (var i = 1; i <= 3; i++) {
        s += '<span class="' + (i <= count ? 'on' : '') + '">★</span>';
      }
      return s;
    },
    el: function (tag, attrs, html) {
      var node = document.createElement(tag);
      if (attrs) {
        for (var k in attrs) {
          if (k === 'class') node.className = attrs[k];
          else if (k === 'text') node.textContent = attrs[k];
          else node.setAttribute(k, attrs[k]);
        }
      }
      if (html !== undefined) node.innerHTML = html;
      return node;
    }
  };
})();
