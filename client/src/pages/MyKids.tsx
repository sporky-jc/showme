import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { Link } from "react-router";
import * as api from "../api";
import type { Family, MyKid } from "../api/types";
import type { RootState } from "../reducers/types";
import { YES } from "../saidYes";
import { WAY_IN } from "../wayIn";

// My kids (spec/SPEC-family-sign-up.md): a grown-up's own family. They add
// a kid with one press (the app picks the kid's name and secret words, so
// no real name is ever typed in), look up or renew the secret words, print
// a sign-in badge, see how many devices know a kid, and keep a notebook private.
// They can remove a kid, or delete their account: each waits 7 days, and
// "Keep" calls it off until then.
// The server answers only a signed-up grown-up, and only about their own
// family (backend/controllers/classes.ts).

// Only what the contract says (backend/contract/api.ts)
const isKid = (kid: Partial<MyKid> | null): kid is MyKid =>
  typeof kid?.id === "string" &&
  typeof kid.name === "string" &&
  typeof kid.devices === "number" &&
  typeof kid.private === "boolean" &&
  typeof kid.canRename === "boolean";
const isFamily = (data: unknown): data is Family => {
  const family = data as Partial<Family> | null;
  return (
    typeof family === "object" &&
    family !== null &&
    typeof family._id === "string" &&
    typeof family.code === "string" &&
    Array.isArray(family.kids) &&
    family.kids.every(isKid)
  );
};
const isSecret = (data: unknown): data is { secret: string } =>
  typeof (data as { secret?: unknown } | null)?.secret === "string";

const FAILED = "That didn't work. Check your internet connection, then press the button again.";
// A full family's refusal carries the server's own words
const whyFailed = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
  return response?.status === 409 && typeof response.data?.message === "string" ? `${response.data.message}.` : FAILED;
};
// The day a removal or a deletion happens: "Wednesday, December 16"
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

// The day a parent said yes: "December 27, 2026"
const yesDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

// A code in two groups of four, as it is printed on a badge
const inGroups = (code: string) => code.replace(/(.{4})(?=.)/g, "$1 ");
// A code read out one letter at a time
const spelled = (code: string) => code.split("").join(" ");

const devicesLine = (kid: MyKid) =>
  kid.devices === 0
    ? `No device knows ${kid.name} yet.`
    : kid.devices === 1
      ? `1 device knows ${kid.name}.`
      : `${kid.devices} devices know ${kid.name}.`;

