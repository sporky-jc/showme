// Scribbles in live 3D, on a canvas. Scribbles.tsx shows this only where a
// page asks for it and the device can draw it. The 3D model (three.js, about
// 140 KB) loads after the page, so it never slows the page down; his picture
// stands in until it is ready. Anything that goes wrong (the model won't
// load, WebGL won't start, the GPU drops the canvas, a drawing error) calls
// onFail, and Scribbles goes back to the picture for good.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ScribblesMood, ScribblesProp } from "./Scribbles";

function ScribblesLive({
  mood,
  prop,
  width,
  height,
  picture,
  onFail,
}: {
  mood: ScribblesMood;
  prop: ScribblesProp;
  width: number;
  height: number;
  // His picture, shown until the model is ready
  picture: ReactNode;
  onFail: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  // The latest onFail, so a new one from the page doesn't restart the model
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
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
        // Until he's ready, his canvas waits unseen behind the picture, at
        // its real size and place, so the model starts at the right size and
        // knows he's on the screen
        className={ready ? undefined : "scribbles__waiting"}
      />
    </>
  );
}

export default ScribblesLive;
