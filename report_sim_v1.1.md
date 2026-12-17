# JindoMed 模擬器 v1.1（對齊技術文件 v3.1）修改與兩階段對照實驗報告

> 實驗基準分支：`sim-v1.1`  
> 鎖定實驗程式提交：`8cbec4cba2ed8fbb2004d2f908550b41c182dcff`（短雜湊 `8cbec4c`）  
> 套件版本：`jindocloud-simulator@1.1.0`  
> 產物生成時間：`2026-12-17T19:32:40.421Z`（本地時區 `2026-12-18 03:32`）

---

## 1. 變更摘要與提交清單

本階段依據 `Ref. Documents/JindoMed - 智能病床运送系统 - 技术文件 - v3.1.pdf` 與 `Ref. Documents/JindoMed_模拟器修改规格_v1.1.md`，完成引擎層、實驗框架、測試套件與前端介面之 v1.1 全面升級，並完整保留使用者既有演算法學習網頁（`public/learn/index.html`、`public/lab/index.html`、`tools/**`）。

| 階段 / 任務編號 | 提交雜湊 (`sim-v1.1`) | 核心變更內容 |
|---|---|---|
| `pre` (in `main`) | `3785130` | 提交學習網頁靜態檔案與工具（`public/learn/`、`public/lab/`、`tools/**`），自此不作任何改動 |
| `R1`, `K1–K7`, `A5` | `4681ad7` | 新增 `CANCEL_REQUESTED` 釋放前檢查、K1–K7 指標追蹤（含 K4 60m 截尾、K5 per-episode 碰撞/險兆分離、K6 載重轉彎/門檻、K7 ETA 誤差）、`invariantViolationCount`、A5 動態評分分離（`P2–P4` 上限 `< P1=500`） |
| `A1–A4` | `355460d` | 嚴格優先分層派遣（`P0 -> P1 -> P2-P4`）、`Infinity` 安全匈牙利法秒成本矩陣 `C_ij = eta_ij + battPenalty + reassignPenalty - M(1 + S~_j)` 與 standby 冗餘欄位、`P0` 告警與搶占通知 |
| `P1–P3` | `c82c2e5` | 分離路徑物理耗時 `durationS`、舒適懲罰 `penaltyS` 與資源區間 `resourceIntervals`；修正單次壅塞公式 `v(ρ)=v/(1+α·ρ_eff)`；跨樓層強制 Dijkstra；電梯區段拆分為 `wait_zone` 與 `elevator_car` |
| `T1–T5`, `R7` | `2a71e1c` | 滾動時窗 ST-A*（T1 同向 `minHeadwayS=2s`、T2 佔據拒絕、T3 僅允許 `bay`/`standby`/`charge` 安全暫停點）、許可撤銷雙階段狀態機與超時手動鎖定（T4）、5 類衝突分類與 2 層級聯死鎖消解（T5）、R7 指令信封（`seq`/`command_id`/`gen`/`expires_s` 與獨立回執） |
| `E1–E2`, `B1–B3` | `bd03741` | 群控電梯 `T/c` 公式、`lift`/`vision` 授權隔離、E2 共同換梯切換規則（`fair_reactive`/`fair_forecast`/`smart`）、確定性 `ExogenousStream` 離線生成重放、新增 `S3b` 高壓併發情境 |
| `U1–U20` | `9d078e7` | 新增 `spec_v11.test.ts` 共 21 項驗收測試，並將 `P1–P4` 提交改為 1 Hz 批次派遣（僅 `P0` 立即觸發調度） |
| `R4`, `R8` | `ef97b3a` | 前端與 WebWorker 全面切換為 4 組別 × 8 開關、支援 `S3b` 與 S3 2×2 網格、工具選單連結學習中心 (`/learn/`、`/lab/`)、三語系用語與測試覆蓋審計 |
| `T3/K6` (Exploration 修復) | `8cbec4c` | 修復 Exploration 初跑發現的 3 項引擎實作缺陷（不改任何參數）：ST-A* 走廊腿補回 `classifyTurnAction` 恢復 K6 計數、將 `RETURNING`/`IDLE` 返航重規劃從 10 Hz 移至 1 Hz、新增佔用待機 bay 時域保留與同樓層優先重排 |
| `EXP` | （本報告提交） | 鎖定參數後完成 Validation 階段實驗，輸出 `report_sim_v1.1.md` 與 `reports/sim-v1.1/` 完整產物 |

---

## 2. 單元測試驗收清單（`U1–U20`）

驗證指令：`npm test`（`vitest run`）。最終執行結果：**10 個測試檔案全數通過，44/44 項測試通過（0 失敗、0 跳過）**。以下列出 [`src/engine/__tests__/spec_v11.test.ts`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/engine/__tests__/spec_v11.test.ts) 覆蓋的所有 `U1–U20` 項目：

