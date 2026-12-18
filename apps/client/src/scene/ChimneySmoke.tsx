import { useFrame } from "@react-three/fiber";
import { ASSETS, defaultConfig, rotateXZ, type AssetInfo } from "@ves/shared";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial } from "three";
import { useSpaceStore } from "../game/space";
import { useMapStore } from "../map/mapStore";

/**
 * Soft smoke rising from every cabin chimney. One Points draw call for the whole town;
 * the puffs move in the vertex shader (only a time uniform changes per frame).
 */
export function ChimneySmoke() {
  const map = useMapStore((s) => s.map);
  const outdoors = useSpaceStore((s) => s.space === "");
  const { smokePuffs, smokeSeconds, smokeRise } = defaultConfig.atmosphere;

  const points = useMemo(() => {
    if (!map) return null;
    const spots: number[] = [];
    for (const o of map.objects) {
      if (o.parent) continue;
      const asset = o.type === "model" || o.type === "building" ? o.props.asset : null;
      const smoke = asset ? (ASSETS[asset] as AssetInfo | undefined)?.smoke : undefined;
      if (!smoke) continue;
      const r = rotateXZ(smoke.x * o.scale.x, smoke.z * o.scale.z, o.rotation.y);
      spots.push(o.position.x + r.x, o.position.y + smoke.y * o.scale.y, o.position.z + r.z);
    }
    const n = spots.length / 3;
    if (n === 0) return null;
    const pos = new Float32Array(n * smokePuffs * 3);
    const phase = new Float32Array(n * smokePuffs);
    for (let i = 0; i < n; i++) {
      for (let p = 0; p < smokePuffs; p++) {
        const k = i * smokePuffs + p;
        pos.set([spots[i * 3]!, spots[i * 3 + 1]!, spots[i * 3 + 2]!], k * 3);
        phase[k] = p / smokePuffs + (i * 0.37) % 1;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(pos, 3));
    geometry.setAttribute("aPhase", new BufferAttribute(phase, 1));
    geometry.computeBoundingSphere();
    geometry.boundingSphere!.radius += smokeRise + 4;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPeriod: { value: smokeSeconds },
        uRise: { value: smokeRise },
        uColor: { value: new Color("#d9d6e6") },
        uScale: { value: 300 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime; uniform float uPeriod; uniform float uRise; uniform float uScale;
        varying float vAlpha;
        void main() {
          float t = fract(uTime / uPeriod + aPhase);
          vec3 p = position;
          p.y += t * uRise;
          p.x += sin(t * 5.0 + aPhase * 12.0) * 0.5 * t + t * 1.6; // drift with a light breeze
          p.z += cos(t * 4.0 + aPhase * 9.0) * 0.4 * t;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (0.7 + t * 2.6) * uScale / -mv.z;
          vAlpha = smoothstep(0.0, 0.12, t) * (1.0 - t) * 0.55;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, d) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }`,
    });
    return new Points(geometry, material);
  }, [map, smokePuffs, smokeSeconds, smokeRise]);

  useEffect(
    () => () => {
      points?.geometry.dispose();
      (points?.material as ShaderMaterial | undefined)?.dispose();
    },
    [points],
  );

  useFrame(({ clock }) => {
    const u = points ? (points.material as ShaderMaterial).uniforms.uTime : undefined;
    if (u) u.value = clock.elapsedTime;
  });

  if (!points) return null;
  return <primitive object={points} visible={outdoors} />;
}