// A press that breaks old badges asks first. The question's buttons go away
// once it's answered: the keyboard goes to "keep" when the question opens,
// and back to the button that asked when it closes.
function AskFirst({
  label,
  ask,
  warning,
  yes,
  keep,
  busy,
  onYes,
}: {
  label: string;
  ask: string;
  warning: string;
  yes: string;
  keep: string;
  busy: boolean;
  onYes: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const warningId = useId();
  useEffect(() => {
    if (asking) keepButton.current?.focus();
    else if (wasAsking.current) askButton.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button ref={askButton} type="button" className="paper-btn" aria-label={label} onClick={() => setAsking(true)}>
        {ask}
      </button>
    );
  }
  return (
    <div className="paper-kids__ask" role="group" aria-label={`${label}?`} aria-describedby={warningId}>
      <p id={warningId}>{warning}</p>
      <button
        type="button"
        className="paper-btn paper-btn--action"
        disabled={busy}
        onClick={async () => {
          await onYes();
          setAsking(false);
        }}
      >
        {busy ? "Saving…" : yes}
      </button>
      <button ref={keepButton} type="button" className="paper-btn" disabled={busy} onClick={() => setAsking(false)}>
        {keep}
      </button>
    </div>
  );
}

// One sign-in badge, only ever on the printed page: the family's code, the kid's
// name and their secret words. It is forgotten once the print window closes.
function Slip({ code, name, secret, onDone }: { code: string; name: string; secret: string; onDone: () => void }) {
  useEffect(() => {
    window.addEventListener("afterprint", onDone);
    window.print();
    return () => window.removeEventListener("afterprint", onDone);
  }, [onDone]);

  return createPortal(
    <ul className="paper-slips" aria-label={`Badge for ${name}`}>
      <li translate="no">
        <strong>Show ME</strong>
        <span>Go to {window.location.host}</span>
        <span>
          Tap “{WAY_IN.start}”, then “{WAY_IN.kid}”, then “{WAY_IN.badge}”
        </span>
        <span>
          Code: <b>{inGroups(code)}</b>
        </span>
        <span>
          Your name: <b>{name}</b>
        </span>
        <span>
          Your secret words: <b>{secret}</b>
        </span>
        <small>Keep this badge safe. Don&apos;t share your secret words.</small>
      </li>
    </ul>,
    document.body
  );
}

// One kid's card
function KidCard({
  kid,
  code,
  paused,
  onFamily,
  onSaid,
  onNumberEnded,
}: {
  kid: MyKid;
  code: string;
  // The family is paused: no "New secret"
  paused: boolean;
  onFamily: (family: Family) => void;
  onSaid: (said: string) => void;
  // "New secret" ends the family's number on the server: the page says so too
  onNumberEnded: () => void;
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [slip, setSlip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // Ask the server; false if it didn't work
  const press = async <T,>(ask: () => Promise<{ data: unknown }>, is: (data: unknown) => data is T, then: (data: T) => void) => {
    setBusy(true);
    setFailed(null);
    try {
      const { data } = await ask();
      if (!is(data)) throw new Error("Unexpected answer");
      then(data);
      setBusy(false);
      return true;
    } catch (error) {
      setFailed(whyFailed(error));
      setBusy(false);
      return false;
    }
  };
  const changeFamily = (ask: () => Promise<{ data: unknown }>, said: (family: Family) => string) =>
    press(ask, isFamily, (family) => {
      onFamily(family);
      onSaid(said(family));
    });

  // "Yes, remove" and "Keep" each take their own button away: the keyboard
  // goes to the button that came in its place
  const wait = useRef<HTMLDivElement>(null);
  const remove = useRef<HTMLDivElement>(null);
  const pressedRemoveOrKeep = useRef(false);
  useEffect(() => {
    if (!pressedRemoveOrKeep.current) return;
    pressedRemoveOrKeep.current = false;
    (kid.removeAt ? wait : remove).current?.querySelector("button")?.focus();
  }, [kid.removeAt]);
  const changeRemoval = (ask: () => Promise<{ data: unknown }>, said: (family: Family) => string) =>
    press(ask, isFamily, (family) => {
      pressedRemoveOrKeep.current = true;
      onFamily(family);
      onSaid(said(family));
    });

  // Why the last press failed: beside "Keep" while the kid waits, else at
  // the card's foot
  const failedLine = failed && (
    <p className="paper-review__failed" role="alert">
      {failed}
    </p>
  );

  return (
    <li className="paper-card paper-kids__kid">
      <h3 className="paper-kids__name" translate="no">
        {kid.name}
      </h3>

      {kid.removeAt && (
        <div ref={wait} className="paper-kids__paused paper-kids__wait">
          <p>
            <strong>
              {kid.name} will be removed on {dayOf(kid.removeAt)}.
            </strong>
          </p>
          <p>Until then nothing changes. After that, their sentences are deleted for good and old badges stop working.</p>
          {/* Not `disabled` while it saves: the keyboard stays on it if the press fails */}
          <button
            type="button"
            className="paper-btn paper-btn--action"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) changeRemoval(() => api.keepKid(kid.id), () => `${kid.name} will not be removed.`);
            }}
          >
            Keep {kid.name}
          </button>
          {failedLine}
        </div>
      )}

      {/* Not `disabled` while a press saves: the keyboard stays on the
          button that was pressed (as on Keep) */}
      <div className="paper-kids__row">
        {secret === null ? (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Show secret for ${kid.name}`}
            aria-disabled={busy || undefined}
            onClick={() =>
              !busy &&
              press(() => api.fetchKidSecret(kid.id), isSecret, (data) => {
                setSecret(data.secret);
                onSaid(`${kid.name}'s secret words are showing.`);
              })
            }
          >
            Show secret
          </button>
        ) : (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Hide secret for ${kid.name}`}
            onClick={() => {
              setSecret(null);
              onSaid(`${kid.name}'s secret words are hidden.`);
            }}
          >
            Hide secret
          </button>
        )}
        <button
          type="button"
          className="paper-btn"
          aria-label={`Print badge for ${kid.name}`}
          aria-disabled={busy || undefined}
          onClick={() =>
            !busy &&
            press(() => api.fetchKidSecret(kid.id), isSecret, (data) => {
              setSlip(data.secret);
              onSaid(`${kid.name}'s badge is ready to print.`);
            })
          }
        >
          Print badge
        </button>
        {kid.canRename && (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Pick another name for ${kid.name}`}
            aria-disabled={busy || undefined}
            onClick={() =>
              !busy &&
              changeFamily(
                () => api.renameKid(kid.id),
                (family) => `${kid.name} is now ${family.kids.find((k) => k.id === kid.id)?.name ?? "renamed"}.`
              )
            }
          >
            Pick another name
          </button>
        )}
      </div>

      {secret !== null && (
        <div className="paper-kids__shown">
          <span className="paper-kids__secret" translate="no">
            {secret}
          </span>
          {!paused && (
            <AskFirst
              label={`New secret for ${kid.name}`}
              ask="New secret"
              warning="Old badges stop working. Every device will forget this kid."
              yes="Yes, new secret"
              keep="Keep the old words"
              busy={busy}
              onYes={() =>
                press(() => api.renewKidSecret(kid.id), isSecret, (data) => {
                  setSecret(data.secret);
                  onNumberEnded();
                  onSaid(`${kid.name} has new secret words.`);
                })
              }
            />
          )}
        </div>
      )}

      <div className="paper-kids__row">
        <p className="paper-kids__note">{devicesLine(kid)}</p>
        {kid.devices > 0 && (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Sign out ${kid.name} on every device`}
            aria-disabled={busy || undefined}
            onClick={() => !busy && changeFamily(() => api.forgetKidDevices(kid.id), () => `${kid.name} is signed out on every device.`)}
          >
            Sign out on every device
          </button>
        )}
      </div>

      <label className="paper-kids__private">
        <input
          type="checkbox"
          checked={kid.private}
          aria-disabled={busy || undefined}
          onChange={(event) => {
            if (busy) return;
            const keep = event.target.checked;
            changeFamily(
              () => api.setKidPrivate(kid.id, keep),
              () => (keep ? `${kid.name}'s notebook is kept private.` : `${kid.name}'s notebook is not kept private.`)
            );
          }}
        />
        <span>
          Keep this notebook private
          <small>A device that knows {kid.name} will still ask for their secret words.</small>
        </span>
      </label>

      {!kid.removeAt && (
        <div ref={remove} className="paper-kids__remove">
          <AskFirst
            label={`Remove ${kid.name}`}
            ask={`Remove ${kid.name}`}
            warning={`Remove ${kid.name}? In 7 days, ${kid.name} and all their sentences are deleted for good, and old badges stop working. You can change your mind until then.`}
            yes="Yes, remove"
            keep={`Keep ${kid.name}`}
            busy={busy}
            onYes={() =>
              changeRemoval(
                () => api.removeKid(kid.id),
                (family) => {
                  const day = family.kids.find((k) => k.id === kid.id)?.removeAt;
                  return day ? `${kid.name} will be removed on ${dayOf(day)}.` : `${kid.name} will be removed.`;
                }
              )
            }
          />
        </div>
      )}

      {!kid.removeAt && failedLine}
      {slip !== null && <Slip code={code} name={kid.name} secret={slip} onDone={() => setSlip(null)} />}
    </li>
  );
}

