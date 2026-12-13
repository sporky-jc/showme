import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

// A page's "Loading..." cover is only seen. The top bar's quiet status line
// says "Loading" for screen readers while any cover is up, so each cover
// tells it when it comes up and when it goes. Two at once stay "Loading"
// until both are gone.
const Covers = createContext<(change: number) => void>(() => {});

export const CoversProvider = Covers.Provider;

// For the top bar: how many covers are up, and the function covers call
export const useCoversCount = () => {
  const [count, setCount] = useState(0);
  const change = useCallback((by: number) => setCount((n) => n + by), []);
  return [count, change] as const;
};

// For a cover: tells the status line while `active`, and hides the cover's
// own box (its words and the spinner's picture) from screen readers, so
// "Loading" is heard once. Put the returned ref on the LoadingOverlay.
export const useSayLoading = (active: boolean) => {
  const change = useContext(Covers);
  const cover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    change(1);
    return () => change(-1);
  }, [active, change]);

  useLayoutEffect(() => {
    if (active) cover.current?.querySelector(":scope > ._loading_overlay_overlay")?.setAttribute("aria-hidden", "true");
  }, [active]);

  return cover;
};
