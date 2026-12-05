import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useDispatch } from "react-redux";
import { fetchUser } from "../actions/user";
import { useLocation, useNavigate } from "react-router";
import Scribbles from "../components/Scribbles";
import { loginUser } from "../api";
import { useFeature } from "../features";
import { loadGoogle } from "../googleScript";
import { isParent } from "../grownUp";
import type { AppDispatch } from "../reducers/types";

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

type Step = "start" | "year" | "askAGrownUp" | "signUp" | "google";

// The pop-up's inside while the classCodes feature is on
// (spec/SPEC-family-sign-up.md). A grown-up signs up here: first "What year
// were you born?", then a box to tick, then Google. Someone the site knows
// already signs in with Google as before, behind a plain link.
function WaysIn({
  loading,
  refused,
  onToken,
  onHide,
}: {
  loading: boolean;
  refused: string | null;
  onToken: (token: string, signUp: boolean) => void;
  onHide?: () => void;
}) {
  const [step, setStep] = useState<Step>("start");
  const [year, setYear] = useState("");
  const [badYear, setBadYear] = useState(false);
  const [ticked, setTicked] = useState(false);
  // Each step's first words take the keyboard when the step opens (not the
  // first one: the pop-up's greeting has it then)
  const top = useRef<HTMLParagraphElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) firstStep.current = false;
    else top.current?.focus();
  }, [step]);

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
      setStep("signUp");
    }
  };

  const back = (
    <button type="button" className="paper-signin__later" onClick={() => setStep("start")}>
      Back
    </button>
  );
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

  if (step === "signUp") {
    return (
      <div className="paper-signin__step">
        <p ref={top} tabIndex={-1}>
          Sign up with Google to add your kids. We keep your email, and no name.
        </p>
        <label className="paper-signin__tick">
          <input type="checkbox" checked={ticked} disabled={loading} onChange={(event) => setTicked(event.target.checked)} />
          <span>I am this child&apos;s parent or guardian</span>
        </label>
        {/* Google's button only shows, and its script only loads, once the
            box is ticked */}
        {ticked ? (
          <GoogleButton hidden={loading} onToken={(token) => onToken(token, true)} />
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
        {back}
      </div>
    );
  }

  return (
    <div className="paper-signin__step">
      <button type="button" className="paper-btn" onClick={imAGrownUp}>
        I&apos;m a grown-up
      </button>
      <button type="button" className="paper-signin__later" onClick={() => setStep("google")}>
        I sign in with Google
      </button>
      <button type="button" className="paper-signin__later" onClick={onHide}>
        Not now
      </button>
    </div>
  );
}

function Login({ show, onHide }: { show: boolean; onHide?: () => void }) {
  // dispatch for react redux
  const dispatch = useDispatch<AppDispatch>();

  // navigate from react router
  const navigate = useNavigate();
  // Signing in from a student page's own "Sign in" (My sentences, Write)
  // stays there; from anywhere else it opens Today, the student's home
  const onMyPage = /^\/(mysentences|mypage|write)(\/|$)/i.test(useLocation().pathname);

  const classCodes = useFeature("classCodes");

  // Whether a sign-in is being finished (Google has answered, our backend hasn't)
  const [loading, setLoading] = useState(false);
  // Why our backend refused the last sign-in (the classCodes pop-up says it)
  const [refused, setRefused] = useState<string | null>(null);

  // Finish a sign-in Google has answered. If our backend takes the token,
  // its reply sets the httpOnly login cookie; the browser stores it for us.
  const signIn = async (token: string, signUp: boolean) => {
    setLoading(true);
    setRefused(null);
    try {
      const { data } = await loginUser(token, signUp);
      // Fetching the user also proves the cookie works end to end.
      await dispatch(fetchUser());
      onHide?.();
      setLoading(false);
      // A grown-up who signed up for their kids lands on My kids
      if (isParent(data?.user, classCodes)) navigate("/MyKids");
      else if (!onMyPage) navigate("/");
    } catch (error) {
      console.error("Authentication error", error);
      setRefused(whyRefused(error));
      setLoading(false);
    }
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
  const dialog = useRef<HTMLDialogElement>(null);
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
        onHide?.();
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
        if (outside && startedOutside) onHide?.();
      }}
    >
      <div className="paper-signin__card">
        <div className="paper-signin__scribbles">
          <Scribbles mood="happy" size={110} decorative />
        </div>
        <button type="button" className="paper-signin__close" aria-label="Close" onClick={onHide}>
          <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4 L14 14 M14 4 L4 14" />
          </svg>
        </button>
        <h2 id="signin-title" tabIndex={-1}>
          Hi! Ready to write?
        </h2>
        <p>Sign in to save your Show sentences and get them into the gallery.</p>
        {classCodes ? (
          <WaysIn loading={loading} refused={refused} onToken={signIn} onHide={onHide} />
        ) : (
          <>
            {/* Google draws its own button in here (it can't be restyled).
                Hidden, not removed, while signing in: Google draws it once, so
                it must still be there if the sign-in fails */}
            <div id="signInDiv" className="paper-signin__google" hidden={loading}></div>
            {loading && (
              <p className="paper-signin__busy" role="status">
                Signing you in…
              </p>
            )}
            <button type="button" className="paper-signin__later" onClick={onHide}>
              Not now
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export default Login;
