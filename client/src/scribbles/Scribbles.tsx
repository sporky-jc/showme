// Scribbles, the pencil who coaches students. He is a picture of his 3D model
// (public/scribbles/, made by scripts/scribbles-stills.mjs), one per mood and
// held thing, moved a little with CSS (scribbles.css). "idle" bobs, "happy"
// hops with both arms up, "thinking" sways with thought dots over his head,
// and "worried" (raised brows, a wobbly mouth and a drop of sweat) wobbles
// once, for a sentence that may mean a student needs help. Each mood plays a
// few times, then he holds still; he stands still for anyone whose device
// asks for less motion. He can hold something for the job on each page, and
// react once to something the student just did (see ScribblesReaction).
import { useState, type CSSProperties } from "react";
import "./scribbles.css";

export type ScribblesMood = "idle" | "happy" | "thinking" | "worried";
export type ScribblesProp = "none" | "note" | "check" | "tape";
// "catch": he nods, he got it (a sentence was just sent). "cheer": one big
// jump, with sparks by his head (a sentence was just approved). Each plays
// once, for about a second.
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

// The animation of each reaction: when it ends, the reaction is over
const REACTION_END = ["scribbles-gotit", "scribbles-cheer"];

// His pictures are this shape (scripts/scribbles-stills.mjs)
const WIDE = 210;
const TALL = 273;

function Scribbles({
  mood = "idle",
  prop = "none",
  size = 120,
  decorative = false,
  reaction,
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
}) {
  const [playing, setPlaying] = useState(reaction);
  const label = decorative ? {} : { role: "img", "aria-label": "Scribbles the pencil" };
  const file = `${import.meta.env.BASE_URL}scribbles/${mood}-${prop}`;
  return (
    <span
      className={MOOD_CLASS[mood] + (playing ? REACTION_CLASS[playing] : "")}
      data-mood={mood}
      // His size, unless the page's own CSS sets a width for him
      style={{ "--scribbles-size": `${size}px` } as CSSProperties}
      onAnimationEnd={(event) => {
        if (REACTION_END.includes(event.animationName)) setPlaying(undefined);
      }}
      aria-hidden={decorative || undefined}
      {...label}
    >
      <span className="scribbles__body">
        <img
          src={`${file}@1x.webp`}
          srcSet={`${file}@2x.webp 2x`}
          alt=""
          width={size}
          height={Math.round((size * TALL) / WIDE)}
          draggable={false}
          data-held={prop === "none" ? undefined : prop}
        />
      </span>
      {playing === "cheer" && (
        <svg className="scribbles__sparks" viewBox={`0 0 ${WIDE} ${TALL}`} aria-hidden="true" data-sparks>
          <path className="scribbles__spark" d="M30 40 l5 12 l12 5 l-12 5 l-5 12 l-5 -12 l-12 -5 l12 -5 z" fill="#ffc93c" />
          <path className="scribbles__spark" d="M170 24 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4 l9 -4 z" fill="#7fd3ff" />
          <path className="scribbles__spark" d="M184 84 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill="#ff9fb0" />
        </svg>
      )}
    </span>
  );
}

export default Scribbles;