| 測試編號 | 對應規格條款 / 驗收內容 | 結果 |
|---|---|---|
| `U1` | 嚴格分層優先：唯一可用機械人指派給 `P1 (20s)` 而非 `P4 (10s)` | PASS |
| `U2` | 資格約束圖極大配對：`R1,R2` 僅可服務 `T1`、`R3` 可服務 `T2,T3` -> 最大合法配對數為 2、`R2` 待機 | PASS |
| `U3` | 負壓隔離專屬資源保護：1 台隔離型 + 1 台標準型機械人服務 2 筆隔離與 1 筆標準任務，標準機先承接標準任務、隔離機承接隔離任務 | PASS |
| `U4` | 技術文件 6.2 節 2×2 算例（`[120,180]/[180,600]`）選出 `R1->T2`、`R2->T1` 總成本 `360s (6 min)` | PASS |
| `U4b` | 冗餘機待機（excess robots -> standby）與超額任務維持佇列（excess tasks -> queued） | PASS |
| `U5` | 無合資格機械人時 `P0` 任務保持 `QUEUED` 等待並發出警報 | PASS |
| `U6` | 切換 `useComfortCost` 時，同一路徑之純物理 `totalEtaS` 與 `resourceIntervals` 保持完全不變 | PASS |
| `U6b` | 同樓層轉向狀態 A* 與 Dijkstra 找出的總加權成本完全一致 | PASS |
| `U7` | 電梯航段精確拆分為 `15s wait_zone` 區間與 `10s elevator_car` 區間 | PASS |
| `U8` | 時空預留表拒絕節點衝突、同邊對向交換衝突與同向小於 `minHeadwayS (2s)` 跟車衝突 | PASS |
| `U9` | 起始節點於 `t0` 已被其他機械人佔用時拒絕發車（`start_occupied`） | PASS |
| `U10` | 單向走廊 `A-B` 對向會車登記現有佔位並阻止雙方同時出發對撞 | PASS |
| `U11` | `130s` 路徑遇 `60s` 滾動時窗僅能停靠經核准等待區（`bay`/`standby`/`charge`，絕不為 `junction`/`lift_lobby`），否則原地安全等待（`no_safe_partial_stop`） | PASS |
| `U12–U14` | 許可撤銷 vs 已進入車段（`OCCUPIED`）；過期/舊版 `gen` 被拒絕；撤銷超時保留鎖定並記錄需人工核實 | PASS |
| `U15`, `U15b` | 3 機等待環（Wait-For Graph）依最低優先權選擇可退讓機械人至避讓點，並驗證技術文件 8.3 節 5 類衝突分類 | PASS |
| `U16` | 空閒立即調度 `dispatchDelayMin ≈ 0` 且 `pickupResponseMin > 0`；升級為 `P0` 時採用 `upgradedToP0At` 作為 K2 起算基準 | PASS |
| `U17` | 當某優先權分組樣本數 `n=0` 時，KPI 分組統計回傳 `null`（匯出為 `N/A`，不寫 `0`） | PASS |
| `U18` | S2 情境 Case (1) `fair_reactive` 於電梯故障或等待超限後切換；Case (2) 僅 `fair_forecast` 與 `smart` 在出發前依擁擠預估改道 `L2` | PASS |
| `U19` | `legacy` 組完整復現 v1.0 對照行為（S2 較 `smart` 慢 `> 3 min`） | PASS |
| `U20` | R7 指令信封即時執行 `stop`、拒絕過期版本 `gen`、過時 `expires_s` 與重複 `command_id`，並獨立回報 `received`/`executed`/`rejected` | PASS |
| 補充驗收 | `CANCEL_REQUESTED`/`FAILED` 交接清場鎖定、K4 截尾、K5 per-episode 計算、A5 P2–P4 老化上限、E1 群控 `T/c` 與視覺隔離 | PASS |

---

## 3. 兩階段實驗協議與參數鎖定

### 3.1 實驗組別與 8 開關矩陣

| 組別 (`SimGroup`) | `useLayeredAssignment` | `useAging` | `useDueScore` | `useElevatorForecast` | `useSpaceTimeReservation` | `useP0Preemption` | `allowReassign` | `useComfortCost` |
|---|---|---|---|---|---|---|---|---|
| `legacy` | `false` | `false` | `false` | `false` | `false` | `true` | `false` | `false` |
| `fair_reactive` | `false` | `true` | `true` | `false` | `false` | `true` | `false` | `false` |
| `fair_forecast` | `false` | `true` | `true` | `true` | `false` | `true` | `false` | `false` |
| `smart` | `true` | `true` | `true` | `true` | `true` | `true` | `true` | `true` |

### 3.2 鎖定核心參數（[`src/engine/params.ts`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/engine/params.ts) 與 `manifest.json`）

- 動態評分與等時限：`baseScores = {P0:1000, P1:500, P2:200, P3:100, P4:10}`、`waitLimitsMin = {P0:0, P1:5, P2:15, P3:20, P4:60}`、`kAgePerMin = 5`、`kDue = 300`、`tReserveMin = 10`（`P2–P4` 動態總分上限 `499`）。
- 派遣：`serviceRewardS = 3600`、`batteryPenaltyS = 180`、`reassignPenaltyS = 120`、`reassignMinGainS = 60`、`minBatteryDispatch = 20`、`dispatchIntervalS = 1`。
- 運動與路線：`speedEmpty = 1.0 m/s`、`speedLoaded = 0.6 m/s`、`speedTurnEmpty = 0.4 m/s`、`speedTurnLoaded = 0.3 m/s`、`speedSingleLaneLoaded = 0.5 m/s`、`alpha = 1.5`、`beta = 2.0s`、`comfortWeightS = 10s`、`loadedComfortMultiplier = 1.5`、`replanLagThresholdS = 15s`。
- 時空預留與交通：`timeSlotS = 1s`、`stHorizonS = 120s`（無安全點單次延伸檢索 `600s`）、`goalHoldSlots = 10`、`minHeadwayS = 2s`、`bedLengthMm = 2200`、`revokeAckDelayS = 0.5s`、`revokeAckTimeoutS = 5.0s`、`elevatorSwitchWaitS = 180s`、`maxDeadlockCascadeDepth = 2`。
- 截尾與安全閾值：`trackCapMin = 60`、`collisionDistMm = 800`、`nearMissDistMm = 1500`。

