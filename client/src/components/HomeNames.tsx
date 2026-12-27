import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchUser } from "../actions/user";
import { fetchDeviceKids, tapKid } from "../api";
import type { DeviceKids } from "../api/types";
import { deviceKnowsAKid } from "../deviceMark";
import type { AppDispatch, RootState } from "../reducers/types";
import { COULDNT_OPEN, FAILED, refusedAsPaused, statusOf, whyRefused } from "../signInWords";
import { WAY_IN } from "../wayIn";
import { LoginIsOpenContext, useOpenLogin } from "./loginPopup";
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
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // Asked when the page opens, and again when someone comes back to it or the
  // pop-up closes: a page can stay open for days, and meanwhile a family is
  // paused, a notebook is made private, or the device is told to forget.
  // Only the newest question counts (`latest`); a press makes older ones old.
  const latest = useRef(0);
  const pressed = useRef(false);
  const ask = useCallback(async () => {
    if (pressed.current) return;
    const mine = ++latest.current;
    // No mark: nobody is known (another tab, or the pop-up, found that out)
    const kids = !deviceKnowsAKid()
      ? []
      : await fetchDeviceKids().then(
          ({ data }) => (Array.isArray(data?.kids) ? data.kids : null),
          () => null
        );
    // (No answer: the names stay, and the server decides on a press)
    if (latest.current !== mine || !kids) return;
    // The button with the keyboard can go: it goes to what is left
    const had = box.current?.contains(document.activeElement);
    flushSync(() => setKnown((old) => (old.length || kids.length ? kids : old)));
    if (had && !box.current?.contains(document.activeElement)) (heading.current ?? opener.current)?.focus();
  }, []);

  // Not before the login check is over: its late "nobody" would sign out a kid
  // who had just pressed their name. `round`: back from the browser's cache.
  const checked = useSelector((state: RootState) => state.session.checked);
  const round = useSelector((state: RootState) => state.session.round);
  const popUpOpen = useContext(LoginIsOpenContext);
  useEffect(() => {
    if (!checked || popUpOpen) return;
    void ask();
    const back = () => {
      if (document.visibilityState === "visible") void ask();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      latest.current += 1;
      document.removeEventListener("visibilitychange", back);
    };
  }, [checked, popUpOpen, round, ask]);

  const live = known.filter((kid) => !kid.paused);
  const paused = known.filter((kid) => kid.paused);

  const start = async (kid: Known) => {
    if (pressed.current) return;
    setProblem(null);
    // A notebook kept private: the pop-up asks for their secret words
    if (kid.private) return openLogin("words", "", kid);
    pressed.current = true;
    latest.current += 1;
    setBusy(true);
    try {
      await tapKid(kid.id);
    } catch (error) {
      const isPaused = refusedAsPaused(error);
      const no = !isPaused && statusOf(error) === 401;
      // A 401: the device doesn't know them any more, or their notebook was
      // made private since the names came. The names now say which.
      const now = no
        ? await fetchDeviceKids().then(({ data }) => data?.kids?.find((each) => each.id === kid.id), () => undefined)
        : undefined;
      pressed.current = false;
      if (now?.private && !now.paused) {
        flushSync(() => {
          setKnown((kids) => kids.map((each) => (each.id === kid.id ? now : each)));
          setBusy(false);
        });
        return openLogin("words", "", now);
      }
      // Not known: their name goes. Paused since: it moves to the paused box,
      // which says why. Either way the pressed button is gone, and the
      // keyboard goes to what is left. Anything else: to press again.
      const gone = no && !now;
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
    pressed.current = false;
    setBusy(false);
    if (answer !== "done") setProblem(answer === "failed" ? COULDNT_OPEN : FAILED);
  };

  return (
    <>
      <div key="names" ref={box} className="paper-welcome__names">
        {live.length === 1 ? (
          <>
            <h2 ref={heading} id="welcome-who" tabIndex={-1}>
              Welcome back, <span translate="no">{live[0].name}</span>!
            </h2>
            {/* (Another kid's is another button: the keyboard doesn't stay on it) */}
            <button
              key={live[0].id}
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
        {/* Here from the start, so a screen reader says the lines when they
            come. Two: "Signing you in…" doesn't say a paused name again. */}
        <div role="status">
          {paused.length > 0 && (
            <p className="paper-welcome__paused">
              <strong translate="no">{listed(paused.map((kid) => kid.name))}</strong>{" "}
              <span>Writing is paused for now. Ask your grown-up.</span>
            </p>
          )}
        </div>
        <div role="status">{busy && <p>Signing you in…</p>}</div>
        {problem && <p role="alert">{problem}</p>}
      </div>
      {/* The same button before and after the names come, so the keyboard
          stays on it, and the pop-up can give it back */}
      <button
        key="opener"
        ref={opener}
        type="button"
        className={known.length ? "paper-welcome__else" : "paper-btn paper-btn--action paper-welcome__signin"}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) openLogin(undefined);
        }}
      >
        {known.length ? "Someone else" : WAY_IN.start}
      </button>
    </>
  );
}

export default HomeNames;
