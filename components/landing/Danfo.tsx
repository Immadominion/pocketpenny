"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";

/* ══════════════════════════════════════════════════════
   Danfo — the real 3-D model (public/danfo-3d.glb) driving the
   bridge. Two instances run the two carriageways: one ONCOMING
   (front toward camera) and one DEPARTING (back, rotated 180°),
   at staggered intervals. The 3-D camera does the perspective.

   The GLB is a single fused mesh (wheels welded to the body), so
   nothing spins — the bus just glides cleanly along the road.
   ══════════════════════════════════════════════════════ */

// small, so it is here before the model that wears it
useTexture.preload("/brand/penny-badge.webp");

const FAR = -6;
const NEAR = 128;
const SCALE = 6.8; // model is ~1 unit long → ~6.8u danfo
const BASE_Y = 0.23 * SCALE; // lift so the wheels sit on the deck
const SPEED = 1.2; // overall pace multiplier
const ARRIVE = 0.8; // seconds to fade in once the model is here

function ContactShadow() {
  return (
    <mesh position={[0, 0.05, 0]} rotation-x={-Math.PI / 2} scale={[1.9, 3.6, 1]}>
      <circleGeometry args={[1, 28]} />
      <meshBasicMaterial color="#11171a" transparent opacity={0.22} depthWrite={false} />
    </mesh>
  );
}

/* The model came with a carmaker-like badge and a scrambled plate baked into its
   texture. Both are painted out in our copy of the file. Penny's coin and a clean
   plate go in their place.
   Positions are in the model's own units, measured off the mesh.
   alphaTest, not blending: place() switches `transparent` off between fades. */
function Badge() {
  const coin = useTexture("/brand/penny-badge.webp", (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  });
  return (
    <mesh position={[0.0028, -0.0033, 0.4905]}>
      <planeGeometry args={[0.062, 0.062]} />
      <meshBasicMaterial map={coin} alphaTest={0.5} />
    </mesh>
  );
}

function Plate() {
  const face = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 136;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);

  useEffect(() => {
    let live = true;
    const draw = () => {
      if (!live) return;
      const c = face.image as HTMLCanvasElement;
      const g = c.getContext("2d")!;
      g.fillStyle = "#efece2";
      g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = "#17181b";
      g.lineWidth = 8;
      g.strokeRect(8, 8, c.width - 16, c.height - 16);
      g.fillStyle = "#17181b";
      g.font = '700 88px "Clash Display", sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("PENNY", c.width / 2, c.height / 2 + 5);
      face.needsUpdate = true;
    };
    document.fonts.load('700 88px "Clash Display"').then(draw, draw);
    return () => {
      live = false;
      face.dispose();
    };
  }, [face]);

  return (
    <group position={[0, -0.1126, -0.467]} rotation-y={Math.PI}>
      <mesh rotation-x={0.265}>
        <planeGeometry args={[0.108, 0.0287]} />
        <meshBasicMaterial map={face} />
      </mesh>
    </group>
  );
}

function place(
  g: THREE.Group | null,
  t: number,
  here: number,
  cfg: { C: number; Tr: number; off: number; zA: number; zB: number }
) {
  if (!g) return;
  const tt = (((t + cfg.off) % cfg.C) + cfg.C) % cfg.C;
  if (tt > cfg.Tr) {
    g.visible = false;
    return;
  }
  g.visible = true;
  const k = tt / cfg.Tr;
  g.position.z = cfg.zA + k * (cfg.zB - cfg.zA);
  const fade = Math.min(1, here, k / 0.08, (1 - k) / 0.2);
  const fading = fade < 0.999;
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m && "opacity" in m) {
      m.transparent = fading;
      (m as THREE.MeshStandardMaterial).opacity = fade;
      // Keep writing depth even while fading. Disabling depthWrite here was the
      // bug: with no self-occlusion the translucent body stopped hiding its own
      // interior, so the front "faded to X-ray" and you saw the seats through it.
      // With depthWrite on, the nearest surface always wins the depth test, so
      // the bus reads as a clean dissolve into the background instead.
      m.depthWrite = true;
      // the coin is cut out by alphaTest, which compares after opacity: keep the
      // two in step or the coin blinks off halfway through the fade
      if (m.alphaTest > 0) m.alphaTest = Math.max(0.01, fade * 0.5);
    }
  });
}

export default function Danfo({ reduce = false }: { reduce?: boolean }) {
  const { scene } = useGLTF("/danfo-3d.glb");

  // One independent clone per bus — own materials (so per-bus fade can't bleed),
  // flattened so the Tripo PBR sits in the flat scene.
  const [comingScene, goingScene] = useMemo(() => {
    const make = () => {
      const c = scene.clone(true);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.metalness = 0;
          mat.roughness = 1;
          m.material = mat;
        }
      });
      return c;
    };
    return [make(), make()];
  }, [scene]);

  const coming = useRef<THREE.Group>(null);
  const going = useRef<THREE.Group>(null);

  const since = useRef<number | null>(null);

  useFrame(({ clock }) => {
    // the bridge has been up for a while by now, so the vans count from when they came
    const age = clock.elapsedTime - (since.current ??= clock.elapsedTime);
    const t = (reduce ? 7 : age) * SPEED, here = Math.min(1, age / ARRIVE);
    place(coming.current, t, here, { C: 16, Tr: 12.5, off: 1.5, zA: FAR, zB: NEAR });
    place(going.current, t, here, { C: 18.5, Tr: 12, off: 9, zA: NEAR, zB: FAR });
  });

  return (
    <>
      {/* left carriageway: oncoming — front toward the camera */}
      <group ref={coming} position={[-3.6, 0, FAR]}>
        <ContactShadow />
        <group scale={SCALE} position={[0, BASE_Y, 0]}>
          <primitive object={comingScene} />
          <Badge />
        </group>
      </group>
      {/* right carriageway: departing — back toward the camera */}
      <group ref={going} position={[3.6, 0, NEAR]}>
        <ContactShadow />
        <group scale={SCALE} position={[0, BASE_Y, 0]} rotation-y={Math.PI}>
          <primitive object={goingScene} />
          <Plate />
        </group>
      </group>
    </>
  );
}