### 3.3 情境與種子設計

- **情境涵蓋**：`S1`（早高峰並發，5 機 8 任務/局）、`S2`（電梯排隊擁堵分流，1 任務/局）、`S3`（急診 `P0` 搶占測試，4 機 5 任務/局含 1 筆 `P0`）、`S3b`（飽和壓力下交錯 3 筆 `P0` + 11 筆 `P1–P3` 背景任務，4 機 14 任務/局），外加 `S3` 2×2 消融網格（`allowReassign ∈ {F,T} × useP0Preemption ∈ {F,T}`）。
- **配對與統計**：每顆隨機種子事前產生共用 `ExogenousStream` 供給所有組別，配對比較採用雙邊精確符號檢定（Exact two-sided paired sign test），排除精確零差（`|diff| < 1e-9`），顯著性水準以雙尾精確二項 p 值呈現（`smart - baseline < 0` 對延遲/等待指標代表 `smart` 勝出）。
- **兩階段種子**：Exploration 階段 `20261216–20261245`（30 seeds × 20 runs = **600 runs**）；Validation 階段 `20270101–20270130`（30 seeds × 20 runs = **600 runs**）。總計 canonical CSV 包含 **1,200 runs**、**7,920 task rows**。
- **逾期率定義**：`runs.csv` 同時記錄 `dispatch_overdue_rate`（`firstAssignedAt` 等待超過 `waitLimitsMin`）與 `pickup_overdue_rate`（`arrivedPickupAt` 等待超過 `waitLimitsMin`）；兩者均僅納入限時 `> 0` 之 `P1–P4` 任務（因 `P0` 時限為 `0` 分鐘）。

---

## 4. Exploration 階段結果與鎖定前修正紀錄

初次 Exploration（`20261216–20261245`）揭露了三個真實引擎 Bug（未調改任何 `DEFAULT_PARAMS` 權重）：
1. **ST-A* 重建路線遺漏 `actionAtEnd`**：導致 `smart` 組所有 ST-A* 路段無法累加 `K6 turnsWhileLoaded`（誤計為 `0`），已在 [`src/engine/sim.ts`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/engine/sim.ts) 補上 `classifyTurnAction`。
2. **`RETURNING`/`IDLE` 在 0.1s 迴圈重規劃**：在無法取得 ST-A* 路徑時以 10 Hz 頻率空轉觸發 `windowNoSafeStopCount`（初跑 S1 平均 `110.87`），已移至 1 Hz 週期。
3. **占用 standby bay 造成局部停靠死循環與轉送鎖死**：`S1` 種籽 1004 暴露部分路線停至已被 `IDLE` 機佔據的 `F4-STBY1` 後 `replanCount` 耗盡（`5` 次上限）且 `tempBlocked` 未傳入重規劃，修正為把佔用待機點鎖入時域預留表、同樓層優先重排並正確傳遞 `tempBlocked`。

修復並提交 `8cbec4c` 後，重跑 Exploration（**600 runs / 3,960 tasks，耗時 138.6s**）核心摘要如下，全部 runs 均達成 `invariantViolationCount = 0` 後正式鎖定進入 Validation：

