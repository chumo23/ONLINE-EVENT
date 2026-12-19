import {
  MINIGAME_INFO,
  ROOM_GAME_KINDS,
  TABLE_GAME_KINDS,
  isRoomGameKind,
  isTableGameKind,
  ASSETS,
  type AssetId,
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABEL,
  assetCategory,
  assetTags,
  type AssetInfo,
  type ColliderKind,
  type BuildingObject,
  type InteriorTheme,
  type RoomProps,
  MAX_ROOMS,
  uniqueId,
  type MapObject,
  type NpcCharacter,
  type UploadResult,
  NPC_CHARACTERS,
  NPC_LOOKS,
  NPC_MAX_LINES,
  NPC_MAX_LINE_LENGTH,
} from "@ves/shared";
import { useMemo, useState } from "react";
import { ApiError, api } from "./api";
import { clearPreview, commit, deleteSelection, duplicateSelection, previewObjects, rotateSelection, updateObject, useAdminStore } from "./adminStore";
import { Dropdown } from "./Dropdown";
import { askConfirm } from "./ConfirmDialog";
import { LinesField, NumberField, Section, TextField } from "./fields";
import { fileUrl } from "../net/server";

const TYPE_LABEL: Record<MapObject["type"], string> = {
  model: "Decoration",
  building: "Building",
  bulletin: "Board",
  spawn: "Spawn",
  podium: "Podium",
  seat: "Seat",
  screen: "Screen",
  stage: "Stage",
  npc: "Character (NPC)",
};

const ASSET_IDS = Object.keys(ASSETS) as AssetId[];
const BUILDING_ASSETS = ASSET_IDS.filter((a) => assetCategory(a) === "buildings");
const THEMES: { id: InteriorTheme; label: string }[] = [
  { id: "cafe", label: "Café" },
  { id: "shop", label: "Shop" },
  { id: "gallery", label: "Gallery" },
  { id: "arcade", label: "Arcade (game room)" },
  { id: "hall", label: "Hall (tall walls)" },
];

