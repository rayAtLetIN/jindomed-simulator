# JindoCloud 智能病床運送調度模擬器 · 開發日誌

- **版本標籤**：`v1.1.0`（初版：`v1.0.0`）
- **更新日期**：2026-12-17（初版：2026-12-16）
- **目標**：建立可在純瀏覽器（無後端伺服器、無資料庫）內真實執行所有核心調度演算法的 4 層醫院 3D 模擬系統，供教學展示、Conrad Challenge 評審影片錄製與對照實驗驗證。

---

## v1.1.0 更新記錄（2026-12-17）

### 1. JindoMed 品牌主題、深淺模式與雙版面切換
- **深／淺色主題**：於 `index.html`、`src/index.css`、`tailwind.config.js` 導入 JindoMed 品牌配色系統與 `Light / Dark` 雙模式切換（記憶於 `localStorage` `jm-theme`）。
- **分頁精簡版（Paged）與單頁總覽版（All-in-One）**：
  - 新增左側導覽列與 `PagedOverview`、`PagedMapView`、`PagedFleetView`、`NewOrderModal` 等分頁視圖（記憶於 `localStorage` `jm-layout`），與原有單頁指揮中心即時互通。
  - 重構 `TopBar.tsx`（播放設定彈窗、工具選單彈窗、版面/主題/語系切換）並將全院 KPI、車隊管理與 3D 地圖連動。

### 2. 全介面多語系 JSON 集中管理（EN / 繁中 / 簡中）
- **集中式語系字典**：所有介面文字統一收錄於 `src/data/i18n/en.json`、`src/data/i18n/zh-TW.json`、`src/data/i18n/zh-CN.json`，方便直接編輯調整文案，且在 `npm run dev` 下即時熱重載。
- **插值與領域狀態轉換（`src/i18n.ts`）**：支援 `{param}` 參數插值，並補齊任務狀態、子狀態、機械人狀態、任務類型、樓層/電梯中、電梯門態/動作、路段動作、時間軸事件、路線與決策說明等完整翻譯。
- **引擎結構化語系鍵**：`src/engine/types.ts` 與 `src/engine/sim.ts` 新增 `reasonEntries`、`explainKey` 與 `automatedUiCue.key`，在不引入任何 React/UI 依賴的前提下支援全語系推理解說。
- **偏好記憶與自動化檢驗**：`simStore.ts` 記憶語系於 `localStorage`（`jm-lang`）並同步 `<html lang>` 與分頁標題；新增 `src/engine/__tests__/i18n.test.ts` 驗證三語系檔的 key 集合、陣列長度、非空字串與 `{變數}` 佔位符 100% 一致。

### 3. 3D 醫院場景視覺與操控升級
- **機械人斜角引線編號標籤（`RobotFleet3D.tsx`）**：將車體旋轉群組與世界對齊引線群組分離，以錨點球與兩段折線將編號標籤延伸至車體右上方斜角（不遮擋車體或病床），並於車底加入常駐地面狀態環。
- **3D 視角控制面板與操作指引（`HospitalScene.tsx`）**：於 3D 畫面右下角加入可收合控制面板，支援點擊與長按連續移動的平移十字鍵、`1:1` 重設、旋轉、俯仰、縮放按鈕，以及 `?` 滑鼠與數字鍵 `1–6` 操作說明卡。
- **樓層間距展開／收合（`simStore.ts`、`coords.ts`、`FloorStack.tsx`、`ElevatorShafts.tsx`、`RouteAndOverlays3D.tsx`、`RobotFleet3D.tsx`、`HospitalScene.tsx`）**：於 3D 頂欄提供一鍵 `展開樓層 / 收合樓層`（`1.0×` = `6m/層` ↔ `4.0×` = `24m/層`），並於視圖選單提供 `1.0×–6.0×`（`6m–36m/層`）微調滑桿，全域同步底圖、走廊牆體、路網節點、電梯井與排隊小牌、路線、時空預約、熱力、人流、機械人及鏡頭取景。

### 4. 4 層平面底圖英文化與無滲漏透明去背
- 將 `public/maps/F1.png`–`F4.png` 圖面原簡體中文區域與設施標示全數轉換為英文（保留 `DR`/`MRI` 與全部圖示、箭頭與色彩），並以原始建築最大連通輪廓對齊回精確 `1200×800` 像素座標，確保與 `src/data/hospital/graph.json` 維持對齊。
- 採用原始建築主體 Alpha 遮罩（`origBuildingComp`）保留建築內部 `100%` 不透明、僅清除建築外圍白底並保留 `F1` 右側英文入口標示與箭頭抗鋸齒，消除 `1/F` 走廊透明滲漏問題。

