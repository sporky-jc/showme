import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

// On a phone the main links are a bar fixed to the screen's foot (paper.css).
// Its height changes with the phone's text size, when its words need a
// second row. This keeps the page told how tall it is, in --paper-bar-h on
// <html>: the page keeps that much room under its last line, and whatever
// the keyboard moves to scrolls clear of it. A bar over a third of the window
// (a phone on its side, big text) would hide too much, so it is marked tall
// and sits at the end of the page instead.
// It also says whether the window is a phone's (`phone`): the page draws the
// bar after itself then, so Tab and screen readers reach it last, as it's
// seen. Without a media query that can say when it changes (tests), never.
const phoneQuery = "(max-width: 767.98px)";
const watchPhone = () => {
  const query = typeof window.matchMedia === "function" ? window.matchMedia(phoneQuery) : undefined;
  return typeof query?.addEventListener === "function" ? query : undefined;
};

export default function usePhoneBar(): [RefObject<HTMLElement | null>, boolean, boolean] {
  const bar = useRef<HTMLElement>(null);
  const [tall, setTall] = useState(false);
  const [phone, setPhone] = useState(() => Boolean(watchPhone()?.matches));
  // A link that had the keyboard when the bar moves (the window crossed the
  // phone's edge) gives it to the same link in the bar's new place
  const keepFocus = useRef(-1);
  const drawn = useRef(phone);

  useEffect(() => {
    const query = watchPhone();
    if (!query) return;
    const changed = () => {
      if (query.matches === drawn.current) return;
      // Which link, read before the old bar goes
      keepFocus.current = [...(bar.current?.querySelectorAll("a") ?? [])].indexOf(
        document.activeElement as HTMLAnchorElement
      );
      drawn.current = query.matches;
      setPhone(query.matches);
    };
    query.addEventListener("change", changed);
    changed();
    return () => query.removeEventListener("change", changed);
  }, []);

  useLayoutEffect(() => {
    const link = keepFocus.current;
    keepFocus.current = -1;
    if (link >= 0) bar.current?.querySelectorAll("a")[link]?.focus();
  }, [phone]);

  // Watched again whenever the bar is drawn somewhere new
  useEffect(() => {
    const nav = bar.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    // The tallest the window has been at this width: iPhone Safari's toolbar
    // changes the height as the page scrolls, and mustn't flip the bar (so a
    // window made shorter but no narrower keeps its fixed bar)
    let width = 0;
    let tallest = 0;
    const measure = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight);
      const height = nav.getBoundingClientRect().height;
      const atFoot =
        window.matchMedia?.(phoneQuery).matches &&
        !nav.classList.contains("paper-nav__links--away") &&
        height > 0;
      if (atFoot) root.style.setProperty("--paper-bar-h", `${height}px`);
      else root.style.removeProperty("--paper-bar-h");
      setTall(Boolean(atFoot) && height > tallest / 3);
    };
    const watch = new ResizeObserver(measure);
    // The whole box: the home-bar gap is padding, and can change on its own
    watch.observe(nav, { box: "border-box" });
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--paper-bar-h");
    };
  }, [phone]);

  // Turning the phone can make the bar tall while one of its links has focus:
  // the link is now at the page's end, so bring it into sight
  useEffect(() => {
    const focused = document.activeElement;
    if (tall && focused && bar.current?.contains(focused)) focused.scrollIntoView({ block: "center" });
  }, [tall]);

  return [bar, tall, phone];
}
