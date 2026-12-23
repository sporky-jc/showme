// Scribbles naps when the student has been away for a while, and wakes when
// they come back. This says whether he's asleep; his live view shows it, and
// its model stretches by itself when his sleep ends (model/model.ts).
import { useEffect, useState } from "react";

// How long with no sign of the student before he falls asleep
export const NAP_AFTER = 2 * 60_000;

const SIGNS = ["pointermove", "pointerdown", "click", "keydown", "scroll"];

// `on`: he may nap. Turning it off wakes him.
export function useNap(on: boolean): boolean {
  // "waking" still counts as asleep: the model stretches only if it has seen
  // him sleep, so that has to reach the page before he's awake
  const [nap, setNap] = useState<"awake" | "asleep" | "waking">("awake");

  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    const sleep = () => setNap("asleep");
    let timer = window.setTimeout(sleep, NAP_AFTER);
    const here = () => {
      if (document.hidden) return;
      // A device that slept stopped the timer too, so look at the clock
      const away = Date.now() - last >= NAP_AFTER;
      setNap((now) => (now === "asleep" || away ? "waking" : now));
      last = Date.now();
      window.clearTimeout(timer);
      timer = window.setTimeout(sleep, NAP_AFTER);
    };
    SIGNS.forEach((sign) => window.addEventListener(sign, here, { passive: true }));
    document.addEventListener("visibilitychange", here);
    return () => {
      window.clearTimeout(timer);
      SIGNS.forEach((sign) => window.removeEventListener(sign, here));
      document.removeEventListener("visibilitychange", here);
      setNap("awake");
    };
  }, [on]);

  useEffect(() => {
    if (nap !== "waking") return;
    const timer = window.setTimeout(() => setNap("awake"));
    return () => window.clearTimeout(timer);
  }, [nap]);

  return on && nap !== "awake";
}