### v1.1.0 驗證記錄（2026-12-17）
- `npm run build`（`tsc --noEmit && vite build`）：**0 錯誤**（strict 模式）。
- `npm test`（`npx vitest run`）：**9 個測試檔 / 23 項測試全數通過**（涵蓋核心引擎 `T1–T16` 與多語系一致性 `i18n.test.ts`）。
- `sips` 與圖檔檢查：`F1.png`–`F4.png` 皆為 `1200×800`、`hasAlpha: yes`，室內透明滲漏為 `0`。

---

## 一、v1.0.0 已完成工作總覽（里程碑 M0–M7）

### 1. 專案骨架與技術棧（M0）
- 使用 **Vite 5 + React 18 + TypeScript（strict 模式）+ Tailwind CSS**。
- 3D 渲染採用 **Three.js + `@react-three/fiber` v8 + `@react-three/drei` v9**（鎖定 React 18 相容版本）。
- 圖表與狀態管理採用 **Recharts**、**Zustand** 與 **Lucide Icons**。
- 測試框架採用 **Vitest**，無外部字體 CDN 或需要後端的網路依賴。

### 2. 4 層醫院底圖處理與比例對齊（M1）
- 以 `Ref. Documents/Map Images/` 內 4 張平面圖及 `1F - 距離.png`（標註尺寸 `120m × 117m`）作為校準基準：
  - 自動移除左上角粉紅樓層徽章並將建築外圍白底轉為透明，輸出至 `public/maps/F1.png`–`F4.png`。
  - 複製品牌標誌至 `public/logo-jindomed.png`。
  - 全系統匿名化處理：程式碼、檔名與畫面皆不出現真實醫院名稱，統一標註為「JindoMed General Hospital (Simulated) / 模擬綜合醫院」並於右下角常駐「模擬畫面 · 參考某綜合醫院平面圖（已簡化）」浮水印。
- 經像素與電梯井錨點量測後，於 `scripts/buildHospitalGraph.mjs` 產生 `src/data/hospital/graph.json`：
  - **樓層校準參數**：
    - `F1`：`mmPerPx = 145.0`，`offset = [0, 0]`，`z = 1`
    - `F2`：`mmPerPx = 145.0`，`offset = [0, 0]`，`z = 2`
    - `F3`：`mmPerPx = 131.1`，`offset = [-700, 13075]`，`z = 3`
    - `F4`：`mmPerPx = 140.5`，`offset = [-8924, 8947]`，`z = 4`
  - **路網規模**：**148 個節點**、**167 條路段**、**3 部垂直對齊電梯**（`L1` A 梯中北、`L2` B 梯東中、`L3` C 梯中南隔離專用）、**29 個 CCTV 區域**。
  - **病房與科室彈性配置**：設有 `1A / 2A / 2B / 3A / 3B / 4A / 4B` 共 7 個病房區床位支線（帶獨立床號），以及 1F 放射科 CT/MRI/DR/DSA/急診搶救室、2F 手術室/門診手術/檢驗科、3F 超聲科/手術室/功能檢查、4F 消化內鏡/康復中心等科室支線。
- 實作 **6 項發布前自動檢查**（`src/engine/graph/validator.ts`）：連通性、有向強連通（無單行死胡同）、15m 單線走廊必設會車點、停靠點皆為度數 1 之支線、坡度 `>2°` 標記僅空車、無孤立節點與完整梯口節點。

