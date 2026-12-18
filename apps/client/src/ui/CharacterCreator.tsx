import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  BODY_TYPES,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  SKIN_TONES,
  USERNAME_MAX_LENGTH,
  validateUsername,
  type AnimationState,
  type Appearance,
  type ColorOption,
  type NamedOption,
  type UsernameError,
} from "@ves/shared";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Group } from "three";
import { Character } from "../character/Character";
import { ThumbnailBaker, thumbKey, useThumb, type Framing, type ThumbJob } from "./CharacterThumbs";
import { useGameStore } from "../game/store";
import { isTouchDevice } from "../game/quality";
import { formatEventTime, useSettingsStore } from "../settings/settingsStore";

const ERROR_TEXT: Record<UsernameError, string> = {
  empty: "Please enter a name",
  tooLong: `Names can be at most ${USERNAME_MAX_LENGTH} characters`,
  invalidChars: "Names can't contain < > or control characters",
};

const PREVIEW_ANIMS: { id: AnimationState; label: string }[] = [
  { id: "idle", label: "Idle" },
  { id: "walk", label: "Walk" },
  { id: "run", label: "Run" },
  { id: "sit", label: "Sit" },
];

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

/** The event the player is joining (admin-editable in /admin → Event info). */
function EventBanner() {
  const event = useSettingsStore((s) => s.event);
  const time = formatEventTime(event.startsAt);
  return (
    <div className="event-banner">
      <strong>{event.name}</strong>
      {time && <span>{time}</span>}
      {event.description && <p>{event.description}</p>}
    </div>
  );
}

/** Keeps the preview camera aimed at the character's chest. */
function LookAt({ y }: { y: number }) {
  useFrame(({ camera }) => camera.lookAt(0, y, 0));
  return null;
}

/**
 * Turntable rotation, shared by the 3D preview and the pointer / wheel handlers on its
 * container (mutated in place: never React state, it changes every frame).
 */
interface Spin {
  angle: number;
  /** rad/s */
  velocity: number;
  /** performance.now() of the last drag / swipe; auto-spin resumes a while after it. */
  lastInput: number;
  /** When set, ease to this angle (e.g. "Front") instead of spinning. */
  snapTo: number | null;
}

/** Slow automatic spin (rad/s) while nobody touches the preview. */
const AUTO_SPIN = 0.5;
/** How long after the last drag / swipe the automatic spin comes back (ms). */
const AUTO_SPIN_RESUME_MS = 4000;
/** Radians per pixel of drag, and per pixel of trackpad / wheel scroll. */
const DRAG_SPEED = 0.012;
const WHEEL_SPEED = 0.006;

/** Shortest signed difference between two angles. */
function angleDiff(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function Turntable({ appearance, animation, spin }: { appearance: Appearance; animation: AnimationState; spin: Spin }) {
  const g = useRef<Group>(null);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (spin.snapTo !== null) {
      const d = angleDiff(spin.angle, spin.snapTo);
      spin.angle += d * (1 - Math.exp(-10 * dt));
      spin.velocity = 0;
      if (Math.abs(d) < 0.002) spin.snapTo = null;
    } else if (performance.now() - spin.lastInput > AUTO_SPIN_RESUME_MS) {
      // Ease back into the slow automatic spin.
      spin.velocity += (AUTO_SPIN - spin.velocity) * (1 - Math.exp(-1.5 * dt));
      spin.angle += spin.velocity * dt;
    } else {
      // Let a flick coast to a stop.
      spin.velocity *= Math.exp(-4 * dt);
      spin.angle += spin.velocity * dt;
    }
    if (g.current) g.current.rotation.y = spin.angle;
  });
  return (
    <group ref={g}>
      <Character appearance={appearance} animation={animation} />
    </group>
  );
}

/**
 * Drag (mouse / touch / trackpad click-drag) or two-finger swipe / wheel over the preview to
 * turn the character yourself; it stops auto-spinning while you do.
 */
