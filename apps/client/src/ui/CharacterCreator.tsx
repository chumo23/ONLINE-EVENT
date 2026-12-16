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
import { Suspense, useMemo, useRef, useState, type FormEvent } from "react";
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
      {time && <span>🗓️ {time}</span>}
      {event.description && <p>{event.description}</p>}
    </div>
  );
}

/** Keeps the preview camera aimed at the character's chest. */
function LookAt({ y }: { y: number }) {
  useFrame(({ camera }) => camera.lookAt(0, y, 0));
  return null;
}

function Turntable({ appearance, animation }: { appearance: Appearance; animation: AnimationState }) {
  const g = useRef<Group>(null);
  useFrame((_, dt) => {
    if (g.current) g.current.rotation.y += dt * 0.5;
  });
  return (
    <group ref={g}>
      <Character appearance={appearance} animation={animation} />
    </group>
  );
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
      <div className="creator-preview">
        <Canvas shadows camera={{ position: [0, 1.3, 5], fov: 30 }}>
          <LookAt y={0.65} />
          <color attach="background" args={["#d9e8f3"]} />
          <hemisphereLight args={["#eaf4ff", "#9fb3c8", 1.3]} />
          <directionalLight position={[3, 5, 4]} intensity={1.6} castShadow />
          <Suspense fallback={null}>
            <Turntable appearance={shown} animation={animation} />
          </Suspense>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[1.4, 24]} />
            <meshToonMaterial color="#f4f8fc" />
          </mesh>
          <ContactShadows position={[0, 0.01, 0]} opacity={0.35} scale={4} blur={2.4} far={2} />
        </Canvas>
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
            📱 Moving around needs a <strong>keyboard</strong> (WASD) for now, so phones and tablets can only watch. For the best experience, join from a computer with Chrome, Edge, Safari or Firefox.
          </div>
        )}
        <h1>❄️ Create your character</h1>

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
            🎲 Random
          </button>
          <button type="submit" className="primary">
            Enter Snow Town
          </button>
        </div>
      </form>
    </div>
  );
}