### 3. 純 TypeScript 核心引擎（M2–M3，`src/engine/`）
引擎完全獨立於 React 與 Three.js，可在瀏覽器主線程、Web Worker 及 Vitest 中執行：
- **基礎設施**：固定步長 `0.1s` 模擬時鐘（`clock.ts`）、帶種子 `Mulberry32` 隨機數生成器（`rng.ts`）、仿 MQTT 主題事件匯流排（`bus.ts`）、集中式可調參數表（`params.ts`，註明對應技術文件章節）。
- **任務管理（`tasks/taskManager.ts`）**：嚴格 16 狀態轉換表（非法轉換拋出例外）、同床禁重複下單校驗、隔離任務限制與消毒點停留、動態優先級評分 $\text{score} = B_{level} + k_{age}\cdot t_{wait} + k_{due}\cdot \max(0, 1 - t_{to\_due}/T_{reserve})$、超時告警。
- **路徑規劃（`graph/pathfinder.ts`）**：支援 Dijkstra 與可采納啟發式 A\*、`(node, prevNode)` 狀態轉彎罰分（`>30°`）、時變擁擠度 $\rho(t)$、舒適度/門檻/坡度罰分、載人 `>2°` 禁行、電梯邊與次優電梯備選比較，輸出技術文件 7.5 格式之 `Route`。
- **匈牙利演算法分配（`dispatch/hungarian.ts`）**：手寫 $O(n^3)$ 求解器（支援矩形矩陣），成本矩陣整合優先級倍數 $w_p$、低電量罰分與改派滯後罰分。
- **量產版時空 A\*（`reservation/stAstar.ts`）**：WHCA\* 120 秒滾動窗口、可變邊長時隙、`best_g` 鬆弛、整段邊區間防撞、終點停留 10 時隙檢查與 `+0.01` 原地等待偏好。
- **交通管理與死鎖解除（`traffic/trafficManager.ts`）**：節點容量 1、單線走廊「整段走廊＋出口節點」原子鎖定、雙線 3m 跟車間距、3 色 DFS 等待圖（Wait-For Graph）找環與最多 2 層連鎖後退讓路、每步 0.1s 強制安全不變量檢查。
- **電梯與人流模型（`elevator/elevatorManager.ts`、`crowd/crowdManager.ts`）**：轎廂狀態機、P0 電梯插隊、$W_{wait} = (\lfloor Q_{床}/k \rfloor + 0.5) T_{周期} + \lambda Q_{人}$ 與指數平滑更新、MAE 誤差統計、依時段與 Poisson 抵達產生走廊人流與梯廳排隊。
- **主控引擎與基線模式（`sim.ts`、`kpi/kpiTracker.ts`）**：支援 **P0 緊急搶占**（立即收回未對接空車並保留原任務分數）、**基線模式**（FIFO 就近分配 + 無擁擠/無梯待預估的最短 Dijkstra，保留安全交通鎖）與多維度 KPI 計算。

### 4. 4 層 3D 場景與同步多模組介面（M4–M6）
- **版面依 `用戶界面参考.png` 構建並優化**（`src/App.tsx`）：
  - **頂欄**（`TopBar.tsx`）：Logo、時鐘、播放/暫停/單步、`1×–20×`、種子、情景切換（`S1` / `S2` / `S3` / `Free`）、`Smart / Baseline` 切換、三大視圖按鈕（綜合模擬 / A/B 對比 / 地圖編輯器）、調參抽屜（`PresenterDrawer.tsx`）、16:9 錄影模式、多語系切換（預設 **English**，支援 **繁體中文 / 简体中文**）。
  - **左欄雙頁籤**：`平板 APP`（`NurseApp.tsx`，完整 A1–A13 流程含 3 步下單、2D 小地圖、7 步上床對接引導、受控操作停止、接收科室交接與情景自動高亮提示）與 `管理 Web App`（`ManagementApp.tsx`，佇列改派/提級、車隊控制、告警中心與故障注入）。
  - **右上 3D 醫院場景**（`src/ui/scene3d/`）：4 層透明貼圖疊放、**3D 建築風格 / 純淨平面圖** 雙風格切換、全樓層/單層聚焦/剖面模式、3 座動態電梯井與排隊小牌、按版本一尺寸建模的伸縮夾持機械人（`1300mm` 收縮 / `1700mm` 伸出雙平行方管 + `1930×640mm` 病床）、剩餘路線與時空預約方塊、`InstancedMesh` 人流點、1–6 預設鏡頭。
  - **右下 JindoCloud 服務層實時檢視器**（`ServiceLayerPanel.tsx`）：對應系統架構之 5 模組分頁——任務管理（動態分數拆解條）、調度引擎（$C_{ij}$ 成本矩陣熱力表與人話原因）、路徑規劃、交通管理（即時等待圖 SVG）、實時監控（電梯 MAE 與區域 $\rho$）。
- **多分頁同步與離線批量實驗**：
  - 支援 `?view=all`、`?view=nurse&ward=2A`、`?view=console`、`?view=3d`、`?view=editor` 透過 `BroadcastChannel` 同步。
  - A/B 對比視圖（`ComparisonView.tsx`）支援 3D 雙屏同步對比與 Web Worker 批量對照實驗（`src/worker/batch.worker.ts`，含長條圖與 CSV 匯出）。
  - 內置 4 層地圖編輯器（`MapEditor.tsx`）：新增/拖曳節點、連線、兩點比例校準、即時 6 項規則檢查與 `graph.json` 匯出。

---

## 二、v1.0 驗證記錄與曾修復之關鍵問題

### 驗證結果（2026-12-16 建置前執行）
- `npx tsc --noEmit`：**0 錯誤**（strict 模式）。
- `npx vitest run`：**8 個測試檔 / 21 項測試全數通過（T1–T16）**，包含：
  - `T14`：`S1`（早高峰）與 `S3`（P0 搶占）各連續跑 30 個隨機種子，均為 **0 碰撞、0 未解死鎖、全部任務完成**。
  - `T15`：同隨機種子兩次執行之全部 KPI 完全一致。
  - `S2`：智能調度選用空閒 B 梯，比基線快超過 3 分鐘。
