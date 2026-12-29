"use client";

import { useEffect, useRef } from "react";
import { useMode } from "@/components/mode/ModeProvider";

const SPACING = 42;
const RADIUS = 190;

/** How far dots spread as the surface rises under the cursor. */
const BULGE = 0.42;

/**
 * Default mode's ambient layer. Canvas2D, deliberately no WebGL — default mode
 * must reach first paint without pulling in three.js.
 *
 * A sparse dot grid sits at very low alpha. It behaves like a soft sheet: the
 * cursor raises a dome in it, so nearby dots spread, grow and take the accent. Colors are read from the live token values
 * so the layer tracks the theme.
 */
export default function DotField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { reducedMotion } = useMode();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const root = document.documentElement;
    let raf = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999 };
    // The dome trails the cursor and swells or sinks as it enters or leaves.
    const dome = { x: 0, y: 0, height: 0 };

    const rgb = () => {
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim();
      return value || "#6366f1";
    };
    let accent = rgb();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const present = pointer.x > -9999;
      if (present && dome.height < 0.02) {
        dome.x = pointer.x;
        dome.y = pointer.y;
      }
      if (present) {
        dome.x += (pointer.x - dome.x) * 0.14;
        dome.y += (pointer.y - dome.y) * 0.14;
      }
      dome.height += ((present ? 1 : 0) - dome.height) * 0.08;

      for (let x = SPACING / 2; x < width; x += SPACING) {
        for (let y = SPACING / 2; y < height; y += SPACING) {
          const dx = x - dome.x;
          const dy = y - dome.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < RADIUS) {
            // On the dome: closer to the viewer, so spread, larger, brighter.
            const r = dist / RADIUS;
            const t = (1 - r * r) * dome.height;
            const push = 1 + t * BULGE;
            ctx.globalAlpha = 0.1 + t * 0.5;
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.arc(
              dome.x + dx * push,
              dome.y + dy * push,
              1 + t * 1.5,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          } else {
            ctx.globalAlpha = 0.1;
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(x, y, 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };

    const onPointer = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };

    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };

    resize();
    window.addEventListener("resize", resize);

    if (reducedMotion) {
      // One static frame, no loop and no pointer tracking.
      draw();
    } else {
      window.addEventListener("pointermove", onPointer);
      // pointerleave never fires on window; the root element does get it.
      root.addEventListener("pointerleave", onLeave);
      loop();
    }

    // The accent token changes when the mode does; re-read it periodically
    // rather than on every frame.
    const tokenPoll = window.setInterval(() => {
      accent = rgb();
    }, 1000);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(tokenPoll);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, [reducedMotion]);

  return (
    <div className="canvas-container" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