// Kids' names as one line: "Mia", "Mia and Leo", "Mia, Leo and Ava"
const together = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
// The time a number stops working, in the grown-up's own clock
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const isNumber = (data: unknown): data is { number: string; until: string } =>
  typeof (data as { number?: unknown } | null)?.number === "string" &&
  typeof (data as { until?: unknown } | null)?.until === "string";

// "Get a number for your kid": a number that gets a kid in on a new device
// when the badge isn't there (backend/controllers/classes.ts). One number at
// a time for the family; it works for 30 minutes and is shown only once.
function GetNumber({
  family,
  busy,
  onNumber,
  onSaid,
}: {
  family: Family;
  busy: boolean;
  onNumber: (number: NonNullable<Family["number"]>) => void;
  onSaid: (words: string) => void;
}) {
  const [kind, setKind] = useState<"once" | "ours">("ours");
  const [picked, setPicked] = useState<string[]>([]);
  const [shown, setShown] = useState<{ number: string; until: string; kind: "once" | "ours"; names: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const numberHeading = useRef<HTMLHeadingElement>(null);
  const boxHeading = useRef<HTMLHeadingElement>(null);
  const backToBox = useRef(false);
  const firstKid = useRef<HTMLInputElement>(null);
  // The keyboard goes to the number when it shows, and back to the box after "Done"
  useEffect(() => {
    if (shown) numberHeading.current?.focus();
    else if (backToBox.current) {
      backToBox.current = false;
      boxHeading.current?.focus();
    }
  }, [shown]);
  // A number ended on the server ("New code", "Sign out on every device") goes from the page too
  // The clock, read now and every 30 seconds, so a number whose time is up goes
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, []);
  const live = family.number?.live === true && Date.parse(family.number.until ?? "") > now;
  const showing = shown && (!family.number || live) ? shown : null;

  const pick = (id: string, on: boolean) =>
    setPicked((now) => (kind === "once" ? [id] : on ? [...now, id] : now.filter((each) => each !== id)));
  const pickKind = (next: "once" | "ours") => {
    setKind(next);
    if (next === "once") setPicked((now) => now.slice(0, 1));
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || asking) return;
    const kids = family.kids.filter((kid) => picked.includes(kid.id));
    if (kids.length === 0) {
      setProblem("Pick a kid.");
      return firstKid.current?.focus();
    }
    setAsking(true);
    setProblem(null);
    try {
      const { data } = await api.makeNumber(family._id, { kind, kidIds: kids.map((kid) => kid.id) });
      if (!isNumber(data)) throw new Error("Unexpected answer");
      setShown({ number: data.number, until: data.until, kind, names: together(kids.map((kid) => kid.name)) });
      onNumber({ live: true, until: data.until, died: false });
      onSaid("The number is ready.");
    } catch (error) {
      setProblem(whyFailed(error));
    }
    setAsking(false);
  };

  if (showing) {
    return (
      <section className="paper-card paper-kids__number" aria-labelledby={`number-${family._id}`}>
        <h3 id={`number-${family._id}`} ref={numberHeading} tabIndex={-1} translate="no">
          Number for {showing.names}
        </h3>
        <p className="paper-kids__big" aria-hidden="true">
          {showing.number.slice(0, 3)} {showing.number.slice(3)}
        </p>
        <p className="visually-hidden">
          {spelled(showing.number.slice(0, 3))}, {spelled(showing.number.slice(3))}
        </p>
        <p>Works until {clock(showing.until)} (30 minutes).</p>
        <p translate="no">
          {showing.kind === "ours"
            ? `The device they type it on will keep ${showing.names}.`
            : `It works once. The device won't keep ${showing.names}.`}
        </p>
        <p className="paper-kids__note">
          On that device, tap “{WAY_IN.start}”, then “{WAY_IN.kid}”, then “{WAY_IN.number}”.
        </p>
        <button
          type="button"
          className="paper-btn"
          onClick={() => {
            backToBox.current = true;
            setShown(null);
            setPicked([]);
          }}
        >
          Done
        </button>
      </section>
    );
  }

  const kidInput = kind === "once" ? "radio" : "checkbox";
  return (
    <>
      {family.number?.died && (
        <p className="paper-kids__warn">Someone tried wrong numbers, so that number stopped working. Press New code.</p>
      )}
      <form className="paper-card paper-kids__number" onSubmit={send} noValidate>
        <h3 ref={boxHeading} tabIndex={-1}>
          Get a number for your kid
        </h3>
        <p className="paper-kids__note">For a new phone or computer, when the badge isn&apos;t there. It works for 30 minutes.</p>
        {live && family.number?.until && <p>A number works until {clock(family.number.until)}.</p>}
        <fieldset className="paper-kids__choice">
          <legend>Where will they use it?</legend>
          <label>
            <input type="radio" name={`number-kind-${family._id}`} checked={kind === "once"} onChange={() => pickKind("once")} />
            <span>
              Just this once
              <small>A friend&apos;s or school device. It won&apos;t be kept.</small>
            </span>
          </label>
          <label>
            <input type="radio" name={`number-kind-${family._id}`} checked={kind === "ours"} onChange={() => pickKind("ours")} />
            <span>
              This is our device
              <small>It keeps your kids, like a badge does.</small>
            </span>
          </label>
        </fieldset>
        <fieldset
          className="paper-kids__choice paper-kids__choice--kids"
          aria-describedby={problem ? `number-problem-${family._id}` : undefined}
        >
          <legend>{kind === "once" ? "Which kid?" : "Which kids? (pick any)"}</legend>
          {family.kids.map((kid, index) => (
            <label key={kid.id} translate="no">
              <input
                ref={index === 0 ? firstKid : undefined}
                type={kidInput}
                name={`number-kid-${family._id}`}
                checked={picked.includes(kid.id)}
                onChange={(event) => pick(kid.id, event.target.checked)}
              />
              <span>{kid.name}</span>
            </label>
          ))}
        </fieldset>
        {problem && (
          <p id={`number-problem-${family._id}`} className="paper-review__failed" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="paper-btn paper-kids__get" disabled={busy} aria-disabled={asking || undefined}>
          {asking ? "Getting a number…" : "Get a number"}
        </button>
      </form>
    </>
  );
}

function Shell({ children, heading }: { children: ReactNode; heading?: Ref<HTMLHeadingElement> }) {
  return (
    <div className="paper-kids">
      {/* Focus comes here when the family shows after "Try again" */}
      <h1 ref={heading} tabIndex={-1}>
        My kids
      </h1>
      {children}
    </div>
  );
}

// The family is asked for anew, and everything on the page starts over,
// when who is signed in changes (someone signs in on this page, signs out,
// or another account does) and on "Try again": the last account's family
// never stays on the screen.
function MyKids() {
  const userId = useSelector((state: RootState) => state.user.id);
  // A teacher's account can't be deleted here, so the page doesn't offer it.
  // Nor while it doesn't know who is signed in: the press says whose it is.
  const isAdmin = useSelector((state: RootState) => state.user.isAdmin === true);
  const [attempt, setAttempt] = useState(0);
  // Set by "Try again". After it, focus follows the answer: the heading
  // when the family came, the button when it failed again.
  const [again, setAgain] = useState(false);
  // A new sign-in is a first load again
  const [seenUser, setSeenUser] = useState(userId);
  if (seenUser !== userId) {
    setSeenUser(userId);
    setAgain(false);
  }
  return (
    <MyFamily
      key={`${userId ?? ""}:${attempt}`}
      focusAfter={again}
      person={userId ?? ""}
      canLeave={!isAdmin && !!userId}
      onTryAgain={() => {
        setAgain(true);
        setAttempt(attempt + 1);
      }}
    />
  );
}

// The yes a parent said when they signed up: the day, and the words they
// saw then (not the newest ones)
function YourYes({ saidYes, leaving }: { saidYes: NonNullable<Family["saidYes"]>; leaving: boolean }) {
  const [open, setOpen] = useState(false);
  // (None if this page is older than the words)
  const words = YES[saidYes.words] as (typeof YES)[typeof saidYes.words] | undefined;
  return (
    <section className="paper-kids__leaving" aria-labelledby="your-yes">
      <h2 id="your-yes">Your yes</h2>
      <p>
        You said yes for your kids on {yesDay(saidYes.at)}.{!leaving && " To take it back, delete your account."}
      </p>
      {words && (
        <button type="button" className="paper-kids__read-yes" aria-expanded={open} onClick={() => setOpen(!open)}>
          Read what you said yes to <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
      )}
      {words && open && (
        <>
          <ul className="paper-yes">
            {words.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p>You ticked: &quot;{words.tick}&quot;</p>
        </>
      )}
    </section>
  );
}

// `person`: whose page this is
type MyFamilyProps = { person: string; focusAfter: boolean; canLeave: boolean; onTryAgain: () => void };
function MyFamily({ person, focusAfter, canLeave, onTryAgain }: MyFamilyProps) {
  // undefined: still asking. null: the server said this isn't a signed-up
  // grown-up. "noAnswer": nothing says so (no connection, a server fault,
  // an answer that isn't a family), so the page offers to ask again.
  const [families, setFamilies] = useState<Family[] | null | "noAnswer" | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  // Where the last press failed (a family's id), and why
  const [failed, setFailed] = useState<{ at: string; why: string } | null>(null);
  const [said, setSaid] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const tryAgain = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let current = true;
    api
      .fetchFamilies()
      .then(({ data }) => {
        if (current) setFamilies(Array.isArray(data) && data.every(isFamily) ? data : "noAnswer");
      })
      .catch((error: unknown) => {
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        if (current) setFamilies(status === 401 || status === 403 || status === 404 ? null : "noAnswer");
      });
    return () => {
      current = false;
    };
  }, []);

  // After "Try again" (which takes the pressed button away), focus waits on
  // the heading, then follows the answer once: it stays there when the
  // family came, and goes back to the button when it failed again. Not if
  // the person has moved on to something else by then.
  const focused = useRef(false);
  useEffect(() => {
    if (!focusAfter || focused.current) return;
    if (families === undefined) {
      heading.current?.focus();
      return;
    }
    focused.current = true;
    const at = document.activeElement;
    if (at && at !== document.body && at !== heading.current) return;
    (families === "noAnswer" ? tryAgain : heading).current?.focus();
  }, [families, focusAfter]);

  // "Yes, delete it" and "Keep my account" each take their own button
  // away: the keyboard goes to the button that came in its place
  const deleteAt = Array.isArray(families) ? families.find((family) => family.deleteAt)?.deleteAt : undefined;
  const saidYes = Array.isArray(families) ? families.find((family) => family.saidYes)?.saidYes : undefined;
  const leavingWait = useRef<HTMLDivElement>(null);
  const leavingPart = useRef<HTMLElement>(null);
  const pressedLeaveOrKeep = useRef(false);
  useEffect(() => {
    if (!pressedLeaveOrKeep.current) return;
    pressedLeaveOrKeep.current = false;
    (deleteAt ? leavingWait : leavingPart).current?.querySelector("button")?.focus();
  }, [deleteAt]);

  if (families === undefined) {
    return (
      <Shell heading={heading}>
        <p role="status">Getting your family…</p>
      </Shell>
    );
  }
  if (families === "noAnswer") {
    return (
      <Shell heading={heading}>
        <p role="alert">We couldn&apos;t get your family. Try again in a bit.</p>
        <div className="paper-kids__again">
          <button
            ref={tryAgain}
            type="button"
            className="paper-btn paper-btn--action"
            onClick={onTryAgain}
          >
            Try again
          </button>
          <Link to="/" className="paper-btn">
            Back to home
          </Link>
        </div>
      </Shell>
    );
  }
  if (families === null) {
    return (
      <Shell heading={heading}>
        <p>My kids is for grown-ups who have signed up. Sign in, then come back to this page.</p>
        <p>
          <Link to="/" className="paper-btn">
            Back to home
          </Link>
        </p>
      </Shell>
    );
  }

  // (The account's date stays as the page has it: an answer about one
  // family may be older than a "Delete my account" or "Keep" press)
  const replace = (family: Family) =>
    setFamilies((old) => (Array.isArray(old) ? old : []).map((f) => (f._id === family._id ? { ...family, deleteAt: f.deleteAt } : f)));
  // Only the family's number changes, on the newest copy of the family
  const setNumber = (id: string, number: (old: Family["number"]) => Family["number"]) =>
    setFamilies((old) => (Array.isArray(old) ? old : []).map((f) => (f._id === id ? { ...f, number: number(f.number) } : f)));
  const change = async (family: Family, ask: () => Promise<{ data: unknown }>, tell: (saved: Family) => string) => {
    setBusy(true);
    setFailed(null);
    try {
      const { data } = await ask();
      if (!isFamily(data)) throw new Error("Unexpected answer");
      replace(data);
      setSaid(tell(data));
    } catch (error) {
      setFailed({ at: family._id, why: whyFailed(error) });
    }
    setBusy(false);
  };

  // "Delete my account" and its "Keep": the answer is every family, each
  // with the account's date or without it
  const leave = async (ask: (person: string) => Promise<{ data: unknown }>, tell: (day: string | undefined) => string) => {
    setBusy(true);
    setFailed(null);
    try {
      const { data } = await ask(person);
      if (!Array.isArray(data) || !data.every(isFamily)) throw new Error("Unexpected answer");
      pressedLeaveOrKeep.current = true;
      setFamilies(data);
      setSaid(tell(data.find((f) => f.deleteAt)?.deleteAt));
    } catch (error) {
      // The server's own words when it says no: the account can't be
      // deleted here, or "Keep" came too late
      const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
      const refused = response?.status === 403 && typeof response.data?.message === "string" ? response.data.message : undefined;
      setFailed({ at: "account", why: refused ?? whyFailed(error) });
    }
    setBusy(false);
  };
  const leaveFailed = failed?.at === "account" && (
    <p className="paper-review__failed" role="alert">
      {failed.why}
    </p>
  );

  return (
    <Shell heading={heading}>
      <p className="paper-kids__lead">
        Add a kid, and the app picks a name and three secret words for them. Print their sign-in badge: it has all they need to
        sign in.
      </p>

      {deleteAt && (
        <div ref={leavingWait} className="paper-kids__paused paper-kids__wait">
          <p>
            <strong>Your account will be deleted on {dayOf(deleteAt)}.</strong>
          </p>
          <p>Until then nothing changes. After that, your kids, their sentences and your account are deleted for good.</p>
          <button
            type="button"
            className="paper-btn paper-btn--action"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) leave(api.keepMyAccount, () => "Your account will not be deleted.");
            }}
          >
            Keep my account
          </button>
          {leaveFailed}
        </div>
      )}

      {families.map((family, index) => (
        <section key={family._id} className="paper-kids__family" aria-label={families.length > 1 ? `Family ${index + 1}` : "My family"}>
          {family.paused && (
            <div className="paper-kids__paused">
              <p>
                <strong>Writing is paused for now.</strong>
              </p>
              <p>
                The site&apos;s owner paused your family. Your kids can&apos;t sign in or write until the owner turns it back on. You
                can&apos;t add a kid, get a number or make new secret words until then. Your kids&apos; sentences are safe.
              </p>
            </div>
          )}
          {family.kids.length > 0 && (
            <div className="paper-kids__code-line">
              <p>
                Family code{" "}
                <span className="paper-kids__code" translate="no" aria-label={spelled(family.code)}>
                  {inGroups(family.code)}
                </span>
              </p>
              <AskFirst
                label="New code"
                ask="New code"
                warning="Old badges stop working. Print new ones for your kids."
                yes="Yes, new code"
                keep="Keep the old code"
                busy={busy}
                onYes={() => change(family, () => api.renewFamilyCode(family._id), (saved) => `The new code is ${spelled(saved.code)}.`)}
              />
            </div>
          )}

          {family.kids.length > 0 && !family.paused && <GetNumber family={family} busy={busy} onNumber={(number) => setNumber(family._id, () => number)} onSaid={setSaid} />}

          {family.kids.length > 0 && (
            <ul className="paper-kids__list">
              {family.kids.map((kid) => (
                <KidCard
                  key={kid.id}
                  kid={kid}
                  code={family.code}
                  paused={family.paused === true}
                  onFamily={replace}
                  onSaid={setSaid}
                  onNumberEnded={() => setNumber(family._id, (old) => ({ live: false, died: old?.died ?? false }))}
                />
              ))}
            </ul>
          )}

          {!family.paused && (
            <button
              type="button"
              className="paper-btn paper-btn--action"
              aria-disabled={busy || undefined}
              onClick={() =>
                !busy &&
                change(family, () => api.addKid(family._id), (saved) => `${saved.kids[saved.kids.length - 1]?.name ?? "A kid"} is added.`)
              }
            >
              {busy ? "Saving…" : "Add a kid"}
            </button>
          )}
          {failed?.at === family._id && (
            <p className="paper-review__failed" role="alert">
              {failed.why}
            </p>
          )}
        </section>
      ))}

      {/* Not for a teacher or the owner, who can't delete their account here */}
      {canLeave && saidYes && <YourYes saidYes={saidYes} leaving={!!deleteAt} />}

      {canLeave && !deleteAt && (
        <section ref={leavingPart} className="paper-kids__leaving" aria-labelledby="leaving-show-me">
          <h2 id="leaving-show-me">Leaving Show ME</h2>
          <p>This deletes your kids, their sentences and your account.</p>
          <AskFirst
            label="Delete my account"
            ask="Delete my account"
            warning="Delete your account? In 7 days your kids, all their sentences and your account are deleted for good. You can't sign up again for 30 days. You can change your mind until then."
            yes="Yes, delete it"
            keep="Keep my account"
            busy={busy}
            onYes={() => leave(api.deleteMyAccount, (day) => (day ? `Your account will be deleted on ${dayOf(day)}.` : "Your account will be deleted."))}
          />
          {leaveFailed}
        </section>
      )}

      <p className="paper-kids__honest">
        Use My kids on your own phone. On a device that knows your Google account, a kid could open this page.
      </p>
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </Shell>
  );
}

export default MyKids;