function useSpinControls(spin: Spin, onInput: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let drag: { id: number; x: number; t: number } | null = null;
    const touch = () => {
      spin.lastInput = performance.now();
      spin.snapTo = null;
      onInput();
    };
    const down = (e: PointerEvent) => {
      // Buttons on top of the preview (animation chips, Front) keep their own clicks.
      if ((e.target as HTMLElement).closest("button")) return;
      drag = { id: e.pointerId, x: e.clientX, t: performance.now() };
      el.setPointerCapture(e.pointerId);
      el.classList.add("dragging");
      spin.velocity = 0;
      touch();
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const now = performance.now();
      const d = (e.clientX - drag.x) * DRAG_SPEED;
      spin.angle += d;
      const dt = Math.max(1, now - drag.t) / 1000;
      spin.velocity = spin.velocity * 0.5 + (d / dt) * 0.5;
      drag = { id: drag.id, x: e.clientX, t: now };
      touch();
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      // A pause before letting go means no flick.
      if (performance.now() - drag.t > 80) spin.velocity = 0;
      drag = null;
      el.classList.remove("dragging");
    };
    const wheel = (e: WheelEvent) => {
      // Two-finger horizontal swipe on a trackpad arrives as deltaX; a plain wheel as deltaY.
      const d = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (d === 0) return;
      e.preventDefault(); // no page scroll / swipe-to-go-back
      const px = e.deltaMode === 1 ? d * 16 : d; // lines → pixels
      spin.angle -= px * WHEEL_SPEED;
      spin.velocity = 0;
      touch();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [spin, onInput]);
  return ref;
}

/** One picture option: the character wearing this option (falls back to the name while it renders). */
function PictureTile({
  option,
  thumb,
  active,
  onPick,
  onHover,
}: {
  option: NamedOption;
  thumb: string;
  active: boolean;
  onPick: () => void;
  onHover: (on: boolean) => void;
}) {
  const url = useThumb(thumb);
  return (
    <button
      type="button"
      className={active ? "pic active" : "pic"}
      aria-pressed={active}
      title={option.label}
      onClick={onPick}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
    >
      {url ? <img src={url} alt={option.label} draggable={false} /> : <span className="pic-wait">{option.label}</span>}
    </button>
  );
}

/** Options shown as pictures of the character; hovering one previews it on the big turntable. */
function PictureRow<K extends keyof Appearance>({
  label,
  field,
  options,
  appearance,
  framing,
  onChange,
  onHover,
}: {
  label: string;
  field: K;
  options: readonly NamedOption[];
  appearance: Appearance;
  framing: Framing;
  onChange: (patch: Partial<Appearance>) => void;
  onHover: (patch: Partial<Appearance> | null) => void;
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className={`pics ${framing}`}>
        {options.map((o) => {
          const patch = { [field]: o.id } as Partial<Appearance>;
          return (
            <PictureTile
              key={o.id}
              option={o}
              thumb={thumbKey({ ...appearance, ...patch }, framing)}
              active={appearance[field] === o.id}
              onPick={() => onChange(patch)}
              onHover={(on) => onHover(on ? patch : null)}
            />
          );
        })}
      </div>
    </fieldset>
  );
}

function SwatchRow({
  label,
  options,
  value,
  onChange,
  onHover,
}: {
  label: string;
  options: readonly ColorOption[];
  value: string;
  onChange: (id: string) => void;
  onHover?: (id: string | null) => void;
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="swatches">
        {options.map((o) => (
          <button
            type="button"
            key={o.id}
            title={o.id}
            aria-label={o.id}
            aria-pressed={o.id === value}
            className={o.id === value ? "swatch active" : "swatch"}
            style={{ background: o.hex }}
            onClick={() => onChange(o.id)}
            onMouseEnter={() => onHover?.(o.id)}
            onMouseLeave={() => onHover?.(null)}
          />
        ))}
      </div>
    </fieldset>
  );
}

