import { useFrame, useThree } from "@react-three/fiber";
import { defaultConfig, type LightingConfig } from "@ves/shared";
import { useEffect, useMemo, useRef } from "react";
import { BackSide, Color, Fog, type HemisphereLight, type Mesh, ShaderMaterial } from "three";
import { useSpaceStore } from "../game/space";

/**
 * Time-of-day look: a blue-hour sky gradient outdoors, warm lamplight indoors.
 * Colours and intensities come from defaultConfig.atmosphere; switching spaces just swaps
 * a few uniforms / light values (no remounts).
 */
export function useLighting(): LightingConfig {
  const space = useSpaceStore((s) => s.space);
  const a = defaultConfig.atmosphere;
  return space ? a.indoors : a.outdoors;
}

export function Atmosphere() {
  const l = useLighting();
  const scene = useThree((s) => s.scene);
  const hemi = useRef<HemisphereLight>(null);

  useEffect(() => {
    scene.background = new Color(l.fog);
    scene.fog = new Fog(l.fog, l.fogNear, l.fogFar);
    if (hemi.current) {
      hemi.current.color.set(l.hemiSky);
      hemi.current.groundColor.set(l.hemiGround);
      hemi.current.intensity = l.hemiIntensity;
    }
  }, [scene, l]);

  return (
    <>
      <hemisphereLight ref={hemi} args={[l.hemiSky, l.hemiGround, l.hemiIntensity]} />
      <SkyDome lighting={l} />
    </>
  );
}

/** Big inverted sphere with a vertical gradient that follows the camera (outdoors only). */
function SkyDome({ lighting }: { lighting: LightingConfig }) {
  const mesh = useRef<Mesh>(null);
  const camera = useThree((s) => s.camera);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new Color() },
          uMid: { value: new Color() },
          uHorizon: { value: new Color() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 c = h < 0.12 ? mix(uHorizon, uMid, smoothstep(-0.05, 0.12, h)) : mix(uMid, uTop, smoothstep(0.12, 0.65, h));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    const u = material.uniforms as Record<"uTop" | "uMid" | "uHorizon", { value: Color }>;
    u.uTop.value.set(lighting.skyTop);
    u.uMid.value.set(lighting.skyMid);
    u.uHorizon.value.set(lighting.skyHorizon);
  }, [material, lighting]);
  useFrame(() => mesh.current?.position.copy(camera.position));
  const outdoors = lighting === defaultConfig.atmosphere.outdoors;
  return (
    <mesh ref={mesh} material={material} visible={outdoors} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[300, 24, 12]} />
    </mesh>
  );
}
