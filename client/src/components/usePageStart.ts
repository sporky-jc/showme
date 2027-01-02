import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";

const SITE = "Show ME";

// What the browser's tab says for each page, by the first part of its
// address. A page not here keeps the title there is, or sets its own.
const TITLES = new Map([
  ["", SITE],
  ["start", SITE],
  ["login", SITE],
  ...[
    ["admin", "Teacher"],
    ["gallery", "Gallery"],
    ["about", "About"],
    ["mysentences", "My sentences"],
    ["write", "Write"],
    ["frame", "Pick a frame"],
    ["films", "Films"],
    ["sets", "Pick your set"],
    ["quiz", "Quiz"],
    ["mykids", "My kids"],
    ["privacy", "Privacy"],
    ["terms", "Terms"],
  ].map(([page, name]): [string, string] => [page, `${name} - ${SITE}`]),
]);

// How long a page may take to load and still be put back where it was left
const RETURN_WITHIN_MS = 5000;

// At once: the site scrolls smoothly (Bootstrap), and a slide is seen, and
// is cut short by the next move
const jumpTo = (top: number) => {
  window.scrollTo({ top, left: 0, behavior: "instant" });
};

// Scrolls back to `place`. The page may still be loading, and too short to
// reach it: tries again each time it grows, until it's there, the time is up,
// or the reader moves the page themselves. Then `over` is called. Returns how
// to give up.
function returnTo(place: number, over: () => void) {
  const stops = ["wheel", "touchstart", "pointerdown", "keydown"];
  const go = () => {
    jumpTo(place);
    if (Math.abs(window.scrollY - place) < 2) stop();
  };
  const grows = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(go);
  const timer = setTimeout(stop, RETURN_WITHIN_MS);
  function stop() {
    grows?.disconnect();
    clearTimeout(timer);
    over();
    stops.forEach((name) => window.removeEventListener(name, stop, true));
  }
  stops.forEach((name) => window.addEventListener(name, stop, { capture: true, passive: true }));
  grows?.observe(document.body);
  go();
  return stop;
}

// The app moves from page to page without loading a new one, so it does two
// things the browser would have done: a page opened by a link starts at its
// top, not as far down as the last one was (Back goes to where it was), and
// the tab is named after it. `checkIn`: how many sentences a teacher
// should check in on, first in the title so it's seen from another tab.
export function usePageStart(checkIn: number) {
  const { pathname, key } = useLocation();
  const how = useNavigationType();
  // How far down each visited page was left
  const places = useRef(new Map<string, number>());
  const now = useRef({ pathname, key });
  // On the way back to a page's place, half way isn't where it was left
  const returning = useRef(false);
  useEffect(() => {
    const scrolled = () => {
      if (!returning.current) places.current.set(now.current.key, window.scrollY);
    };
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => window.removeEventListener("scroll", scrolled);
  }, []);
  // (Before the browser draws the new page, so its scrolling is never taken
  // for the last one's)
  useLayoutEffect(() => {
    const moved = now.current.pathname !== pathname;
    now.current = { pathname, key };
    if (!moved) {
      // The same page again, under a new key
      places.current.set(key, window.scrollY);
      return;
    }
    if (how !== "POP") return jumpTo(0);
    const place = places.current.get(key);
    if (!place) return;
    returning.current = true;
    return returnTo(place, () => {
      returning.current = false;
    });
  }, [pathname, key, how]);

  const title = TITLES.get(pathname.split("/")[1].toLowerCase());
  useEffect(() => {
    if (title) document.title = checkIn > 0 ? `(${checkIn}) ${title}` : title;
  }, [title, checkIn]);
}
