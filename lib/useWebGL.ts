import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

let supported: boolean | undefined;

/** WebGL2 can be missing (blocklisted GPU, hardened browser). Checked once. */
function hasWebGL() {
  if (supported === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      supported = Boolean(gl);
      // Browsers cap live contexts; give this one back.
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      supported = false;
    }
  }
  return supported;
}

const never = () => () => {};

/** Assumes support on the server so the fallback never flashes. */
export function useHasWebGL() {
  return useSyncExternalStore(never, hasWebGL, () => true);
}

/** True while the element is on screen and the tab is in front. */
export function useOnStage(ref: RefObject<HTMLElement | null>) {
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) =>
      setOnScreen(entry.isIntersecting),
    );
    io.observe(el);
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ref]);

  return onScreen && tabVisible;
}