| 情境 | 組別 | 完成均值 / 中位數 (min) | P0/P1 回應 (min) | P0 取床中位數 | P2–P4 截尾中位 / P95 | 未完成率 | 取床逾期率 | K5 碰撞 / 險兆 | 系統不變量違規 | 死鎖消解 / 無安全點 | K6 轉彎 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `S1` | `legacy` | 14.66 / 14.55 | 4.28 | N/A | 14.75 / 22.26 | 0.000 | 0.083 | 0.07 / 0.57 | **0** | 3.37 / 0.00 | 4.05 |
| `S1` | `fair_reactive` | 13.71 / 13.70 | 4.29 | N/A | 12.86 / 20.49 | 0.000 | 0.083 | 0.10 / 0.80 | **0** | 1.77 / 0.00 | 3.80 |
| `S1` | `fair_forecast` | 14.27 / 13.95 | 4.32 | N/A | 13.71 / 21.01 | 0.000 | 0.087 | 0.03 / 0.63 | **0** | 2.07 / 0.00 | 3.91 |
| `S1` | `smart` | 15.53 / 15.85 | 4.47 | N/A | 14.95 / 23.23 | 0.000 | 0.125 | 0.27 / 0.90 | **0** | 0.43 / 0.03 | 4.13 |
| `S2` | `legacy` | 15.99 / 15.99 | 0.00 | N/A | 15.99 / 15.99 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 4.00 |
| `S2` | `fair_reactive` | 17.44 / 17.42 | 0.00 | N/A | 17.44 / 17.44 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 8.00 |
| `S2` | `fair_forecast` | 12.64 / 12.57 | 0.00 | N/A | 12.64 / 12.64 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 6.93 |
| `S2` | `smart` | 12.71 / 12.57 | 0.00 | N/A | 12.71 / 12.71 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 6.93 |
| `S3` | `legacy` | 11.86 / 11.22 | 2.20 | 2.20 | 12.96 / 17.82 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.90 / 0.00 | 2.93 |
| `S3` | `fair_reactive` | 11.29 / 11.37 | 2.13 | 2.13 | 11.90 / 16.92 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.03 / 0.00 | 2.89 |
| `S3` | `fair_forecast` | 11.26 / 11.27 | 2.13 | 2.13 | 11.98 / 16.69 | 0.000 | 0.000 | 0.00 / 0.00 | **0** | 0.53 / 0.00 | 2.97 |
| `S3` | `smart` | 11.46 / 11.29 | 2.17 | 2.17 | 12.47 / 16.65 | 0.000 | 0.000 | 0.00 / 0.10 | **0** | 0.10 / 0.00 | 2.75 |
| `S3b` | `legacy` | 26.50 / 24.61 | 19.77 | 5.51 | 26.03 / 40.11 | 0.000 | 0.639 | 0.03 / 0.00 | **0** | 1.33 / 0.00 | 3.44 |
| `S3b` | `fair_reactive` | 25.05 / 23.42 | 12.49 | 5.46 | 35.30 / 47.09 | 0.000 | 0.727 | 0.10 / 0.13 | **0** | 0.90 / 0.00 | 3.36 |
| `S3b` | `fair_forecast` | 24.23 / 23.28 | 11.88 | 5.29 | 33.28 / 46.61 | 0.012 | 0.727 | 0.03 / 0.03 | **0** | 6.13 / 0.00 | 3.32 |
| `S3b` | `smart` | **23.96** / 23.83 | **8.15** | 5.58 | 37.26 / 46.29 | **0.000** | 0.727 | 0.07 / 0.13 | **0** | 0.17 / 0.00 | **2.82** |

---

## 5. Validation 階段主結果彙總（鎖定後單次執行）

Validation 階段於完全未修改任何程式碼或參數之鎖定狀態下單次執行完成（Seeds `20270101–20270130`，共 **600 runs / 3,960 tasks**，耗時 `136.1s`）。**所有 600 runs 系統交通不變量 `invariantViolationCount = 0`、未解決死鎖 `deadlocks_unresolved = 0`、人工干預 `manual_intervention_count = 0`、撤銷超時需人工核實 `manual_verify_required_count = 0`。**

### 5.1 四情境 × 四組別核心指標總表（Validation, N=30 seeds/group）

