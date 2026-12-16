import { SEAT_ROWS_MAX, generateSeatRows } from "@ves/shared";
import { useState } from "react";
import { addObjects, snapValue, useAdminStore } from "./adminStore";
import { getViewCenter } from "./EditorCanvas";
import { NumberField } from "./fields";
import { Dropdown } from "./Dropdown";

const FACING = [
  { label: "Facing north (−Z, up the screen)", rotY: Math.PI },
  { label: "Facing south (+Z)", rotY: 0 },
  { label: "Facing east (+X)", rotY: Math.PI / 2 },
  { label: "Facing west (−X)", rotY: -Math.PI / 2 },
];

/** Seat rows generator: rows of seats around the view centre (or the selected object). */
export function SeatGenerator({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState(4);
  const [perRow, setPerRow] = useState(10);
  const [spacingX, setSpacingX] = useState(1.3);
  const [spacingZ, setSpacingZ] = useState(2.5);
  const [aisle, setAisle] = useState(1);
  const [facing, setFacing] = useState(0);
  const [prefix, setPrefix] = useState("seat");
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    const st = useAdminStore.getState();
    if (!st.draft) return;
    // Front row centred on the selected object if there is one, else on the view centre.
    const sel = st.draft.objects.find((o) => o.id === st.selection[0] && (o.parent ?? "") === st.space);
    const c = sel ? { x: sel.position.x, z: sel.position.z } : getViewCenter();
    try {
      const seats = generateSeatRows({
        origin: { x: snapValue(c.x), z: snapValue(c.z) },
        rows,
        perRow,
        spacingX,
        spacingZ,
        aisle,
        rotY: FACING[facing]!.rotY,
        parent: st.space || undefined,
        taken: st.draft.objects.map((o) => o.id),
        idPrefix: prefix,
      });
      addObjects(seats);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>💺 Generate seat rows</h2>
        <p className="hint">The front row is centred on the selected object, or on the centre of the view. The new seats stay selected so you can drag them all.</p>
        <NumberField label="Rows" value={rows} min={1} max={40} step={1} onCommit={setRows} />
        <NumberField label="Per row" value={perRow} min={1} max={60} step={1} onCommit={setPerRow} />
        <NumberField label="Seat gap" value={spacingX} min={0.6} max={5} step={0.1} suffix="m" onCommit={setSpacingX} />
        <NumberField label="Row gap" value={spacingZ} min={1} max={6} step={0.1} suffix="m" onCommit={setSpacingZ} />
        <NumberField label="Aisle" value={aisle} min={0} max={6} step={0.1} suffix="m" onCommit={setAisle} />
        <label className="field-row">
          <span>Facing</span>
          <Dropdown<number> value={facing} options={FACING.map((f, i) => ({ value: i, label: f.label }))} onChange={setFacing} />
        </label>
        <label className="field-row">
          <span>ID prefix</span>
          <input value={prefix} onChange={(e) => setPrefix(e.target.value)} maxLength={30} />
        </label>
        <p className="hint">
          {rows * perRow} seats{rows * perRow > SEAT_ROWS_MAX ? ` (at most ${SEAT_ROWS_MAX} at a time)` : ""}
        </p>
        {error && <div className="error-text">{error}</div>}
        <div className="btn-row end">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={generate} disabled={rows * perRow > SEAT_ROWS_MAX}>
            Generate
          </button>
        </div>
      </div>
    </div>
  );
}