- `npm run build`：成功產生 `dist/` 靜態網站包。

### 開發過程排查並修正的 5 個關鍵問題
1. **電梯乘客飢餓（Starvation）**：原本梯廳只要人數 `>=3` 就與病床同權重競爭電梯，導致人流持續生成時電梯停留在低樓層載人而不去接高樓層待命病床。已修正為「任一樓層有待命病床時，優先派梯服務病床，無人等床時才疏運普通乘客」。
2. **跨樓層與重規劃殘留路段鎖（Orphaned Span Locks）**：單線走廊鎖定整段路段後，若機械人搭電梯離開該樓層或中途重規劃，未釋放前瞻路段鎖。已於登梯、重規劃、任務釋放與回待命點時強制執行 `traffic.releaseAll()` 並重新認領所在節點。
3. **行進中段改派跳段問題**：當 `TO_PICKUP` 機械人在路段中途被 P0 搶占或匈牙利改派時，抵達當前路段終點會執行 `routeLegIndex++`，若新路線從 `toNode` 起算將跳過第 1 段。已改為保留進行中路段作為 `legs[0]` 再接續新路線。
4. **電梯內節點安全檢查誤判**：安全檢查原未排除 `floor === 'IN_ELEVATOR'` 的車輛，導致剛進電梯井的車輛與同層梯口車輛被誤報同節點衝突，並修正分派器不得選取電梯內車輛進行改派。
5. **基線模式電梯等梯資訊隔離**：基線對照模式原先仍傳入預測等梯時間，已改為 `undefined` 使基線嚴格依純最短距離選梯（確保對照實驗公平性）。

---

## 三、後續修改與維護需留意事項

1. **嚴守引擎純淨度規範**
   - `src/engine/` 底下任何檔案 **絕對不可** `import` `react`、`three`、`@react-three/fiber` 或瀏覽器 DOM 全域物件（`window` / `document`），否則 Web Worker 與 Vitest 會失效或破壞架構分離。
2. **測試先行的調整順序**
   - 修改調度權重、空間預約或交通規則後，務必先執行 `npm test`（`npx vitest run`）確認 `T1–T16`（尤其是 30 種子壓力測試 `T14`）依然全部通過，再進行畫面打包。
3. **地圖修改與 6 項規則限制**
   - 若透過地圖編輯器或 `scripts/buildHospitalGraph.mjs` 新增病房、病床或走廊，**所有停靠點（`bed` / `dept` / `charge` / `standby`）必須是主通道旁的支線（度數 = 1）**，且單線走廊連續長度超過 `15 m` 必須插入 `bay` 會車點，否則無法通過發布前檢查 `T16`。
   - 目前 4 張平面圖與 `mmPerPx` 比例是依建築外部尺度校準；若日後取得建築 CAD 精確尺寸，可在 `MapEditor` 用兩點校準更新後匯出覆蓋 `src/data/hospital/graph.json`。
4. **隱私與原始參考文件管理**
   - `.gitignore` 已將 `Ref. Documents/` 排除在 Git 版控之外，避免把包含原始醫院名稱的平面圖原檔與大型 PDF 推上公開倉庫；若團隊要內部備份這些參考文件，建議使用加密雲端或私有備份空間，不要推入公開 Repo。
5. **打包執行方式限制**
   - `npm run build` 輸出的 `dist/` 需透過 HTTP/HTTPS 靜態伺服器開啟（如公司 Linux Web Server、GitHub Pages、或本機 `python3 -m http.server`），**不可用滑鼠直接雙擊 `dist/index.html`（`file://` 協定）**，否則瀏覽器 CORS 政策會阻擋 ES Module 與 Web Worker 載入。
6. **多語系鍵值同步**
   - 介面文字皆集中於 `src/data/i18n/{en,zh-TW,zh-CN}.json`（支援 `npm run dev` 熱重載，直接編輯 JSON 即可調整畫面文字）；新增或修改鍵值後請執行 `npm test` 透過 `src/engine/__tests__/i18n.test.ts` 確認三個語系檔的 key 與 `{變數}` 佔位符完全對齊。
7. **多分頁 `BroadcastChannel` 同步條件**
   - 使用 `?view=nurse&ward=2A` 等獨立分頁模式時，必須與主模擬視窗（`?view=all`）位於**同一瀏覽器與同一網域/Port（Same-Origin）**下，且主視窗需保持開啟作為 Host 引擎。
8. **模擬參數與免責標註**
   - 現行模擬之對接時間（56s）、人流密度、電梯週期與速度皆寫在 `src/engine/params.ts`（對外說明與報告中應維持標註為「模擬數據，參數為假設值」，待實機測試取得實測值後再行替換）。