/** Model picker grouped by category (search also matches tags); `onPreview` gets the hovered model (null when the mouse leaves). */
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
    return ASSET_CATEGORIES.flatMap((c) =>
      ids
        .filter((a) => assetCategory(a) === c)
        .map((a) => ({ value: a, label: a, group: ASSET_CATEGORY_LABEL[c], keywords: assetTags(a).join(" ") })),
    );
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
          <label className="field-row" title="People sitting in the seats around this table (within 2.4 m) play this team game together">
            <span>Table game</span>
            <Dropdown<string>
              value={o.props.game ?? ""}
              options={[{ value: "", label: "None" }, ...TABLE_GAME_KINDS.map((k) => ({ value: k, label: MINIGAME_INFO[k].title }))]}
              onChange={(g) => set({ game: isTableGameKind(g) ? g : undefined })}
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
              <RoomsEditor building={o} />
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
            <a href={fileUrl(o.props.file)} target="_blank" rel="noreferrer" className="file-link">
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
    case "npc":
      return (
        <>
          <label className="field-row">
            <span>Character</span>
            <Dropdown<NpcCharacter>
              value={o.props.character}
              options={NPC_CHARACTERS.map((c) => ({ value: c, label: `${NPC_LOOKS[c].icon} ${NPC_LOOKS[c].label}` }))}
              onChange={(character) => set({ character, look: undefined })}
              onPreview={hoverObject<NpcCharacter>(o.id, (x, character) => ({ ...x, props: { ...x.props, character, look: undefined } }) as MapObject)}
            />
          </label>
          {NPC_LOOKS[o.props.character].variants.length > 1 && (
            <label className="field-row">
              <span>Look</span>
              <Dropdown<string>
                value={o.props.look ?? ""}
                options={[{ value: "", label: "Random (from its id)" }, ...NPC_LOOKS[o.props.character].variants.map((v) => ({ value: v.asset, label: v.label }))]}
                onChange={(look) => set({ look: look || undefined })}
                onPreview={hoverObject<string>(o.id, (x, look) => ({ ...x, props: { ...x.props, look: look || undefined } }) as MapObject)}
              />
            </label>
          )}
          <TextField label="Name" value={o.props.name} maxLength={30} onCommit={(name) => name.trim() && set({ name: name.trim() })} />
          <LinesField label="Lines" value={o.props.lines} maxLines={NPC_MAX_LINES} maxLength={NPC_MAX_LINE_LENGTH} onCommit={(lines) => set({ lines })} />
          <small className="hint">One line per row. Players press E next to the character to see the next line. Only they see it.</small>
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

/**
 * Rooms inside an enterable building ("room in a room"): each is its own space with its own
 * voice, entered from a door in the building's lobby, with an optional player limit.
 */
function RoomsEditor({ building }: { building: BuildingObject }) {
  const rooms = building.props.interior?.rooms ?? [];
  const setRooms = (next: RoomProps[], removed?: string) => {
    const draft = useAdminStore.getState().draft!;
    commit({
      ...draft,
      objects: draft.objects
        // Removing a room removes what was placed inside it.
        .filter((x) => !removed || x.parent !== removed)
        .map((x) =>
          x.id === building.id && x.type === "building"
            ? ({ ...x, props: { ...x.props, interior: { ...x.props.interior!, rooms: next.length ? next : undefined } } } as MapObject)
            : x,
        ),
    });
  };
  const edit = (i: number, patch: Partial<RoomProps>) => setRooms(rooms.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRoom = () => {
    const draft = useAdminStore.getState().draft!;
    const taken = new Set<string>(draft.objects.map((x) => x.id));
    for (const x of draft.objects) if (x.type === "building") for (const r of x.props.interior?.rooms ?? []) taken.add(r.id);
    const id = uniqueId(`${building.id}-room`, taken);
    setRooms([...rooms, { id, name: `Room ${rooms.length + 1}`, width: 14, depth: 12, theme: "cafe", capacity: 12 }]);
  };
  return (
    <div className="rooms-editor">
      <h4>Rooms inside ({rooms.length})</h4>
      <p className="hint">Each room has its own voice chat. Doors to the rooms are on the lobby's back wall.</p>
      {rooms.map((r, i) => (
        <div key={r.id} className="room-card">
          <TextField label="Room name" value={r.name} maxLength={40} onCommit={(name) => edit(i, { name })} />
          <NumberField label="Max people" value={r.capacity ?? 0} min={0} max={200} step={1} onCommit={(c) => edit(i, { capacity: c > 0 ? Math.round(c) : undefined })} />
          <NumberField label="Room W" value={r.width} min={6} max={40} step={1} suffix="m" onCommit={(width) => edit(i, { width })} />
          <NumberField label="Room D" value={r.depth} min={6} max={40} step={1} suffix="m" onCommit={(depth) => edit(i, { depth })} />
          <label className="field-row">
            <span>Style</span>
            <Dropdown<InteriorTheme> value={r.theme} options={THEMES.map((t) => ({ value: t.id, label: t.label }))} onChange={(theme) => edit(i, { theme })} />
          </label>
          <label className="field-row">
            <span>Game</span>
            <Dropdown<string>
              value={r.game ?? ""}
              options={[{ value: "", label: "None (normal room)" }, ...ROOM_GAME_KINDS.map((k) => ({ value: k, label: MINIGAME_INFO[k].title }))]}
              onChange={(g) => edit(i, { game: isRoomGameKind(g) ? g : undefined })}
            />
          </label>
          <div className="room-actions">
            <button className="btn" onClick={() => useAdminStore.setState({ space: r.id, selection: [] })}>
              Edit room →
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                const ok = await askConfirm({ title: `Delete "${r.name}"?`, message: "The room and everything placed inside it will be removed. Ctrl+Z undoes it.", confirmLabel: "Delete" });
                if (ok) setRooms(rooms.filter((_, j) => j !== i), r.id);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      {rooms.length < MAX_ROOMS && (
        <button className="btn" onClick={addRoom}>
          + Add room
        </button>
      )}
      <p className="hint">"Max people" 0 = no limit.</p>
    </div>
  );
}
