import { buildingAt, defaultConfig, getMinimapData, minimapHeading, minimapPoint, type MinimapData, type MinimapRect } from "@ves/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { remotePositions } from "../av/overhead";
import { localPlayer } from "../game/playerRef";
import { useSpaceStore } from "../game/space";
import { requestTeleport, useTeleportStore } from "../game/teleport";
import { useMapStore } from "../map/mapStore";
import { useRemoteStore } from "../net/remoteStore";
import { PLACE_ICON } from "./placeIcons";

/**
 * Top-right minimap.
 * - Small: about 60% of the island (config.minimap.viewFraction), centred on the player;
 *   the arrow stays in the middle and the map slides underneath. Click it for the big map;
 *   ✕ hides it (a small button brings it back).
 * - Big: the whole island; click a place to teleport there.
 *
 * Everything lives in one "world" layer (map picture, other players, place icons, arrow)
 * laid out in world pixels. The picture is drawn once per map / zoom; each frame only CSS
 * transforms change, and other players' dots redraw a few times a second. No React state
 * changes per frame and no network traffic.
 */
const OTHERS_HZ = 5;

const COLORS = {
  sea: defaultConfig.island.waterColor,
  seaDeep: "#3f7aa8",
  sand: defaultConfig.island.sandColors[1] ?? "#e3d5b8",
  snow: "#f3f6f9",
  snowShade: "#e6edf3",
  road: "#6f7d90",
  roadEdge: "#d9dee6",
  tree: "#3f8f6b",
  treeLight: "#6fbf95",
  block: "#aab6c4",
  blockEdge: "#7d8b9d",
  enterable: "#c0392b",
  enterableEdge: "#f2c14e",
  other: "#2f6fd6",
};

const smallSize = () => (window.innerWidth <= 720 || window.innerHeight <= 560 ? 104 : 136);
const bigSize = () => Math.max(smallSize(), Math.min(540, window.innerHeight - 110, window.innerWidth - 40));

/** Pixels per metre for each mode. */
function scaleFor(expanded: boolean, size: number, d: MinimapData) {
  const shown = expanded ? 1 : Math.min(1, Math.max(0.2, defaultConfig.minimap.viewFraction));
  return size / (d.extent * 2 * shown);
}

function rectPath(ctx: CanvasRenderingContext2D, k: number, extent: number, r: MinimapRect) {
  ctx.save();
  ctx.translate((r.x + extent) * k, (r.z + extent) * k);
  ctx.rotate(-r.rotY); // same handedness as rotateXZ with +z drawn downwards
  ctx.beginPath();
  ctx.rect((-r.w / 2) * k, (-r.d / 2) * k, r.w * k, r.d * k);
  ctx.restore();
}

