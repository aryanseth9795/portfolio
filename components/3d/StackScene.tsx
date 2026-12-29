"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Html, Lightformer, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { useMode } from "@/components/mode/ModeProvider";
import { useOnStage } from "@/lib/useWebGL";

/*  ───────────────────────────────────────────────────
    Default mode's hero object: "full stack", literally.

    Four ceramic layers, from interface down to data, with
    requests travelling through them and back.

    - Drag turns it; the cursor leans it.
    - Hovering a layer, or focusing its label, opens the
      stack around that layer.
    - Scrolling away spreads the layers apart.

    Motion runs from one useFrame through refs. The loop
    stops off screen and in background tabs, and draws a
    single settled frame under reduced motion.
    ─────────────────────────────────────────────────── */

const IVORY = "#e9e4da";
const INK = "#1b1b21";
const INDIGO = "#6366f1";

const SIZE = 2.5;
const THICK = 0.15;
const TOP = THICK / 2;
const GAP = 1;
/** Half the stack's width when its corner faces the viewer, plus a margin. */
const HALF = 2.02;
const LABEL_X = 2;
/** Matches .stack-label's width in globals.css. */
const LABEL_PX = 200;

/** Every technology here also appears in lib/data.ts. */
const LAYERS = [
  { name: "Interface", tech: "React, Next.js, React Native" },
  { name: "API", tech: "Node.js, Express, FastAPI" },
  { name: "Agents", tech: "LangGraph, LangChain, RAG" },
  { name: "Data", tech: "PostgreSQL, MongoDB, Redis" },
];
const N = LAYERS.length;

