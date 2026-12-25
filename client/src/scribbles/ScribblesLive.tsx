// Scribbles in live 3D, on a canvas. Scribbles.tsx shows this only where a
// page asks for it and the device can draw it. The 3D model (three.js, about
// 140 KB) loads after the page, so it never slows the page down; his picture
// stands in until it is ready. Anything that goes wrong (the model won't
// load, WebGL won't start, the GPU drops the canvas, a drawing error) calls
// onFail, and Scribbles goes back to the picture for good.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ScribblesMood, ScribblesProp } from "./Scribbles";
import type { SenseKey } from "../senses";
import type { ScribblesMoves } from "./useScribblesCoach";

function ScribblesLive({
  mood,
  prop,
  width,
  height,
  picture,
  moves,
  stickers,
  confetti = false,
  jumping = false,
  asleep = false,
  onReady,
  onFail,
}: {
  mood: ScribblesMood;
  prop: ScribblesProp;
  width: number;
  height: number;
  // His picture, shown until the model is ready
  picture: ReactNode;
  // What to play (data-act, data-state, data-key: model/model.ts); with
  // moves his eyes don't follow the pointer
  moves?: ScribblesMoves;
  // The sense stickers he wears
  stickers?: readonly SenseKey[];
  // Cheer with confetti, once, as soon as he's ready
  confetti?: boolean;
  // His whole view jumps (the cheer in scribbles.css), so his shadow is the
  // page's, which stays on the floor
  jumping?: boolean;
  // Nap; when it ends he stretches
  asleep?: boolean;
  // The model draws him now, not his picture
  onReady: () => void;
  onFail: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  // The latest onFail, so a new one from the page doesn't restart the model
  const fail = useRef(onFail);
  const drawn = useRef(onReady);
  useEffect(() => {
    fail.current = onFail;
    drawn.current = onReady;
  });

  useEffect(() => {
    const el = canvas.current!;
    let view: { dispose(): void } | undefined;
    let gone = false;
    const failed = () => {
      if (!gone) fail.current();
    };
    el.addEventListener("scribbles-fallback", failed);
    import("./model/model").then(({ Scribbles3D }) => {
      if (gone) return;
      try {
        view = new Scribbles3D(el);
        setReady(true);
        drawn.current();
      } catch {
        failed();
      }
    }, failed);
    return () => {
      gone = true;
      el.removeEventListener("scribbles-fallback", failed);
      view?.dispose();
    };
  }, []);

  return (
    <>
      {!ready && picture}
      <canvas
        ref={canvas}
        width={width}
        height={height}
        data-mood={mood}
        data-prop={prop}
        data-held={prop === "none" ? undefined : prop}
        // The model ignores the act it starts with, so the confetti waits
        // until it's ready
        data-act={moves?.act || (confetti && ready ? "cheer" : undefined)}
        data-stickers={stickers?.join(",") || undefined}
        data-state={moves?.state || (asleep ? "sleep" : undefined)}
        data-key={moves ? moves.key : undefined}
        data-shadow={jumping ? "0" : undefined}
        data-follow={moves ? "0" : undefined}
        aria-hidden="true"
        // Until he's ready, his canvas waits unseen behind the picture, at
        // its real size and place, so the model starts at the right size and
        // knows he's on the screen
        className={ready ? undefined : "scribbles__waiting"}
      />
    </>
  );
}

export default ScribblesLive;
