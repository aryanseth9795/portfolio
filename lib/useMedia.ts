import { useSyncExternalStore } from "react";

/** Live media query. `server` is what the first, server-matching render uses. */
export function useMedia(query: string, server = false) {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => server,
  );
}
