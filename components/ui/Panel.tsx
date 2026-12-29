"use client";

import { motion, useMotionValue, useSpring } from "framer-motion";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { useMode } from "@/components/mode/ModeProvider";

const SPRING = { stiffness: 190, damping: 20 };
/** How far an edge may travel, in px. Wide panels therefore turn less. */
const TRAVEL = 17;

interface PanelProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Lift and brighten on hover. */
  interactive?: boolean;
  /** Per-card accent, e.g. a project's brand color. */
  accent?: string;
}

/**
 * The shared surface. Quiet bordered card in default mode; HUD frame in Iron
 * Man mode.
 *
 * The corner brackets and top accent are always in the DOM and are revealed by
 * --chrome-opacity, so this component never branches on mode and the chrome
 * fades in with the transition instead of popping.
 */
export default function Panel({
  children,
  className = "",
  style,
  interactive = true,
  accent,
}: PanelProps) {
  const { reducedMotion } = useMode();
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const rotateX = useSpring(targetX, SPRING);
  const rotateY = useSpring(targetY, SPRING);

  // Cursor position drives the hover spotlight (CSS variables) and the 3D
  // tilt (motion values), so tracking the pointer never re-renders the panel.
  const onPointerMove = interactive
    ? (e: PointerEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);

        // Touch has no hover to end the tilt with.
        if (reducedMotion || e.pointerType !== "mouse") return;
        const angle = (size: number) =>
          Math.min(7, (Math.atan(TRAVEL / (size / 2)) * 180) / Math.PI);
        targetY.set(((e.clientX - r.left) / r.width - 0.5) * 2 * angle(r.width));
        targetX.set(-((e.clientY - r.top) / r.height - 0.5) * 2 * angle(r.height));
      }
    : undefined;

  return (
    <motion.div
      className={`panel ${interactive ? "panel-interactive" : ""} ${className}`}
      style={
        {
          ...(accent ? { "--panel-accent": accent } : {}),
          ...style,
          ...(interactive
            ? { rotateX, rotateY, transformPerspective: 1000 }
            : {}),
        } as CSSProperties
      }
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        targetX.set(0);
        targetY.set(0);
      }}
      whileHover={interactive ? { y: -3 } : undefined}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="panel-chrome" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {children}
    </motion.div>
  );
}
