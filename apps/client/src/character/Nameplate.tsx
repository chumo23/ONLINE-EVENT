import { Html } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { overheads, type OverheadEls } from "../av/overhead";

/**
 * Username above a character's head, with the player's camera video above it.
 * DOM-based so CJK/emoji render with system fonts; always faces the camera.
 * When `avKey` is given, ProximityAV controls the video box and the speaking glow.
 */
export function Nameplate({ name, height, avKey, mirror = false }: { name: string; height: number; avKey?: string; mirror?: boolean }) {
  const els = useMemo<OverheadEls>(() => ({}), []);

  useEffect(() => {
    if (!avKey) return;
    overheads.set(avKey, els);
    return () => {
      if (overheads.get(avKey) === els) overheads.delete(avKey);
    };
  }, [avKey, els]);

  return (
    <Html position={[0, height, 0]} zIndexRange={[20, 0]} pointerEvents="none">
      {/* Anchored at its bottom centre, so the video grows upwards from the nameplate. */}
      <div className="overhead">
        {avKey && <div className="emoji-bubble" ref={(el) => void (els.emoji = el)} />}
        {avKey && (
          <div className="video-box" ref={(el) => void (els.videoBox = el)} style={{ display: "none" }}>
            <video ref={(el) => void (els.video = el)} className={mirror ? "mirror" : undefined} muted playsInline autoPlay />
          </div>
        )}
        <div className="nameplate" ref={(el) => void (els.plate = el)}>
          {name}
        </div>
      </div>
    </Html>
  );
}