/** Seeded speckle so the snow has a little texture (same every redraw). */
function speckle(ctx: CanvasRenderingContext2D, d: MinimapData, k: number) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const g = d.ground;
  ctx.fillStyle = COLORS.snowShade;
  for (let i = 0; i < 900; i++) {
    const x = (rnd() * 2 - 1) * g;
    const z = (rnd() * 2 - 1) * g;
    ctx.beginPath();
    ctx.arc((x + d.extent) * k, (z + d.extent) * k, (0.6 + rnd() * 1.6) * k, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWorld(canvas: HTMLCanvasElement, d: MinimapData, k: number) {
  const W = d.extent * 2 * k;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(W * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${W}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const at = (x: number, z: number) => [(x + d.extent) * k, (z + d.extent) * k] as const;

  // Sea, with a lighter band along the coast.
  ctx.fillStyle = COLORS.seaDeep;
  ctx.fillRect(0, 0, W, W);
  ctx.beginPath();
  d.shore.forEach((p, i) => (i === 0 ? ctx.moveTo(...at(p.x, p.z)) : ctx.lineTo(...at(p.x, p.z))));
  ctx.closePath();
  ctx.strokeStyle = COLORS.sea;
  ctx.lineWidth = 6 * k;
  ctx.stroke();
  ctx.fillStyle = COLORS.sand;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = Math.max(1, 0.5 * k);
  ctx.stroke();

  // Snowy ground.
  const [gx, gz] = at(-d.ground, -d.ground);
  ctx.fillStyle = COLORS.snow;
  ctx.fillRect(gx, gz, d.ground * 2 * k, d.ground * 2 * k);
  speckle(ctx, d, k);

  // Roads: light kerb, then asphalt.
  ctx.fillStyle = COLORS.roadEdge;
  for (const r of d.roads) {
    rectPath(ctx, k, d.extent, { ...r, w: r.w + 0.8, d: r.d + 0.8 });
    ctx.fill();
  }
  ctx.fillStyle = COLORS.road;
  for (const r of d.roads) {
    rectPath(ctx, k, d.extent, { ...r, w: r.w + 0.05, d: r.d + 0.05 });
    ctx.fill();
  }

  // Trees: a dark crown with a light spot.
  for (const t of d.trees) {
    const [px, py] = at(t.x, t.z);
    const r = Math.max(1.2, t.r * k);
    ctx.fillStyle = COLORS.tree;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.treeLight;
    ctx.beginPath();
    ctx.arc(px - r * 0.3, py - r * 0.3, r * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Buildings, with a little drop shadow.
  ctx.lineWidth = Math.max(1, 0.3 * k);
  for (const b of d.blocks) {
    ctx.fillStyle = "rgba(30,45,65,0.25)";
    rectPath(ctx, k, d.extent, { ...b, x: b.x + 0.6, z: b.z + 0.6 });
    ctx.fill();
    ctx.fillStyle = b.id ? COLORS.enterable : COLORS.block;
    ctx.strokeStyle = b.id ? COLORS.enterableEdge : COLORS.blockEdge;
    if (b.id) {
      // Enterable: a warm glow around a red roof with a gold rim, so it pops off the white snow.
      ctx.save();
      ctx.shadowColor = "rgba(255, 190, 70, 0.9)";
      ctx.shadowBlur = Math.max(4, 1.6 * k);
      rectPath(ctx, k, d.extent, b);
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = Math.max(1.5, 0.55 * k);
    } else ctx.lineWidth = Math.max(1, 0.3 * k);
    rectPath(ctx, k, d.extent, b);
    ctx.fill();
    ctx.stroke();
  }
}

export function Minimap() {
  const map = useMapStore((s) => s.map);
  const layouts = useMapStore((s) => s.layouts);
  const space = useSpaceStore((s) => s.space);
  const offline = useRemoteStore((s) => s.status) !== "connected";
  const teleportBusy = useTeleportStore((s) => !!s.pending);
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [sizes, setSizes] = useState(() => ({ small: smallSize(), big: bigSize() }));
  const size = expanded ? sizes.big : sizes.small;

  const data = useMemo(() => (map ? getMinimapData(map, layouts) : null), [map, layouts]);
  const k = data ? scaleFor(expanded, size, data) : 1;
  const W = data ? data.extent * 2 * k : 0;

  const picture = useRef<HTMLCanvasElement>(null);
  const others = useRef<HTMLCanvasElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const me = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (picture.current && data && !hidden) drawWorld(picture.current, data, k);
  }, [data, k, hidden]);

  useEffect(() => {
    const onResize = () => setSizes({ small: smallSize(), big: bigSize() });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // Per frame: our arrow (and, when zoomed in, the map sliding under it). Dots a few times a second.
  useEffect(() => {
    if (!data || hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = others.current;
    if (cv) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(W * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${W}px`;
    }
    const px = (v: number) => (v + data.extent) * k;
    let frame = 0;
    let lastOthers = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const p = localPlayer.position;
      const at = minimapPoint(layouts, p.x, p.z, localPlayer.buildingId);
      const mx = px(at.x);
      const my = px(at.z);
      if (me.current) me.current.style.transform = `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px) rotate(${minimapHeading(localPlayer.rotY).toFixed(3)}rad)`;
      if (world.current) {
        world.current.style.transform = expanded ? "none" : `translate(${(size / 2 - mx).toFixed(1)}px, ${(size / 2 - my).toFixed(1)}px)`;
      }

      if (!cv || now - lastOthers < 1000 / OTHERS_HZ) return;
      lastOthers = now;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, W);
      ctx.fillStyle = COLORS.other;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      for (const v of remotePositions.values()) {
        const q = minimapPoint(layouts, v.x, v.z, buildingAt(layouts, v.x, v.z));
        ctx.beginPath();
        ctx.arc(px(q.x), px(q.z), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [data, layouts, size, k, W, expanded, hidden]);

  if (!data) return null;

  if (hidden) {
    return (
      <button
        type="button"
        className="minimap-show"
        title="Show the map"
        aria-label="Show the map"
        onClick={(e) => {
          setHidden(false);
          e.currentTarget.blur();
        }}
      >
        🗺️
      </button>
    );
  }

  const here = space ? data.places.find((p) => p.id === space) : undefined;

  return (
    <>
      {expanded && <div className="minimap-backdrop" onPointerDown={() => setExpanded(false)} />}
      <div className={`minimap${expanded ? " expanded" : ""}`} style={{ width: size, height: size }}>
        <div className="minimap-world" ref={world} style={{ width: W, height: W }}>
          <canvas ref={picture} className="minimap-layer" />
          <canvas ref={others} className="minimap-layer" />
          {data.places.map((p) => {
            const style = { transform: `translate(${(p.x + data.extent) * k}px, ${(p.z + data.extent) * k}px)` };
            return expanded ? (
              <button
                key={p.id}
                type="button"
                className={`minimap-place ${p.kind}${space === p.id ? " here" : ""}`}
                style={style}
                disabled={offline || teleportBusy}
                title={`Teleport to ${p.label}`}
                onClick={(e) => {
                  requestTeleport(p.id);
                  setExpanded(false);
                  e.currentTarget.blur();
                }}
              >
                <span aria-hidden>{PLACE_ICON[p.kind]}</span> {p.label}
              </button>
            ) : (
              <span key={p.id} className={`minimap-icon ${p.kind}`} style={style} aria-hidden>
                {PLACE_ICON[p.kind]}
              </span>
            );
          })}
          <div ref={me} className="minimap-me" aria-hidden>
            <span />
          </div>
        </div>
        {!expanded && (
          <button
            type="button"
            className="minimap-hit"
            aria-label="Open the big map"
            title="Open the big map"
            onClick={(e) => {
              setExpanded(true);
              e.currentTarget.blur();
            }}
          />
        )}
        {expanded && <div className="minimap-head">Map · click a place to teleport</div>}
        <button
          type="button"
          className="minimap-close"
          aria-label={expanded ? "Close the big map" : "Hide the map"}
          title={expanded ? "Close" : "Hide the map"}
          onClick={(e) => {
            if (expanded) setExpanded(false);
            else setHidden(true);
            e.currentTarget.blur();
          }}
        >
          {expanded ? "✕" : "–"}
        </button>
        {!expanded && <div className="minimap-north" aria-hidden>N</div>}
        {here && <div className="minimap-inside">Inside: {here.label}</div>}
      </div>
    </>
  );
}
