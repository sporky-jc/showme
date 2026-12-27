import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDispatch } from "react-redux";
import { fetchUser } from "../actions/user";
import { fetchDeviceKids, tapKid } from "../api";
import type { DeviceKids } from "../api/types";
import { deviceKnowsAKid } from "../deviceMark";
import type { AppDispatch } from "../reducers/types";
import { COULDNT_OPEN, FAILED, refusedAsPaused, statusOf, whyRefused } from "../signInWords";
import { WAY_IN } from "../wayIn";
import { useOpenLogin } from "./loginPopup";
import { listed } from "./pauseWords";

type Known = DeviceKids["kids"][number];

// The way in on the home page (spec/SPEC-family-sign-up.md, "Tap your
// name"). On a device that knows kids, one press gets each of them in; the
// button under them opens the pop-up for anyone else. On any other device
// there is only that button, "Let's write", and the server isn't asked.
function HomeNames() {
  const openLogin = useOpenLogin();
  const dispatch = useDispatch<AppDispatch>();
  const [known, setKnown] = useState<Known[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!deviceKnowsAKid()) return;
    let current = true;
    fetchDeviceKids()
      .then(({ data }) => {
        if (current && Array.isArray(data?.kids)) setKnown(data.kids);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  const live = known.filter((kid) => !kid.paused);
  const paused = known.filter((kid) => kid.paused);

  const start = async (kid: Known) => {
    if (busy) return;
    // A notebook kept private: the pop-up asks for their secret words
    if (kid.private) return openLogin("words", "", kid);
    setBusy(true);
    setProblem(null);
    try {
      await tapKid(kid.id);
    } catch (error) {
      // As in the pop-up: a 401 means the device doesn't know them any more,
      // so their name goes. Paused since the names came: it moves to the
      // paused box, which says why. Either way the pressed button is gone,
      // and the keyboard goes to what is left. Anything else: to press again.
      const isPaused = refusedAsPaused(error);
      const gone = !isPaused && statusOf(error) === 401;
      flushSync(() => {
        if (gone) setKnown((kids) => kids.filter((each) => each.id !== kid.id));
        if (isPaused) setKnown((kids) => kids.map((each) => (each.id === kid.id ? { ...each, paused: true } : each)));
        else setProblem(whyRefused(error));
        setBusy(false);
      });
      if (gone || isPaused) (heading.current ?? opener.current)?.focus();
      return;
    }
    // Once the page knows who is in, Today takes this page's place (Home.tsx).
    // If it can't tell, pressing again is safe.
    const answer = await dispatch(fetchUser(true));
    setBusy(false);
    if (answer !== "done") setProblem(answer === "failed" ? COULDNT_OPEN : FAILED);
  };

  return (
    <>
      <div key="names" className="paper-welcome__names">
        {live.length === 1 ? (
          <>
            <h2 ref={heading} id="welcome-who" tabIndex={-1}>
              Welcome back, <span translate="no">{live[0].name}</span>!
            </h2>
            <button
              type="button"
              className="paper-btn paper-btn--action paper-welcome__signin"
              aria-disabled={busy || undefined}
              onClick={() => start(live[0])}
            >
              Start writing
            </button>
          </>
        ) : (
          live.length > 1 && (
            <>
              <h2 ref={heading} id="welcome-who" tabIndex={-1}>
                Who&apos;s writing?
              </h2>
              <ul aria-labelledby="welcome-who">
                {live.map((kid) => (
                  <li key={kid.id}>
                    <button type="button" className="paper-btn" translate="no" aria-disabled={busy || undefined} onClick={() => start(kid)}>
                      {kid.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )
        )}
        {/* Here from the start, so a screen reader says the lines when they come */}
        <div role="status">
          {paused.length > 0 && (
            <p className="paper-welcome__paused">
              <strong translate="no">{listed(paused.map((kid) => kid.name))}</strong>{" "}
              <span>Writing is paused for now. Ask your grown-up.</span>
            </p>
          )}
          {busy && <p>Signing you in…</p>}
        </div>
        {problem && <p role="alert">{problem}</p>}
      </div>
      {/* The same button before and after the names come, so the keyboard
          stays on it, and the pop-up can give it back */}
      <button
        key="opener"
        ref={opener}
        type="button"
        className={known.length ? "paper-welcome__else" : "paper-btn paper-btn--action paper-welcome__signin"}
        onClick={() => openLogin(undefined)}
      >
        {known.length ? "Someone else" : WAY_IN.start}
      </button>
    </>
  );
}

export default HomeNames;
