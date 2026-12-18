import { ASSETS, assetCategory, NPC_CHARACTERS, NPC_LOOKS, findFreeSpot, scatterSpots, uniqueId, type AssetId, type AssetInfo, type BuildingObject, type MapObject, type NpcCharacter } from "@ves/shared";
import { useEffect, useState } from "react";
import {
  addObjects,
  clearPreview,
  createObject,
  deleteSelection,
  duplicateSelection,
  previewExtra,
  redo,
  rotateSelection,
  snapValue,
  undo,
  updateObjects,
  useAdminStore,
  type NewKind,
} from "./adminStore";
import { EditorCanvas, focusView, getViewCenter } from "./EditorCanvas";
import { Dropdown } from "./Dropdown";
import { AssetSelect, PropertiesPanel } from "./PropertiesPanel";
import { SeatGenerator } from "./SeatGenerator";

const ADD: { kind: NewKind; label: string; where: "outdoor" | "indoor" | "any" }[] = [
  { kind: "model", label: "🎄 Decoration", where: "any" },
  { kind: "building", label: "🏠 Building", where: "outdoor" },
  { kind: "bulletin", label: "📋 Board", where: "any" },
  { kind: "podium", label: "🎤 Podium", where: "indoor" },
  { kind: "seat", label: "💺 Seat", where: "any" },
  { kind: "screen", label: "🖥️ Screen", where: "indoor" },
  { kind: "stage", label: "🎭 Stage", where: "any" },
  { kind: "spawn", label: "🟢 Spawn", where: "outdoor" },
];

/** Every NPC look, grouped by character, for the NPC picker ("<character>|<look asset>"). */
const NPC_OPTIONS = NPC_CHARACTERS.flatMap((c) =>
  NPC_LOOKS[c].variants.map((v) => ({ value: `${c}|${v.asset}`, label: `${NPC_LOOKS[c].icon} ${v.label}`, group: NPC_LOOKS[c].label })),
);
const parseNpcPick = (v: string) => {
  const [character, look] = v.split("|") as [NpcCharacter, string];
  return { character, look };
};
/** Decorations exclude the NPC figures: those are added from the NPC group so they can talk. */
const DECOR_ASSETS = (Object.keys(ASSETS) as AssetId[]).filter((a) => assetCategory(a) !== "characters");

/** "Scatter" presets: a mix of models sprinkled around the view centre. */
const SCATTER: { id: string; label: string; assets: AssetId[]; count: number; radius: number; gap: number }[] = [
  { id: "grass", label: "🌿 Grass & bushes", assets: ["grass-tuft", "grass-snowy", "grass-patch", "grass-tuft", "grass-tall", "bush-snowy", "bush-berries", "grass-snowy"], count: 16, radius: 12, gap: 1.6 },
  { id: "snow", label: "❄️ Snow patches", assets: ["snow-flat", "snow-flat-large", "snow-pile", "snow-flat"], count: 12, radius: 14, gap: 3.5 },
  { id: "trees", label: "🌲 Snowy trees", assets: ["tree-snow-a", "tree-snow-b", "tree-snow-c", "tree", "snow-pile"], count: 10, radius: 14, gap: 3 },
  { id: "rocks", label: "🪨 Rocks & snow", assets: ["rocks-small", "rocks-medium", "snow-pile", "snow-flat"], count: 10, radius: 14, gap: 3 },
  { id: "xmas", label: "🎁 Christmas bits", assets: ["present-a-cube", "present-a-round", "present-b-cube", "present-b-round", "present-a-rectangle", "candy-cane-red", "candy-cane-green", "gingerbread-man", "gingerbread-woman", "snowman", "lantern"], count: 12, radius: 10, gap: 2 },
  { id: "snowflakes", label: "✨ Snowflakes", assets: ["snowflake-a", "snowflake-b", "snowflake-c"], count: 8, radius: 10, gap: 2.5 },
];

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/**
 * What a Scatter preset would place around the view centre (clear of existing objects).
 * Seeded, so the hover preview shows exactly what the button then adds.
 */
