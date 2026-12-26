// Scribbles, the pencil who coaches students. He is a picture of his 3D model
// (public/scribbles/, made by scripts/scribbles-stills.mjs), one per mood and
// held thing, moved a little with CSS (scribbles.css). "idle" bobs, "happy"
// hops with both arms up, "thinking" sways with thought dots over his head,
// and "worried" (raised brows, a wobbly mouth and a drop of sweat) wobbles
// once, for a sentence that may mean a student needs help. Each mood plays a
// few times, then he holds still; he stands still for anyone whose device
// asks for less motion. He can hold something for the job on each page, and
// react once to something the student just did (see ScribblesReaction).
// Where a page asks for it (`live`), he is the 3D model itself, moving on a
// canvas (ScribblesLive.tsx), unless the device asks for less motion or
// can't draw him: then he is the picture. Where a page lets kids press him
// for a tip (`onPoke`), a real button lies over him, and he nods once per
// press. His motion waits until he is first seen.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import ScribblesLive from "./ScribblesLive";
import type { SenseKey } from "../senses";
import { useNap } from "./useNap";
import type { ScribblesMoves } from "./useScribblesCoach";
import "./scribbles.css";

export type ScribblesMood = "idle" | "happy" | "thinking" | "worried";
export type ScribblesProp = "none" | "note" | "check" | "tape";
// "catch": he nods, he got it (a sentence was just sent). "cheer": one big
// jump, with sparks by his head (a sentence was just approved). Each plays
// once, for about a second. His live view then cheers again with confetti.
export type ScribblesReaction = "catch" | "cheer";

// Written out in full: the production build keeps only the CSS class names
// that appear literally in the code (vite.config.ts), so a name pieced
// together like `scribbles--${mood}` would lose its animation there
const MOOD_CLASS = {
  idle: "scribbles scribbles--idle",
  happy: "scribbles scribbles--happy",
  thinking: "scribbles scribbles--thinking",
  worried: "scribbles scribbles--worried",
} as const;

// Added for one play, in full for the same reason
const REACTION_CLASS = {
  catch: " scribbles--catch",
  cheer: " scribbles--cheer",
} as const;

// The live view moves by itself, so the picture's CSS moods are off for it,
// and for the picture that takes over if it fails (he has already moved)
const LIVE_CLASS = " scribbles--live";

// A button you can press (written out in full, as above)
const POKE_CLASS = " scribbles--poke";
// Pressed: from now on he only nods, until his mood changes
const PRESSED_CLASS = " scribbles--pressed";
// Not seen yet: his motion waits
const UNSEEN_CLASS = " scribbles--unseen";

// The animation of each reaction: when it ends, the reaction is over
const REACTION_END = ["scribbles-gotit", "scribbles-cheer"];

// His pictures are this shape (scripts/scribbles-stills.mjs)
const WIDE = 210;
const TALL = 273;

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
// Whether he may move, following the device's setting as it changes. A
// browser that can't say counts as asking for less.
function useMotionAllowed() {
  const [allowed, setAllowed] = useState(() => !!window.matchMedia && !window.matchMedia(LESS_MOTION).matches);
  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia(LESS_MOTION);
    const update = () => setAllowed(!query.matches);
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return allowed;
}

// Whether at least half of him has been in the window, above the room a page
// keeps for a bar at its foot (as model/model.ts does). Once seen, he stays
// seen. A browser that can't say counts him as seen.
function useSeen(root: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !root.current) return;
    const foot = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
    const watch = new IntersectionObserver(
      (reports) => {
        if (reports.some((report) => report.intersectionRatio >= 0.5)) setSeen(true);
      },
      { rootMargin: `0px 0px ${-foot}px 0px`, threshold: 0.5 }
    );
    watch.observe(root.current);
    return () => watch.disconnect();
  }, [seen, root]);
  return seen;
}

// The 3D model needs WebGL 2
const canDraw3D = () => typeof WebGL2RenderingContext !== "undefined";