| 情境 | 組別 | N_tasks | 完成均值 / 中位數 (min) | P0/P1 回應 (min) | P0 取床中位 / 最大 | P1 取床中位 / P95 | P2–P4 截尾中位 / P95 | 未完成率 | 派單/取床逾期率 | 重派 / P0搶占 (受波及任務/機) | K5 碰撞 / 險兆 | 不變量違規 | 死鎖消解 / 無安全點 | 車段等待(s) / 電梯等(m) / 預測MAE | K6 轉彎 / 門檻 | ETA 誤差 Order/Disp MAE | 使用率(%) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `S1` | `legacy` | 240 | 14.36 / 14.34 | 4.34 | N/A / N/A | 4.34 / 5.70 | 14.34 / 21.44 | 0.000 | 0.00 / 0.096 | 0.0 / 0.0 (0/0) | 0.20 / 0.43 | **0** | 3.23 / 0.00 | 99.21 / 0.58 / 1.73 | 3.99 / 0.13 | 9.59 / 5.89 | 35.77 |
| `S1` | `fair_reactive` | 240 | **13.77** / **13.77** | 4.30 | N/A / N/A | 4.30 / 5.61 | **12.78** / **20.77** | 0.000 | 0.00 / 0.087 | 0.0 / 0.0 (0/0) | 0.13 / 0.73 | **0** | 1.63 / 0.00 | **52.98** / 0.60 / 1.74 | **3.77** / 0.13 | 6.57 / **1.17** | 33.91 |
| `S1` | `fair_forecast` | 240 | 13.96 / 13.89 | **4.28** | N/A / N/A | **4.28** / **5.58** | 13.07 / 21.05 | 0.000 | 0.00 / **0.083** | 0.0 / 0.0 (0/0) | 0.13 / 0.87 | **0** | 1.60 / 0.00 | 66.80 / 0.63 / **1.67** | 3.81 / 0.13 | **6.02** / 1.53 | 33.96 |
| `S1` | `smart` | 240 | 15.01 / 14.83 | 4.65 | N/A / N/A | 4.65 / 6.27 | 13.95 / 23.02 | 0.000 | 0.00 / 0.121 | 0.3 / 0.0 (0/0) | 0.13 / 0.93 | **0** | **0.23** / 0.10 | 103.02 / 0.59 / 1.73 | 3.92 / 0.15 | 7.08 / 1.66 | 33.84 |
| `S2` | `legacy` | 30 | 15.98 / 15.99 | 0.00 | N/A / N/A | N/A / N/A | 15.98 / 15.98 | 0.000 | 0.00 / 0.000 | 0.0 / 0.0 (0/0) | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 0.00 / 5.64 / 0.20 | 4.00 / 0.00 | 10.76 / 8.83 | 12.00 |
| `S2` | `fair_reactive` | 30 | 17.41 / 17.41 | 0.00 | N/A / N/A | N/A / N/A | 17.41 / 17.41 | 0.000 | 0.00 / 0.000 | 0.0 / 0.0 (0/0) | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 0.00 / 0.56 / 1.92 | 8.00 / 0.00 | 9.50 / 6.82 | 17.70 |
| `S2` | `fair_forecast` | 30 | **12.62** / 12.58 | 0.00 | N/A / N/A | N/A / N/A | **12.62** / **12.62** | 0.000 | 0.00 / 0.000 | 0.0 / 0.0 (0/0) | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 0.00 / **0.55** / 1.87 | 7.00 / 0.00 | **2.94** / **0.38** | 19.70 |
| `S2` | `smart` | 30 | **12.62** / **12.56** | 0.00 | N/A / N/A | N/A / N/A | **12.62** / **12.62** | 0.000 | 0.00 / 0.000 | 0.0 / 0.0 (0/0) | 0.00 / 0.00 | **0** | 0.00 / 0.00 | 0.00 / **0.55** / 1.87 | 7.00 / 0.00 | **2.94** / **0.38** | 19.70 |
| `S3` | `legacy` | 150 | 11.37 / 11.11 | 2.18 | 2.18 / 2.18 | N/A / N/A | 12.30 / 16.66 | 0.000 | 0.00 / 0.000 | 1.0 / 1.0 (1.0/1.0) | 0.00 / 0.00 | **0** | 0.80 / 0.00 | 16.37 / 0.58 / 1.91 | 2.86 / 0.20 | 7.45 / 5.19 | 38.44 |
| `S3` | `fair_reactive` | 150 | **11.21** / 11.21 | **1.94** | **1.94** / **1.94** | N/A / N/A | **11.93** / 16.70 | 0.000 | 0.00 / 0.000 | 1.0 / 1.0 (1.0/1.0) | 0.00 / 0.00 | **0** | **0.00** / 0.00 | 10.41 / **0.55** / 1.90 | 2.87 / 0.20 | 5.37 / 1.79 | 37.76 |
| `S3` | `fair_forecast` | 150 | **11.21** / 11.21 | **1.94** | **1.94** / **1.94** | N/A / N/A | **11.93** / 16.70 | 0.000 | 0.00 / 0.000 | 1.0 / 1.0 (1.0/1.0) | 0.00 / 0.00 | **0** | **0.00** / 0.00 | 10.41 / **0.55** / 1.90 | 2.87 / 0.20 | **5.35** / **1.77** | 37.76 |
| `S3` | `smart` | 150 | 11.36 / 11.21 | 2.03 | 2.03 / 2.03 | N/A / N/A | 12.39 / **16.49** | 0.000 | 0.00 / 0.000 | 1.0 / 1.0 (1.0/1.0) | 0.00 / 0.10 | **0** | **0.00** / 0.00 | **4.46** / **0.55** / 1.91 | **2.64** / 0.20 | 5.50 / 1.90 | 39.16 |
| `S3b` | `legacy` | 420 | 28.04 / 28.13 | 21.35 | 5.42 / 14.41 | 32.77 / 36.17 | **28.63** / **42.04** | 0.000 | 0.64 / **0.642** | 1.9 / 1.9 (1.03/1.93) | **0.00** / **0.00** | **0** | 1.50 / 0.00 | 313.35 / 0.54 / 1.81 | 3.42 / 0.07 | 23.91 / 7.29 | 38.63 |
| `S3b` | `fair_reactive` | 420 | 26.12 / 26.38 | 13.22 | 5.49 / 12.85 | 18.32 / 21.89 | 37.46 / 48.86 | 0.007 | 0.64 / 0.727 | 1.9 / 1.9 (1.93/1.93) | 0.10 / 0.17 | **0** | 3.77 / 0.00 | 211.88 / 0.59 / 1.73 | 3.35 / 0.07 | 19.72 / **4.68** | 40.44 |
| `S3b` | `fair_forecast` | 420 | 25.94 / 26.48 | 13.12 | **5.24** / 12.55 | 18.62 / 21.23 | 36.48 / 48.73 | 0.000 | 0.64 / 0.727 | 1.9 / 1.9 (1.93/1.93) | 0.03 / 0.23 | **0** | 0.80 / 0.00 | 200.37 / **0.53** / 1.72 | 3.36 / 0.07 | 19.05 / 4.90 | 39.76 |
| `S3b` | `smart` | 420 | **24.36** / **24.18** | **8.34** | 5.43 / **6.40** | **12.52** / **15.82** | 37.99 / 47.21 | **0.000** | **0.55** / 0.727 | 3.7 / 2.0 (2.00/2.00) | 0.03 / 0.13 | **0** | **0.37** / 0.00 | **42.12** / 0.62 / **1.64** | **2.85** / 0.09 | **17.46** / 6.07 | 38.47 |

*(註：上表僅就數值表現最優者加粗；亦同時反映 `S1` 與 `S3` 完成時間等指標並未優於對照組之事實。)*

### 5.2 配對比較與雙尾精確符號檢定（Validation, `smart - baseline`）

註：`win/loss/tie` 依序為「`smart` 較低（較佳）次數 / 對照組較低次數 / 平手次數（`|diff|<1e-9`）」。

