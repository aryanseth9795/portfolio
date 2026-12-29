"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { useOnStage } from "@/lib/useWebGL";

/*  ───────────────────────────────────────────────────
    The hero reactor, as real geometry.

    - Assembles: twelve coils fly in and seat one by one,
      then the core ignites.
    - Tilts toward the cursor.
    - Comes apart along its axis as the hero scrolls away,
      like an exploded engineering drawing.
    - Locks (rim contracts, turns red) with the primary CTA.

    All motion is driven from one useFrame through refs, so
    nothing here re-renders React while it moves. The loop
    stops when the hero is off screen or the tab is hidden.
    ─────────────────────────────────────────────────── */

const GOLD = "#e8b23a";
const RED = "#ff2440";
const ARC = "#4fc3f7";

const COILS = 12;
const TICKS = 60;
const COIL_STAGGER = 0.075;
const COIL_TRAVEL = 0.75;
const IGNITE_AT = COILS * COIL_STAGGER + COIL_TRAVEL - 0.1;
const ASSEMBLY_END = IGNITE_AT + 1;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

/** A solid, beveled slice of a ring, centred on the +x axis. */
function ringSlice(
  inner: number,
  outer: number,
  angle: number,
  depth: number,
  bevel: number,
) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, -angle / 2, angle / 2, false);
  shape.absarc(0, 0, inner, angle / 2, -angle / 2, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** The lit face of the core: glow falloff plus the monogram. */
function drawCore(fontFamily: string) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;

  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, "#8fdcff");
  g.addColorStop(0.3, "#2f9fd4");
  g.addColorStop(0.7, "#0b4560");
  g.addColorStop(1, "#04131c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(190, 236, 255, 0.35)";
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 11]);
  ctx.beginPath();
  ctx.arc(c, c, 188, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 158px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AS", c, c + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Light spill around the core. A sprite, not a bloom pass: postprocessing
 * cannot composite over the page and shows the canvas edge as a rectangle.
 */
function drawHalo() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, "rgba(79, 195, 247, 0.25)");
  g.addColorStop(0.4, "rgba(79, 195, 247, 0.3)");
  g.addColorStop(0.5, "rgba(120, 214, 255, 0.62)");
  g.addColorStop(0.58, "rgba(79, 195, 247, 0.24)");
  g.addColorStop(0.78, "rgba(79, 195, 247, 0.06)");
  g.addColorStop(1, "rgba(79, 195, 247, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Draws once with a fallback face, then again when Orbitron is ready. */
function useCoreTexture() {
  const invalidate = useThree((s) => s.invalidate);
  const [texture, setTexture] = useState(() => drawCore("sans-serif"));

  useEffect(() => {
    let live = true;
    const family =
      getComputedStyle(document.body)
        .getPropertyValue("--font-display-iron")
        .trim() || "sans-serif";
    document.fonts
      .load(`800 158px ${family}`, "AS")
      .then(() => {
        if (!live) return;
        setTexture(drawCore(family));
        invalidate();
      })
      .catch(() => {
        // The fallback face is already on screen.
      });
    return () => {
      live = false;
    };
  }, [invalidate]);

  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

interface ReactorProps {
  start: boolean;
  locked: boolean;
  still: boolean;
}

function Reactor({ start, locked, still }: ReactorProps) {
  const root = useRef<THREE.Group>(null);
  const rim = useRef<THREE.Group>(null);
  const plate = useRef<THREE.Group>(null);
  const coilRing = useRef<THREE.Group>(null);
  const coils = useRef<(THREE.Group | null)[]>([]);
  const core = useRef<THREE.Group>(null);
  const coreFace = useRef<THREE.MeshBasicMaterial>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const tickMat = useRef<THREE.MeshBasicMaterial>(null);
  const ticks = useRef<THREE.InstancedMesh>(null);

  const clock = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const explode = useRef(0);
  const lock = useRef(0);

  const coreTexture = useCoreTexture();
  const haloTexture = useMemo(() => drawHalo(), []);
  useEffect(() => () => haloTexture.dispose(), [haloTexture]);

  const geo = useMemo(
    () => ({
      coil: ringSlice(1.16, 1.46, (24 * Math.PI) / 180, 0.26, 0.028),
      clamp: ringSlice(1.12, 1.5, (3 * Math.PI) / 180, 0.32, 0.012),
      plate: ringSlice(1.02, 1.58, Math.PI * 1.9999, 0.05, 0.02),
    }),
    [],
  );
  useEffect(
    () => () => Object.values(geo).forEach((g) => g.dispose()),
    [geo],
  );

  const colors = useMemo(
    () => ({ gold: new THREE.Color(GOLD), red: new THREE.Color(RED) }),
    [],
  );

  // Seat the tick marks around the rim once.
  useEffect(() => {
    const mesh = ticks.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < TICKS; i++) {
      const a = (i / TICKS) * Math.PI * 2;
      const major = i % 5 === 0;
      const r = major ? 1.81 : 1.84;
      o.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      o.rotation.z = a;
      o.scale.set(major ? 0.12 : 0.06, major ? 0.016 : 0.009, 0.01);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  useEffect(() => {
    if (still) return;
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [still]);

  useFrame((state, rawDelta) => {
    // A backgrounded tab returns with one huge delta; do not jump.
    const dt = Math.min(rawDelta, 0.05);
    if (start && clock.current < ASSEMBLY_END) clock.current += dt;
    const t = still ? ASSEMBLY_END : clock.current;
    const time = still ? 0 : state.clock.elapsedTime;

    const scrolled = still ? 0 : clamp01(window.scrollY / window.innerHeight);
    const damp = (from: number, to: number, speed: number) =>
      still ? to : THREE.MathUtils.damp(from, to, speed, dt);

    explode.current = damp(explode.current, scrolled, 7);
    lock.current = damp(lock.current, locked ? 1 : 0, 12);
    const e = explode.current;

    if (root.current) {
      root.current.rotation.y = damp(
        root.current.rotation.y,
        pointer.current.x * 0.38 - 0.22 - e * 0.95,
        5,
      );
      root.current.rotation.x = damp(
        root.current.rotation.x,
        pointer.current.y * 0.26 + 0.1 + e * 0.25,
        5,
      );
    }

    if (rim.current) {
      const appear = easeOut(clamp01(t / 0.9));
      rim.current.scale.setScalar(
        (1.25 - 0.25 * appear) * (1 - lock.current * 0.055),
      );
      rim.current.position.z = -e * 1.1;
      rim.current.rotation.z = -time * 0.06;
    }
    if (plate.current) plate.current.position.z = -0.17 - e * 0.55;
    if (coilRing.current) coilRing.current.rotation.z = time * 0.045;

    coils.current.forEach((coil, i) => {
      if (!coil) return;
      const p = easeOut(clamp01((t - i * COIL_STAGGER) / COIL_TRAVEL));
      const away = 1 - p;
      coil.visible = p > 0.001;
      coil.position.x = away * 1.9 + e * 0.34;
      coil.position.z = away * 2.4 + e * 0.35;
      coil.rotation.x = away * 3.2 + e * 0.5;
      coil.rotation.y = away * 1.4;
    });

    // Ignition stutters like a tube light, then holds with a slow breath.
    const k = clamp01((t - IGNITE_AT) / 0.8);
    const stutter = k < 1 ? k * (0.6 + 0.4 * Math.sin(k * 38)) : 1;
    const power = clamp01(stutter) * (1 + Math.sin(time * 1.7) * 0.06);
    if (core.current) core.current.position.z = e * 1.25;
    if (coreFace.current) {
      coreFace.current.color.setScalar(0.07 + power * 1.05);
    }
    if (glow.current) {
      glow.current.color.set(ARC).multiplyScalar(0.08 + power * 1.25);
    }
    if (light.current) light.current.intensity = power * 3.2;
    if (halo.current) halo.current.opacity = power * 0.85;

    if (tickMat.current) {
      tickMat.current.color
        .copy(colors.gold)
        .lerp(colors.red, lock.current)
        .multiplyScalar(0.75 + lock.current * 0.9);
    }
  });

  return (
    <group ref={root} rotation={[0.1, -0.22, 0]}>
      {/* Rim and scale */}
      <group ref={rim}>
        <mesh>
          <torusGeometry args={[1.93, 0.022, 12, 120]} />
          <meshStandardMaterial
            color="#8a7a55"
            metalness={1}
            roughness={0.32}
          />
        </mesh>
        <instancedMesh ref={ticks} args={[undefined, undefined, TICKS]}>
          <boxGeometry />
          <meshBasicMaterial ref={tickMat} color={GOLD} />
        </instancedMesh>
      </group>

      {/* Backing plate */}
      <group ref={plate} position={[0, 0, -0.17]}>
        <mesh geometry={geo.plate}>
          <meshStandardMaterial
            color="#3a3f4c"
            metalness={0.95}
            roughness={0.42}
          />
        </mesh>
      </group>

      {/* Coils */}
      <group ref={coilRing}>
        {Array.from({ length: COILS }, (_, i) => (
          <group key={i} rotation={[0, 0, (i / COILS) * Math.PI * 2]}>
            <group
              ref={(el) => {
                coils.current[i] = el;
              }}
            >
              <mesh geometry={geo.coil}>
                <meshStandardMaterial
                  color={GOLD}
                  metalness={1}
                  roughness={0.34}
                />
              </mesh>
              {[-0.1, 0.1].map((a) => (
                <mesh key={a} geometry={geo.clamp} rotation={[0, 0, a]}>
                  <meshStandardMaterial
                    color="#5b4420"
                    metalness={1}
                    roughness={0.38}
                  />
                </mesh>
              ))}
            </group>
          </group>
        ))}
      </group>

      {/* Core */}
      <group ref={core}>
        <mesh position={[0, 0, 0.02]}>
          <circleGeometry args={[0.92, 72]} />
          <meshBasicMaterial
            ref={coreFace}
            map={coreTexture}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.08]}>
          <cylinderGeometry args={[0.97, 0.9, 0.18, 72, 1, true]} />
          <meshStandardMaterial
            color="#4a4e5a"
            metalness={1}
            roughness={0.3}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <torusGeometry args={[0.97, 0.026, 14, 110]} />
          <meshBasicMaterial ref={glow} color={ARC} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.04]}>
          <planeGeometry args={[3.9, 3.9]} />
          <meshBasicMaterial
            ref={halo}
            map={haloTexture}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        <pointLight ref={light} color="#a9e2ff" position={[0, 0, 0.75]} distance={5} />
      </group>
    </group>
  );
}

/** Studio strips for the metal to reflect. Local, so no HDR download. */
function Studio() {
  return (
    <Environment resolution={256} frames={1}>
      {/* Key: a softbox behind the camera, so faces turned toward the viewer
          have something bright to reflect. Offset, so tilting moves the sheen. */}
      <Lightformer
        intensity={2.6}
        color="#fff1d6"
        position={[-2.5, 3, 6]}
        scale={[6, 4, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        intensity={0.9}
        color="#ffe2b8"
        position={[4, -3, 6]}
        scale={[5, 3, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        intensity={5}
        position={[0, 5, 1]}
        scale={[8, 1.2, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        intensity={3}
        color="#ffd9a0"
        position={[-5, 0, 1]}
        scale={[4, 1.4, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        intensity={2}
        color="#ff7a5c"
        position={[3, -5, 1]}
        scale={[6, 0.8, 1]}
        target={[0, 0, 0]}
      />
    </Environment>
  );
}

export default function Reactor3D({ start, locked, still }: ReactorProps) {
  const host = useRef<HTMLDivElement>(null);
  const running = useOnStage(host) && !still;

  return (
    <div ref={host} style={{ position: "absolute", inset: "-12% -8%" }}>
      <Canvas
        camera={{ position: [0, 0, 7.4], fov: 40 }}
        dpr={[1, 1.75]}
        frameloop={running ? "always" : "demand"}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
        style={{ background: "transparent", pointerEvents: "none" }}
      >
        <ambientLight intensity={0.25} />
        <directionalLight position={[-3, 4, 5]} intensity={1.6} color="#fff0d8" />
        <Studio />
        <Reactor start={start} locked={locked} still={still} />
      </Canvas>
    </div>
  );
}
