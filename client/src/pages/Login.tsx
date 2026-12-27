import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchUser } from "../actions/user";
import { clearAllSentences } from "../actions/usersentences";
import { useLocation, useNavigate } from "react-router";
import Scribbles from "../scribbles";
import {
  fetchDeviceKids,
  findFamily,
  kidSignIn,
  loginUser,
  lookAtStartCode,
  numberSignIn,
  rememberDevice,
  startWithCode,
  tapKid,
} from "../api";
import type { DeviceKids, FamilyKid, KidLoginRefused, StartLook } from "../api/types";
import { useFeature, useSignUpCheckKey } from "../features";
import { loadGoogle } from "../googleScript";
import { loadTurnstile } from "../turnstileScript";
import { isParent } from "../grownUp";
import { NEWEST_YES, YES } from "../saidYes";
import { WAY_IN } from "../wayIn";
import { listed } from "../components/pauseWords";
import type { UserState } from "../reducers/user";
import type { AppDispatch, RootState } from "../reducers/types";

// Someone under 18 who pressed "I'm a grown-up" gets the same answer on
// this device for a day, whatever year they type next. Only the time that
// ends is kept here: never the year, and nothing is sent anywhere.
const ASK_A_GROWN_UP_UNTIL = "showme.askAGrownUpUntil";
const A_DAY = 24 * 60 * 60 * 1000;
const mustAskAGrownUp = () => {
  try {
    return Number(window.localStorage.getItem(ASK_A_GROWN_UP_UNTIL)) > Date.now();
  } catch {
    return false;
  }
};
const rememberToAskAGrownUp = () => {
  try {
    window.localStorage.setItem(ASK_A_GROWN_UP_UNTIL, String(Date.now() + A_DAY));
  } catch {
    // A device that keeps nothing asks the question again next time
  }
};

const FAILED = "That didn't work. Check your internet connection, then try again.";
const COULDNT_OPEN =
  "You're signed in, but we couldn't open your page. Try again. If it still won't open, check your internet connection.";
// Whether it refused because the kid's family is paused: nothing the kid
// typed was wrong
const refusedAsPaused = (error: unknown) =>
  (error as { response?: { data?: { paused?: unknown } } } | null)?.response?.data?.paused === true;
const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;
// A code that is neither a live start code nor a family's: the server's own
// line (backend/controllers/startCode.ts), whichever of the two it was
const NO_SUCH_CODE = "That code didn't work. Ask your grown-up for a new one.";
// What our backend said when it refused a sign-in, or the plain line
const whyRefused = (error: unknown) => {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  return typeof message === "string" && message ? message : FAILED;
};

// Google's own button (it can't be restyled), drawn once its script is
// here. No One Tap: Google never offers itself.
function GoogleButton({ onToken, hidden }: { onToken: (token: string) => void; hidden: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // Google keeps the first function it is given, so that one always calls
  // the newest onToken
  const latest = useRef(onToken);
  useEffect(() => {
    latest.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let current = true;
    loadGoogle()
      .then(() => {
        if (!current || !box.current) return;
        google.accounts.id.initialize({
          client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
          callback: (response) => latest.current(response.credential),
        });
        google.accounts.id.renderButton(box.current, { type: "standard", theme: "outline", size: "large" });
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, []);

  return (
    <>
      {/* Hidden, not removed, while signing in: Google draws it once, so it
          must still be there if the sign-in fails */}
      <div ref={box} className="paper-signin__google" hidden={hidden}></div>
      {failed && (
        <p className="paper-signin__refused" role="alert">
          {FAILED}
        </p>
      )}
    </>
  );
}

// The sign-up step's "are you a person" check (Cloudflare Turnstile; the
// server asks Cloudflare about its token, backend/controllers/turnstile.ts).
// Cloudflare draws the widget in a frame of its own, which can't be
// restyled. `onToken` gets each new token, and null when there is none (it
// ran out, or the check failed). `round` going up starts the check again: a
// token works once.
const CHECK_FAILED = "We couldn't check that you are a person. Please try again.";
function PersonCheck({
  siteKey,
  round,
  onToken,
  onFail,
}: {
  siteKey: string;
  round: number;
  onToken: (token: string | null) => void;
  // The check failed (not: its token ran out, which renews by itself)
  onFail: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLParagraphElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  // The keyboard was inside Cloudflare's frame when it was taken away
  const wasInside = useRef(false);
  const latest = useRef(onToken);
  const latestFail = useRef(onFail);
  useEffect(() => {
    latest.current = onToken;
    latestFail.current = onFail;
  }, [onToken, onFail]);

  const fail = () => {
    // The widget goes now, and Google's button with it
    const on = document.activeElement;
    wasInside.current = !!box.current?.contains(on) || !!on?.closest(".paper-signin__google");
    latest.current(null);
    latestFail.current();
    setFailed(true);
  };

  useEffect(() => {
    if (failed) return;
    let current = true;
    loadTurnstile()
      .then(() => {
        if (!current || !box.current) return;
        widget.current =
          turnstile.render(box.current, {
            sitekey: siteKey,
            action: "sign-up",
            // The card is white whatever the device's theme
            theme: "light",
            // The wide widget needs 300px; the card has less on a narrow
            // phone, or a wide screen zoomed far in. Measured, not guessed.
            size: box.current.clientWidth < 300 ? "compact" : "normal",
            // One try, then our own words and "Try again"
            retry: "never",
            // A token lasts 5 minutes; then the check runs again by itself
            "refresh-expired": "auto",
            callback: (token) => latest.current(token),
            "expired-callback": () => latest.current(null),
            "error-callback": () => {
              fail();
              return true;
            },
          }) ?? null;
      })
      .catch(() => {
        if (current) fail();
      });
    return () => {
      current = false;
      // Off the page when the step is left, the box is unticked or it failed
      if (widget.current) {
        try {
          window.turnstile?.remove(widget.current);
        } catch {
          // Already gone
        }
        widget.current = null;
      }
    };
  }, [siteKey, failed]);

  // A token works once: after it was sent, a fresh check
  useEffect(() => {
    if (round === 0 || !widget.current) return;
    try {
      window.turnstile?.reset(widget.current);
    } catch {
      // The widget went away: "Try again" brings it back
    }
  }, [round]);

  // The widget or Google's button went while the keyboard was on it: "Try
  // again" takes it
  useEffect(() => {
    if (failed && wasInside.current) again.current?.focus();
  }, [failed]);

  const tryAgain = () => {
    setFailed(false);
    // The button is about to go: the keyboard moves to the check's first words
    intro.current?.focus();
  };

  return (
    <div className="paper-signin__check" role="group" aria-labelledby="signin-check">
      <p id="signin-check" ref={intro} tabIndex={-1}>
        First, a quick check that you are a person.
      </p>
      {failed ? (
        <>
          {/* Off the page between two failures, so each one is said afresh */}
          <p className="paper-signin__refused" role="alert">
            {CHECK_FAILED}
          </p>
          <button ref={again} type="button" className="paper-btn paper-btn--action" onClick={tryAgain}>
            Try again
          </button>
        </>
      ) : (
        <div ref={box} className="paper-signin__check-box"></div>
      )}
    </div>
  );
}

// What comes after the tick on the sign-up step: the check, then Google's
// button once the check has passed.
function SignUpGate({
  siteKey,
  loading,
  onToken,
}: {
  siteKey: string;
  loading: boolean;
  onToken: (token: string, check: string) => void;
}) {
  // The check has passed once. Google's button then stays, also while a
  // token that ran out is being renewed.
  const [passed, setPassed] = useState(false);
  // Google answered while there was no good token: kept until one comes,
  // so nobody presses Google twice
  const [held, setHeld] = useState(false);
  const waiting = useRef<string | null>(null);
  const [round, setRound] = useState(0);
  // The newest token of the check, if one is good now
  const newest = useRef<string | null>(null);

  const send = (credential: string, token: string) => {
    // Sent once, a token is spent
    newest.current = null;
    waiting.current = null;
    setHeld(false);
    onToken(credential, token);
  };
  const gotCheck = (token: string | null) => {
    newest.current = token;
    if (token) setPassed(true);
    // Google was waiting for this
    if (token && waiting.current) send(waiting.current, token);
  };
  const gotGoogle = (credential: string) => {
    if (newest.current) send(credential, newest.current);
    else {
      waiting.current = credential;
      setHeld(true);
    }
  };

  // A failed check takes it all back: "That worked", Google's button, and
  // an answer of Google's that was waiting. "Try again" starts over.
  const failed = () => {
    waiting.current = null;
    setHeld(false);
    setPassed(false);
  };
  // On a short screen the words can come in below the fold: bring them
  // into view (the keyboard stays where it is)
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (passed) said.current?.scrollIntoView?.({ block: "nearest" });
  }, [passed]);

  // Our server has answered a sign-up (it refused, or this would be gone):
  // the check starts again, for a token that hasn't been used
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading) setRound((count) => count + 1);
    wasLoading.current = loading;
  }, [loading]);

  return (
    <>
      <PersonCheck siteKey={siteKey} round={round} onToken={gotCheck} onFail={failed} />
      {/* Here from the tick, so a screen reader says the words when they
          change. Said once: a renewed check changes nothing here. */}
      <div role="status" ref={said}>
        {passed ? (
          <p className="paper-signin__checked">That worked. You can sign up now.</p>
        ) : (
          <p className="paper-signin__hint">Google&apos;s button comes after this check.</p>
        )}
      </div>
      {passed && <GoogleButton hidden={loading || held} onToken={gotGoogle} />}
      {/* Google has answered and the check is being renewed. Mostly that
          takes a second; now and then Cloudflare asks for a press first. */}
      {held && !loading && (
        <p className="paper-signin__busy" role="status">
          One more moment. Finish the check above to go on.
        </p>
      )}
    </>
  );
}

