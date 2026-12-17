import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Move,
  Plus,
  Ruler,
  Share2,
  Trash2,
  Undo2,
  XCircle,
  Play,
} from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t, tNodeType } from '../../i18n';
import { validateMap } from '../../engine/graph/validator';
import type { MapData, MapNode, NodeType } from '../../engine/types';

type ToolMode = 'select' | 'add_node' | 'connect' | 'delete' | 'calibrate';

export const MapEditor: React.FC = () => {
  const { snapshot, lang, applyCustomMap, setActiveMainView } = useSimStore();
  const [draft, setDraft] = useState<MapData>(() => structuredClone(snapshot.map));
  const [history, setHistory] = useState<MapData[]>([]);
  const [floorId, setFloorId] = useState<string>(draft.floors[0]?.id ?? 'F1');
  const [tool, setTool] = useState<ToolMode>('select');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [calibPts, setCalibPts] = useState<{ px: number; py: number }[]>([]);
  const [calibMmInput, setCalibMmInput] = useState('10000');

  const floor = draft.floors.find((f) => f.id === floorId) ?? draft.floors[0];
  const wPx = floor.imageWidthPx ?? 1200;
  const hPx = floor.imageHeightPx ?? 800;

  const issues = useMemo(() => validateMap(draft), [draft]);
  const badNodeIds = useMemo(() => new Set(issues.flatMap((i) => i.nodeIds)), [issues]);
  const badEdgeIds = useMemo(() => new Set(issues.flatMap((i) => i.edgeIds)), [issues]);

  const pushHistory = (next: MapData) => {
    setHistory((h) => [...h.slice(-20), draft]);
    setDraft(next);
  };

  const undo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setDraft(prev);
  };

  const pxToWorld = (px: number, py: number): [number, number] => [
    Math.round(floor.offset[0] + px * floor.mmPerPx),
    Math.round(floor.offset[1] + py * floor.mmPerPx),
  ];

  const worldToPx = (x: number, y: number): [number, number] => [
    (x - floor.offset[0]) / floor.mmPerPx,
    (y - floor.offset[1]) / floor.mmPerPx,
  ];

  const getSvgCoords = (e: React.MouseEvent<SVGSVGElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * wPx;
    const py = ((e.clientY - rect.top) / rect.height) * hPx;
    return [px, py];
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const [px, py] = getSvgCoords(e);
    const [wx, wy] = pxToWorld(px, py);

    if (tool === 'calibrate') {
      const nextPts = [...calibPts, { px, py }];
      if (nextPts.length === 2) {
        const distPx = Math.hypot(nextPts[1].px - nextPts[0].px, nextPts[1].py - nextPts[0].py);
        const actualMm = parseFloat(calibMmInput) || 10000;
        if (distPx > 5) {
          const newScale = Math.round((actualMm / distPx) * 100) / 100;
          const next = structuredClone(draft);
          const fl = next.floors.find((f) => f.id === floorId);
          if (fl) fl.mmPerPx = newScale;
          pushHistory(next);
        }
        setCalibPts([]);
        setTool('select');
      } else {
        setCalibPts(nextPts);
      }
      return;
    }

    if (tool === 'add_node') {
      // Snap to nearest node within 300mm if any, else create
      const snap = draft.nodes.find((n) => n.floor === floorId && Math.hypot(n.x - wx, n.y - wy) < 300);
      if (snap) {
        setSelectedNodeId(snap.id);
        return;
      }
      const newId = `${floorId}-N${String(draft.nodes.length + 1).padStart(3, '0')}`;
      const next = structuredClone(draft);
      next.nodes.push({ id: newId, floor: floorId, x: wx, y: wy, type: 'junction' });
      pushHistory(next);
      setSelectedNodeId(newId);
      setSelectedEdgeId(null);
    }
  };

  const handleNodeClick = (e: React.MouseEvent, node: MapNode) => {
    e.stopPropagation();
    if (tool === 'delete') {
      const next = structuredClone(draft);
      next.nodes = next.nodes.filter((n) => n.id !== node.id);
      next.edges = next.edges.filter((ed) => ed.a !== node.id && ed.b !== node.id);
      pushHistory(next);
      if (selectedNodeId === node.id) setSelectedNodeId(null);
      return;
    }
    if (tool === 'connect') {
      if (!connectFrom) {
        setConnectFrom(node.id);
      } else if (connectFrom !== node.id) {
        const exists = draft.edges.some(
          (ed) => (ed.a === connectFrom && ed.b === node.id) || (ed.a === node.id && ed.b === connectFrom)
        );
        if (!exists) {
          const next = structuredClone(draft);
          const newEid = `${floorId}-E${String(next.edges.length + 1).padStart(3, '0')}`;
          next.edges.push({
            id: newEid,
            a: connectFrom,
            b: node.id,
            width: 2800,
            oneWay: false,
            singleLane: false,
            speedLimit: 1.0,
            slopeDeg: 0,
            threshold: 0,
            comfort: 0,
          });
          pushHistory(next);
          setSelectedEdgeId(newEid);
        }
        setConnectFrom(null);
      }
      return;
    }
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!draggingNodeId || tool !== 'select') return;
    const [px, py] = getSvgCoords(e);
    const [wx, wy] = pxToWorld(px, py);
    setDraft((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === draggingNodeId ? { ...n, x: wx, y: wy } : n)),
    }));
  };

  const selectedNode = draft.nodes.find((n) => n.id === selectedNodeId);
  const selectedEdge = draft.edges.find((ed) => ed.id === selectedEdgeId);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'graph.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex bg-jm-bg text-xs overflow-hidden">
      {/* Left Toolbar & Validation */}
      <div className="w-64 shrink-0 bg-jm-card border-r border-jm-border p-3 flex flex-col gap-3 overflow-y-auto">
        <div className="font-extrabold text-sm text-jm-text">{t(lang, 'editor.title')}</div>

        {/* Floor Tabs */}
        <div className="grid grid-cols-4 gap-1">
          {draft.floors.map((f) => (
            <button
              key={f.id}
              onClick={() => {
                setFloorId(f.id);
                setConnectFrom(null);
              }}
              className={`py-1.5 rounded-lg font-bold ${
                floorId === f.id ? 'bg-jindo-navy text-white' : 'bg-jm-pill text-jm-text'
              }`}
            >
              {f.id}
            </button>
          ))}
        </div>

        {/* Tools */}
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'select', icon: Move, key: 'editor.selectMove' },
              { id: 'add_node', icon: Plus, key: 'editor.addNode' },
              { id: 'connect', icon: Share2, key: 'editor.connectEdge' },
              { id: 'delete', icon: Trash2, key: 'editor.delete' },
              { id: 'calibrate', icon: Ruler, key: 'editor.calibrate' },
            ] as { id: ToolMode; icon: React.ElementType; key: string }[]
          ).map(({ id, icon: Icon, key }) => (
            <button
              key={id}
              onClick={() => {
                setTool(id);
                setConnectFrom(null);
                setCalibPts([]);
              }}
              className={`px-2 py-1.5 rounded flex items-center gap-1.5 font-semibold border ${
                tool === id ? 'bg-sky-600 border-sky-400 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate">{t(lang, key)}</span>
            </button>
          ))}
          <button
            onClick={undo}
            disabled={history.length === 0}
            className="px-2 py-1.5 rounded flex items-center gap-1.5 bg-slate-800 text-slate-300 disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" /> {t(lang, 'editor.undo')}
          </button>
        </div>

        {tool === 'calibrate' && (
          <div className="p-2 rounded bg-amber-950/60 border border-amber-500/50 space-y-1">
            <div className="text-[11px] text-amber-200">{t(lang, 'editor.calibPrompt', { count: calibPts.length })}</div>
            <input
              value={calibMmInput}
              onChange={(e) => setCalibMmInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
              placeholder={t(lang, 'editor.calibPlaceholder')}
            />
          </div>
        )}

        {/* Floor Alignment Controls */}
        <div className="p-2 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400">{t(lang, 'editor.scaleAlign', { floor: floorId })}</div>
          <div className="grid grid-cols-3 gap-1 font-mono text-[10px]">
            <label>
              <span className="text-slate-500">mm/px</span>
              <input
                type="number"
                step="0.5"
                value={floor.mmPerPx}
                onChange={(e) => {
                  const v = parseFloat(e.target.value) || 100;
                  setDraft((d) => ({
                    ...d,
                    floors: d.floors.map((fl) => (fl.id === floorId ? { ...fl, mmPerPx: v } : fl)),
                  }));
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-white"
              />
            </label>
            <label>
              <span className="text-slate-500">offX</span>
              <input
                type="number"
                step="500"
                value={floor.offset[0]}
                onChange={(e) => {
                  const v = parseFloat(e.target.value) || 0;
                  setDraft((d) => ({
                    ...d,
                    floors: d.floors.map((fl) => (fl.id === floorId ? { ...fl, offset: [v, fl.offset[1]] } : fl)),
                  }));
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-white"
              />
            </label>
            <label>
              <span className="text-slate-500">offY</span>
              <input
                type="number"
                step="500"
                value={floor.offset[1]}
                onChange={(e) => {
                  const v = parseFloat(e.target.value) || 0;
                  setDraft((d) => ({
                    ...d,
                    floors: d.floors.map((fl) => (fl.id === floorId ? { ...fl, offset: [fl.offset[0], v] } : fl)),
                  }));
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-white"
              />
            </label>
          </div>
        </div>

        {/* 6-Rule Pre-Publish Validation */}
        <div className="space-y-1.5 flex-1">
          <div className="text-[11px] font-bold text-slate-300 flex items-center justify-between">
            <span>{t(lang, 'editor.validation')}</span>
            {issues.length === 0 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <XCircle className="w-4 h-4 text-red-400" />
            )}
          </div>
          {issues.length === 0 ? (
            <div className="p-2 rounded bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-[11px]">
              {t(lang, 'editor.allPass')}
            </div>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {issues.map((iss, idx) => (
                <div key={idx} className="p-1.5 rounded bg-red-950/70 border border-red-500/50 text-red-200 text-[10px]">
                  <b>{iss.rule}:</b> {iss.message}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <button onClick={exportJson} className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center justify-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> {t(lang, 'editor.export')}
          </button>
          <button
            disabled={issues.length > 0}
            onClick={() => {
              applyCustomMap(draft);
              setActiveMainView('live');
            }}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> {t(lang, 'editor.apply')}
          </button>
        </div>
      </div>

      {/* Center Canvas */}
      <div className="flex-1 bg-jm-bg flex items-center justify-center p-3 overflow-hidden relative">
        <svg
          viewBox={`0 0 ${wPx} ${hPx}`}
          onClick={handleSvgClick}
          onMouseMove={handleSvgMouseMove}
          onMouseUp={() => setDraggingNodeId(null)}
          className="w-full h-full max-h-full border border-jm-border rounded-2xl bg-jm-card cursor-crosshair shadow"
        >
          <image href={`./${floor.image}`} x={0} y={0} width={wPx} height={hPx} opacity={0.85} />
          {draft.edges.map((ed) => {
            const na = draft.nodes.find((n) => n.id === ed.a);
            const nb = draft.nodes.find((n) => n.id === ed.b);
            if (!na || !nb || na.floor !== floorId || nb.floor !== floorId) return null;
            const [x1, y1] = worldToPx(na.x, na.y);
            const [x2, y2] = worldToPx(nb.x, nb.y);
            const isBad = badEdgeIds.has(ed.id);
            const isSel = selectedEdgeId === ed.id;
            return (
              <line
                key={ed.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isBad ? '#ef4444' : isSel ? '#38bdf8' : ed.singleLane ? '#f59e0b' : '#10b981'}
                strokeWidth={isSel ? 8 : 5}
                strokeOpacity={0.85}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (tool === 'delete') {
                    const next = structuredClone(draft);
                    next.edges = next.edges.filter((x) => x.id !== ed.id);
                    pushHistory(next);
                  } else {
                    setSelectedEdgeId(ed.id);
                    setSelectedNodeId(null);
                  }
                }}
              />
            );
          })}
          {draft.nodes
            .filter((n) => n.floor === floorId)
            .map((n) => {
              const [cx, cy] = worldToPx(n.x, n.y);
              const isBad = badNodeIds.has(n.id);
              const isSel = selectedNodeId === n.id || connectFrom === n.id;
              return (
                <g
                  key={n.id}
                  onMouseDown={(ev) => {
                    if (tool === 'select') {
                      ev.stopPropagation();
                      setDraggingNodeId(n.id);
                    }
                  }}
                  onClick={(ev) => handleNodeClick(ev, n)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSel ? 12 : 9}
                    fill={isBad ? '#ef4444' : n.type === 'bed' ? '#10b981' : n.type === 'dept' ? '#a855f7' : n.type === 'lift_lobby' ? '#0ea5e9' : '#e2e8f0'}
                    stroke="#0f172a"
                    strokeWidth={3}
                  />
                </g>
              );
            })}
        </svg>
      </div>

      {/* Right Property Inspector */}
      <div className="w-64 shrink-0 bg-jm-card border-l border-jm-border p-3 space-y-3 overflow-y-auto">
        <div className="font-bold text-jm-text border-b border-jm-border pb-1.5">{t(lang, 'editor.properties')}</div>
        {selectedNode ? (
          <div className="space-y-2">
            <div className="font-mono text-sky-300 font-bold">{selectedNode.id}</div>
            <label className="block space-y-1">
              <span className="text-slate-400">{t(lang, 'editor.prop.type')}</span>
              <select
                value={selectedNode.type}
                onChange={(e) => {
                  const tVal = e.target.value as NodeType;
                  setDraft((d) => ({
                    ...d,
                    nodes: d.nodes.map((n) => (n.id === selectedNode.id ? { ...n, type: tVal } : n)),
                  }));
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white"
              >
                {(['junction', 'bed', 'dept', 'lift_lobby', 'bay', 'charge', 'standby'] as NodeType[]).map((nt) => (
                  <option key={nt} value={nt}>{tNodeType(lang, nt)}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400">{t(lang, 'editor.prop.label')}</span>
              <input
                value={selectedNode.label ?? ''}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    nodes: d.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label: e.target.value } : n)),
                  }))
                }
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white"
              />
            </label>
            {selectedNode.type === 'bed' && (
              <>
                <label className="block space-y-1">
                  <span className="text-slate-400">{t(lang, 'editor.prop.ward')}</span>
                  <input
                    value={selectedNode.ward ?? ''}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        nodes: d.nodes.map((n) => (n.id === selectedNode.id ? { ...n, ward: e.target.value } : n)),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-400">{t(lang, 'editor.prop.beds')}</span>
                  <input
                    value={(selectedNode.beds ?? []).join(', ')}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        nodes: d.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, beds: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }
                            : n
                        ),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white"
                  />
                </label>
              </>
            )}
          </div>
        ) : selectedEdge ? (
          <div className="space-y-2">
            <div className="font-mono text-sky-300 font-bold">{selectedEdge.id}</div>
            <div className="text-slate-400">{selectedEdge.a} ↔ {selectedEdge.b}</div>
            {(
              [
                { key: 'singleLane', label: t(lang, 'editor.prop.singleLane') },
                { key: 'oneWay', label: t(lang, 'editor.prop.oneWay') },
                { key: 'emptyOnly', label: t(lang, 'editor.prop.emptyOnly') },
              ] as const
            ).map((f) => (
              <label key={f.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(selectedEdge[f.key])}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      edges: d.edges.map((ed) => (ed.id === selectedEdge.id ? { ...ed, [f.key]: e.target.checked } : ed)),
                    }))
                  }
                />
                <span>{f.label}</span>
              </label>
            ))}
            <label className="block space-y-1">
              <span className="text-slate-400">{t(lang, 'editor.prop.width')}</span>
              <input
                type="number"
                value={selectedEdge.width}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    edges: d.edges.map((ed) => (ed.id === selectedEdge.id ? { ...ed, width: Number(e.target.value) } : ed)),
                  }))
                }
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
              />
            </label>
          </div>
        ) : (
          <div className="text-slate-500">{t(lang, 'editor.prop.empty')}</div>
        )}
      </div>
    </div>
  );
};