| 情境 | 對照組 (`baseline`) | 平均完成時間差 (mean / med) | Win/Loss/Tie (`comp`) | `p` (`comp`) | P0/P1 回應差 | Win/Loss/Tie (`P0P1`) | `p` (`P0P1`) | P2–P4 截尾中位數差 | Win/Loss/Tie (`P2–P4`) | `p` (`P2–P4`) | K6 轉彎數差 | Win/Loss/Tie (`K6`) | `p` (`K6`) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `S1` | `fair_reactive` | `+1.246m` / `+0.960m`（退步） | 2 / 28 / 0 | `8.680e-7` | `+0.347m`（無顯著差） | 9 / 14 / 7 | `4.049e-1` | `+1.166m`（退步） | 9 / 21 / 0 | `4.277e-2` | `+0.15` | 13 / 17 / 0 | `5.847e-1` |
| `S1` | `fair_forecast` | `+1.052m` / `+0.890m`（退步） | 2 / 27 / 1 | `1.624e-6` | `+0.362m`（無顯著差） | 8 / 14 / 8 | `2.863e-1` | `+0.881m`（無顯著差） | 11 / 18 / 1 | `2.649e-1` | `+0.11` | 13 / 16 / 1 | `7.111e-1` |
| `S2` | `fair_reactive` | **`-4.794m` / `-4.870m`（顯著改善）** | **30 / 0 / 0** | **`1.863e-9`** | `0.000m` | 0 / 0 / 30 | `1.000e+0` | **`-4.794m`（顯著改善）** | **30 / 0 / 0** | **`1.863e-9`** | **`-1.00`** | **30 / 0 / 0** | **`1.863e-9`** |
| `S2` | `fair_forecast` | `+0.001m` / `0.000m`（持平） | 1 / 1 / 28 | `1.000e+0` | `0.000m` | 0 / 0 / 30 | `1.000e+0` | `+0.001m`（持平） | 1 / 1 / 28 | `1.000e+0` | `0.00` | 0 / 0 / 30 | `1.000e+0` |
| `S3` | `fair_reactive` | `+0.154m` / `+0.180m`（略慢） | 6 / 24 / 0 | `1.431e-3` | `+0.085m`（無顯著差） | 0 / 2 / 28 | `5.000e-1` | `+0.462m`（略慢） | 0 / 30 / 0 | `1.863e-9` | **`-0.23`（減少轉彎）** | **21 / 7 / 2** | **`1.254e-2`** |
| `S3` | `fair_forecast` | `+0.154m` / `+0.180m`（略慢） | 6 / 24 / 0 | `1.431e-3` | `+0.085m`（無顯著差） | 0 / 2 / 28 | `5.000e-1` | `+0.462m`（略慢） | 0 / 30 / 0 | `1.863e-9` | **`-0.23`（減少轉彎）** | **21 / 7 / 2** | **`1.254e-2`** |
| `S3b` | `fair_reactive` | `-1.761m` / `-1.970m`（均值優但無顯著） | 18 / 12 / 0 | `3.616e-1` | **`-4.883m`（顯著改善）** | **30 / 0 / 0** | **`1.863e-9`** | `+0.537m`（無顯著差） | 16 / 14 / 0 | `8.555e-1` | **`-0.50`（顯著降轉彎）** | **29 / 1 / 0** | **`5.774e-8`** |
| `S3b` | `fair_forecast` | `-1.581m` / `-1.950m`（均值優但無顯著） | 16 / 14 / 0 | `8.555e-1` | **`-4.776m`（顯著改善）** | **30 / 0 / 0** | **`1.863e-9`** | `+1.510m`（無顯著差） | 14 / 16 / 0 | `8.555e-1` | **`-0.51`（顯著降轉彎）** | **29 / 0 / 1** | **`3.725e-9`** |

補充逾期率檢定：`S1` 取床逾期率 `smart` 較高（`0.121` vs `0.087`/`0.083`，`0/8/22 p=7.813e-3` 及 `0/9/21 p=3.906e-3`）；`S2` 與 `S3` 均為 `0.000`（`0/0/30`）；`S3b` 取床逾期率兩組均為 `0.727`（`0/0/30`），但派單逾期率 `smart` 從 `0.64` 降至 `0.55`、P1 取床中位數從 `18.32–18.62m` 大幅降至 `12.52m`、車段等待從 `200–212s` 驟降至 `42.12s`。

### 5.3 S3 2×2 消融網格與跨種子 P0 延遲分布（Validation）

| S3 2×2 配置 (`smart` 基底) | 完成均值 / 中位數 (min) | P0 取床中位 (min) | P2–P4 截尾中位 (min) | K5 險兆 | 車段等待 (s) | 重派 / P0 搶占 |
|---|---|---|---|---|---|---|
| `grid_off_off` (`allowReassign=F, useP0Preemption=F`) | 12.81 / 12.81 | 15.19 | **11.25** | 1.07 | 35.97 | 0.0 / 0.0 |
| `grid_reassign_only` (`allowReassign=T, useP0Preemption=F`) | 12.81 / 12.81 | 15.19 | **11.25** | 1.07 | 35.97 | 0.0 / 0.0 |
| `grid_preempt_only` (`allowReassign=F, useP0Preemption=T`) | **11.36** / **11.21** | **2.03** | 12.39 | **0.10** | **4.46** | 1.0 / 1.0 |
| `grid_both_on` (`allowReassign=T, useP0Preemption=T`) | **11.36** / **11.21** | **2.03** | 12.39 | **0.10** | **4.46** | 1.0 / 1.0 |

