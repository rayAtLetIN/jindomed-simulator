import fs from 'node:fs';
import path from 'node:path';

const floors = [
  {
    id: 'F1',
    name: '1F Emergency & Radiology',
    nameZhTw: '1F 急診與放射醫學中心',
    nameZhCn: '1F 急诊与放射医学中心',
    z: 1,
    image: 'maps/F1.png',
    imageWidthPx: 1200,
    imageHeightPx: 800,
    mmPerPx: 145.0,
    offset: [0, 0],
    rotationDeg: 0,
    heightMm: 6000,
  },
  {
    id: 'F2',
    name: '2F Acute Ward, ICU & OR',
    nameZhTw: '2F 急診病區、ICU 與手術室',
    nameZhCn: '2F 急诊病区、ICU 与手术室',
    z: 2,
    image: 'maps/F2.png',
    imageWidthPx: 1200,
    imageHeightPx: 800,
    mmPerPx: 145.0,
    offset: [0, 0],
    rotationDeg: 0,
    heightMm: 6000,
  },
  {
    id: 'F3',
    name: '3F Medical Ward & Ultrasound',
    nameZhTw: '3F 綜合病區與超聲手術中心',
    nameZhCn: '3F 综合病区与超声手术中心',
    z: 3,
    image: 'maps/F3.png',
    imageWidthPx: 1200,
    imageHeightPx: 800,
    mmPerPx: 131.1,
    offset: [-700, 13075],
    rotationDeg: 0,
    heightMm: 6000,
  },
  {
    id: 'F4',
    name: '4F Inpatient Ward & Endoscopy',
    nameZhTw: '4F 住院病區與消化內鏡中心',
    nameZhCn: '4F 住院病区与消化内镜中心',
    z: 4,
    image: 'maps/F4.png',
    imageWidthPx: 1200,
    imageHeightPx: 800,
    mmPerPx: 140.5,
    offset: [-8924, 8947],
    rotationDeg: 0,
    heightMm: 6000,
  },
];

const floorMap = Object.fromEntries(floors.map((f) => [f.id, f]));

function toWorld(floorId, px, py) {
  const f = floorMap[floorId];
  return [
    Math.round(f.offset[0] + px * f.mmPerPx),
    Math.round(f.offset[1] + py * f.mmPerPx),
  ];
}

const nodes = [];
const edges = [];
const cameraZones = [];
let edgeCounter = 1;

function addNode(floor, id, px, py, type, extra = {}) {
  const [x, y] = toWorld(floor, px, py);
  nodes.push({ id, floor, x, y, type, ...extra });
}

function addNodeWorld(floor, id, x, y, type, extra = {}) {
  nodes.push({ id, floor, x: Math.round(x), y: Math.round(y), type, ...extra });
}

function addEdge(a, b, opts = {}) {
  const floorPrefix = a.split('-')[0];
  const id = `${floorPrefix}-E${String(edgeCounter++).padStart(3, '0')}`;
  edges.push({
    id,
    a,
    b,
    width: opts.width ?? (opts.singleLane ? 2100 : 3200),
    oneWay: opts.oneWay ?? false,
    singleLane: opts.singleLane ?? false,
    speedLimit: opts.speedLimit ?? (opts.singleLane ? 0.7 : 1.0),
    slopeDeg: opts.slopeDeg ?? 0,
    threshold: opts.threshold ?? 0,
    comfort: opts.comfort ?? 0,
    ...(opts.cameraZone ? { cameraZone: opts.cameraZone } : {}),
    ...(opts.emptyOnly ? { emptyOnly: opts.emptyOnly } : {}),
    ...(opts.isolationOnly ? { isolationOnly: opts.isolationOnly } : {}),
  });
}

// Helper to connect a single-lane corridor segment cleanly, automatically inserting passing bays if > 13.5m
const nodeById = () => Object.fromEntries(nodes.map((n) => [n.id, n]));
function addSingleLaneCorridor(floor, aId, bId, opts = {}) {
  const map = nodeById();
  const na = map[aId];
  const nb = map[bId];
  const dist = Math.hypot(nb.x - na.x, nb.y - na.y);
  const segs = Math.max(1, Math.ceil(dist / 10000));
  if (segs === 1) {
    addEdge(aId, bId, { ...opts, singleLane: true });
    return;
  }
  let prev = aId;
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const bayId = `${aId}_${bId}_BAY${i}`;
    addNodeWorld(floor, bayId, na.x + (nb.x - na.x) * t, na.y + (nb.y - na.y) * t, 'bay', { spinOk: true });
    addEdge(prev, bayId, { ...opts, singleLane: true });
    prev = bayId;
  }
  addEdge(prev, bId, { ...opts, singleLane: true });
}

function addZone(id, floor, name, pxPts, capacityPeople = 25) {
  cameraZones.push({
    id,
    floor,
    name,
    polygon: pxPts.map(([px, py]) => toWorld(floor, px, py)),
    capacityPeople,
  });
}

// ================= ELEVATORS (Aligned World Coordinates) =================
const ELEV_A = { x: 90480, y: 39295 }; // Central-North (L1)
const ELEV_B = { x: 108460, y: 54450 }; // East-Mid (L2)
const ELEV_C = { x: 90045, y: 98528 }; // Central-South Isolation (L3)

