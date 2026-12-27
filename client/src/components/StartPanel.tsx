import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useDispatch, useStore } from "react-redux";
import { useNavigate } from "react-router";
import { encode } from "uqr";
import { markDevice } from "../deviceMark";
import * as api from "../api";
import type { Family, MyKid } from "../api/types";
import { fetchUser } from "../actions/user";
import { clearAllSentences } from "../actions/usersentences";
import type { AppDispatch, RootState } from "../reducers/types";
import { inGroups, spelled, together, whyFailed } from "../familyWords";

// "Get Brave Otter writing" on My kids (tasks/claude-simple-sign-in-plan.md,
// design B). It asks where the kid will write, then shows only what that
// needs: a start code to scan or type on another device, or one press to
// start right here. A code is on the screen only while it does just what the
// words beside it say: any change to who it is for, or whether the device
// remembers them, makes a new one, and the server ends the old one.

// How long a start code works (START_CODE_MINUTES in backend/models/class.ts)
const LASTS = 30 * 60 * 1000;
// One device knows so many kids (MAX_DEVICE_KIDS in backend/config/session.ts)
const MOST_KIDS = 8;
// The time a code stops working, in the grown-up's own clock
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const isStartCode = (data: unknown): data is { code: string; until: string } =>
  typeof (data as { code?: unknown } | null)?.code === "string" && typeof (data as { until?: unknown }).until === "string";

type Kind = "once" | "ours";
// A code on the screen, and when this page asked for it: the 30 minutes are
// counted from then, so a computer whose clock is wrong doesn't hide a good code
type Shown = { code: string; until: string; kind: Kind; kids: MyKid[]; gotAt: number; putAway?: boolean };

// The address a phone's camera opens. The code comes after "#", which a
// browser never sends to a server. Drawn here: no other site sees it.
function ScanPicture({ code }: { code: string }) {
  const { data, size } = encode(`${window.location.origin}/start#${code}`, { ecc: "M", border: 4 });
  const dots = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg
      className="paper-start__scan"
      role="img"
      aria-label="A picture to scan. The code to type does the same."
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <path className="paper-start__dots" d={dots} />
    </svg>
  );
}