// How long a kid must wait after wrong secret words, in plain words
const waitFor = (seconds: number) => {
  if (seconds < 60) return seconds === 1 ? "1 second" : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
};

const I_FORGOT = "Ask your grown-up. They can help you on My kids.";

// "I forgot", on a kid's secret words: says what to do, and takes nothing away
function IForgot() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="paper-signin__later" aria-expanded={open} onClick={() => setOpen(!open)}>
        I forgot
      </button>
      {open && (
        <p className="paper-signin__hint" role="status">
          {I_FORGOT}
        </p>
      )}
    </>
  );
}

// The pop-up's own heading on a step that has one, and the id of the line
// that is read with it
type Title = { words: string; about: string };

// Before a start code lets another kid in: who is here now, and what happens
// to them. Nothing to say if it is for whoever is here.
const whoIsHere = (user: UserState, known: DeviceKids["kids"], comers: FamilyKid[]) => {
  const coming = (id: string | undefined) => comers.some((kid) => kid.id === id);
  if (user.id && !coming(user.id)) {
    if (user.role === "kid") {
      return { line: `${user.firstName} is writing here now. Their words are safe.`, stay: `Stay as ${user.firstName}` };
    }
    if (user.role === "grownUp" || !user.firstName) {
      return { line: "A grown-up is signed in here now. They will be signed out.", stay: "Stay signed in" };
    }
    // Their unsent words are only this tab's, and go when someone else is
    // let in (drafts.ts)
    return {
      line: `${user.firstName} is signed in here now. They will be signed out, and words they didn't send will be gone.`,
      stay: `Stay as ${user.firstName}`,
    };
  }
  const others = known.filter((kid) => !coming(kid.id));
  if (!user.id && others.length) return { line: `This device knows ${listed(others.map((kid) => kid.name))}.`, stay: "Not now" };
  return null;
};

type Step =
  | "start"
  | "hi"
  | "grownUp"
  | "year"
  | "askAGrownUp"
  | "signUp"
  | "google"
  | "slipCode"
  | "slipName"
  | "slipWords"
  | "ourDevice"
  | "numberCode"
  | "number";

// Small pictures for the ways in. Only for the eye: each button says it in
// words. Their colors are the theme's (.paper-signin__pic in paper.css).
const KidPicture = () => (
  <svg aria-hidden="true" focusable="false" width="44" height="44" viewBox="0 0 60 60">
    <rect className="paper-pic__paper" x="10" y="8" width="32" height="44" rx="5" />
    <path className="paper-pic__lines" d="M17 20h18M17 28h18M17 36h12" />
    <path className="paper-pic__pencil" d="M38 48 L52 14" />
  </svg>
);
const GrownUpPicture = () => (
  <svg aria-hidden="true" focusable="false" width="44" height="44" viewBox="0 0 60 60">
    <path className="paper-pic__paper" d="M8 30 L30 10 L52 30 V52 H8 Z" />
    <path className="paper-pic__heart" d="M30 46 C 18 38 20 28 26 28 C 28 28 30 30 30 32 C 30 30 32 28 34 28 C 40 28 42 38 30 46 Z" />
  </svg>
);
// The colors of the first-letter circles on "Who's writing?", in turn.
// Written out whole: the build keeps only class names it can find here.
const INITIAL_COLORS = [
  "paper-signin__initial paper-signin__initial--0",
  "paper-signin__initial paper-signin__initial--1",
  "paper-signin__initial paper-signin__initial--2",
  "paper-signin__initial paper-signin__initial--3",
];
const SlipsPicture = () => (
  <svg aria-hidden="true" focusable="false" width="64" height="52" viewBox="0 0 64 52">
    <rect className="paper-pic__paper" x="4" y="10" width="38" height="28" rx="4" transform="rotate(-10 23 24)" />
    <rect className="paper-pic__paper" x="20" y="14" width="38" height="28" rx="4" transform="rotate(6 39 28)" />
    <path className="paper-pic__code-line" d="M27 24 h22 M27 31 h14" transform="rotate(6 39 28)" />
  </svg>
);

