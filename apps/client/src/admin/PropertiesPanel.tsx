import {
  ASSETS,
  type AssetId,
  type AssetInfo,
  type ColliderKind,
  type InteriorTheme,
  type MapObject,
  type UploadResult,
} from "@ves/shared";
import { useMemo, useState } from "react";
import { ApiError, api } from "./api";
import { clearPreview, commit, deleteSelection, duplicateSelection, previewObjects, rotateSelection, updateObject, useAdminStore } from "./adminStore";
import { Dropdown } from "./Dropdown";
import { NumberField, Section, TextField } from "./fields";

const TYPE_LABEL: Record<MapObject["type"], string> = {
  model: "Decoration",
  building: "Building",
  bulletin: "Board",
  spawn: "Spawn",
  podium: "Podium",
  seat: "Seat",
  screen: "Screen",
  stage: "Stage",
};

const KIT_LABEL: Record<string, string> = { plants: "Grass & plants", ground: "Ground & paths", holiday: "Christmas", roads: "Roads & lights", commercial: "Commercial", suburban: "Houses & fences" };
const kitOf = (id: AssetId): string => (ASSETS[id] as AssetInfo).group ?? ASSETS[id].file.split("/")[1] ?? "other";
const ASSET_IDS = Object.keys(ASSETS) as AssetId[];
const BUILDING_ASSETS = ASSET_IDS.filter((a) => /^(building-|house-)/.test(a));
const THEMES: { id: InteriorTheme; label: string }[] = [
  { id: "cafe", label: "Café" },
  { id: "shop", label: "Shop" },
  { id: "gallery", label: "Gallery" },
  { id: "hall", label: "Hall (tall walls)" },
];

/** Model picker grouped by kit; `onPreview` gets the hovered model (null when the mouse leaves). */
export function AssetSelect({
  value,
  onChange,
  onPreview,
  only,
}: {
  value: AssetId;
  onChange: (a: AssetId) => void;
  onPreview?: (a: AssetId | null) => void;
  only?: AssetId[];
}) {
  const options = useMemo(() => {
    const ids = only ?? ASSET_IDS;
    const kits = [...new Set(ids.map(kitOf))];
    return kits.flatMap((k) => ids.filter((a) => kitOf(a) === k).map((a) => ({ value: a, label: a, group: KIT_LABEL[k] ?? k })));
  }, [only]);
  return <Dropdown value={value} options={options} onChange={onChange} onPreview={onPreview} />;
}

/** Preview helper: draw object `id` with `fn` applied while a dropdown option is hovered. */
const hoverObject = <T,>(id: string, fn: (o: MapObject, v: T) => MapObject) => (v: T | null) =>
  v === null ? clearPreview() : previewObjects([id], (o) => fn(o, v));

const deg = (rad: number) => Math.round((rad * 180) / Math.PI * 10) / 10;
const rad = (d: number) => Math.round(((d * Math.PI) / 180) * 1000) / 1000;