結論：S3 僅 4 台機械人且同時發 4 筆背景單 + 45s 插入 1 筆 `P0`，無任何空閒備援車可進行一般重派，故決定 `P0` 效能的關鍵因子是 **`useP0Preemption`**（將 P0 取床響應由 `15.19m` 壓縮至 `2.03m`，節省 `13.16 min`）。在多輪並發飽和的 `S3b` 中，`allowReassign` 才發揮效能（`smart` 重派 `3.7` 次 vs 基線 `1.9` 次），協同將 `P0/P1` 回應壓低 `4.8m`。

**S3 跨 30 種子 P0 延遲分布（N = 30 筆 P0 任務）：**
- `legacy`：P0 取床 `median=2.18m, p95=2.24m, max=2.25m`；P0 完成 `median=5.70m, p95=5.79m, max=5.82m`
- `fair_reactive`：P0 取床 `median=2.17m, p95=2.24m, max=2.25m`；P0 完成 `median=5.70m, p95=5.79m, max=5.82m`
- `fair_forecast`：P0 取床 `median=2.17m, p95=2.24m, max=2.25m`；P0 完成 `median=5.70m, p95=5.79m, max=5.82m`
- `smart`：P0 取床 `median=2.17m, p95=2.24m, max=2.25m`；P0 完成 `median=5.70m, p95=5.79m, max=5.82m`

---

## 6. S3 `smart` 與基線差異根因分析（具體事件流佐證）

針對 S3（Validation）中 `smart` 平均完成時間 `11.36m` 略高於 `fair_reactive`/`fair_forecast`（`11.21m`，差 `+0.154m ≈ +9.2s`）及 `S1` 慢約 `+1.05–1.25m`，我們從 [`reports/sim-v1.1/events_sample.json`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/reports/sim-v1.1/events_sample.json)（Validation `seed=20270101`）抽取完整時序與 ST-A* 路段日誌對照：

1. **對照概覽（Seed `20270101`）**：
   - `fair_forecast`：`avgCompletion = 11.33m`，`avgTurnsLoaded = 3.0`，`totalSegmentWaitS = 17.3s`
   - `smart`：`avgCompletion = 11.95m`，`avgTurnsLoaded = 3.2`（整體 S3 30 種子均值為 `2.64` vs `2.87`），`totalSegmentWaitS = 15.1s`
   - 5 筆任務中，`T20261216-0003` (`12.48m`)、`T20261216-0004` (`9.42m`)、`T20261216-0005` (`P0`, `5.68m`) 兩組完成時間完全一致；差異全部來自 **`T20261216-0001`**（`20.24m` vs `18.12m`）與 **`T20261216-0002`**（`11.94m` vs `10.94m`）。
2. **`T20261216-0001` (`JB-02`, F2-BED-2A1 -> F1-DEPT-CT1) 事件軌跡**：
   - `0.1s`：派車至 `JB-02`（`F2-STBY1 -> ... -> F2-BED-2A1`）。
   - `45.0s`：`P0` 任務 `T20261216-0005` 到達，`JB-02` 被搶占（`reassignedEvents: [{t:45, reason:"p0_preempt", fromRobot:"JB-02"}]`）；`386.1s` 重新派回 `JB-02`。
   - `558.4s`（載床出發）：`fair_forecast` 一口氣規劃到 `F1-DEPT-CT1`；而 `smart` 的 ST-A* 受 `120s` 視窗限制，先執行局部路段至核准緩衝區 `F2-J12_F2-J14_BAY1` (`[558..603]`)，於 `605.5s` 接續往電梯 `F2-L1`（新增一次靠站減速與 1 Hz 再出發）。
   - `861.4s / 862.0s`（離開 F1 電梯大廳）：`fair_forecast` 直走主幹道 **`F1-J01 -> F1-J02 -> F1-J06 -> F1-J07 -> F1-DEPT-CT1`**（4 段，`etaS=185s`）；而 `smart` 在 `862.0s` 偵測到前方時空佔用衝突，改走外圍環道 **`F1-J01 -> F1-J12 -> F1-J13 -> F1-L1 -> F1-J02 -> F1-J06 -> F1-J07 -> F1-DEPT-CT1`**（7 段，`etaS=303.7s`，比直線多 `+118.7s ≈ +2.0 min`，並於 `1044.1s` 觸發 `1.5x ETA` 警示）。
3. **`T20261216-0002` (`JB-03`, F3-BED-3A1 -> F3-DEPT-US) 事件軌跡**：
   - `273.5s` 載床出發：`fair_forecast` 走 `F3-J11 -> F3-J10 -> F3-J08 -> F3-J07 -> F3-J06 -> F3-DEPT-US`（`turns = 4`，`10.94m`）；`smart` 受滾動時窗與舒適權重影響，先暫停 `F3-J11_F3-J05_BAY1`（`[291..327]`），於 `328.6s` 改行 **`F3-J05 -> F3-J04 -> F3-J03 -> F3-J02 -> F3-J06`**（`turns = 3`，少 1 次急轉彎但多行繞約 1 分鐘，`11.94m`）。