// The pop-up's inside while the classCodes feature is on
// (spec/SPEC-family-sign-up.md). A grown-up signs up here: first "What year
// were you born?", then a box to tick, then Google. Someone the site knows
// already signs in with Google as before, behind a plain link.
// How the pop-up starts: on the box for a code ("code"; "slip" also shows the
// names first on a device that knows kids), or on "Who's writing?" with a
// line for a kid whose "Forget me" found they weren't signed in any more
export type LoginStart = "code" | "slip" | "forget-again";

// Terms and Privacy, each in a new tab so the box stays open behind it
const PagesInNewTabs = () => (
  <div className="paper-signin__pages">
    <a href="/terms" target="_blank" rel="noopener" className="paper-privacy-link">
      Terms (opens in a new tab)
    </a>
    <a href="/privacy" target="_blank" rel="noopener" className="paper-privacy-link">
      Privacy (opens in a new tab)
    </a>
  </div>
);

function WaysIn({
  start,
  scanned,
  forgetId,
  loading,
  refused,
  onToken,
  onKid,
  onKidWaiting,
  onSwitching,
  onTitle,
  onHide,
}: {
  start?: LoginStart;
  // A start code from the address (/start#CODE), looked up by itself
  scanned: string;
  // With "forget-again": the kid who pressed Forget me
  forgetId?: string;
  loading: boolean;
  refused: string | null;
  onToken: (token: string, signUp: boolean, check?: string) => void;
  onKid: () => Promise<void>;
  // A kid is signed in, and the pop-up is still asking them something:
  // closing it now must still finish the sign-in
  onKidWaiting: () => void;
  // A start code is letting someone else in here ("asked"). It worked
  // ("done": whoever was signed in isn't any more), or it didn't ("failed").
  onSwitching: (how: "asked" | "done" | "failed") => void;
  // The step's own heading, if it has one: it then takes the keyboard
  onTitle: (title: Title | null) => void;
  onHide?: () => void;
}) {
  const [step, setStep] = useState<Step>(start === "slip" || start === "code" ? "slipCode" : "start");
  // "Who's writing?": the kids this device knows. The server reads the
  // device's cookie; the page can't. (Not loaded yet, or no answer: none.)
  const [known, setKnown] = useState<DeviceKids["kids"]>([]);
  // Whether all those kids are of one family: a number then needs no code
  const [oneFamily, setOneFamily] = useState(false);
  // Whether the name was tapped on "Who's writing?" (not picked with a slip)
  const [tapped, setTapped] = useState(false);
  const untouched = useRef(true);
  useEffect(() => {
    let current = true;
    fetchDeviceKids()
      .then(({ data }) => {
        const kids = Array.isArray(data?.kids) ? data.kids : [];
        if (!current || !kids.length) return;
        setKnown(kids);
        setOneFamily(data.oneFamily === true);
        // Opened on a kid's first step (Write's way back for a kid the
        // device forgot) on a device that knows kids: their names come
        // first, unless a code is being typed already
        if (start === "slip" && untouched.current) setStep((now) => (now === "slipCode" ? "start" : now));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [start]);
  // A kid's way in: a start code, or the code on their badge, the family's
  // picked names, the name they tapped, and their secret words
  const [code, setCode] = useState(scanned);
  // The start code that was looked up, and the kids it is for: the code that
  // is used is always the one whose names are on the screen
  const [found, setFound] = useState<{ code: string; kids: StartLook["kids"] }>({ code: "", kids: [] });
  const comers = found.kids;
  // Who was here when "Start writing" or "Switch" was pressed: the screen
  // keeps saying so until the pop-up closes
  const [pressed, setPressed] = useState<{ here: ReturnType<typeof whoIsHere> } | null>(null);
  const user = useSelector((state: RootState) => state.user);
  const checked = useSelector((state: RootState) => state.session.checked);
  const [kids, setKids] = useState<FamilyKid[]>([]);
  const [kid, setKid] = useState<FamilyKid | null>(null);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [slipProblem, setSlipProblemText] = useState<string | null>(null);
  // The line is "Writing is paused": what was typed isn't marked wrong
  const [slipPaused, setSlipPaused] = useState(false);
  const setSlipProblem = (problem: string | null, paused = false) => {
    setSlipProblemText(problem);
    setSlipPaused(paused);
  };
  const refuse = (error: unknown) => setSlipProblem(whyRefused(error), refusedAsPaused(error));
  // "I have a number": the number, and whether the family code goes with it
  // (not on a device that knows kids of only one family)
  const [number, setNumber] = useState("");
  const [withCode, setWithCode] = useState(false);

  const toStep = (next: Step) => {
    setSlipProblem(null);
    setStep(next);
  };

  // The one box: a start code goes to "Hi, Brave Otter!", a badge's code to
  // the family's names
  const looks = useRef(0);
  const codeBox = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      looks.current += 1;
    },
    [step]
  );
  const lookUp = async () => {
    if (busy) return;
    if (!code.trim()) {
      setSlipProblem("Type your code first.");
      // The line is tied to the box, so this reads it, every time
      return codeBox.current?.focus();
    }
    setBusy(true);
    setSlipProblem(null);
    // An answer that comes once the kid has gone to another step is dropped
    const mine = (looks.current += 1);
    const late = () => mine !== looks.current;
    const notOne = (error: unknown) => {
      if (![401, 404].includes(statusOf(error) ?? 0)) throw error;
      return null;
    };
    try {
      const start = await lookAtStartCode(code).catch(notOne);
      if (start) {
        // Who the device knows now: a switch always names both
        const { data } = await fetchDeviceKids();
        if (late()) return setBusy(false);
        setKnown(Array.isArray(data?.kids) ? data.kids : []);
        setFound({ code, kids: start.data.kids });
        setPressed(null);
        setStep("hi");
      } else {
        const family = await findFamily(code).catch(notOne);
        if (late()) return setBusy(false);
        if (family) {
          setKids(family.data.kids);
          setStep("slipName");
        } else setSlipProblem(NO_SUCH_CODE);
      }
    } catch (error) {
      if (!late()) refuse(error);
    }
    setBusy(false);
  };
  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void lookUp();
  };
  // A scanned code is looked up by itself, once the page knows who is
  // signed in here
  const latestLookUp = useRef(lookUp);
  useEffect(() => {
    latestLookUp.current = lookUp;
  });
  useEffect(() => {
    if (scanned && checked) void latestLookUp.current();
  }, [scanned, checked]);

  // The device knows several kids now, and each taps their name
  const askWhoIsWriting = async () => {
    const { data: device } = await fetchDeviceKids().catch(() => ({ data: { kids: [] } as DeviceKids }));
    const names = Array.isArray(device?.kids) ? device.kids : [];
    setKnown(names);
    setOneFamily(device?.oneFamily === true);
    setBusy(false);
    toStep("start");
    // The code is used up and the device knows them, but the names didn't
    // come: opening the pop-up again asks for them again
    if (!names.length) setSlipProblem("You're set up. Close this and open it again to see your names.");
  };
  const severalKids = (data: unknown) => (data as { whoIsWriting?: unknown } | null)?.whoIsWriting === true;

  // "Start writing" (or "Switch"): only now is the start code used
  const useStartCode = async () => {
    if (busy) return;
    setBusy(true);
    setSlipProblem(null);
    setPressed({ here });
    // (Not for whoever is here already: nothing of theirs has to go)
    const switching = !!user.id && !(comers.length === 1 && comers[0].id === user.id);
    if (switching) onSwitching("asked");
    try {
      const { data } = await startWithCode(found.code);
      if (switching) onSwitching("done");
      if (severalKids(data)) return await askWhoIsWriting();
      await onKid();
    } catch (error) {
      // Used or run out since: back to the box, with the code still in it
      if (statusOf(error) === 401) setStep("slipCode");
      if (switching) onSwitching("failed");
      setPressed(null);
      refuse(error);
      setBusy(false);
    }
  };

  // A kid this device knows turned out to be paused: their name moves to
  // the paused box on "Who's writing?"
  const markPaused = (id: string) =>
    setKnown((names) => names.map((name) => (name.id === id ? { ...name, paused: true } : name)));
  const sendWords = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !kid) return;
    if (!words.trim()) return setSlipProblem("Type your secret words.");
    setBusy(true);
    setSlipProblem(null);
    try {
      if (tapped) {
        await tapKid(kid.id, words);
        return await onKid();
      }
      await kidSignIn(code, kid.id, words);
      // A first slip sign-in on a device that doesn't know the kid: one
      // question before they go on
      if (known.some((each) => each.id === kid.id)) return await onKid();
      onKidWaiting();
      setBusy(false);
      setStep("ourDevice");
    } catch (error) {
      const wait = (error as { response?: { data?: KidLoginRefused } } | null)?.response?.data?.waitSeconds;
      setSlipProblem(
        typeof wait === "number" && wait > 0
          ? `${whyRefused(error)} You can try again in ${waitFor(wait)}.`
          : whyRefused(error),
        refusedAsPaused(error)
      );
      if (tapped && refusedAsPaused(error)) markPaused(kid.id);
      setBusy(false);
    }
  };
  // A name on "Who's writing?" was tapped. A kid whose notebook is kept
  // private types their secret words first.
  const tapName = async (each: DeviceKids["kids"][number]) => {
    if (busy) return;
    setKid(each);
    setTapped(true);
    setWords("");
    if (each.private) return toStep("slipWords");
    setBusy(true);
    setSlipProblem(null);
    try {
      await tapKid(each.id);
      await onKid();
    } catch (error) {
      // Only the server's "no" (a 401) means this device doesn't know them
      // any more: their name goes. A bad connection, a server fault or "too
      // soon" keep the name, to tap again.
      const gone = (error as { response?: { status?: number } } | null)?.response?.status === 401;
      if (gone) setKnown((names) => names.filter((name) => name.id !== each.id));
      setBusy(false);
      // The pressed button is gone: the keyboard goes to "Who's writing?"
      if (gone || refusedAsPaused(error)) top.current?.focus();
      // Paused since the names came: the name moves to the paused box,
      // which says why
      if (refusedAsPaused(error)) return markPaused(each.id);
      setSlipProblem(whyRefused(error));
    }
  };

  // "I have a number": the code first, unless the device knows one family
  const toNumber = () => {
    setWithCode(false);
    toStep(oneFamily ? "number" : "numberCode");
  };
  const sendNumberCode = (event: FormEvent) => {
    event.preventDefault();
    // A code is letters and digits: dashes and spaces alone are no code
    if (!/[a-z0-9]/i.test(code)) return setSlipProblem("Type the family code.");
    setWithCode(true);
    toStep("number");
  };
  const sendNumber = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!number.trim()) return setSlipProblem("Type the number.");
    setBusy(true);
    setSlipProblem(null);
    try {
      const { data } = await numberSignIn(number, withCode ? code : undefined);
      setNumber("");
      if (severalKids(data)) return await askWhoIsWriting();
      await onKid();
    } catch (error) {
      refuse(error);
      setBusy(false);
    }
  };

  // "Is this your family's computer or tablet?"
  const answerOurDevice = async (ours: boolean) => {
    if (busy) return;
    setBusy(true);
    if (ours) await rememberDevice().catch(() => {});
    await onKid();
  };

  const slipWrong = slipProblem !== null && !slipPaused;
  const slipAlert = slipProblem && (
    <p id="signin-slip-help" className={slipPaused ? "paper-signin__paused" : "paper-signin__refused"} role="alert">
      {slipProblem}
    </p>
  );
  const [year, setYear] = useState("");
  const [badYear, setBadYear] = useState(false);
  const [ticked, setTicked] = useState(false);
  const checkKey = useSignUpCheckKey();
  // Each step's first words take the keyboard when the step opens (not the
  // first one: the pop-up's greeting has it then)
  const top = useRef<HTMLParagraphElement>(null);
  const ask = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) firstStep.current = false;
    else (top.current ?? ask.current)?.focus();
  }, [step]);
  // The step's own heading, told to the pop-up before the page is painted,
  // so the old heading never flashes
  const names = listed(comers.map((each) => each.name));
  const here = pressed ? pressed.here : whoIsHere(user, known, comers);
  let title: Title | null = null;
  if (step === "signUp" && checkKey) title = { words: "Sign up your kids", about: "signin-read-first" };
  else if (step === "slipCode") title = { words: "Type your code", about: "signin-code-what" };
  else if (step === "hi") title = { words: here ? `Switch to ${names}?` : `Hi, ${names}!`, about: "signin-hi-what" };
  const titleWords = title?.words;
  const titleAbout = title?.about;
  const tellTitle = useRef(onTitle);
  useLayoutEffect(() => {
    const tell = tellTitle.current;
    tell(titleWords && titleAbout ? { words: titleWords, about: titleAbout } : null);
    return () => tell(null);
  }, [titleWords, titleAbout]);
  // Google's step goes back to where it was opened from: a kid's ways in,
  // or a grown-up's
  const [googleFrom, setGoogleFrom] = useState<"kid" | "grownUp">("grownUp");
  const toGoogle = (from: "kid" | "grownUp") => {
    setGoogleFrom(from);
    setStep("google");
  };

  const imAGrownUp = () => setStep(mustAskAGrownUp() ? "askAGrownUp" : "year");

  const next = (event: FormEvent) => {
    event.preventDefault();
    const born = Number(year);
    const thisYear = new Date().getFullYear();
    if (!/^\d{4}$/.test(year.trim()) || born < 1900 || born > thisYear) return setBadYear(true);
    setBadYear(false);
    // The year is used here and forgotten: it is never stored or sent
    setYear("");
    if (thisYear - born < 18) {
      rememberToAskAGrownUp();
      setStep("askAGrownUp");
    } else {
      // Each time, the parent says yes afresh
      setTicked(false);
      setStep("signUp");
    }
  };

  const backTo = (to: Step) => (
    <button type="button" className="paper-signin__later" onClick={() => toStep(to)}>
      Back
    </button>
  );
  const back = backTo("grownUp");
  const busyOrRefused = (
    <>
      {loading && (
        <p className="paper-signin__busy" role="status">
          Signing you in…
        </p>
      )}
      {refused && !loading && (
        <p className="paper-signin__refused" role="alert">
          {refused}
        </p>
      )}
    </>
  );

  // One box for every code: a start code or a badge's
  if (step === "slipCode") {
    return (
      <form className="paper-signin__step paper-signin__step--middle" onSubmit={sendCode} noValidate>
        <p id="signin-code-what">It is from your grown-up, or on your badge.</p>
        <label htmlFor="signin-code">Code</label>
        <input
          ref={codeBox}
          id="signin-code"
          name="code"
          className="paper-signin__year paper-signin__code"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          value={code}
          readOnly={busy}
          aria-invalid={slipWrong}
          aria-describedby={slipProblem ? "signin-slip-help" : undefined}
          onChange={(event) => {
            untouched.current = false;
            setCode(event.target.value);
          }}
        />
        {slipAlert}
        {busy && (
          <p className="paper-signin__busy" role="status">
            One moment…
          </p>
        )}
        <button type="submit" className="paper-btn paper-btn--action" aria-disabled={busy || undefined}>
          Next
        </button>
        <p>No code? Ask your grown-up.</p>
        <button type="button" className="paper-signin__later" onClick={toNumber}>
          {WAY_IN.number}
        </button>
        <button type="button" className="paper-signin__later" onClick={() => toGoogle("kid")}>
          I use Google
        </button>
        {backTo("start")}
      </form>
    );
  }

  // Whose start code it is. Nothing has happened yet.
  if (step === "hi") {
    return (
      <div className="paper-signin__step paper-signin__step--wide paper-signin__step--middle">
        <p id="signin-hi-what">{here ? here.line : "Ready to write?"}</p>
        {slipAlert}
        {busy && (
          <p className="paper-signin__busy" role="status">
            Signing you in…
          </p>
        )}
        {here ? (
          // Two that look alike: neither is the "right" one
          <>
            <button type="button" className="paper-btn paper-signin__alike" aria-disabled={busy || undefined} onClick={useStartCode}>
              Switch to {names}
            </button>
            <button type="button" className="paper-btn paper-signin__alike" aria-disabled={busy || undefined} onClick={() => !busy && onHide?.()}>
              {here.stay}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="paper-btn paper-btn--action" aria-disabled={busy || undefined} onClick={useStartCode}>
              Start writing
            </button>
            <button
              type="button"
              className="paper-signin__later"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (busy) return;
                setCode("");
                toStep("slipCode");
              }}
            >
              That&apos;s not me
            </button>
          </>
        )}
      </div>
    );
  }

  // "I have a number": the family code (skipped on a device that knows
  // kids of only one family), then the number. The code is sent with the
  // number, never alone.
  if (step === "numberCode") {
    return (
      <form className="paper-signin__step" onSubmit={sendNumberCode} noValidate>
        <p ref={top} tabIndex={-1}>
          <label htmlFor="signin-number-code">Type your family code</label>
        </p>
        <p id="signin-number-code-help" className="paper-signin__sub">
          Your grown-up has it. It&apos;s on your badge too.
        </p>
        <input
          id="signin-number-code"
          name="family-code"
          className="paper-signin__year paper-signin__code"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          value={code}
          aria-invalid={slipWrong}
          aria-describedby={slipProblem ? "signin-number-code-help signin-slip-help" : "signin-number-code-help"}
          onChange={(event) => {
            untouched.current = false;
            setCode(event.target.value);
          }}
        />
        {slipAlert}
        <button type="submit" className="paper-btn paper-btn--action">
          Next
        </button>
        <IForgot />
        {backTo("slipCode")}
      </form>
    );
  }

  if (step === "number") {
    return (
      <form className="paper-signin__step" onSubmit={sendNumber} noValidate>
        <p ref={top} tabIndex={-1}>
          <label htmlFor="signin-number">Type the number from your grown-up</label>
        </p>
        <input
          id="signin-number"
          name="number"
          className="paper-signin__year paper-signin__number"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={20}
          value={number}
          aria-invalid={slipWrong}
          aria-describedby={slipProblem ? "signin-slip-help" : undefined}
          onChange={(event) => setNumber(event.target.value)}
        />
        {slipAlert}
        <button type="submit" className="paper-btn paper-btn--action" aria-disabled={busy || undefined}>
          Start writing
        </button>
        {!withCode && (
          <button type="button" className="paper-signin__later" onClick={() => toStep("numberCode")}>
            Use a code
          </button>
        )}
        {backTo(withCode ? "numberCode" : "slipCode")}
      </form>
    );
  }

  if (step === "slipName") {
    return (
      <div className="paper-signin__step paper-signin__step--wide">
        <p ref={top} tabIndex={-1}>
          {kids.length ? "Tap your name" : "No kids here yet. Ask your grown-up to add you."}
        </p>
        {kids.length > 0 && (
          <ul className="paper-signin__names">
            {kids.map((each) => (
              <li key={each.id}>
                <button
                  type="button"
                  className="paper-btn"
                  onClick={() => {
                    setKid(each);
                    setTapped(false);
                    setWords("");
                    toStep("slipWords");
                  }}
                >
                  {each.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="paper-signin__later" onClick={() => toStep("slipCode")}>
          Back
        </button>
      </div>
    );
  }

  if (step === "slipWords" && kid) {
    return (
      <form className="paper-signin__step" onSubmit={sendWords} noValidate>
        <p ref={top} tabIndex={-1}>
          <label htmlFor="signin-words">Hi, {kid.name}! Type your secret words</label>
        </p>
        <input
          id="signin-words"
          name="secret-words"
          className="paper-signin__year paper-signin__words"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={200}
          value={words}
          aria-invalid={slipWrong}
          aria-describedby={slipProblem ? "signin-slip-help" : undefined}
          onChange={(event) => setWords(event.target.value)}
        />
        {slipAlert}
        {busy && (
          <p className="paper-signin__busy" role="status">
            Signing you in…
          </p>
        )}
        <button type="submit" className="paper-btn paper-btn--action" disabled={busy}>
          Start writing
        </button>
        <IForgot />
        <button type="button" className="paper-signin__later" onClick={() => toStep(tapped ? "start" : "slipName")}>
          Back
        </button>
      </form>
    );
  }

  if (step === "ourDevice") {
    // Two buttons that look alike, neither coral: no answer is the "right"
    // one. Closing the pop-up counts as "No".
    return (
      <div className="paper-signin__step paper-signin__step--wide">
        <p ref={top} tabIndex={-1}>
          Is this your family&apos;s computer or tablet?
        </p>
        <button type="button" className="paper-btn paper-signin__alike" disabled={busy} onClick={() => answerOurDevice(true)}>
          Yes, it&apos;s ours
        </button>
        <button type="button" className="paper-btn paper-signin__alike" disabled={busy} onClick={() => answerOurDevice(false)}>
          No, it&apos;s at school or a library
        </button>
      </div>
    );
  }

  // "I'm a grown-up": new here, or back again
  if (step === "grownUp") {
    return (
      <div className="paper-signin__step paper-signin__step--wide">
        <h3 ref={ask} tabIndex={-1} className="paper-signin__ask paper-signin__ask--grown-up">
          For grown-ups
        </h3>
        <section className="paper-signin__panel paper-signin__panel--new" aria-labelledby="signin-new">
          <div className="paper-signin__panel-top">
            <SlipsPicture />
            <div>
              <h4 id="signin-new">New here?</h4>
              <p>Sign up, add your kids, and print a badge for each.</p>
            </div>
          </div>
          <button type="button" className="paper-btn paper-btn--action" onClick={imAGrownUp}>
            Sign up
          </button>
        </section>
        <section className="paper-signin__panel paper-signin__panel--back" aria-labelledby="signin-back">
          <h4 id="signin-back">Been here before?</h4>
          <button type="button" className="paper-btn" onClick={() => toGoogle("grownUp")}>
            <span className="paper-signin__g" aria-hidden="true">
              G
            </span>
            Sign in with Google
          </button>
        </section>
        {backTo("start")}
      </div>
    );
  }

  if (step === "year") {
    return (
      <form className="paper-signin__step" onSubmit={next} noValidate>
        <p ref={top} tabIndex={-1}>
          <label htmlFor="signin-year">What year were you born?</label>
        </p>
        <input
          id="signin-year"
          name="birth-year"
          className="paper-signin__year"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={year}
          aria-invalid={badYear}
          aria-describedby={badYear ? "signin-year-help" : undefined}
          onChange={(event) => setYear(event.target.value)}
        />
        {badYear && (
          <p id="signin-year-help" className="paper-signin__refused" role="alert">
            Type the year with four numbers, like 1985.
          </p>
        )}
        <button type="submit" className="paper-btn paper-btn--action">
          Next
        </button>
        {back}
      </form>
    );
  }

  if (step === "askAGrownUp") {
    return (
      <div className="paper-signin__step">
        <p ref={top} tabIndex={-1}>
          Ask a grown-up to sign you up.
        </p>
        <button type="button" className="paper-signin__later" onClick={onHide}>
          Not now
        </button>
      </div>
    );
  }

  if (step === "signUp" && !checkKey) {
    // The server sent no key for the "are you a person" check (it has
    // none, or it is older than this page): nobody can sign up just now
    return (
      <div className="paper-signin__step">
        <p ref={top} tabIndex={-1} className="paper-signin__refused">
          Sign-up isn&apos;t open right now.
        </p>
        {back}
      </div>
    );
  }

  if (step === "signUp" && checkKey) {
    return (
      <div className="paper-signin__step">
        <p id="signin-read-first" className="paper-signin__read-first">Please read this first. Your kids need your yes to use Show ME.</p>
        <ul id="signin-yes" className="paper-yes">
          {YES[NEWEST_YES].points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <PagesInNewTabs />
        <label className="paper-signin__tick">
          <input
            type="checkbox"
            aria-describedby="signin-yes"
            checked={ticked}
            disabled={loading}
            onChange={(event) => setTicked(event.target.checked)}
          />
          <span>{YES[NEWEST_YES].tick}</span>
        </label>
        {/* The check and Google's button only show, and their scripts only
            load, once the box is ticked. Unticked, both go and the check's
            token is thrown away. */}
        {ticked ? (
          <SignUpGate siteKey={checkKey} loading={loading} onToken={(token, check) => onToken(token, true, check)} />
        ) : (
          <p className="paper-signin__hint">Tick the box to go on.</p>
        )}
        {busyOrRefused}
        {back}
      </div>
    );
  }

  if (step === "google") {
    return (
      <div className="paper-signin__step">
        <p ref={top} tabIndex={-1}>
          Sign in with the Google account you use here.
        </p>
        <GoogleButton hidden={loading} onToken={(token) => onToken(token, false)} />
        {busyOrRefused}
        {backTo(googleFrom === "kid" ? "slipCode" : "grownUp")}
      </div>
    );
  }

  const liveKids = known.filter((each) => !each.paused);
  const pausedKids = known.filter((each) => each.paused);
  return (
    <div className="paper-signin__step paper-signin__step--wide">
      {/* "Who's writing?": a button for each kid this device knows. Nothing
          here forgets a kid: only the kid who is signed in can do that. */}
      {known.length > 0 && (
        <p ref={top} tabIndex={-1} id="signin-who">
          Who&apos;s writing?
        </p>
      )}
      {/* "Forget me" found the kid wasn't signed in any more: if this device
          still lists them, they sign in again first. The box is here from
          the start, so a screen reader says the line when the names come
          (the keyboard is on the sheet's heading by then). */}
      {start === "forget-again" && (
        <div role="status">
          {liveKids.some((each) => each.id === forgetId) && (
            <p className="paper-signin__again">Tap your name, then press Forget me again.</p>
          )}
        </div>
      )}
      {/* Kids whose family is paused: their names and why, in one box, with
          nothing to press. The box is here from the start, so a screen
          reader says the line when it comes. */}
      <div role="status">
        {pausedKids.length > 0 && (
          <p className="paper-signin__paused">
            <strong translate="no">{listed(pausedKids.map((each) => each.name))}</strong>{" "}
            <span>Writing is paused for now. Ask your grown-up.</span>
          </p>
        )}
      </div>
      {liveKids.length > 0 && (
        <ul className="paper-signin__names paper-signin__names--known" aria-labelledby="signin-who">
          {liveKids.map((each) => (
            <li key={each.id}>
              <button type="button" className="paper-btn" disabled={busy} onClick={() => tapName(each)}>
                {/* The first letter in a circle of its own color, so each
                    kid finds their button at a glance (the same color when
                    a brother or sister is paused) */}
                <span className={INITIAL_COLORS[known.indexOf(each) % INITIAL_COLORS.length]} aria-hidden="true">
                  {Array.from(each.name)[0]}
                </span>
                {each.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {slipAlert}
      {known.length > 0 ? (
        // Under the names, smaller: the same two ways in for anyone else
        <>
          <p className="paper-signin__or">Someone else?</p>
          <div className="paper-signin__pair">
            <button type="button" className="paper-btn paper-btn--action" onClick={() => toStep("slipCode")}>
              {WAY_IN.kid}
            </button>
            <button type="button" className="paper-btn" onClick={() => toStep("grownUp")}>
              I&apos;m a grown-up
            </button>
          </div>
        </>
      ) : (
        // Each kind of person gets their own next step. The one coral
        // button: most people here are kids.
        <>
          <h3 ref={ask} tabIndex={-1} className="paper-signin__ask">
            Who&apos;s here?
          </h3>
          <button
            type="button"
            className="paper-btn paper-btn--action paper-signin__who"
            aria-labelledby="signin-kid-name"
            aria-describedby="signin-kid-what"
            onClick={() => toStep("slipCode")}
          >
            <span className="paper-signin__pic paper-signin__pic--kid">
              <KidPicture />
            </span>
            <span className="paper-signin__way-words">
              <span id="signin-kid-name">{WAY_IN.kid}</span>
              <span id="signin-kid-what" className="paper-signin__sub">
                I want to write
              </span>
            </span>
          </button>
          <button
            type="button"
            className="paper-btn paper-signin__who paper-signin__who--grown-up"
            aria-labelledby="signin-grown-up-name"
            aria-describedby="signin-grown-up-what"
            onClick={() => toStep("grownUp")}
          >
            <span className="paper-signin__pic paper-signin__pic--grown-up">
              <GrownUpPicture />
            </span>
            <span className="paper-signin__way-words">
              <span id="signin-grown-up-name">I&apos;m a grown-up</span>
              <span id="signin-grown-up-what" className="paper-signin__sub">
                Set up my kids
              </span>
            </span>
          </button>
        </>
      )}
      <button type="button" className="paper-signin__later" onClick={onHide}>
        Not now
      </button>
    </div>
  );
}

// `start`: "slip" opens it on a kid's first step (Write's way back in).
// `code`: a scanned start code. `onSwitching`: a start code is about to sign
// out whoever is here, so it is no surprise (or it didn't work after all).
function Login({
  show,
  start,
  code = "",
  onSwitching,
  forgetId,
  onHide,
}: {
  show: boolean;
  start?: LoginStart;
  code?: string;
  onSwitching?: (now: boolean) => void;
  forgetId?: string;
  onHide?: () => void;
}) {
  // dispatch for react redux
  const dispatch = useDispatch<AppDispatch>();

  // navigate from react router
  const navigate = useNavigate();
  // Signing in from a student page's own "Sign in" (My sentences, Write, Pick a frame)
  // stays there; from anywhere else it opens Today, the student's home
  const onMyPage = /^\/(mysentences|mypage|write|frame)(\/|$)/i.test(useLocation().pathname);

  const classCodes = useFeature("classCodes");

  // Whether a sign-in is being finished (Google has answered, our backend hasn't)
  const [loading, setLoading] = useState(false);
  // Why our backend refused the last sign-in (the classCodes pop-up says
  // it; the Google-only one just says it didn't work)
  const [refused, setRefused] = useState<string | null>(null);

  // Our backend said yes, but the page couldn't then ask who is signed in:
  // the box stays open and says so. "failed": Try again asks only that, so
  // nothing is typed or sent twice (a number works once). "nobody": the
  // sign-in didn't hold, so they sign in again. A new object each time, so
  // the same words twice are read out twice.
  const [stuck, setStuck] = useState<{ why: "failed" | "nobody"; land: () => void } | null>(null);
  const [trying, setTrying] = useState(false);
  const greeting = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stuckLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (stuck) stuckLine.current?.focus();
  }, [stuck]);
  // A step's own heading ("Sign up your kids", "Hi, Brave Otter!") has the
  // keyboard, so it is read out. A long step starts at its top.
  const [title, setTitle] = useState<Title | null>(null);
  useEffect(() => {
    if (!title) return;
    greeting.current?.focus();
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [title]);
  // Counts the times the box closed or another sign-in began: a late answer
  // to Try again then changes nothing
  const moves = useRef(0);
  const hide = () => {
    moves.current += 1;
    onHide?.();
  };
  // Our backend said yes: ask who is signed in (which also proves the cookie
  // works end to end), close, and go where this sign-in goes (`land`)
  const enter = async (land: () => void, again = false) => {
    const before = moves.current;
    const answer = await dispatch(fetchUser(true));
    if (again && moves.current !== before) return;
    setTrying(false);
    if (answer === "done") {
      hide();
      land();
    } else setStuck({ why: answer, land });
  };
  const tryAgain = (event: MouseEvent<HTMLButtonElement>) => {
    if (trying || !stuck) return;
    // Safari's press doesn't move the keyboard here: then the line would
    // still have it, and the same words wouldn't be read out again
    event.currentTarget.focus();
    setTrying(true);
    void enter(stuck.land, true);
  };
  const signInAgain = () => {
    moves.current += 1;
    flushSync(() => {
      setStuck(null);
      setTrying(false);
    });
    greeting.current?.focus();
  };

  // Finish a sign-in Google has answered. If our backend takes the token,
  // its reply sets the httpOnly login cookie; the browser stores it for us.
  const signIn = async (token: string, signUp: boolean, check?: string) => {
    setLoading(true);
    setRefused(null);
    // Google can answer by itself while the box says "One more try!"
    if (stuck) signInAgain();
    try {
      const { data } = await loginUser(token, signUp, check);
      await enter(() => {
        // A grown-up who signed up for their kids lands on My kids
        if (isParent(data?.user, classCodes)) navigate("/MyKids");
        else if (!onMyPage) navigate("/");
      });
      setLoading(false);
    } catch (error) {
      console.error("Authentication error", error);
      setRefused(whyRefused(error));
      setLoading(false);
    }
  };
  // A kid's secret words were right: the server has set their login cookie
  const kidWaiting = useRef(false);
  const kidIn = async () => {
    kidWaiting.current = false;
    await enter(() => {
      if (!onMyPage) navigate("/");
    });
  };
  // Closing the pop-up. A kid who is signed in already, and was still being
  // asked "Is this your family's computer or tablet?", goes on signed in:
  // closing is their "No".
  const close = () => {
    if (kidWaiting.current) void kidIn();
    else hide();
  };
  // Google is handed one function for good; it always calls the newest signIn
  const latestSignIn = useRef(signIn);
  useEffect(() => {
    latestSignIn.current = signIn;
  });

  // With the classCodes feature off: set up Google's sign-in button as soon
  // as the pop-up opens, as it always has.
  useEffect(() => {
    if (classCodes || !show) return;
    let current = true;
    // Once the pop-up has drawn its box
    const timer = setTimeout(() => {
      loadGoogle()
        .then(() => {
          const box = document.getElementById("signInDiv");
          if (!current || !box) return;
          google.accounts.id.initialize({
            client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
            callback: (response) => latestSignIn.current(response.credential, false),
          });
          google.accounts.id.renderButton(box, {
            type: "standard", // Google's default, which its types ask to spell out
            theme: "outline",
            size: "large",
          });
          google.accounts.id.prompt();
        })
        .catch((error) => console.error(error));
    }, 300);

    // If the popup closes first, cancel: there'd be no box to draw into
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [classCodes, show]);

  // The pop-up is the browser's own modal dialog: it keeps the keyboard
  // inside, closes on Escape (its "cancel" event), and hides the page from
  // screen readers while it's open. (Test browsers may lack showModal: then
  // it just opens.)
  useEffect(() => {
    const box = dialog.current;
    if (!box || !show) return;
    // What had the keyboard (e.g. the Sign in button), to give it back on
    // closing: the pop-up closes by leaving the page, which the browser
    // doesn't count as closing a dialog, so it wouldn't do this itself
    const opener = document.activeElement as HTMLElement | null;
    if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
    // The keyboard starts on the greeting (read out first), not with a ring
    // on the close button, which the dialog would pick
    box.querySelector<HTMLElement>("#signin-title")?.focus();
    // On a short screen, focus while the card is still sliding up leaves the
    // box scrolled to its end: start it at the greeting
    box.scrollTop = 0;
    return () => {
      if (typeof box.close === "function") box.close();
      else box.removeAttribute("open");
      if (opener?.isConnected) opener.focus();
    };
  }, [show]);

  // Where the last press began: a press that starts inside the card and is
  // let go outside it (e.g. selecting its text) still "clicks" the dialog
  // itself, and mustn't close it
  const pressStart = useRef<EventTarget | null>(null);

  if (!show) return null;

  // A wide-screen card with Scribbles waving on top; on a phone, a sheet
  // that slides up from the bottom (see .paper-signin in paper.css)
  return (
    <dialog
      ref={dialog}
      className="paper-signin"
      aria-labelledby="signin-title"
      onCancel={(event) => {
        event.preventDefault(); // close through onHide, like the buttons
        close();
      }}
      // A press on the dimmed page around the card (the dialog itself, not
      // anything inside it), from start to finish, closes it too
      onPointerDown={(event) => {
        pressStart.current = event.target;
      }}
      onClick={(event) => {
        const outside = event.target === event.currentTarget;
        // No pointer press (a keyboard "click") counts by where it landed
        const startedOutside = pressStart.current === null || pressStart.current === event.currentTarget;
        pressStart.current = null;
        if (outside && startedOutside) close();
      }}
    >
      <div className="paper-signin__card">
        <div className="paper-signin__scribbles">
          <Scribbles mood="happy" size={110} decorative />
        </div>
        <button type="button" className="paper-signin__close" aria-label="Close" onClick={close}>
          <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4 L14 14 M14 4 L4 14" />
          </svg>
        </button>
        {/* The keyboard starts here, and Tab goes straight to Google's button: so
            the line between them is read with this */}
        {/* A new heading for each step (`key`): the keyboard is often on the old
            one already, and moving it there again would say nothing */}
        <h2
          key={title?.words}
          ref={greeting}
          id="signin-title"
          tabIndex={-1}
          className={title ? "paper-signin__title" : undefined}
          aria-describedby={stuck ? undefined : title ? title.about : classCodes ? undefined : "signin-under-13"}
        >
          {stuck ? "One more try!" : title ? title.words : "Hi! Ready to write?"}
        </h2>
        {stuck ? (
          // The keyboard goes to the line, which reads it out: no alert too,
          // or it would be read twice
          <>
            <p ref={stuckLine} className="paper-signin__stuck" tabIndex={-1}>
              {stuck.why === "failed" ? COULDNT_OPEN : "That didn't work. Sign in again."}
            </p>
            <div className="paper-signin__step">
              <div role="status">{trying && <p>Signing you in…</p>}</div>
              <button
                type="button"
                className="paper-btn paper-btn--action"
                aria-disabled={trying || undefined}
                onClick={stuck.why === "failed" ? tryAgain : signInAgain}
              >
                {stuck.why === "failed" ? "Try again" : "Sign in again"}
              </button>
              <button type="button" className="paper-signin__later" onClick={hide}>
                Not now
              </button>
            </div>
          </>
        ) : (
          !title && <p>Sign in to save your Show sentences and get them into the gallery.</p>
        )}
        {classCodes ? (
          // Drawn afresh after "Sign in again": no button left waiting
          !stuck && (
            <WaysIn start={start} scanned={code} forgetId={forgetId} loading={loading} refused={refused} onToken={signIn} onKid={kidIn}
              onKidWaiting={() => {
                kidWaiting.current = true;
              }}
              onSwitching={(how) => {
                onSwitching?.(how !== "failed");
                if (how !== "done") return;
                // Nothing of theirs stays on the page for the next kid
                dispatch({ type: "LOGOUT" });
                dispatch(clearAllSentences());
              }}
              onTitle={setTitle}
              onHide={hide}
            />
          )
        ) : (
          <>
            {/* Before the button, so it is read before it is pressed */}
            {!stuck && <p id="signin-under-13" className="paper-signin__under-13">Under 13? Ask a parent or teacher first.</p>}
            {/* Google draws its own button in here (it can't be restyled).
                Hidden, not removed, while signing in: Google draws it once, so
                it must still be there if the sign-in fails */}
            <div id="signInDiv" className="paper-signin__google" hidden={loading || stuck !== null}></div>
            {loading && !stuck && (
              <p className="paper-signin__busy" role="status">
                Signing you in…
              </p>
            )}
            {/* One plain line, not our backend's own words: for a Google
                sign-in those aren't for kids */}
            {refused && !loading && (
              <p className="paper-signin__refused" role="alert">
                {FAILED}
              </p>
            )}
            {!stuck && (
              <>
                <PagesInNewTabs />
                <button type="button" className="paper-signin__later" onClick={hide}>
                  Not now
                </button>
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

export default Login;
