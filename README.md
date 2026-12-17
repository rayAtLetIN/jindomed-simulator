# JindoCloud · 4-Floor 3D Smart Bed Transport Simulator

[English](#english) | [繁體中文](#繁體中文) | [简体中文](#简体中文)

---

<a id="english"></a>

## English

A browser-native, zero-backend simulation platform for the **JindoMed / JindoCloud** autonomous hospital bed transport system. All core scheduling, pathfinding, space-time reservation, traffic deadlock resolution, and elevator prediction algorithms execute live in pure TypeScript across a calibrated 4-floor general hospital model.

> **Disclaimer**: Simulation · Based on a General Hospital Floor Plan (Simplified). All operational metrics and KPI exports represent *simulated data with assumed parameters*.

### Features

- **Pure TypeScript Core Engine (`src/engine/`)** — Decoupled from React and Three.js; runs identically in browser, Web Worker, and Vitest:
  - **Task Management**: Strict 16-state lifecycle machine, clinical validation, dynamic aging priority score (`score = B + k_age · t_wait + k_due · …`), and timeout monitoring.
  - **Hungarian Dispatch**: Exact $O(n^3)$ Kuhn–Munkres solver supporting rectangular matrices, priority multipliers, battery penalties, and reassignment hysteresis.
  - **Time-Varying A\* & Turn Costs**: `(node, prevNode)` state search accounting for corridor crowd density $\rho(t)$, 30° turn penalties, thresholds, slopes (`>2°` blocked when loaded), and dynamic elevator wait edges.
  - **Space-Time A\* (WHCA\*)**: 120s rolling-window reservation table with `best_g` relaxation, full-interval collision checks, and `+0.01` waiting bias.
  - **Traffic Management & Deadlock Resolution**: Atomic single-lane span locks, 3m dual-lane headway, 3-color DFS Wait-For Graph cycle detection, and up to 2-level cascade retreat.
  - **Emergency P0 Preemption & Baseline Comparison**: Immediate P0 fleet preemption vs. greedy FIFO nearest-robot baseline.
- **4-Floor 3D Hospital Visualization (`src/ui/scene3d/`)**:
  - English-labeled, calibrated 4-floor transparent floor plans (`F1`–`F4`), 3 vertical elevator shafts (`L1`, `L2`, `L3 Isolation`), procedural JindoBase v1 telescoping clamp-arm robots + stretcher beds with angled leader-line callout tags & ground status rings, `InstancedMesh` crowd dots, Space-Time reservation blocks, and `Architectural 3D` / `Clean Plan` style toggle.
  - On-screen collapsible 3D Navigation Pad (holdable Pan D-Pad, Rotate, Tilt, Zoom, `1:1` Reset, and Mouse/Keyboard guide) plus one-click **Expand / Compact Floors** toggle & **Floor Spacing** slider (`6m–36m/floor`) to inspect intermediate floors cleanly.
- **JindoMed Theme, Dual Layouts & Full 3-Language JSON Localization**:
  - Light/Dark mode toggle and **Paged** (clean multi-page workflow) / **All-in-One** (unified command center) layouts with persisted preferences.
  - Complete **English / 繁體中文 / 简体中文** UI translation centralized in `src/data/i18n/{en,zh-TW,zh-CN}.json` for easy wording updates, verified by automated key & placeholder parity tests.
- **Nurse Tablet App, Management Console & Service Layer Inspector**:
  - Complete A1–A13 clinical ordering, 7-step docking boarding guide, operational stop, and department handover.
  - Real-time 5-tab JindoCloud Service Layer inspector (Task Management, Dispatch Engine cost matrix, Path Planning, Wait-For Graph, Real-time Monitoring).
  - Multi-tab synchronization via `BroadcastChannel` (`?view=all`, `?view=nurse&ward=2A`, `?view=console`, `?view=3d`, `?view=editor`).
- **A/B Comparison & Built-in 4-Floor Map Editor**:
  - Live side-by-side 3D comparison, Web Worker multi-seed batch experiments with Recharts bar charts & CSV export, and interactive road network editor with 6-rule pre-publish validation.

### Quick Start

```bash
npm install
npm run dev
```

### Verification & Testing

Run all 9 test suites / 23 tests (covering `T1–T16` engine safety invariants, 30-seed stress checks, determinism, and 3-language i18n dictionary parity):

```bash
npm test
```

Type-check and build static production bundle (`dist/`):

```bash
npm run build
```

Deploy `dist/` to any static web host (no backend server or database required).

### Updating the 4-Floor Map

1. Open the **Map Editor** tab (or `?view=editor`).
2. Select floor `F1`–`F4`, add/move nodes, connect single-lane or dual-lane edges, calibrate scale (`mm/px`), and edit ward/bed/department attributes.
3. Verify all **6 Pre-Publish Validation Rules** pass (zero red nodes/edges), then click **Apply to Simulator** or **Export graph.json** to replace `src/data/hospital/graph.json`.

---

<a id="繁體中文"></a>

## 繁體中文

本專案為 **JindoMed / JindoCloud 智能病床運送調度系統** 的純瀏覽器模擬平台（無需後端伺服器或資料庫）。所有核心調度、路徑規劃、時空預約、交通死鎖解除與電梯等待預測演算法皆以純 TypeScript 在經過比例校準的 4 層綜合醫院模型上即時執行。

> **聲明**：模擬畫面 Simulation · 參考某綜合醫院平面圖（已簡化）。所有營運指標與匯出的 KPI 數據皆為「模擬數據，參數為假設值」。

### 核心功能

- **純 TypeScript 模擬引擎（`src/engine/`）** — 完全與 React 及 Three.js 解耦，可在瀏覽器、Web Worker 與 Vitest 測試環境中獨立執行：
  - **任務管理**：嚴格 16 狀態生命週期狀態機、臨床規則校驗、動態老化優先級評分（`score = B + k_age · t_wait + k_due · …`）與超時告警監測。
  - **匈牙利車輛分配**：手寫 $O(n^3)$ Kuhn–Munkres 求解器，支援矩形矩陣、優先級倍數、低電量罰分與改派滯後罰分。
  - **時變代價 A\* 與轉彎罰分**：採用 `(node, prevNode)` 狀態搜尋，納入走廊人流擁擠度 $\rho(t)$、30° 轉彎罰分、門檻與坡度罰分（載人時 `>2°` 禁行），以及動態電梯等待邊。
  - **時空 A\*（WHCA\*）**：120 秒滾動時間窗預約表，含 `best_g` 鬆弛、整段區間碰撞檢查與 `+0.01` 原地等待偏好。
  - **交通管理與死鎖解除**：單線走廊整段原子鎖定、雙線 3m 跟車間距、3 色 DFS 等待圖（Wait-For Graph）找環與最多 2 層連鎖後退讓路。
  - **P0 緊急搶占與基線對照模式**：P0 任務立即觸發車隊搶占與電梯插隊，並可一鍵切換為「就近指派 + 最短路徑」基線模式進行對比。
- **4 層醫院 3D 視覺化場景（`src/ui/scene3d/`）**：
  - 英文標註且精準對齊的 4 層透明去背建築底圖（`F1`–`F4`）、3 座貫穿各層的透明電梯井（`L1`、`L2`、`L3 隔離專用`）、依尺寸規範建模的 JindoBase 版本一伸縮夾持機械人與轉運病床（搭配右上斜角引線編號標籤與地面狀態環）、`InstancedMesh` 動態人流圓點、時空預約方塊，並支援「3D 建築風格 / 純淨平面圖」切換。
  - 右下角可收合 **3D 視角控制面板**（支援長按平移十字鍵、旋轉、俯仰、縮放、`1:1` 重設及滑鼠/快捷鍵說明），以及一鍵 **展開/收合樓層** 與 **樓層間距滑桿**（`6m–36m/層`），便於透視查看中間樓層細節。
- **JindoMed 品牌主題、雙版面與三語系 JSON 集中管理**：
  - 支援淺色／深色主題切換，以及 **分頁精簡版（Paged）/ 單頁總覽版（All-in-One）** 雙版面無縫切換。
  - 全介面支援 **English / 繁體中文 / 簡體中文**，所有介面文字集中於 `src/data/i18n/{en,zh-TW,zh-CN}.json`，方便直接修改文案並透過自動化測試校驗鍵名與佔位符一致性。
- **護士平板 App、調度管理平台與服務層即時監控**：
  - 完整支援 A1–A13 臨床下單、7 步驟上床對接引導、受控操作停止與接收科室確認交接。
  - 右下角 **JindoCloud 服務層 5 模組即時檢視器**（任務管理、調度引擎成本矩陣、路徑規劃、交通管理等待圖 SVG、實時監控）。
  - 支援透過 `BroadcastChannel` 進行跨分頁同步（`?view=all`、`?view=nurse&ward=2A`、`?view=console`、`?view=3d`、`?view=editor`）。
- **智能 vs 基線對比實驗與內置 4 層地圖編輯器**：
  - 支援 3D 即時雙屏並排對比、Web Worker 多隨機種子批量對照實驗（含長條圖與 CSV 匯出），以及具備「發布前 6 項自動檢查」的互動式路網編輯器。

### 快速啟動

```bash
npm install
npm run dev
```

### 測試與建置驗證

執行全部 9 個測試檔 / 23 項測試（涵蓋 `T1–T16` 引擎安全不變量、30 隨機種子壓力測試、可重現性檢查及三語系字典一致性校驗）：

```bash
npm test
```

進行 TypeScript 嚴格型別檢查並打包純靜態網頁（輸出至 `dist/`）：

```bash
npm run build
```

將 `dist/` 目錄部署至任何靜態網站空間即可運行，無需後端伺服器或資料庫。

### 更新 4 層醫院路網地圖

1. 切換至 **電子地圖編輯器（Map Editor）** 分頁（或開啟 `?view=editor`）。
2. 選擇樓層 `F1`–`F4`，新增或拖曳節點、連接單線或雙線路段、使用兩點比例校準（`mm/px`），並編輯病區/床位/科室屬性。
3. 確認左側「發布前 6 項規則檢查」全部通過（無紅色標記節點或路段）後，點擊 **套用至模擬器** 或 **匯出 graph.json** 以取代 `src/data/hospital/graph.json`。

---

<a id="简体中文"></a>

## 简体中文

本项目为 **JindoMed / JindoCloud 智能病床运送调度系统** 的纯浏览器模拟平台（无需后台服务器或数据库）。所有核心调度、路径规划、时空预约、交通死锁解除与电梯等待预测算法均以纯 TypeScript 在经过比例校准的 4 层综合医院模型上实时运行。

> **声明**：模拟画面 Simulation · 参考某综合医院平面图（已简化）。所有运营指标与导出的 KPI 数据均为「模拟数据，参数为假设值」。

### 核心功能

- **纯 TypeScript 模拟引擎（`src/engine/`）** — 完全与 React 及 Three.js 解耦，可在浏览器、Web Worker 与 Vitest 测试环境中独立运行：
  - **任务管理**：严格 16 状态生命周期状态机、临床规则校验、动态老化优先级评分（`score = B + k_age · t_wait + k_due · …`）与超时告警监测。
  - **匈牙利车辆分配**：手写 $O(n^3)$ Kuhn–Munkres 求解器，支持矩形矩阵、优先级倍数、低电量罚分与改派滞后罚分。
  - **时变代价 A\* 与转弯罚分**：采用 `(node, prevNode)` 状态搜索，纳入走廊人流拥挤度 $\rho(t)$、30° 转弯罚分、门槛与坡度罚分（载人时 `>2°` 禁行），以及动态电梯等待边。
  - **时空 A\*（WHCA\*）**：120 秒滚动时间窗预约表，含 `best_g` 松弛、整段区间碰撞检查与 `+0.01` 原地等待偏好。
  - **交通管理与死锁解除**：单线走廊整段原子锁定、双线 3m 跟车间距、3 色 DFS 等待图（Wait-For Graph）找环与最多 2 层连锁后退让路。
  - **P0 紧急抢占与基线对照模式**：P0 任务立即触发车队抢占与电梯插队，并可一键切换为「就近指派 + 最短路径」基线模式进行对比。
- **4 层医院 3D 可视化场景（`src/ui/scene3d/`）**：
  - 英文标注且精准对齐的 4 层透明去背建筑底图（`F1`–`F4`）、3 座贯穿各层的透明电梯井（`L1`、`L2`、`L3 隔离专用`）、按尺寸规范建模的 JindoBase 版本一伸缩夹持机器人与转运病床（搭配右上斜角引线编号标签与地面状态环）、`InstancedMesh` 动态人流圆点、时空预约方块，并支持「3D 建筑风格 / 纯净平面图」切换。
  - 右下角可收合 **3D 视角控制面板**（支持长按平移十字键、旋转、俯仰、缩放、`1:1` 重设及鼠标/快捷键说明），以及一键 **展开/收起楼层** 与 **楼层间距滑块**（`6m–36m/层`），便于透视查看中间楼层细节。
- **JindoMed 品牌主题、双版面与三语系 JSON 集中管理**：
  - 支持浅色／深色主题切换，以及 **分页精简版（Paged）/ 单页总览版（All-in-One）** 双版面无缝切换。
  - 全界面支持 **English / 繁體中文 / 简体中文**，所有界面文字集中于 `src/data/i18n/{en,zh-TW,zh-CN}.json`，方便直接修改文案并通过自动化测试校验键名与占位符一致性。
- **护士平板 App、调度管理平台与服务层实时监控**：
  - 完整支持 A1–A13 临床下单、7 步骤上床对接引导、受控操作停止与接收科室确认交接。
  - 右下角 **JindoCloud 服务层 5 模块实时检视器**（任务管理、调度引擎成本矩阵、路径规划、交通管理等待图 SVG、实时监控）。
  - 支持通过 `BroadcastChannel` 进行跨分页同步（`?view=all`、`?view=nurse&ward=2A`、`?view=console`、`?view=3d`、`?view=editor`）。
- **智能 vs 基线对比实验与内置 4 层地图编辑器**：
  - 支持 3D 实时双屏并排对比、Web Worker 多随机种子批量对照实验（含柱状图与 CSV 导出），以及具备「发布前 6 项自动检查」的交互式路网编辑器。

### 快速启动

```bash
npm install
npm run dev
```

### 测试与构建验证

运行全部 9 个测试文件 / 23 项测试（涵盖 `T1–T16` 引擎安全不变量、30 随机种子压力测试、可重现性验证及三语系字典一致性校验）：

```bash
npm test
```

执行 TypeScript 严格类型检查并打包纯静态网页（输出至 `dist/`）：

```bash
npm run build
```

将 `dist/` 目录部署至任何静态网站空间即可运行，无需后台服务器或数据库。

### 更新 4 层医院路网地图

1. 切换至 **电子地图编辑器（Map Editor）** 分页（或打开 `?view=editor`）。
2. 选择楼层 `F1`–`F4`，新增或拖动节点、连接单线或双线路段、使用两点比例校准（`mm/px`），并编辑病区/床位/科室属性。
3. 确认左侧「发布前 6 项规则检查」全部通过（无红色标记节点或路段）后，点击 **应用至模拟器** 或 **导出 graph.json** 以替换 `src/data/hospital/graph.json`。