4. **結論**：`S1` 與 `S3` 上 `smart` 較慢的本質並無鎖死或安全異常，而是 **ST-A* 空間避讓繞行 + 120s 滾動時窗分段停靠 + `useComfortCost`（載重 `1.5×` 轉彎/門檻懲罰）** 之間的系統性權衡：用少量的低優先背景任務時間成本（S3 `+9.2s`、S1 `+63–75s`），換取車段等待大幅下降（S3 `4.46s` vs `10.41s`、S3b `42.12s` vs `200.37s`）、死鎖大幅降低（S1 `0.23` vs `1.60–3.23`、S3b `0.37` vs `0.80–3.77`）以及 `P0/P1` 緊急回應在飽和情境（S3b）中提升 `4.8 分鐘`。

---

## 7. 實現時自行決定的事項

1. **雙向車道運動學偏移與 K5 vs 安全不變量分離（不改 `graph.json`）**：未改動醫院原始拓樸檔案 [`src/data/hospital/graph.json`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/data/hospital/graph.json)，而在 `sim.ts` 為雙向走廊（`!edge.singleLane`）加上右側橫向車道偏移 `Math.min(700, edge.width * 0.25)` 及端點漸變（前後 8% 路段收斂至節點中心），避免雙車道交錯對行誤報重疊；同時嚴格保留 `kpi.collisionCount` 作為 K5 中心距 `< 800mm` 事件監測指標，另立 `kpi.invariantViolationCount`（`traffic.checkSafetyInvariants()`）驗證交通鎖安全。需留意原圖存在幾何示意重疊（如 `F1-E039` 與 `F1-DEPT-CT1` 共線、`F2-L2` 距 `F2-E066` 僅 `145mm`）及電梯口/停靠點匯流，致 `S1`/`S3b` 在 `invariantViolationCount === 0` 下仍可能出現微量 K5 近距事件。
2. **長主幹道稀疏安全點之 ST-A* 單次時窗延伸與待機佔用預留**：因 F1–F4 走廊長段僅頭尾有 `bay`/`standby`，嚴格實作 T3 禁停 `junction`/`lift_lobby` 時，若 120s 內無法抵達任何安全點（`no_safe_partial_stop`），`applySpaceTimeForCurrentFloor` 會以 `extHorizon = 600s` 在不放寬 T1/T2/T3 的前提下單次重試，並對已被靜止 `IDLE`/`CHARGING` 機佔據的 `standby`/`charge` 寫入全視窗佔用、必要時對同樓層非起點佔用機器依優先級重排；仍無路徑時安全留駐原地 1 Hz 重試。
3. **雙逾期率定義**：因 `waitLimitsMin.P0 = 0`（任何大於 0 秒都會計數），同時在 `runs.csv` 提供針對 `P1–P4` 的 `dispatch_overdue_rate` 與 `pickup_overdue_rate` 供透明檢視。
4. **演算法學習網頁整合**：保留使用者新增的 [`public/learn/index.html`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/public/learn/index.html)、[`public/lab/index.html`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/public/lab/index.html) 及 `tools/**` 零改動，並於 [`src/ui/shell/TopBar.tsx`](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/ui/shell/TopBar.tsx) 的工具選單補上外部導覽連結以隨 Vite 打包至 GitHub Pages。

---

## 8. 與技術文件 v3.1 的差異及未實現/跳過說明

- **R7b 卡爾曼閥值（Kalman gating）跳過**：依規格第 6.7 節指示，本模擬器運動學為確定性離散座標積分，未模擬 LiDAR/里程計雜訊與定位異常讀數，故未實現 R7b 卡爾曼位置濾波與量測異常門檻，於此明確記錄。
- **時間步長與離散預約精度**：物理與交通鎖步長為 `dt = 0.1s`、調度與 ST-A* 時槽為 `1s`，未納入真實 CAN/Modbus 通訊延遲與機械輪對打滑動力學，屬離散工程模擬之既有假設。

---

## 9. 免責聲明與重現指令

本模擬結果係基於離散時間圖網路引擎與合成外生人流／電梯擾動流（`ExogenousStream`）之對照評估，僅供演算法設計比較與教學研究用途，**不直接代表真實醫院現場通訊干擾、人體突發阻擋或硬體制動極限下之絕對運行指標**。

### 完整產物位置
- 主報告：[report_sim_v1.1.md](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/report_sim_v1.1.md)
- 任務級逐筆資料：[reports/sim-v1.1/tasks.csv](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/reports/sim-v1.1/tasks.csv)（7,920 筆任務記錄）
- 局級彙總資料：[reports/sim-v1.1/runs.csv](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/reports/sim-v1.1/runs.csv)（1,200 局模擬統計）
- 實驗中繼與參數快照：[reports/sim-v1.1/manifest.json](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/reports/sim-v1.1/manifest.json)
- S3 具象事件對照軌跡：[reports/sim-v1.1/events_sample.json](file:///Volumes/OfficeMacEHD/Dev/Project/JindoMed/reports/sim-v1.1/events_sample.json)

### 本機復現指令
```bash
# 1. 單元測試 (10 檔案, 44 項) 與型別檢查及生產建置
npm test
npm run build

# 2. 兩階段控制實驗（Exploration 30 seeds + Validation 30 seeds）
npx esbuild scripts/runExperiments.ts --bundle --platform=node --format=esm --outfile=/tmp/runExperiments.mjs
node /tmp/runExperiments.mjs --phase=exploration
node /tmp/runExperiments.mjs --phase=validation
# 或一次執行兩階段：
node /tmp/runExperiments.mjs --phase=both
```