function UploadButton({ onUploaded }: { onUploaded: (r: UploadResult) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="upload">
      <label className={busy ? "btn disabled" : "btn"}>
        {busy ? "Uploading…" : "⬆ Upload image / PDF"}
        <input
          type="file"
          hidden
          disabled={busy}
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError(null);
            try {
              const form = new FormData();
              form.append("file", file);
              onUploaded(await api<UploadResult>("/uploads", { method: "POST", body: form }));
            } catch (err) {
              setError(err instanceof ApiError ? err.message : "Upload failed");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <small>PNG / JPG / GIF / WebP / PDF, up to 20 MB</small>
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}

function TypeProps({ o }: { o: MapObject }) {
  const set = (props: object) => updateObject(o.id, (x) => ({ ...x, props: { ...x.props, ...props } }) as MapObject);
  switch (o.type) {
    case "model":
      return (
        <>
          <label className="field-row">
            <span>Model</span>
            <AssetSelect
              value={o.props.asset}
              onChange={(asset) => set({ asset })}
              onPreview={hoverObject<AssetId>(o.id, (x, asset) => ({ ...x, props: { ...x.props, asset } }) as MapObject)}
            />
          </label>
          <label className="field-row">
            <span>Collision</span>
            <Dropdown<string>
              value={o.props.collider ?? ""}
              options={[
                { value: "", label: `Default (${ASSETS[o.props.asset].collider})` },
                { value: "box", label: "Box" },
                { value: "trunk", label: "Trunk (thin post)" },
                { value: "none", label: "None (walk through)" },
              ]}
              onChange={(v) =>
                updateObject(o.id, (x) => {
                  const props = { ...(x.props as { asset: AssetId; collider?: ColliderKind }) };
                  if (v) props.collider = v as ColliderKind;
                  else delete props.collider;
                  return { ...x, props } as MapObject;
                })
              }
            />
          </label>
        </>
      );
    case "building": {
      const interior = o.props.interior;
      return (
        <>
          <TextField label="Name" value={o.props.name} maxLength={40} onCommit={(name) => set({ name })} />
          <label className="field-row">
            <span>Model</span>
            <AssetSelect
              value={o.props.asset}
              only={BUILDING_ASSETS}
              onChange={(asset) => set({ asset })}
              onPreview={hoverObject<AssetId>(o.id, (x, asset) => ({ ...x, props: { ...x.props, asset } }) as MapObject)}
            />
          </label>
          <NumberField label="Door X" value={o.props.door.x} onCommit={(x) => set({ door: { ...o.props.door, x } })} />
          <NumberField label="Door Z" value={o.props.door.z} onCommit={(z) => set({ door: { ...o.props.door, z } })} />
          <label className="field-row check">
            <input
              type="checkbox"
              checked={!!interior}
              onChange={(e) =>
                updateObject(o.id, (x) => {
                  const props = { ...(x.props as typeof o.props) };
                  if (e.target.checked) props.interior = { width: 14, depth: 10, theme: "cafe" };
                  else delete props.interior;
                  return { ...x, props } as MapObject;
                })
              }
            />
            <span>Enterable (has an interior)</span>
          </label>
          {interior && (
            <>
              <NumberField label="Inside W" value={interior.width} min={6} max={40} step={1} suffix="m" onCommit={(width) => set({ interior: { ...interior, width } })} />
              <NumberField label="Inside D" value={interior.depth} min={6} max={40} step={1} suffix="m" onCommit={(depth) => set({ interior: { ...interior, depth } })} />
              <label className="field-row">
                <span>Style</span>
                <Dropdown<InteriorTheme>
                  value={interior.theme}
                  options={THEMES.map((t) => ({ value: t.id, label: t.label }))}
                  onChange={(theme) => set({ interior: { ...interior, theme } })}
                  onPreview={hoverObject<InteriorTheme>(o.id, (x, theme) => ({ ...x, props: { ...x.props, interior: { ...interior, theme } } }) as MapObject)}
                />
              </label>
              <button className="btn" onClick={() => useAdminStore.setState({ space: o.id, selection: [] })}>
                Edit the interior →
              </button>
            </>
          )}
        </>
      );
    }
    case "bulletin":
      return (
        <>
          <TextField label="Title" value={o.props.title} maxLength={60} onCommit={(title) => set({ title })} />
          <label className="field-row">
            <span>File</span>
            <a href={o.props.file} target="_blank" rel="noreferrer" className="file-link">
              {o.props.fileType === "pdf" ? "📄" : "🖼️"} {o.props.file.split("/").pop()}
            </a>
          </label>
          <UploadButton onUploaded={(r) => set({ file: r.url, fileType: r.fileType })} />
        </>
      );
    case "screen":
      return (
        <>
          <NumberField label="Width" value={o.props.width} min={1} max={30} suffix="m" onCommit={(width) => set({ width })} />
          <NumberField label="Height" value={o.props.height} min={1} max={20} suffix="m" onCommit={(height) => set({ height })} />
          <small className="hint">Shows the camera of whoever is on the podium in the same building.</small>
        </>
      );
    case "stage":
      return (
        <>
          <NumberField label="Width" value={o.props.width} min={2} max={40} suffix="m" onCommit={(width) => set({ width })} />
          <NumberField label="Depth" value={o.props.depth} min={1} max={30} suffix="m" onCommit={(depth) => set({ depth })} />
          <NumberField label="Height" value={o.props.height} min={0.1} max={2} step={0.1} suffix="m" onCommit={(height) => set({ height })} />
        </>
      );
    case "spawn":
      return <NumberField label="Radius" value={o.props.radius} min={0} max={20} suffix="m" onCommit={(radius) => set({ radius })} />;
    case "podium":
      return <small className="hint">Whoever stands here is heard and seen in the whole building (one at a time). The speaker stands behind it, facing the way it faces.</small>;
    case "seat":
      return <small className="hint">People sitting here only hear the podium. The seat's direction is the way the sitter faces.</small>;
  }
}

function MapSettings() {
  const draft = useAdminStore((s) => s.draft)!;
  return (
    <>
    <Section title="Map settings">
      <TextField label="Map name" value={draft.name} maxLength={80} onCommit={(name) => commit({ ...draft, name })} />
      <NumberField label="Ground size" value={draft.groundHalfSize} min={10} max={500} step={5} suffix="m" onCommit={(groundHalfSize) => commit({ ...draft, groundHalfSize })} />
    </Section>
    <Section title="How to edit">
      <ol className="help-steps">
        <li>
          <strong>Look around</strong>
          <span>Drag on the map to pan. Scroll to zoom.</span>
        </li>
        <li>
          <strong>Select</strong>
          <span>Double-click an object (roads too).</span>
          <span>Shift + click adds or removes more.</span>
        </li>
        <li>
          <strong>Move</strong>
          <span>Drag a selected object. Arrow keys nudge it.</span>
        </li>
        <li>
          <strong>Add</strong>
          <span>Pick a model in the list, then press Decoration.</span>
          <span>Or use Scatter to sprinkle a whole mix.</span>
        </li>
        <li>
          <strong>Publish</strong>
          <span>Changes save as a draft. Press Publish to show them to players.</span>
        </li>
      </ol>
    </Section>
    <Section title="Shortcuts">
      <ul className="help-keys">
        <li><kbd>Delete</kbd><span>Remove</span></li>
        <li><kbd>Q</kbd> <kbd>E</kbd><span>Rotate 15°</span></li>
        <li><kbd>Ctrl</kbd>+<kbd>D</kbd><span>Duplicate</span></li>
        <li><kbd>Ctrl</kbd>+<kbd>Z</kbd><span>Undo</span></li>
        <li><kbd>Ctrl</kbd>+<kbd>Y</kbd><span>Redo</span></li>
        <li><kbd>←↑↓→</kbd><span>Nudge</span></li>
        <li><kbd>Esc</kbd><span>Deselect</span></li>
      </ul>
      <p className="hint">Tip: turn on "Lock roads" so double-clicks skip the roads.</p>
    </Section>
    </>
  );
}

export function PropertiesPanel() {
  const draft = useAdminStore((s) => s.draft)!;
  const selection = useAdminStore((s) => s.selection);
  const sel = draft.objects.filter((o) => selection.includes(o.id));

  if (sel.length === 0) return <MapSettings />;
  if (sel.length > 1) {
    return (
      <Section title={`${sel.length} objects selected`}>
        <div className="btn-row">
          <button className="btn" onClick={() => rotateSelection(-15)}>⟲ 15°</button>
          <button className="btn" onClick={() => rotateSelection(15)}>⟳ 15°</button>
          <button className="btn" onClick={() => rotateSelection(90)}>⟳ 90°</button>
        </div>
        <div className="btn-row">
          <button className="btn" onClick={duplicateSelection}>Duplicate</button>
          <button className="btn danger" onClick={deleteSelection}>Delete all</button>
        </div>
        <p className="hint">Drag any of them to move them all together.</p>
      </Section>
    );
  }

  const o = sel[0]!;
  const pos = (axis: "x" | "y" | "z") => (v: number) => updateObject(o.id, (x) => ({ ...x, position: { ...x.position, [axis]: v } }));
  return (
    <>
      <Section title={`${TYPE_LABEL[o.type]} · ${o.id}`}>
        <NumberField label="X" value={o.position.x} onCommit={pos("x")} suffix="m" />
        <NumberField label="Z" value={o.position.z} onCommit={pos("z")} suffix="m" />
        <NumberField label="Height Y" value={o.position.y} onCommit={pos("y")} suffix="m" />
        <NumberField
          label="Rotation"
          value={deg(o.rotation.y)}
          step={15}
          suffix="°"
          onCommit={(d) => updateObject(o.id, (x) => ({ ...x, rotation: { ...x.rotation, y: rad(d) } }))}
        />
        {o.type === "model" && (ASSETS[o.props.asset] as AssetInfo).tile ? (
          <>
            {/* Flat tiles (lawns, stone floor): size in metres, any shape. */}
            <NumberField
              label="Width"
              suffix="m"
              value={Math.round(o.scale.x * (ASSETS[o.props.asset] as AssetInfo).tile! * 100) / 100}
              step={0.5}
              min={0.2}
              max={200}
              onCommit={(w) => updateObject(o.id, (x) => ({ ...x, scale: { ...x.scale, x: w / (ASSETS[o.props.asset] as AssetInfo).tile! } }))}
            />
            <NumberField
              label="Depth"
              suffix="m"
              value={Math.round(o.scale.z * (ASSETS[o.props.asset] as AssetInfo).tile! * 100) / 100}
              step={0.5}
              min={0.2}
              max={200}
              onCommit={(d) => updateObject(o.id, (x) => ({ ...x, scale: { ...x.scale, z: d / (ASSETS[o.props.asset] as AssetInfo).tile! } }))}
            />
          </>
        ) : (o.type === "model" || o.type === "building") && (
          <NumberField
            label="Scale"
            value={o.scale.x}
            step={0.1}
            min={0.05}
            max={50}
            onCommit={(s) => updateObject(o.id, (x) => ({ ...x, scale: { x: s, y: s, z: s } }))}
          />
        )}
        <div className="btn-row">
          <button className="btn" onClick={() => rotateSelection(-15)} title="Q">⟲ 15°</button>
          <button className="btn" onClick={() => rotateSelection(15)} title="E">⟳ 15°</button>
          <button className="btn" onClick={duplicateSelection} disabled={o.type === "building"} title="Ctrl+D">Duplicate</button>
          <button className="btn danger" onClick={deleteSelection} title="Delete">Delete</button>
        </div>
        {o.type === "building" && o.props.interior && <p className="hint">Deleting a building also deletes everything inside it.</p>}
      </Section>
      <Section title="Properties">
        <TypeProps o={o} />
      </Section>
    </>
  );
}