/** Vertical routes the requests take, near three of the corners. */
const ROUTES: { x: number; z: number; offset: number; speed: number }[] = [
  { x: 1.02, z: 1.02, offset: 0, speed: 0.17 },
  { x: -1.02, z: 1.02, offset: 0.37, speed: 0.13 },
  { x: 1.02, z: -1.02, offset: 0.71, speed: 0.15 },
];

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Overshoots slightly, so each layer lands with a little weight. */
const settle = (t: number) => {
  const c = 1.25;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

/* ─── What sits on each layer ─── */

type Accent = THREE.MeshStandardMaterial;
type V3 = [number, number, number];

function Block({
  at,
  size,
  accent,
  color = INK,
}: {
  at: V3;
  size: V3;
  accent?: Accent;
  color?: string;
}) {
  return (
    <mesh position={at} material={accent} castShadow receiveShadow>
      <boxGeometry args={size} />
      {!accent && <meshStandardMaterial color={color} roughness={0.55} />}
    </mesh>
  );
}

/** A browser window and a phone. */
function InterfaceTop({ accent }: { accent: Accent }) {
  return (
    <group position={[0, TOP, 0]}>
      <Block at={[-0.28, 0.03, 0]} size={[1.4, 0.06, 1.5]} />
      <Block at={[-0.28, 0.075, -0.6]} size={[1.24, 0.04, 0.14]} accent={accent} />
      <Block at={[-0.6, 0.075, 0.13]} size={[0.6, 0.04, 1.04]} color="#d8d3c8" />
      <Block at={[0.08, 0.075, -0.14]} size={[0.52, 0.04, 0.5]} color="#8b8a92" />
      <Block at={[0.08, 0.075, 0.42]} size={[0.52, 0.04, 0.46]} color="#8b8a92" />
      <Block at={[0.78, 0.03, 0.3]} size={[0.44, 0.06, 0.9]} />
      <Block at={[0.78, 0.075, 0.2]} size={[0.32, 0.04, 0.5]} color="#d8d3c8" />
      <Block at={[0.78, 0.075, 0.6]} size={[0.32, 0.04, 0.12]} accent={accent} />
    </group>
  );
}

/** Parallel routes, each ending in a live port. */
function ApiTop({ accent }: { accent: Accent }) {
  const lengths = [1.5, 1.05, 1.7, 0.85, 1.35];
  return (
    <group position={[0, TOP, 0]}>
      {lengths.map((len, i) => {
        const z = -0.72 + i * 0.36;
        return (
          <group key={i}>
            <Block at={[-0.85 + len / 2, 0.045, z]} size={[len, 0.09, 0.15]} />
            <Block
              at={[-0.85 + len + 0.13, 0.045, z]}
              size={[0.13, 0.09, 0.15]}
              accent={accent}
            />
          </group>
        );
      })}
    </group>
  );
}

/** Five connected nodes, like JobberAI's own graph. */
function AgentsTop({ accent }: { accent: Accent }) {
  const nodes: [number, number][] = [
    [-0.8, -0.5],
    [-0.35, 0.6],
    [0.1, -0.35],
    [0.45, 0.72],
    [0.85, -0.1],
  ];
  return (
    <group position={[0, TOP, 0]}>
      {nodes.slice(1).map(([x, z], i) => {
        const [px, pz] = nodes[i];
        const length = Math.hypot(x - px, z - pz);
        return (
          <mesh
            key={i}
            material={accent}
            position={[(x + px) / 2, 0.05, (z + pz) / 2]}
            rotation={[0, -Math.atan2(z - pz, x - px), 0]}
          >
            <boxGeometry args={[length, 0.035, 0.05]} />
          </mesh>
        );
      })}
      {nodes.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.1, z]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.19, 0.2, 40]} />
          <meshStandardMaterial color={INK} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/** Three stores, built from stacked discs. */
function DataTop({ accent }: { accent: Accent }) {
  const stores: [number, number, number, number][] = [
    [-0.5, -0.45, 0.42, 3],
    [0.55, -0.35, 0.34, 2],
    [0.1, 0.55, 0.38, 3],
  ];
  return (
    <group position={[0, TOP, 0]}>
      {stores.map(([x, z, r, count], s) => (
        <group key={s} position={[x, 0, z]}>
          {Array.from({ length: count }, (_, i) => (
            <group key={i} position={[0, 0.065 + i * 0.15, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[r, r, 0.11, 48]} />
                <meshStandardMaterial color={INK} roughness={0.5} />
              </mesh>
              {i < count - 1 && (
                <mesh position={[0, 0.075, 0]} material={accent}>
                  <cylinderGeometry args={[r * 0.93, r * 0.93, 0.045, 48]} />
                </mesh>
              )}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

const TOPS = [InterfaceTop, ApiTop, AgentsTop, DataTop];

/* ─── The stack ─── */

interface StackProps {
  active: number | null;
  setActive: (i: number | null) => void;
  still: boolean;
  /** Accumulated drag, in radians. Owned by the DOM wrapper. */
  drag: React.RefObject<number>;
}

function Stack({ active, setActive, still, drag }: StackProps) {
  const lean = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const slabs = useRef<(THREE.Group | null)[]>([]);
  const labels = useRef<(THREE.Group | null)[]>([]);
  const bodies = useRef<(THREE.MeshPhysicalMaterial | null)[]>([]);
  const wires = useRef<(THREE.Mesh | null)[]>([]);
  const pulses = useRef<(THREE.Mesh | null)[]>([]);

  // Fit the stack and its fixed-size labels to whatever column they are in.
  const { width, factor } = useThree((s) => s.viewport);
  const fit = Math.min(1, (width - LABEL_PX / factor) / (HALF + LABEL_X));

  const age = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const spread = useRef(0);
  const ys = useRef(LAYERS.map((_, i) => (1.5 - i) * GAP));

  const accents = useMemo(
    () =>
      LAYERS.map(
        () =>
          new THREE.MeshStandardMaterial({
            color: INDIGO,
            emissive: INDIGO,
            emissiveIntensity: 0.4,
            roughness: 0.4,
          }),
      ),
    [],
  );
  useEffect(() => () => accents.forEach((m) => m.dispose()), [accents]);

  const tones = useMemo(
    () => ({ on: new THREE.Color(IVORY), off: new THREE.Color("#8f8b85") }),
    [],
  );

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
    const dt = Math.min(rawDelta, 0.05);
    age.current += dt;
    const t = still ? 10 : age.current;
    const time = still ? 0 : state.clock.elapsedTime;
    const damp = (from: number, to: number, speed: number) =>
      still ? to : THREE.MathUtils.damp(from, to, speed, dt);

    const scrolled = still ? 0 : clamp01(window.scrollY / window.innerHeight);
    spread.current = damp(spread.current, scrolled, 7);
    const s = spread.current;

    if (lean.current) {
      lean.current.rotation.x = damp(
        lean.current.rotation.x,
        0.42 + pointer.current.y * 0.12 - s * 0.22,
        5,
      );
    }
    if (spin.current) {
      spin.current.rotation.y = damp(
        spin.current.rotation.y,
        Math.PI / 4 +
          pointer.current.x * 0.3 +
          Math.sin(time * 0.35) * 0.07 +
          s * 0.9 +
          drag.current,
        6,
      );
    }

    // Where each layer rests, given the scroll and the open layer.
    for (let i = 0; i < N; i++) {
      const open =
        active === null || i === active ? 0 : i < active ? 0.26 : -0.26;
      const target = (1.5 - i) * (GAP + s * 0.42) + open;
      ys.current[i] = damp(ys.current[i], target, 9);

      // Built from the bottom up: data first, interface last.
      const p = clamp01((t - 0.15 - (N - 1 - i) * 0.17) / 0.75);
      const slab = slabs.current[i];
      if (slab) {
        slab.visible = p > 0;
        slab.position.y = ys.current[i] + (1 - settle(p)) * 1.7;
        slab.scale.setScalar(0.72 + 0.28 * settle(p));
      }
      labels.current[i]?.position.setY(
        ys.current[i] * Math.cos(lean.current?.rotation.x ?? 0),
      );

      const body = bodies.current[i];
      if (body) {
        body.color.lerp(
          active === null || active === i ? tones.on : tones.off,
          still ? 1 : 1 - Math.exp(-9 * dt),
        );
      }
    }

    // Requests go down the stack and come back up. A layer lights as one lands.
    const lit = [0, 0, 0, 0];
    const running = clamp01((t - 1.3) / 0.6);
    ROUTES.forEach((route, r) => {
      const cycle = (time * route.speed + route.offset) % 1;
      const u = (cycle < 0.5 ? cycle * 2 : 2 - cycle * 2) * (N - 1);
      const from = Math.min(N - 2, Math.floor(u));
      const f = THREE.MathUtils.smootherstep(u - from, 0, 1);
      const y = THREE.MathUtils.lerp(ys.current[from], ys.current[from + 1], f);
      const at = from + f;
      for (let i = 0; i < N; i++) {
        lit[i] = Math.max(lit[i], 1 - Math.abs(at - i) / 0.22);
      }
      const pulse = pulses.current[r];
      if (pulse) {
        pulse.position.set(route.x, y, route.z);
        pulse.scale.setScalar(still ? 0 : running);
      }
      const wire = wires.current[r];
      if (wire) {
        const height = ys.current[0] - ys.current[N - 1];
        wire.position.y = (ys.current[0] + ys.current[N - 1]) / 2;
        wire.scale.y = Math.max(0.001, height * running);
      }
    });
    accents.forEach((m, i) => {
      const target =
        0.35 + Math.max(0, lit[i]) * 1.5 * running + (active === i ? 1.3 : 0);
      m.emissiveIntensity = damp(m.emissiveIntensity, target, 8);
    });
  });

  return (
    <group
      scale={fit}
      position={[
        // Centre the pair: stack on the left, labels on the right.
        (-LABEL_X * fit - LABEL_PX / factor + HALF * fit) / 2,
        0,
        0,
      ]}
    >
      <group ref={lean} rotation={[0.42, 0, 0]}>
        <group ref={spin} rotation={[0, Math.PI / 4, 0]}>
          {LAYERS.map((layer, i) => {
            const Top = TOPS[i];
            return (
              <group
                key={layer.name}
                ref={(el) => {
                  slabs.current[i] = el;
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setActive(i);
                }}
                onPointerOut={() => setActive(null)}
              >
                <RoundedBox
                  args={[SIZE, THICK, SIZE]}
                  radius={0.065}
                  smoothness={5}
                  castShadow
                  receiveShadow
                >
                  <meshPhysicalMaterial
                    ref={(el) => {
                      bodies.current[i] = el;
                    }}
                    color={IVORY}
                    roughness={0.5}
                    clearcoat={0.35}
                    clearcoatRoughness={0.4}
                  />
                </RoundedBox>
                <Top accent={accents[i]} />
              </group>
            );
          })}

          {ROUTES.map((route, r) => (
            <group key={r}>
              <mesh
                ref={(el) => {
                  wires.current[r] = el;
                }}
                position={[route.x, 0, route.z]}
                raycast={() => null}
              >
                <cylinderGeometry args={[0.009, 0.009, 1, 6]} />
                <meshBasicMaterial color={INDIGO} transparent opacity={0.55} />
              </mesh>
              <mesh
                ref={(el) => {
                  pulses.current[r] = el;
                }}
                raycast={() => null}
              >
                <sphereGeometry args={[0.06, 20, 20]} />
                <meshBasicMaterial color="#c3c5ff" toneMapped={false} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* Labels keep to one straight column: they follow the height of the
          layers, not the turn or the lean. */}
      {LAYERS.map((layer, i) => (
        <group
          key={layer.name}
          ref={(el) => {
            labels.current[i] = el;
          }}
          position={[LABEL_X, (1.5 - i) * GAP, 0]}
        >
          <Html zIndexRange={[5, 0]} style={{ transform: "translateY(-50%)" }}>
            <button
              type="button"
              className="stack-label"
              data-state={
                active === null ? "rest" : active === i ? "on" : "off"
              }
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <strong>{layer.name}</strong>
              <span>{layer.tech}</span>
            </button>
          </Html>
        </group>
      ))}
    </group>
  );
}

export default function StackScene() {
  const { reducedMotion } = useMode();
  const host = useRef<HTMLDivElement>(null);
  const onStage = useOnStage(host);
  const [active, setActive] = useState<number | null>(null);
  const drag = useRef(0);
  const grab = useRef<number | null>(null);

  return (
    <div
      ref={host}
      className="stack-scene"
      onPointerDown={(e) => {
        if (reducedMotion || (e.target as HTMLElement).closest("button")) return;
        grab.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (grab.current === null) return;
        drag.current += (e.clientX - grab.current) * 0.009;
        grab.current = e.clientX;
      }}
      onPointerUp={() => {
        grab.current = null;
      }}
      onPointerCancel={() => {
        grab.current = null;
      }}
    >
      <Canvas
        shadows="percentage"
        camera={{ position: [0, 0, 13], fov: 26 }}
        dpr={[1, 1.75]}
        frameloop={onStage && !reducedMotion ? "always" : "demand"}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={0.35} />
        <directionalLight
          position={[-3.5, 7, 5]}
          intensity={2.3}
          color="#fff6e8"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0005}
          shadow-normalBias={0.05}
          shadow-camera-left={-3.6}
          shadow-camera-right={3.6}
          shadow-camera-top={3.6}
          shadow-camera-bottom={-3.6}
        />
        <pointLight position={[3, -1.5, 3]} intensity={14} color={INDIGO} />
        <Environment resolution={128} frames={1}>
          <Lightformer
            intensity={1.6}
            position={[0, 5, 3]}
            scale={[7, 3, 1]}
            target={[0, 0, 0]}
          />
          <Lightformer
            intensity={1.1}
            color="#a5a8ff"
            position={[5, 0, 2]}
            scale={[3, 5, 1]}
            target={[0, 0, 0]}
          />
        </Environment>
        <Stack
          active={active}
          setActive={setActive}
          still={reducedMotion}
          drag={drag}
        />
      </Canvas>
    </div>
  );
}