function buildScatter(presetId: string, seed: number): MapObject[] {
  const preset = SCATTER.find((p) => p.id === presetId)!;
  const st = useAdminStore.getState();
  if (!st.draft || st.space) return [];
  const rand = seeded(seed);
  const spots = scatterSpots(st.draft, getViewCenter(), { count: preset.count, radius: preset.radius, gap: preset.gap, rand });
  const taken = new Set(st.draft.objects.map((o) => o.id));
  return spots.map((p) => {
    const asset = preset.assets[Math.floor(rand() * preset.assets.length)]!;
    const o = createObject("model", p, asset);
    const id = uniqueId(asset, taken);
    taken.add(id);
    const k = 0.85 + rand() * 0.3;
    return {
      ...o,
      id,
      position: { ...o.position, x: p.x, z: p.z },
      rotation: { x: 0, y: Math.round(rand() * Math.PI * 2 * 1000) / 1000, z: 0 },
      scale: { x: o.scale.x * k, y: o.scale.y * k, z: o.scale.z * k },
    };
  });
}

const newSeed = () => 1 + Math.floor(Math.random() * 2147483000);

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};

/** Keyboard shortcuts of the editor (ignored while typing in a field). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) return e.preventDefault(), undo();
      if (mod && (k === "y" || (k === "z" && e.shiftKey))) return e.preventDefault(), redo();
      if (mod && k === "d") return e.preventDefault(), duplicateSelection();
      if (mod) return;
      if (k === "delete" || k === "backspace") return e.preventDefault(), deleteSelection();
      if (k === "q") return rotateSelection(e.shiftKey ? -90 : -15);
      if (k === "e") return rotateSelection(e.shiftKey ? 90 : 15);
      if (k === "escape") return useAdminStore.setState({ selection: [] });
      const arrows: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
      const a = arrows[k];
      if (a) {
        e.preventDefault();
        const st = useAdminStore.getState();
        if (!st.selection.length) return;
        const step = (st.snapOn ? st.grid : 0.1) * (e.shiftKey ? 5 : 1);
        updateObjects(new Set(st.selection), (o) => ({
          ...o,
          position: { ...o.position, x: snapValue(o.position.x + a[0] * step), z: snapValue(o.position.z + a[1] * step) },
        }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function Toolbar({ onSeats }: { onSeats: () => void }) {
  const draft = useAdminStore((s) => s.draft)!;
  const space = useAdminStore((s) => s.space);
  const snapOn = useAdminStore((s) => s.snapOn);
  const grid = useAdminStore((s) => s.grid);
  const lockGround = useAdminStore((s) => s.lockGround);
  const view = useAdminStore((s) => s.view);
  const canUndo = useAdminStore((s) => s.canUndo);
  const canRedo = useAdminStore((s) => s.canRedo);
  const [asset, setAsset] = useState<AssetId>("tree-snow-a");
  const [npcPick, setNpcPick] = useState(NPC_OPTIONS[0]!.value);
  const previewNpc = (v: string | null) =>
    v ? previewExtra([{ ...createObject("npc", getViewCenter(), undefined, parseNpcPick(v)), id: "__preview-add" }]) : clearPreview();
  const [preset, setPreset] = useState(SCATTER[0]!.id);
  const [seed, setSeed] = useState(newSeed);
  const previewScatter = (id: string | null) => (id ? previewExtra(buildScatter(id, seed)) : clearPreview());
  /** Ghost of the model "Decoration" would add, at the centre of the view. */
  const previewAdd = (a: AssetId | null) =>
    a ? previewExtra([{ ...createObject("model", getViewCenter(), a), id: "__preview-add" }]) : clearPreview();
  const buildings = draft.objects.filter((o): o is BuildingObject => o.type === "building" && !!o.props.interior);

  const add = (kind: NewKind) => {
    if (kind !== "building") return addObjects([createObject(kind, getViewCenter(), kind === "model" ? asset : undefined)]);
    // Buildings always go outdoors, on the nearest free spot (not inside the plaza tree or another building).
    const st = useAdminStore.getState();
    let center = getViewCenter();
    if (st.space) {
      const b = draft.objects.find((o) => o.id === st.space);
      if (b) center = { x: b.position.x, z: b.position.z };
      useAdminStore.setState({ space: "", selection: [] });
    }
    const pos = findFreeSpot(draft, center, 0.6 * 6, { grid: st.snapOn ? st.grid : 0.5 });
    addObjects([createObject("building", pos)]);
    focusView(pos);
  };

  return (
    <div className="toolbar">
      <label className="tool-group">
        <span>Editing</span>
        <Dropdown<string>
          value={space}
          options={[
            { value: "", label: "🌨️ Outdoors (city)" },
            ...buildings.flatMap((b) => [
              { value: b.id, label: `🏠 ${b.props.name} (inside)` },
              ...(b.props.interior!.rooms ?? []).map((r) => ({ value: r.id, label: `   ↳ 🚪 ${r.name}` })),
            ]),
          ]}
          onChange={(v) => useAdminStore.setState({ space: v, selection: [] })}
        />
      </label>
      <div className="tool-group">
        <span>Add</span>
        <div className="add-buttons">
          {ADD.filter((a) => a.where === "any" || a.kind === "building" || (a.where === "indoor") === !!space).map((a) => (
            <button
              key={a.kind}
              className="btn small"
              onClick={() => add(a.kind)}
              title={a.kind === "building" ? "Adds an enterable building outdoors, on the nearest free spot" : "Placed at the centre of the view"}
            >
              {a.label}
            </button>
          ))}
          <AssetSelect value={asset} onChange={setAsset} onPreview={previewAdd} only={DECOR_ASSETS} />
          <button className="btn small" onClick={onSeats}>💺 Seat rows…</button>
        </div>
      </div>
      <div className="tool-group">
        <span>NPC</span>
        <div className="add-buttons">
          <Dropdown<string> value={npcPick} options={NPC_OPTIONS} onChange={setNpcPick} onPreview={previewNpc} />
          <button className="btn small" onClick={() => addObjects([createObject("npc", getViewCenter(), undefined, parseNpcPick(npcPick))])} title="Adds a character people can talk to, at the centre of the view">
            🐧 Add NPC
          </button>
        </div>
      </div>
      <div className="tool-group">
        <span>Scatter</span>
        <div className="add-buttons">
          <Dropdown<string>
            value={preset}
            options={SCATTER.map((p) => ({ value: p.id, label: p.label }))}
            onChange={setPreset}
            onPreview={previewScatter}
            disabled={!!space}
          />
          <button
            className="btn small"
            onMouseEnter={() => !space && previewScatter(preset)}
            onMouseLeave={() => previewScatter(null)}
            onClick={() => {
              addObjects(buildScatter(preset, seed));
              setSeed(newSeed()); // next scatter (and its preview) is a new random mix
            }}
            disabled={!!space}
            title={space ? "Scatter works outdoors" : "Adds the mix shown while hovering (around the centre of the view, clear of other objects). Ctrl+Z undoes it."}
          >
            ✨ Scatter
          </button>
        </div>
      </div>
      <div className="tool-group">
        <span>Grid</span>
        <label className="check">
          <input type="checkbox" checked={snapOn} onChange={(e) => useAdminStore.setState({ snapOn: e.target.checked })} /> Snap
        </label>
        <Dropdown<number>
          value={grid}
          options={[0.25, 0.5, 1, 2, 3, 6].map((g) => ({ value: g, label: `${g} m` }))}
          onChange={(g) => useAdminStore.setState({ grid: g })}
          disabled={!snapOn}
        />
        <label className="check" title="When on, roads and ground tiles can't be selected">
          <input type="checkbox" checked={lockGround} onChange={(e) => useAdminStore.setState({ lockGround: e.target.checked })} /> Lock roads
        </label>
      </div>
      <div className="tool-group">
        <span>View</span>
        <div className="seg">
          <button className={view === "2d" ? "on" : ""} onClick={() => useAdminStore.setState({ view: "2d" })}>Top 2D</button>
          <button className={view === "3d" ? "on" : ""} onClick={() => useAdminStore.setState({ view: "3d" })}>3D</button>
        </div>
      </div>
      <div className="tool-group">
        <span>History</span>
        <div className="btn-row">
          <button className="btn small" onClick={undo} disabled={!canUndo} title="Ctrl+Z">↶ Undo</button>
          <button className="btn small" onClick={redo} disabled={!canRedo} title="Ctrl+Y">↷ Redo</button>
        </div>
      </div>
    </div>
  );
}

function ErrorList() {
  const errors = useAdminStore((s) => s.errors);
  if (!errors.length) return null;
  return (
    <div className="map-errors">
      <strong>⚠️ The map has {errors.length} problem(s); fix them to publish:</strong>
      <ul>
        {errors.slice(0, 8).map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    </div>
  );
}

export function MapEditor() {
  const [seats, setSeats] = useState(false);
  useShortcuts();
  return (
    <div className="editor">
      <Toolbar onSeats={() => setSeats(true)} />
      <div className="editor-body">
        <div className="editor-viewport">
          <EditorCanvas />
          <ErrorList />
        </div>
        <aside className="editor-panel">
          <PropertiesPanel />
        </aside>
      </div>
      {seats && <SeatGenerator onClose={() => setSeats(false)} />}
    </div>
  );
}