export function CharacterCreator() {
  const saved = useGameStore();
  const [username, setUsername] = useState(saved.username);
  const [appearance, setAppearance] = useState<Appearance>(saved.appearance);
  const [animation, setAnimation] = useState<AnimationState>("idle");
  const [touched, setTouched] = useState(false);
  // Preview rotation: starts facing you, spins slowly until you turn it yourself.
  const spin = useMemo<Spin>(() => ({ angle: 0, velocity: AUTO_SPIN, lastInput: -Infinity, snapTo: null }), []);
  const [turned, setTurned] = useState(false);
  const spinRef = useSpinControls(
    spin,
    useCallback(() => setTurned(true), []),
  );

  const error = validateUsername(username);
  const set = (patch: Partial<Appearance>) => setAppearance((a) => ({ ...a, ...patch }));
  // What the mouse is over: shown on the big preview without choosing it.
  const [hover, setHover] = useState<Partial<Appearance> | null>(null);
  const shown = hover ? { ...appearance, ...hover } : appearance;

  // Pictures for every option, in the current colours. The visible ones are first in line.
  const jobs = useMemo<ThumbJob[]>(() => {
    const row = <K extends keyof Appearance>(field: K, options: readonly NamedOption[], framing: Framing) =>
      options.map((o) => {
        const a = { ...appearance, [field]: o.id } as Appearance;
        return { key: thumbKey(a, framing), appearance: a, framing };
      });
    return [...row("body", BODY_TYPES, "body"), ...row("hair", HAIR_STYLES, "head"), ...row("outfitStyle", OUTFIT_STYLES, "body")];
  }, [appearance]);

  const randomize = () =>
    setAppearance({
      body: pick(BODY_TYPES).id,
      hair: pick(HAIR_STYLES).id,
      outfitStyle: pick(OUTFIT_STYLES).id,
      skin: pick(SKIN_TONES).id,
      hairColor: pick(HAIR_COLORS).id,
      outfit: pick(OUTFIT_COLORS).id,
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (error) return;
    saved.enterWorld({ username, appearance });
  };

  return (
    <div className="creator">
      <div className="creator-preview" ref={spinRef}>
        <Canvas shadows gl={{ alpha: true }} camera={{ position: [0, 1.3, 5], fov: 30 }}>
          <LookAt y={0.65} />
          <hemisphereLight args={["#eaf4ff", "#9fb3c8", 1.3]} />
          <directionalLight position={[3, 5, 4]} intensity={1.6} castShadow />
          <Suspense fallback={null}>
            <Turntable appearance={shown} animation={animation} spin={spin} />
          </Suspense>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[1.4, 48]} />
            <meshToonMaterial color="#fff6ea" transparent opacity={0.6} />
          </mesh>
          <ContactShadows position={[0, 0.01, 0]} opacity={0.35} scale={4} blur={2.4} far={2} />
        </Canvas>
        <div className={`spin-hint${turned ? " hidden" : ""}`} aria-hidden>
          ↔ Drag or swipe to turn
        </div>
        <div className="view-chips">
          <button type="button" className="chip" onClick={() => (spin.snapTo = 0)} title="Turn the character to face you">
            Front
          </button>
          <button type="button" className="chip" onClick={() => (spin.snapTo = Math.PI)} title="Turn the character around">
            Back
          </button>
        </div>
        <div className="anim-chips">
          {PREVIEW_ANIMS.map((a) => (
            <button type="button" key={a.id} className={a.id === animation ? "chip active" : "chip"} onClick={() => setAnimation(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <form className="creator-panel" onSubmit={submit}>
        <EventBanner />
        {isTouchDevice && (
          <div className="mobile-hint" role="note">
            Moving around needs a <strong>keyboard</strong> (WASD) for now, so phones and tablets can only watch. For the best experience, join from a computer with Chrome, Edge, Safari or Firefox.
          </div>
        )}
        <h1>Create your character</h1>

        <label className="field">
          <span className="legend">Name</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="Enter your name"
            autoFocus
            autoComplete="nickname"
            aria-invalid={touched && !!error}
          />
          {touched && error && <span className="error">{ERROR_TEXT[error]}</span>}
        </label>

        <ThumbnailBaker jobs={jobs} />
        <PictureRow label="Body" field="body" options={BODY_TYPES} appearance={appearance} framing="body" onChange={set} onHover={setHover} />
        <PictureRow label="Hair" field="hair" options={HAIR_STYLES} appearance={appearance} framing="head" onChange={set} onHover={setHover} />
        <PictureRow label="Outfit" field="outfitStyle" options={OUTFIT_STYLES} appearance={appearance} framing="body" onChange={set} onHover={setHover} />
        <SwatchRow label="Skin" options={SKIN_TONES} value={appearance.skin} onChange={(skin) => set({ skin })} onHover={(skin) => setHover(skin ? { skin } : null)} />
        <SwatchRow label="Hair color" options={HAIR_COLORS} value={appearance.hairColor} onChange={(hairColor) => set({ hairColor })} onHover={(hairColor) => setHover(hairColor ? { hairColor } : null)} />
        <SwatchRow label="Outfit color" options={OUTFIT_COLORS} value={appearance.outfit} onChange={(outfit) => set({ outfit })} onHover={(outfit) => setHover(outfit ? { outfit } : null)} />

        <div className="actions">
          <button type="button" className="secondary" onClick={randomize}>
            Random
          </button>
          <button type="submit" className="primary">
            Enter Snow Town
          </button>
        </div>
      </form>
    </div>
  );
}