// ================= 1F (Emergency, Radiology, Observation Ward 1A) =================
addNodeWorld('F1', 'F1-L1', ELEV_A.x, ELEV_A.y, 'lift_lobby', { elevatorId: 'L1', spinOk: true, label: 'Lift A (1F)' });
addNodeWorld('F1', 'F1-L2', ELEV_B.x, ELEV_B.y, 'lift_lobby', { elevatorId: 'L2', spinOk: true, label: 'Lift B (1F)' });
addNodeWorld('F1', 'F1-L3', ELEV_C.x, ELEV_C.y, 'lift_lobby', { elevatorId: 'L3', spinOk: true, label: 'Lift C Iso (1F)' });

// Main Medical Street (North-South spine ~px x=575)
addNode('F1', 'F1-J01', 575, 165, 'junction', { spinOk: true }); // North ER junction
addNode('F1', 'F1-J02', 575, 271, 'junction', { spinOk: true }); // Opposite Lift A
addNode('F1', 'F1-J03', 575, 390, 'junction', { spinOk: true }); // Radiology/Lobby crossroad
addNode('F1', 'F1-J04', 575, 530, 'junction'); // Pharmacy hall
addNode('F1', 'F1-J05', 575, 681, 'junction', { spinOk: true }); // South Lift C crossroad

// Radiology Corridor (West of F1-J02 & F1-J03)
addNode('F1', 'F1-J06', 440, 271, 'junction'); // CT 2 corridor
addNode('F1', 'F1-J07', 320, 271, 'junction'); // CT 1 corridor
addNode('F1', 'F1-J08', 240, 271, 'junction', { spinOk: true }); // MRI West spine
addNode('F1', 'F1-J09', 440, 390, 'junction'); // DSA corridor
addNode('F1', 'F1-J10', 240, 390, 'junction'); // West mid spine
addNode('F1', 'F1-J11', 240, 540, 'junction'); // West south spine

// East ER & Observation Wing
addNode('F1', 'F1-J12', 690, 165, 'junction'); // ER Resus corridor
addNode('F1', 'F1-J13', 715, 271, 'junction'); // ER Triage corridor
addNode('F1', 'F1-J14', 746, 375, 'junction', { spinOk: true }); // Lift B junction
addNode('F1', 'F1-J15', 795, 320, 'bay', { spinOk: true }); // Obs wing north bay
addNode('F1', 'F1-J16', 845, 415, 'bay', { spinOk: true }); // Obs wing mid bay
addNode('F1', 'F1-J17', 875, 495, 'junction'); // Obs wing south
addNode('F1', 'F1-J18', 746, 530, 'junction'); // Main lobby east
addNode('F1', 'F1-J19', 746, 681, 'junction'); // Pediatric/East south

// 1F Spurs: Depts (degree 1)
addNode('F1', 'F1-DEPT-RESUS', 690, 115, 'dept', { dept: 'ER-RESUS', label: 'ER Resuscitation (1F)', labelZhTw: '1F 急診搶救室', labelZhCn: '1F 急诊抢救室' });
addNode('F1', 'F1-DEPT-CT2', 440, 230, 'dept', { dept: 'CT-2', label: 'Radiology CT-2 (1F)', labelZhTw: '1F 放射科 CT-2', labelZhCn: '1F 放射科 CT-2' });
addNode('F1', 'F1-DEPT-CT1', 320, 230, 'dept', { dept: 'CT-1', label: 'Radiology CT-1 (1F)', labelZhTw: '1F 放射科 CT-1', labelZhCn: '1F 放射科 CT-1' });
addNode('F1', 'F1-DEPT-DR1', 320, 195, 'dept', { dept: 'DR-1', label: 'Radiology DR-1 (1F)', labelZhTw: '1F 放射科 DR-1', labelZhCn: '1F 放射科 DR-1' });
addNode('F1', 'F1-DEPT-MRI1', 210, 225, 'dept', { dept: 'MRI-1', label: 'Radiology MRI-1 (1F)', labelZhTw: '1F 放射科 MRI-1', labelZhCn: '1F 放射科 MRI-1' });
addNode('F1', 'F1-DEPT-DSA1', 410, 440, 'dept', { dept: 'DSA-1', label: 'DSA Hybrid OR (1F)', labelZhTw: '1F DSA 手術室', labelZhCn: '1F DSA 手术室' });

// 1F Spurs: Observation Beds Ward 1A (degree 1)
addNode('F1', 'F1-BED-1A1', 830, 295, 'bed', { ward: '1A', beds: ['1A-01', '1A-02'], label: 'Ward 1A / 1A-01..02', labelZhTw: '1A 急診留觀 / 01-02床', labelZhCn: '1A 急诊留观 / 01-02床' });
addNode('F1', 'F1-BED-1A2', 895, 395, 'bed', { ward: '1A', beds: ['1A-03', '1A-04'], label: 'Ward 1A / 1A-03..04', labelZhTw: '1A 急診留觀 / 03-04床', labelZhCn: '1A 急诊留观 / 03-04床' });

// 1F Spurs: Charge & Standby & Disinfection (degree 1)
addNode('F1', 'F1-CHG1', 195, 390, 'charge', { label: 'Charge Bay 1F' });
addNode('F1', 'F1-STBY1', 530, 530, 'standby', { label: 'Standby Bay 1F' });
addNode('F1', 'F1-DISINFECT', 460, 681, 'standby', { label: 'Disinfection Bay 1F' });

// 1F Edges
addEdge('F1-J01', 'F1-J02', { cameraZone: 'F1-Z-STREET' });
addEdge('F1-J02', 'F1-J03', { cameraZone: 'F1-Z-STREET' });
addEdge('F1-J03', 'F1-J04', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J04', 'F1-J05', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J02', 'F1-L1', { cameraZone: 'F1-Z-L1' });
addEdge('F1-J05', 'F1-L3', { cameraZone: 'F1-Z-L3' });
addEdge('F1-J14', 'F1-L2', { cameraZone: 'F1-Z-L2' });