function Scribbles({
  mood = "idle",
  prop = "none",
  size = 120,
  decorative = false,
  reaction,
  live = false,
  onPoke,
  hintId,
  moves,
  stickers,
  naps = false,
}: {
  mood?: ScribblesMood;
  prop?: ScribblesProp;
  // Width in pixels
  size?: number;
  // Next to text that already says what he's doing, hide him from screen
  // readers
  decorative?: boolean;
  // Plays once when he first appears. To play it again, draw a new
  // Scribbles (a new `key`).
  reaction?: ScribblesReaction;
  // Be the live 3D model where the device allows it (pages where students
  // spend time with him: at most two on a page)
  live?: boolean;
  // Make him a button: each press calls this (the page changes the words)
  // and plays his "catch" nod, unless a nod or cheer is still playing or
  // the device asks for less motion
  onPoke?: () => void;
  // The id of the words on the page that say what pressing him does
  hintId?: string;
  // Moves for his live view, from useScribblesCoach (the Write page). Only
  // the live view plays them; his picture stays as it is.
  moves?: ScribblesMoves;
  // The sense stickers he has earned. Only his live view wears them, so the
  // page says them in words too.
  stickers?: readonly SenseKey[];
  // Nap when the student has been away for a while, and stretch when they
  // come back. Only his live view does, and only with nothing else to do
  // (the "idle" mood).
  naps?: boolean;
}) {
  const [playing, setPlaying] = useState(reaction);
  const [pressed, setPressed] = useState<ScribblesMood | null>(null);
  if (pressed && pressed !== mood) setPressed(null);
  const root = useRef<HTMLSpanElement>(null);
  const seen = useSeen(root);
  const motionAllowed = useMotionAllowed();
  const [failed, setFailed] = useState(false);
  const showLive = live && motionAllowed && !failed && canDraw3D();
  const asleep = useNap(naps && showLive && mood === "idle");
  // His cheer is over: the live view throws confetti. If he turns into his
  // picture, that's it: he doesn't throw it again when he moves again.
  const [confetti, setConfetti] = useState(false);
  if (confetti && !showLive) setConfetti(false);
  // His live view is on the page (not his picture)
  const [drawn, setDrawn] = useState(false);
  if (drawn && !showLive) setDrawn(false);
  const label = decorative ? {} : { role: "img", "aria-label": "Scribbles the pencil" };
  const file = `${import.meta.env.BASE_URL}scribbles/${mood}-${prop}`;
  const height = Math.round((size * TALL) / WIDE);
  const picture = (
    <img
      src={`${file}@1x.webp`}
      srcSet={`${file}@2x.webp 2x`}
      alt=""
      width={size}
      height={height}
      draggable={false}
      data-held={prop === "none" ? undefined : prop}
    />
  );
  // With a button over him, only the button has a name
  const role = onPoke ? {} : { "aria-hidden": decorative || undefined, ...label };
  const poke = () => {
    if (!playing && motionAllowed) {
      setPlaying("catch");
      setPressed(mood);
    }
    onPoke?.();
  };
  return (
    // Always the same element, so he doesn't start again when he can or
    // can't be pressed any more
    <span
      ref={root}
      className={
        MOOD_CLASS[mood] +
        (showLive || (live && failed) ? LIVE_CLASS : "") +
        (onPoke ? POKE_CLASS : "") +
        (pressed === mood ? PRESSED_CLASS : "") +
        (seen ? "" : UNSEEN_CLASS) +
        (playing ? REACTION_CLASS[playing] : "")
      }
      data-mood={mood}
      // His size, unless the page's own CSS sets a width for him
      style={{ "--scribbles-size": `${size}px` } as CSSProperties}
      onAnimationEnd={(event) => {
        if (!REACTION_END.includes(event.animationName)) return;
        if (playing === "cheer" && showLive) setConfetti(true);
        setPlaying(undefined);
      }}
      {...role}
    >
      {/* His shadow stays on the floor while he hops. His live view draws its
          own, but the cheer lifts that whole view. */}
      {(!drawn || playing === "cheer") && <span className="scribbles__shadow" aria-hidden="true" />}
      <span className="scribbles__body">
        {showLive ? (
          <ScribblesLive
            mood={mood}
            prop={prop}
            width={size}
            height={height}
            picture={picture}
            moves={moves}
            stickers={stickers}
            confetti={confetti}
            jumping={playing === "cheer"}
            asleep={asleep}
            onReady={() => setDrawn(true)}
            onFail={() => setFailed(true)}
          />
        ) : (
          picture
        )}
      </span>
      {playing === "cheer" && (
        <svg className="scribbles__sparks" viewBox={`0 0 ${WIDE} ${TALL}`} aria-hidden="true" data-sparks>
          <path className="scribbles__spark" d="M30 40 l5 12 l12 5 l-12 5 l-5 12 l-5 -12 l-12 -5 l12 -5 z" fill="#ffc93c" />
          <path className="scribbles__spark" d="M170 24 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4 l9 -4 z" fill="#7fd3ff" />
          <path className="scribbles__spark" d="M184 84 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill="#ff9fb0" />
        </svg>
      )}
      {onPoke && (
        <button
          type="button"
          className="scribbles__press"
          aria-label="Scribbles the pencil"
          aria-describedby={hintId}
          onClick={poke}
        />
      )}
    </span>
  );
}

export default Scribbles;