const PLACES = {
  ours: "M5 6h14v9H5zM3 18h18",
  once: "M3 10l9-5 9 5-9 5zM7 12v5c3 2 7 2 10 0v-5",
  here: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8v4",
};
// One answer to "Where will Brave Otter write?"
function Place({ to, name, what, busy, onPick }: { to: keyof typeof PLACES; name: string; what: string; busy: boolean; onPick: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      className="paper-btn paper-start__place"
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-what`}
      aria-disabled={busy || undefined}
      onClick={() => !busy && onPick()}
    >
      <span className="paper-start__pic" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" focusable="false">
          <path d={PLACES[to]} />
        </svg>
      </span>
      <span>
        <span id={`${id}-name`}>{name}</span>
        <small id={`${id}-what`}>{what}</small>
      </span>
    </button>
  );
}

export default function StartPanel({
  family,
  kid,
  isNew,
  onClose,
}: {
  family: Family;
  kid: MyKid;
  // The first kid, added a moment ago: the parent hasn't seen the name yet
  isNew: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"where" | "code" | "who" | "here">("where");
  const [shown, setShown] = useState<Shown | null>(null);
  const [also, setAlso] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const navigate = useNavigate();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // The browser's own modal dialog, as the sign-in pop-up is (Login.tsx).
  // (Test browsers may lack showModal: then it just opens.) The page puts the
  // keyboard back on the kid's button when it closes.
  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
    return () => {
      if (typeof box.close === "function") box.close();
      else box.removeAttribute("open");
    };
  }, []);
  // Each step's heading takes the keyboard, so it is read out
  useEffect(() => {
    title.current?.focus();
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [step]);
  // Read every 15 seconds, so a code whose time is up goes from the screen,
  // also after the computer was asleep
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(tick);
  }, []);
  const over = shown !== null && now - shown.gotAt >= LASTS;
  // The code is gone from the screen: "Copy code" went with it, so the
  // keyboard goes to "Get another code" if it was there
  const another = useRef<HTMLButtonElement>(null);
  const gone = step === "code" && (over || shown?.putAway === true);
  useEffect(() => {
    if (gone && document.activeElement === document.body) another.current?.focus();
  }, [gone]);
  // What a press did shows at the panel's foot: brought into sight, on a
  // small screen or with big text
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy || said || problem || gone) foot.current?.scrollIntoView?.({ block: "nearest" });
  }, [busy, said, problem, gone]);

  const toStep = (next: typeof step) => {
    setProblem(null);
    setSaid("");
    setStep(next);
  };

  const getCode = async (kind: Kind, kids: MyKid[]) => {
    if (busy) return;
    if (kids.length > MOST_KIDS) return setProblem(`One device can know ${MOST_KIDS} kids at most.`);
    // Counted from before it was asked for, so never too long
    const gotAt = Date.now();
    const swapping = step === "code";
    setBusy(true);
    setProblem(null);
    setSaid("");
    try {
      const { data } = await api.makeStartCode(family._id, { kind, kidIds: kids.map((each) => each.id) });
      if (!isStartCode(data)) throw new Error("Unexpected answer");
      setNow(Date.now());
      setShown({ code: data.code, until: data.until, kind, kids, gotAt });
      if (swapping) setSaid("Here is a new code. The old one stopped working.");
      setStep("code");
    } catch (error) {
      setProblem(whyFailed(error));
      // The server may have ended the old code all the same (an answer lost on
      // the way, a paused family): it goes from the screen
      setShown((old) => old && { ...old, putAway: true });
    }
    setBusy(false);
  };

  // "Right here": the kid's sign-in takes the place of the grown-up's
  const startHere = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    let refused: unknown = null;
    try {
      await api.startHere(kid.id);
    } catch (error) {
      refused = error;
    }
    // Asked also after a no, or no answer: the server may have done it, now
    // or on an earlier press whose answer was lost
    const answer = await dispatch(fetchUser(true));
    if (store.getState().user.id === kid.id) {
      markDevice(true);
      // Nothing of the grown-up's stays on the page for the kid
      dispatch({ type: "FETCH_APPROVAL", payload: [] });
      dispatch(clearAllSentences());
      return navigate("/");
    }
    if (!refused || answer === "nobody") {
      // The grown-up is signed out, and the page can't tell who is in
      dispatch({ type: "LOGOUT" });
      return navigate("/");
    }
    setProblem(whyFailed(refused));
    setBusy(false);
  };

  const copy = async () => {
    if (!shown) return;
    setSaid("");
    setProblem(null);
    try {
      await navigator.clipboard.writeText(inGroups(shown.code));
      setSaid("Copied.");
    } catch {
      setProblem("Copying didn't work here. Type the code instead.");
    }
  };

  const names = together((shown?.kids ?? [kid]).map((each) => each.name));
  const others = family.kids.filter((each) => each.id !== kid.id);
  const back = (to: typeof step) => (
    <button type="button" className="paper-btn" aria-disabled={busy || undefined} onClick={() => !busy && toStep(to)}>
      Back
    </button>
  );

  let heading: string;
  let about: string | undefined;
  let body: ReactNode;
  if (step === "where") {
    heading = `Where will ${kid.name} write?`;
    about = isNew ? `${titleId}-new` : undefined;
    body = (
      <>
        {isNew && <p id={about}>The app picked the name {kid.name} for your kid.</p>}
        <Place
          to="ours"
          name="Our phone, tablet or computer"
          what={
            kid.private
              ? `It remembers ${kid.name}, and asks for their secret words next time.`
              : `It remembers ${kid.name}. Next time is one press.`
          }
          busy={busy}
          onPick={() => getCode("ours", [kid])}
        />
        <Place
          to="once"
          name="A school or library one"
          what={`It won't remember ${kid.name}. Next time needs a new code.`}
          busy={busy}
          onPick={() => getCode("once", [kid])}
        />
        <Place
          to="here"
          name="Right here, on this device"
          what={`You will be signed out, and ${kid.name} can start.`}
          busy={busy}
          onPick={() => toStep("here")}
        />
      </>
    );
  } else if (step === "code" && shown) {
    heading = `Get ${names} writing`;
    body = (
      <>
        {!gone && (
          <div className="paper-start__two">
            <ScanPicture code={shown.code} />
            <div className="paper-start__type">
              <p>
                <strong>Scan this</strong> with the phone or tablet your kid will use.
              </p>
              <p>
                No camera? On their device, go to <strong className="paper-start__site">{window.location.host}/start</strong> and
                type:
              </p>
              <p className="paper-start__code" translate="no" aria-hidden="true">
                {inGroups(shown.code)}
              </p>
              <p className="visually-hidden" translate="no">
                Code: {spelled(shown.code)}
              </p>
              <button type="button" className="paper-btn" onClick={copy}>
                Copy code
              </button>
              <p>
                Works once, until {clock(shown.until)}. That device{" "}
                {shown.kind === "ours" ? `will remember ${names}.` : `won't remember ${names}.`}
              </p>
            </div>
          </div>
        )}
        <div className="paper-start__more">
          {shown.kind === "ours" && others.length > 0 && (
            <button
              type="button"
              className="paper-btn"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (busy) return;
                setAlso(shown.kids.filter((each) => each.id !== kid.id).map((each) => each.id));
                toStep("who");
              }}
            >
              Add a brother or sister
            </button>
          )}
          <button
            ref={another}
            type="button"
            className="paper-btn"
            aria-disabled={busy || undefined}
            onClick={() => getCode(shown.kind, shown.kids)}
          >
            Get another code
          </button>
          {back("where")}
        </div>
      </>
    );
  } else if (step === "who") {
    heading = `Who else will use ${kid.name}'s device?`;
    body = (
      <>
        <p id={`${titleId}-who`}>You get a new code for all of them. The old one stops working.</p>
        <div role="group" aria-labelledby={titleId}>
          <ul className="paper-start__kids">
            {others.map((each) => (
              <li key={each.id}>
                <label translate="no">
                  <input
                    type="checkbox"
                    checked={also.includes(each.id)}
                    onChange={(event) =>
                      setAlso(event.target.checked ? [...also, each.id] : also.filter((id) => id !== each.id))
                    }
                  />
                  <span>{each.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="paper-start__more">
          <button
            type="button"
            className="paper-btn paper-btn--action"
            aria-disabled={busy || undefined}
            onClick={() => getCode("ours", [kid, ...others.filter((each) => also.includes(each.id))])}
          >
            Get the new code
          </button>
          {back("code")}
        </div>
      </>
    );
    about = `${titleId}-who`;
  } else {
    heading = `Start ${kid.name} here`;
    about = `${titleId}-here ${titleId}-warn`;
    body = (
      <>
        <p id={`${titleId}-here`}>Press, then hand this device over. It will remember {kid.name}.</p>
        <p id={`${titleId}-warn`} className="paper-start__warn">
          You will be signed out of Show ME. You stay signed in to Google here, so a kid could open My kids.
        </p>
        <div className="paper-start__more">
          <button type="button" className="paper-btn paper-btn--action" aria-disabled={busy || undefined} onClick={startHere}>
            Start {kid.name} here
          </button>
          {back("where")}
        </div>
      </>
    );
  }

  // Once "Start Brave Otter here" is pressed the sign-in is changing hands:
  // the panel stays until that is done. Waiting for a code can be left.
  const handingOver = busy && step === "here";
  const close = () => !handingOver && onClose();
  const status = busy
    ? "One moment…"
    : (gone && over && "That code doesn't work any more. Get another one.") ||
      said ||
      (gone && shown && `The last code is put away. It may still work until ${clock(shown.until)}.`) ||
      "";

  return (
    // No press outside closes it: a stray one would lose the code
    <dialog
      ref={dialog}
      className="paper-start"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      // Pressing Escape over and over makes the browser close it all the same
      onClose={(event) => {
        const box = event.currentTarget;
        if (box.open) return; // already open again (React's double run in development)
        if (!handingOver) return onClose();
        if (typeof box.showModal === "function") box.showModal();
        else box.setAttribute("open", "");
        title.current?.focus();
      }}
    >
      <div className="paper-start__top">
        <h2 key={step} ref={title} id={titleId} tabIndex={-1} aria-describedby={about} translate="no">
          {heading}
        </h2>
        <button type="button" className="paper-btn" aria-disabled={handingOver || undefined} onClick={close}>
          Close
        </button>
      </div>
      {body}
      <div ref={foot}>
        <p role="status">{status}</p>
        {problem && (
          <p className="paper-review__failed" role="alert">
            {problem}
          </p>
        )}
      </div>
    </dialog>
  );
}