// Radiology loop (dual lane + single lane bay)
addEdge('F1-J02', 'F1-J06', { cameraZone: 'F1-Z-RAD' });
addEdge('F1-J06', 'F1-J07', { cameraZone: 'F1-Z-RAD' });
addEdge('F1-J07', 'F1-J08', { cameraZone: 'F1-Z-RAD' });
addEdge('F1-J03', 'F1-J09', { cameraZone: 'F1-Z-RAD' });
addSingleLaneCorridor('F1', 'F1-J09', 'F1-J10', { cameraZone: 'F1-Z-RAD', threshold: 1 });
addEdge('F1-J08', 'F1-J10', { cameraZone: 'F1-Z-RAD' });
addSingleLaneCorridor('F1', 'F1-J10', 'F1-J11', { comfort: 0.2 });
addEdge('F1-J11', 'F1-J04', { width: 2800 });

// East Wing loop
addEdge('F1-J01', 'F1-J12', { cameraZone: 'F1-Z-ER' });
addEdge('F1-J12', 'F1-J13', { cameraZone: 'F1-Z-ER' });
addEdge('F1-J13', 'F1-L1', { cameraZone: 'F1-Z-L1' });
addEdge('F1-J13', 'F1-J14', { cameraZone: 'F1-Z-ER' });
addEdge('F1-J03', 'F1-J14', { cameraZone: 'F1-Z-LOBBY' });
addSingleLaneCorridor('F1', 'F1-J13', 'F1-J15', { cameraZone: 'F1-Z-ER' });
addSingleLaneCorridor('F1', 'F1-J15', 'F1-J16', { cameraZone: 'F1-Z-ER' });
addSingleLaneCorridor('F1', 'F1-J16', 'F1-J17', { cameraZone: 'F1-Z-ER' });
addEdge('F1-J14', 'F1-J18', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J17', 'F1-J18', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J04', 'F1-J18', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J18', 'F1-J19', { cameraZone: 'F1-Z-LOBBY' });
addEdge('F1-J19', 'F1-L3', { cameraZone: 'F1-Z-L3' });

// 1F Spurs
addEdge('F1-J12', 'F1-DEPT-RESUS', { width: 2800 });
addEdge('F1-J06', 'F1-DEPT-CT2', { width: 2800 });
addEdge('F1-J07', 'F1-DEPT-CT1', { width: 2800 });
addEdge('F1-J07', 'F1-DEPT-DR1', { width: 2600, threshold: 1 });
addEdge('F1-J08', 'F1-DEPT-MRI1', { width: 2800 });
addEdge('F1-J09', 'F1-DEPT-DSA1', { width: 2800 });
addEdge('F1-J15', 'F1-BED-1A1', { width: 2600 });
addEdge('F1-J16', 'F1-BED-1A2', { width: 2600 });
addEdge('F1-J10', 'F1-CHG1', { width: 2600 });
addEdge('F1-J04', 'F1-STBY1', { width: 2600 });
addEdge('F1-J05', 'F1-DISINFECT', { width: 2600 });

addZone('F1-Z-STREET', 'F1', '1F Central Medical Street', [[540, 140], [640, 140], [640, 420], [540, 420]], 30);
addZone('F1-Z-LOBBY', 'F1', '1F Main Hall & Pharmacy', [[520, 420], [790, 420], [790, 700], [520, 700]], 40);
addZone('F1-Z-RAD', 'F1', '1F Radiology Corridor', [[200, 190], [520, 190], [520, 440], [200, 440]], 24);
addZone('F1-Z-ER', 'F1', '1F Emergency Wing', [[670, 110], [930, 110], [930, 520], [670, 520]], 28);
addZone('F1-Z-L1', 'F1', '1F Lift A Lobby', [[580, 235], [680, 235], [680, 305], [580, 305]], 18);
addZone('F1-Z-L2', 'F1', '1F Lift B Lobby', [[690, 345], [810, 345], [810, 405], [690, 405]], 18);
addZone('F1-Z-L3', 'F1', '1F Lift C Lobby', [[580, 645], [680, 645], [680, 715], [580, 715]], 16);

// ================= 2F (Acute Ward 2A, ICU Ward 2B, OR-2F, Day-OR, Lab) =================
addNodeWorld('F2', 'F2-L1', ELEV_A.x, ELEV_A.y, 'lift_lobby', { elevatorId: 'L1', spinOk: true, label: 'Lift A (2F)' });
addNodeWorld('F2', 'F2-L2', ELEV_B.x, ELEV_B.y, 'lift_lobby', { elevatorId: 'L2', spinOk: true, label: 'Lift B (2F)' });
addNodeWorld('F2', 'F2-L3', ELEV_C.x, ELEV_C.y, 'lift_lobby', { elevatorId: 'L3', spinOk: true, label: 'Lift C Iso (2F)' });

addNode('F2', 'F2-J01', 565, 140, 'junction', { spinOk: true }); // North ICU crossroad
addNode('F2', 'F2-J02', 565, 271, 'junction', { spinOk: true }); // Lift A junction
addNode('F2', 'F2-J03', 565, 400, 'junction', { spinOk: true }); // Mid crossroad
addNode('F2', 'F2-J04', 565, 530, 'junction'); // Surgery crossroad
addNode('F2', 'F2-J05', 565, 677, 'junction', { spinOk: true }); // Lift C junction

addNode('F2', 'F2-J06', 440, 271, 'junction'); // Lab corridor
addNode('F2', 'F2-J07', 240, 271, 'junction'); // West north
addNode('F2', 'F2-J08', 240, 400, 'junction'); // West surgical clinic
addNode('F2', 'F2-J09', 440, 530, 'junction'); // Day surgery corridor
addNode('F2', 'F2-J10', 240, 530, 'junction'); // West south

addNode('F2', 'F2-J11', 705, 180, 'junction'); // OR corridor
addNode('F2', 'F2-J12', 749, 271, 'junction'); // Ward 2A North
addNode('F2', 'F2-J13', 749, 375, 'junction', { spinOk: true }); // Lift B junction
addNode('F2', 'F2-J14', 820, 355, 'bay', { spinOk: true }); // Ward 2A East-North bay
addNode('F2', 'F2-J15', 845, 455, 'bay', { spinOk: true }); // Ward 2A East-Mid bay
addNode('F2', 'F2-J16', 845, 555, 'bay', { spinOk: true }); // Ward 2A East-South bay
addNode('F2', 'F2-J17', 749, 677, 'junction'); // South-East corridor

// 2F Spurs: Depts
addNode('F2', 'F2-DEPT-OR', 765, 195, 'dept', { dept: 'OR-2F', label: 'Operating Room (2F)', labelZhTw: '2F 手術室', labelZhCn: '2F 手术室' });
addNode('F2', 'F2-DEPT-DAYOR', 380, 490, 'dept', { dept: 'DAY-OR', label: 'Day Surgery OR (2F)', labelZhTw: '2F 門診手術室', labelZhCn: '2F 门诊手术室' });
addNode('F2', 'F2-DEPT-LAB', 380, 220, 'dept', { dept: 'LAB-2F', label: 'Clinical Lab (2F)', labelZhTw: '2F 檢驗科', labelZhCn: '2F 检验科' });

// 2F Spurs: Ward 2B (Acute ICU, North) & Ward 2A (Emergency Inpatient Ward, East)
addNode('F2', 'F2-BED-2B1', 655, 115, 'bed', { ward: '2B', beds: ['2B-01', '2B-02'], label: 'ICU Ward 2B / 2B-01..02', labelZhTw: '2B 急救ICU / 01-02床', labelZhCn: '2B 急救ICU / 01-02床' });
addNode('F2', 'F2-BED-2B2', 735, 125, 'bed', { ward: '2B', beds: ['2B-03', '2B-04'], label: 'ICU Ward 2B / 2B-03..04', labelZhTw: '2B 急救ICU / 03-04床', labelZhCn: '2B 急救ICU / 03-04床' });

addNode('F2', 'F2-BED-2A1', 835, 295, 'bed', { ward: '2A', beds: ['2A-01', '2A-02'], label: 'Ward 2A / 2A-01..02', labelZhTw: '2A 急診病區 / 01-02床', labelZhCn: '2A 急诊病区 / 01-02床' });
addNode('F2', 'F2-BED-2A2', 905, 425, 'bed', { ward: '2A', beds: ['2A-03', '2A-04'], label: 'Ward 2A / 2A-03..04', labelZhTw: '2A 急診病區 / 03-04床', labelZhCn: '2A 急诊病区 / 03-04床' });
addNode('F2', 'F2-BED-2A3', 910, 540, 'bed', { ward: '2A', beds: ['2A-05', '2A-06'], label: 'Ward 2A / 2A-05..06', labelZhTw: '2A 急診病區 / 05-06床', labelZhCn: '2A 急诊病区 / 05-06床' });

addNode('F2', 'F2-CHG1', 195, 400, 'charge', { label: 'Charge Bay 2F' });
addNode('F2', 'F2-STBY1', 515, 400, 'standby', { label: 'Standby Bay 2F' });

// 2F Edges
addEdge('F2-J01', 'F2-J02', { cameraZone: 'F2-Z-NORTH' });
addEdge('F2-J02', 'F2-J03', { cameraZone: 'F2-Z-STREET' });
addEdge('F2-J03', 'F2-J04', { cameraZone: 'F2-Z-STREET' });
addEdge('F2-J04', 'F2-J05', { cameraZone: 'F2-Z-STREET' });
addEdge('F2-J02', 'F2-L1', { cameraZone: 'F2-Z-L1' });
addEdge('F2-J05', 'F2-L3', { cameraZone: 'F2-Z-L3' });
addEdge('F2-J13', 'F2-L2', { cameraZone: 'F2-Z-L2' });

addEdge('F2-J02', 'F2-J06', { cameraZone: 'F2-Z-WEST' });
addSingleLaneCorridor('F2', 'F2-J06', 'F2-J07', { cameraZone: 'F2-Z-WEST' });
addEdge('F2-J07', 'F2-J08', { cameraZone: 'F2-Z-WEST' });
addEdge('F2-J03', 'F2-J08', { cameraZone: 'F2-Z-WEST' });
addEdge('F2-J08', 'F2-J10', { cameraZone: 'F2-Z-WEST' });
addEdge('F2-J04', 'F2-J09', { cameraZone: 'F2-Z-WEST' });
addEdge('F2-J09', 'F2-J10', { cameraZone: 'F2-Z-WEST' });

addEdge('F2-J01', 'F2-J11', { cameraZone: 'F2-Z-NORTH' });
addEdge('F2-J11', 'F2-J12', { cameraZone: 'F2-Z-WARD2A' });
addEdge('F2-J12', 'F2-L1', { cameraZone: 'F2-Z-L1' });
addEdge('F2-J12', 'F2-J13', { cameraZone: 'F2-Z-WARD2A' });
addEdge('F2-J03', 'F2-J13', { cameraZone: 'F2-Z-STREET' });
addSingleLaneCorridor('F2', 'F2-J12', 'F2-J14', { cameraZone: 'F2-Z-WARD2A' });
addSingleLaneCorridor('F2', 'F2-J14', 'F2-J15', { cameraZone: 'F2-Z-WARD2A' });
addSingleLaneCorridor('F2', 'F2-J15', 'F2-J16', { cameraZone: 'F2-Z-WARD2A' });
addEdge('F2-J13', 'F2-J17', { cameraZone: 'F2-Z-WARD2A' });
addEdge('F2-J16', 'F2-J17', { cameraZone: 'F2-Z-WARD2A' });
addEdge('F2-J17', 'F2-L3', { cameraZone: 'F2-Z-L3' });

// 2F Spurs
addEdge('F2-J11', 'F2-DEPT-OR', { width: 2800 });
addEdge('F2-J09', 'F2-DEPT-DAYOR', { width: 2800 });
addEdge('F2-J06', 'F2-DEPT-LAB', { width: 2600 });
addEdge('F2-J01', 'F2-BED-2B1', { width: 2600 });
addEdge('F2-J11', 'F2-BED-2B2', { width: 2600 });
addEdge('F2-J14', 'F2-BED-2A1', { width: 2600 });
addEdge('F2-J15', 'F2-BED-2A2', { width: 2600 });
addEdge('F2-J16', 'F2-BED-2A3', { width: 2600 });
addEdge('F2-J08', 'F2-CHG1', { width: 2600 });
addEdge('F2-J03', 'F2-STBY1', { width: 2600 });

addZone('F2-Z-NORTH', 'F2', '2F ICU & OR North', [[530, 80], [800, 80], [800, 230], [530, 230]], 20);
addZone('F2-Z-STREET', 'F2', '2F Central Medical Street', [[530, 230], [640, 230], [640, 650], [530, 650]], 26);
addZone('F2-Z-WEST', 'F2', '2F Lab & Day Surgery Wing', [[200, 220], [510, 220], [510, 570], [200, 570]], 22);
addZone('F2-Z-WARD2A', 'F2', '2F Emergency Ward 2A', [[710, 230], [960, 230], [960, 680], [710, 680]], 28);
addZone('F2-Z-L1', 'F2', '2F Lift A Lobby', [[580, 235], [680, 235], [680, 305], [580, 305]], 18);
addZone('F2-Z-L2', 'F2', '2F Lift B Lobby', [[690, 345], [810, 345], [810, 405], [690, 405]], 18);
addZone('F2-Z-L3', 'F2', '2F Lift C Lobby', [[580, 645], [680, 645], [680, 715], [580, 715]], 16);

// ================= 3F (Ward 3A, Ward 3B, Ultrasound, Outpatient OR, Functional Exam) =================
addNodeWorld('F3', 'F3-L1', ELEV_A.x, ELEV_A.y, 'lift_lobby', { elevatorId: 'L1', spinOk: true, label: 'Lift A (3F)' });
addNodeWorld('F3', 'F3-L2', ELEV_B.x, ELEV_B.y, 'lift_lobby', { elevatorId: 'L2', spinOk: true, label: 'Lift B (3F)' });
addNodeWorld('F3', 'F3-L3', ELEV_C.x, ELEV_C.y, 'lift_lobby', { elevatorId: 'L3', spinOk: true, label: 'Lift C Iso (3F)' });

addNode('F3', 'F3-J01', 630, 110, 'junction', { spinOk: true }); // North hall
addNode('F3', 'F3-J02', 630, 200, 'junction', { spinOk: true }); // Lift A junction
addNode('F3', 'F3-J03', 630, 325, 'junction', { spinOk: true }); // Mid crossroad
addNode('F3', 'F3-J04', 630, 470, 'junction'); // Functional exam crossroad
addNode('F3', 'F3-J05', 630, 651, 'junction', { spinOk: true }); // Lift C junction

addNode('F3', 'F3-J06', 460, 200, 'junction'); // Ultrasound corridor
addNode('F3', 'F3-J07', 260, 200, 'junction'); // West-North
addNode('F3', 'F3-J08', 260, 330, 'junction'); // West OR
addNode('F3', 'F3-J09', 460, 470, 'junction'); // Functional exam
addNode('F3', 'F3-J10', 260, 470, 'junction'); // West-South
addNode('F3', 'F3-J11', 420, 651, 'junction'); // Ward 3A South

addNode('F3', 'F3-J12', 836, 200, 'junction'); // East-North corridor
addNode('F3', 'F3-J13', 836, 315, 'junction', { spinOk: true }); // Lift B junction
addNode('F3', 'F3-J14', 940, 355, 'bay', { spinOk: true }); // Ward 3B North bay
addNode('F3', 'F3-J15', 970, 465, 'bay', { spinOk: true }); // Ward 3B Mid bay
addNode('F3', 'F3-J16', 940, 575, 'bay', { spinOk: true }); // Ward 3B South bay
addNode('F3', 'F3-J17', 836, 651, 'junction'); // East-South junction

// 3F Spurs: Depts
addNode('F3', 'F3-DEPT-US', 460, 155, 'dept', { dept: 'US-3F', label: 'Ultrasound Center (3F)', labelZhTw: '3F 超聲科', labelZhCn: '3F 超声科' });
addNode('F3', 'F3-DEPT-OR', 220, 290, 'dept', { dept: 'OR-3F', label: 'Specialty OR (3F)', labelZhTw: '3F 專科手術室', labelZhCn: '3F 专科手术室' });
addNode('F3', 'F3-DEPT-FUNC', 410, 430, 'dept', { dept: 'FUNC-3F', label: 'Functional Exam (3F)', labelZhTw: '3F 功能檢查中心', labelZhCn: '3F 功能检查中心' });

// 3F Spurs: Ward 3A & Ward 3B
addNode('F3', 'F3-BED-3A1', 350, 685, 'bed', { ward: '3A', beds: ['3A-01', '3A-02'], label: 'Ward 3A / 3A-01..02', labelZhTw: '3A 內科病區 / 01-02床', labelZhCn: '3A 内科病区 / 01-02床' });
addNode('F3', 'F3-BED-3A2', 510, 685, 'bed', { ward: '3A', beds: ['3A-03', '3A-04'], label: 'Ward 3A / 3A-03..04', labelZhTw: '3A 內科病區 / 03-04床', labelZhCn: '3A 内科病区 / 03-04床' });

addNode('F3', 'F3-BED-3B1', 990, 310, 'bed', { ward: '3B', beds: ['3B-01', '3B-02'], label: 'Ward 3B / 3B-01..02', labelZhTw: '3B 外科留觀 / 01-02床', labelZhCn: '3B 外科留观 / 01-02床' });
addNode('F3', 'F3-BED-3B2', 1020, 490, 'bed', { ward: '3B', beds: ['3B-03', '3B-04'], label: 'Ward 3B / 3B-03..04', labelZhTw: '3B 外科留觀 / 03-04床', labelZhCn: '3B 外科留观 / 03-04床' });

addNode('F3', 'F3-CHG1', 215, 470, 'charge', { label: 'Charge Bay 3F' });
addNode('F3', 'F3-STBY1', 575, 325, 'standby', { label: 'Standby Bay 3F' });

// 3F Edges
addEdge('F3-J01', 'F3-J02', { cameraZone: 'F3-Z-STREET' });
addEdge('F3-J02', 'F3-J03', { cameraZone: 'F3-Z-STREET' });
addEdge('F3-J03', 'F3-J04', { cameraZone: 'F3-Z-STREET' });
addEdge('F3-J04', 'F3-J05', { cameraZone: 'F3-Z-STREET' });
addEdge('F3-J02', 'F3-L1', { cameraZone: 'F3-Z-L1' });
addEdge('F3-J05', 'F3-L3', { cameraZone: 'F3-Z-L3' });
addEdge('F3-J13', 'F3-L2', { cameraZone: 'F3-Z-L2' });

addEdge('F3-J02', 'F3-J06', { cameraZone: 'F3-Z-US' });
addSingleLaneCorridor('F3', 'F3-J06', 'F3-J07', { cameraZone: 'F3-Z-US' });
addEdge('F3-J07', 'F3-J08', { cameraZone: 'F3-Z-US' });
addEdge('F3-J08', 'F3-J10', { cameraZone: 'F3-Z-US' });
addEdge('F3-J04', 'F3-J09', { cameraZone: 'F3-Z-US' });
addEdge('F3-J09', 'F3-J10', { cameraZone: 'F3-Z-US' });
addSingleLaneCorridor('F3', 'F3-J11', 'F3-J05', { cameraZone: 'F3-Z-WARD3A' });
addEdge('F3-J10', 'F3-J11', { cameraZone: 'F3-Z-WARD3A' });

addEdge('F3-L1', 'F3-J12', { cameraZone: 'F3-Z-L1' });
addEdge('F3-J12', 'F3-J13', { cameraZone: 'F3-Z-WARD3B' });
addEdge('F3-J03', 'F3-J13', { cameraZone: 'F3-Z-STREET' });
addSingleLaneCorridor('F3', 'F3-J12', 'F3-J14', { cameraZone: 'F3-Z-WARD3B' });
addSingleLaneCorridor('F3', 'F3-J14', 'F3-J15', { cameraZone: 'F3-Z-WARD3B' });
addSingleLaneCorridor('F3', 'F3-J15', 'F3-J16', { cameraZone: 'F3-Z-WARD3B' });
addEdge('F3-J13', 'F3-J17', { cameraZone: 'F3-Z-WARD3B' });
addEdge('F3-J16', 'F3-J17', { cameraZone: 'F3-Z-WARD3B' });
addEdge('F3-J17', 'F3-L3', { cameraZone: 'F3-Z-L3' });

// 3F Spurs
addEdge('F3-J06', 'F3-DEPT-US', { width: 2800 });
addEdge('F3-J08', 'F3-DEPT-OR', { width: 2800 });
addEdge('F3-J09', 'F3-DEPT-FUNC', { width: 2800 });
addEdge('F3-J11', 'F3-BED-3A1', { width: 2600 });
addEdge('F3-J11', 'F3-BED-3A2', { width: 2600 });
addEdge('F3-J14', 'F3-BED-3B1', { width: 2600 });
addEdge('F3-J15', 'F3-BED-3B2', { width: 2600 });
addEdge('F3-J10', 'F3-CHG1', { width: 2600 });
addEdge('F3-J03', 'F3-STBY1', { width: 2600 });

addZone('F3-Z-STREET', 'F3', '3F Central Corridor', [[590, 100], [700, 100], [700, 640], [590, 640]], 26);
addZone('F3-Z-US', 'F3', '3F Ultrasound & Func Wing', [[210, 140], [530, 140], [530, 500], [210, 500]], 22);
addZone('F3-Z-WARD3A', 'F3', '3F Ward 3A Corridor', [[250, 590], [600, 590], [600, 710], [250, 710]], 20);
addZone('F3-Z-WARD3B', 'F3', '3F Ward 3B Wing', [[800, 180], [1050, 180], [1050, 660], [800, 660]], 24);
addZone('F3-Z-L1', 'F3', '3F Lift A Lobby', [[650, 175], [750, 175], [750, 235], [650, 235]], 18);
addZone('F3-Z-L2', 'F3', '3F Lift B Lobby', [[770, 290], [900, 290], [900, 345], [770, 345]], 18);
addZone('F3-Z-L3', 'F3', '3F Lift C Lobby', [[650, 615], [750, 615], [750, 680], [650, 680]], 16);

// ================= 4F (Ward 4A, Ward 4B, Endoscopy, Rehab) =================
addNodeWorld('F4', 'F4-L1', ELEV_A.x, ELEV_A.y, 'lift_lobby', { elevatorId: 'L1', spinOk: true, label: 'Lift A (4F)' });
addNodeWorld('F4', 'F4-L2', ELEV_B.x, ELEV_B.y, 'lift_lobby', { elevatorId: 'L2', spinOk: true, label: 'Lift B (4F)' });
addNodeWorld('F4', 'F4-L3', ELEV_C.x, ELEV_C.y, 'lift_lobby', { elevatorId: 'L3', spinOk: true, label: 'Lift C Iso (4F)' });

addNode('F4', 'F4-J01', 645, 115, 'junction', { spinOk: true }); // North station
addNode('F4', 'F4-J02', 645, 216, 'junction', { spinOk: true }); // Lift A junction
addNode('F4', 'F4-J03', 645, 340, 'junction', { spinOk: true }); // Mid crossroad
addNode('F4', 'F4-J04', 645, 480, 'junction'); // Ward 4A crossroad
addNode('F4', 'F4-J05', 645, 642, 'junction', { spinOk: true }); // Lift C junction

addNode('F4', 'F4-J06', 470, 216, 'junction'); // Endoscopy corridor
addNode('F4', 'F4-J07', 310, 216, 'junction'); // West-North
addNode('F4', 'F4-J08', 310, 355, 'junction'); // West-Mid
addNode('F4', 'F4-J09', 470, 480, 'junction'); // Ward 4A central
addNode('F4', 'F4-J10', 310, 480, 'junction'); // West-South
addNode('F4', 'F4-J11', 450, 642, 'junction'); // Ward 4B South

addNode('F4', 'F4-J12', 839, 216, 'junction'); // East-North
addNode('F4', 'F4-J13', 839, 322, 'junction', { spinOk: true }); // Lift B junction
addNode('F4', 'F4-J14', 945, 365, 'bay', { spinOk: true }); // East Oncology/Ward arc bay
addNode('F4', 'F4-J15', 970, 470, 'bay', { spinOk: true }); // East Mid bay
addNode('F4', 'F4-J16', 925, 575, 'junction'); // Rehab corridor
addNode('F4', 'F4-J17', 839, 642, 'junction'); // East-South

// 4F Spurs: Depts
addNode('F4', 'F4-DEPT-ENDO', 470, 175, 'dept', { dept: 'ENDO-4F', label: 'GI Endoscopy (4F)', labelZhTw: '4F 消化內鏡中心', labelZhCn: '4F 消化内镜中心' });
addNode('F4', 'F4-DEPT-REHAB', 880, 535, 'dept', { dept: 'REHAB-4F', label: 'Rehab Center (4F)', labelZhTw: '4F 康復疼痛中心', labelZhCn: '4F 康复疼痛中心' });

// 4F Spurs: Ward 4A & Ward 4B
addNode('F4', 'F4-BED-4A1', 395, 445, 'bed', { ward: '4A', beds: ['4A-01', '4A-02'], label: 'Ward 4A / 4A-01..02', labelZhTw: '4A 綜合病區 / 01-02床', labelZhCn: '4A 综合病区 / 01-02床' });
addNode('F4', 'F4-BED-4A2', 520, 445, 'bed', { ward: '4A', beds: ['4A-03', '4A-04'], label: 'Ward 4A / 4A-03..04', labelZhTw: '4A 綜合病區 / 03-04床', labelZhCn: '4A 综合病区 / 03-04床' });

addNode('F4', 'F4-BED-4B1', 380, 675, 'bed', { ward: '4B', beds: ['4B-01', '4B-02'], label: 'Ward 4B / 4B-01..02', labelZhTw: '4B 特需病區 / 01-02床', labelZhCn: '4B 特需病区 / 01-02床' });
addNode('F4', 'F4-BED-4B2', 525, 675, 'bed', { ward: '4B', beds: ['4B-03', '4B-04'], label: 'Ward 4B / 4B-03..04', labelZhTw: '4B 特需病區 / 03-04床', labelZhCn: '4B 特需病区 / 03-04床' });

addNode('F4', 'F4-CHG1', 265, 480, 'charge', { label: 'Charge Bay 4F' });
addNode('F4', 'F4-STBY1', 595, 340, 'standby', { label: 'Standby Bay 4F' });

// 4F Edges
addEdge('F4-J01', 'F4-J02', { cameraZone: 'F4-Z-STREET' });
addEdge('F4-J02', 'F4-J03', { cameraZone: 'F4-Z-STREET' });
addEdge('F4-J03', 'F4-J04', { cameraZone: 'F4-Z-STREET' });
addEdge('F4-J04', 'F4-J05', { cameraZone: 'F4-Z-STREET' });
addEdge('F4-J02', 'F4-L1', { cameraZone: 'F4-Z-L1' });
addEdge('F4-J05', 'F4-L3', { cameraZone: 'F4-Z-L3' });
addEdge('F4-J13', 'F4-L2', { cameraZone: 'F4-Z-L2' });

addEdge('F4-J02', 'F4-J06', { cameraZone: 'F4-Z-ENDO' });
addSingleLaneCorridor('F4', 'F4-J06', 'F4-J07', { cameraZone: 'F4-Z-ENDO' });
addEdge('F4-J07', 'F4-J08', { cameraZone: 'F4-Z-ENDO' });
addEdge('F4-J08', 'F4-J10', { cameraZone: 'F4-Z-ENDO' });
addEdge('F4-J04', 'F4-J09', { cameraZone: 'F4-Z-WARD4A' });
addEdge('F4-J09', 'F4-J10', { cameraZone: 'F4-Z-WARD4A' });
addEdge('F4-J10', 'F4-J11', { cameraZone: 'F4-Z-WARD4B' });
addSingleLaneCorridor('F4', 'F4-J11', 'F4-J05', { cameraZone: 'F4-Z-WARD4B' });

addEdge('F4-L1', 'F4-J12', { cameraZone: 'F4-Z-L1' });
addEdge('F4-J12', 'F4-J13', { cameraZone: 'F4-Z-EAST' });
addEdge('F4-J03', 'F4-J13', { cameraZone: 'F4-Z-STREET' });
addSingleLaneCorridor('F4', 'F4-J12', 'F4-J14', { cameraZone: 'F4-Z-EAST' });
addSingleLaneCorridor('F4', 'F4-J14', 'F4-J15', { cameraZone: 'F4-Z-EAST' });
addSingleLaneCorridor('F4', 'F4-J15', 'F4-J16', { cameraZone: 'F4-Z-EAST' });
addEdge('F4-J13', 'F4-J17', { cameraZone: 'F4-Z-EAST' });
addEdge('F4-J16', 'F4-J17', { cameraZone: 'F4-Z-EAST' });
addEdge('F4-J17', 'F4-L3', { cameraZone: 'F4-Z-L3' });

// 4F Spurs
addEdge('F4-J06', 'F4-DEPT-ENDO', { width: 2800 });
addEdge('F4-J16', 'F4-DEPT-REHAB', { width: 2800 });
addEdge('F4-J09', 'F4-BED-4A1', { width: 2600 });
addEdge('F4-J09', 'F4-BED-4A2', { width: 2600 });
addEdge('F4-J11', 'F4-BED-4B1', { width: 2600 });
addEdge('F4-J11', 'F4-BED-4B2', { width: 2600 });
addEdge('F4-J10', 'F4-CHG1', { width: 2600 });
addEdge('F4-J03', 'F4-STBY1', { width: 2600 });

addZone('F4-Z-STREET', 'F4', '4F Central Corridor', [[600, 100], [705, 100], [705, 640], [600, 640]], 22);
addZone('F4-Z-ENDO', 'F4', '4F Endoscopy Wing', [[280, 160], [560, 160], [560, 380], [280, 380]], 20);
addZone('F4-Z-WARD4A', 'F4', '4F Ward 4A Corridor', [[280, 420], [600, 420], [600, 520], [280, 520]], 20);
addZone('F4-Z-WARD4B', 'F4', '4F Ward 4B Corridor', [[280, 590], [600, 590], [600, 700], [280, 700]], 18);
addZone('F4-Z-EAST', 'F4', '4F East Rehab & Oncology Wing', [[800, 200], [1030, 200], [1030, 650], [800, 650]], 22);
addZone('F4-Z-L1', 'F4', '4F Lift A Lobby', [[665, 190], [760, 190], [760, 250], [665, 250]], 16);
addZone('F4-Z-L2', 'F4', '4F Lift B Lobby', [[775, 295], [900, 295], [900, 355], [775, 355]], 16);
addZone('F4-Z-L3', 'F4', '4F Lift C Lobby', [[665, 610], [760, 610], [760, 675], [665, 675]], 16);

const elevators = [
  {
    id: 'L1',
    name: 'Elevator A (Central-North)',
    group: 'G-A',
    floors: ['F1', 'F2', 'F3', 'F4'],
    lobbies: { F1: 'F1-L1', F2: 'F2-L1', F3: 'F3-L1', F4: 'F4-L1' },
    rideTimePerFloor: 6,
    doorTime: 8,
    capacityBeds: 1,
    isolationCapable: false,
  },
  {
    id: 'L2',
    name: 'Elevator B (East Wing)',
    group: 'G-B',
    floors: ['F1', 'F2', 'F3', 'F4'],
    lobbies: { F1: 'F1-L2', F2: 'F2-L2', F3: 'F3-L2', F4: 'F4-L2' },
    rideTimePerFloor: 6,
    doorTime: 8,
    capacityBeds: 1,
    isolationCapable: false,
  },
  {
    id: 'L3',
    name: 'Elevator C (Isolation / South)',
    group: 'G-C',
    floors: ['F1', 'F2', 'F3', 'F4'],
    lobbies: { F1: 'F1-L3', F2: 'F2-L3', F3: 'F3-L3', F4: 'F4-L3' },
    rideTimePerFloor: 10,
    doorTime: 10,
    capacityBeds: 1,
    isolationCapable: true,
  },
];

const graph = {
  version: '2026-12-16-1',
  floors,
  nodes,
  edges,
  elevators,
  cameraZones,
};

const outPath = path.resolve('/Volumes/OfficeMacEHD/Dev/Project/JindoMed/src/data/hospital/graph.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(graph, null, 2));
console.log(`Generated ${outPath}: ${nodes.length} nodes, ${edges.length} edges, ${elevators.length} elevators, ${cameraZones.length} cameraZones`);
