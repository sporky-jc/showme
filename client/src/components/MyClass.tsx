import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import * as api from "../api";
import type { ClassSlips, SchoolClass } from "../api/types";

type Kid = SchoolClass["kids"][number];

// Only what the contract says (backend/contract/api.ts): anything else hides
// the panel
const isClass = (data: unknown): data is SchoolClass => {
  const c = data as Partial<SchoolClass> | null;
  return (
    typeof c === "object" &&
    c !== null &&
    typeof c._id === "string" &&
    typeof c.code === "string" &&
    typeof c.name === "string" &&
    typeof c.grade === "string" &&
    Array.isArray(c.kids) &&
    c.kids.every((kid) => typeof kid?.id === "string" && typeof kid?.name === "string")
  );
};
const isSecret = (data: unknown): data is { secret: string } =>
  typeof (data as { secret?: unknown } | null)?.secret === "string";

const isSlips = (data: unknown): data is ClassSlips =>
  Array.isArray(data) && data.every((slip) => typeof slip?.name === "string" && typeof slip?.secret === "string");

// The most kids a class holds (MAX_KIDS in backend/models/class.ts)
const MAX_KIDS = 40;
const GRADES = ["4", "5", "6", "7"] as const;
const FAILED = "That didn't work. Check your internet connection, then press the button again.";

// One kid's row: their picked name and one button, "Show secret". Pressing
// it shows the secret words, and with them "New secret" for a kid whose
// words got out, which asks first: the old words stop working.
function KidRow({ kid, onSaid }: { kid: Kid; onSaid: (said: string) => void }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The question's buttons go away once it's answered: the keyboard goes
  // back to New secret, and to "Keep the old words" when the question opens
  const newSecretButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (asking) keepButton.current?.focus();
    else if (wasAsking.current) newSecretButton.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  const load = async (ask: () => Promise<{ data: unknown }>, said: string) => {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await ask();
      if (!isSecret(data)) throw new Error("Unexpected answer");
      setSecret(data.secret);
      onSaid(said);
    } catch {
      setFailed(true);
    }
    setBusy(false);
    setAsking(false);
  };

  return (
    <li className="paper-class__kid">
      <strong translate="no">{kid.name}</strong>
      {secret === null ? (
        <button
          type="button"
          className="paper-btn"
          aria-label={`Show secret for ${kid.name}`}
          disabled={busy}
          onClick={() => load(() => api.fetchKidSecret(kid.id), `${kid.name}'s secret words are showing.`)}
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
            setAsking(false);
            onSaid(`${kid.name}'s secret words are hidden.`);
          }}
        >
          Hide secret
        </button>
      )}
      {secret !== null && (
        <div className="paper-class__shown">
          <span className="paper-class__secret" translate="no">
            {secret}
          </span>
          {asking ? (
            <div className="paper-class__ask" role="group" aria-label={`New secret for ${kid.name}?`}>
              <p>The old words will stop working.</p>
              <button
                type="button"
                className="paper-btn paper-btn--action"
                disabled={busy}
                onClick={() => load(() => api.renewKidSecret(kid.id), `${kid.name} has new secret words.`)}
              >
                {busy ? "Saving…" : "Yes, new secret"}
              </button>
              <button ref={keepButton} type="button" className="paper-btn" disabled={busy} onClick={() => setAsking(false)}>
                Keep the old words
              </button>
            </div>
          ) : (
            <button
              ref={newSecretButton}
              type="button"
              className="paper-btn"
              aria-label={`New secret for ${kid.name}`}
              onClick={() => setAsking(true)}
            >
              New secret
            </button>
          )}
        </div>
      )}
      {failed && (
        <p className="paper-review__failed paper-class__wide" role="alert">
          {FAILED}
        </p>
      )}
    </li>
  );
}

// The end of a class's block: "How many?" with the button that adds that
// many kids at once, and "Print slips", which prints one slip a kid (the
// class code, their name and their secret words) for the owner to cut up
// and hand out. The slips are only ever on the printed page, never on the
// screen, and are forgotten once the print window closes.
function AddAndPrint({
  schoolClass,
  busy,
  onAdd,
  onSaid,
}: {
  schoolClass: SchoolClass;
  busy: boolean;
  onAdd: (count: number) => void;
  onSaid: (said: string) => void;
}) {
  const room = MAX_KIDS - schoolClass.kids.length;
  const [typed, setTyped] = useState("1");
  const [slips, setSlips] = useState<ClassSlips | null>(null);
  const [printing, setPrinting] = useState(false);
  const [failed, setFailed] = useState(false);
  const count = Math.min(Math.max(Math.floor(Number(typed)) || 1, 1), Math.max(room, 1));
  const howMany = `how-many-${schoolClass._id}`;

  // Print once the slips are on the page, and forget them afterwards
  useEffect(() => {
    if (!slips) return;
    const forget = () => setSlips(null);
    window.addEventListener("afterprint", forget);
    window.print();
    return () => window.removeEventListener("afterprint", forget);
  }, [slips]);

  const print = async () => {
    setPrinting(true);
    setFailed(false);
    try {
      const { data } = await api.fetchSlips(schoolClass._id);
      if (!isSlips(data)) throw new Error("Unexpected answer");
      setSlips(data);
      onSaid(`${data.length === 1 ? "1 slip is" : `${data.length} slips are`} ready to print.`);
    } catch {
      setFailed(true);
    }
    setPrinting(false);
  };

  return (
    <>
      {room > 0 ? (
        <div className="paper-class__add">
          <div className="paper-join__field paper-class__count">
            <label htmlFor={howMany}>How many?</label>
            <input
              id={howMany}
              name="how-many"
              className="paper-join__input"
              type="number"
              inputMode="numeric"
              autoComplete="off"
              min={1}
              max={room}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <button type="button" className="paper-btn paper-btn--action" disabled={busy} onClick={() => onAdd(count)}>
            {count === 1 ? "Add a kid" : `Add ${count} kids`}
          </button>
        </div>
      ) : (
        <p className="paper-review__owner-count">This class is full: {MAX_KIDS} kids.</p>
      )}
      {schoolClass.kids.length > 0 && (
        <button type="button" className="paper-btn" disabled={printing} onClick={print}>
          {printing ? "Getting slips…" : "Print slips"}
        </button>
      )}
      {failed && (
        <p className="paper-review__failed" role="alert">
          {FAILED}
        </p>
      )}
      {slips &&
        createPortal(
          <ul className="paper-slips" aria-label={`Slips for ${schoolClass.name}`}>
            {slips.map((slip) => (
              <li key={slip.name} translate="no">
                <strong>Show ME</strong>
                <span>Go to {window.location.host}</span>
                <span>
                  Class code: <b>{schoolClass.code}</b>
                </span>
                <span>
                  Your name: <b>{slip.name}</b>
                </span>
                <span>
                  Your secret words: <b>{slip.secret}</b>
                </span>
                <small>Keep this slip safe. Don&apos;t share your secret words.</small>
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
}

// My class, at the bottom of the Teacher page, for the site's owner only:
// the server answers nobody else (backend/middlewares/owner.ts), so for
// every other teacher nothing shows. The owner makes a class, gives its
// code to the kids, and adds each kid with one press: the app picks the
// kid's name and secret words (backend/controllers/classes.ts), so no real
// name is ever typed in.
function MyClass({ onSaid }: { onSaid: (said: string) => void }) {
  const [classes, setClasses] = useState<SchoolClass[] | null>(null);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<(typeof GRADES)[number]>("4");
  const [busy, setBusy] = useState(false);
  // Where the last press failed: a class's id, or "new" for the form
  const [failed, setFailed] = useState<string | null>(null);
  // With a class already made, the form waits behind "Add another class"
  const [adding, setAdding] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  // "Add another class" goes away when pressed: the keyboard moves to the
  // form it opened (never on page load, when nothing was pressed)
  useEffect(() => {
    if (adding) nameField.current?.focus();
  }, [adding]);

  useEffect(() => {
    let current = true;
    api
      .fetchClasses()
      .then(({ data }) => {
        if (current && Array.isArray(data) && data.every(isClass)) setClasses(data);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  if (!classes) return null;

  const save = async (where: string, ask: () => Promise<{ data: unknown }>, said: (saved: SchoolClass) => string) => {
    setBusy(true);
    setFailed(null);
    try {
      const { data } = await ask();
      if (!isClass(data)) throw new Error("Unexpected answer");
      // A class already listed is replaced; a new one goes last
      setClasses((old = []) =>
        (old ?? []).some((c) => c._id === data._id)
          ? (old ?? []).map((c) => (c._id === data._id ? data : c))
          : [...(old ?? []), data]
      );
      onSaid(said(data));
      setBusy(false);
      return true;
    } catch {
      setFailed(where);
      setBusy(false);
      return false;
    }
  };

  const makeClass = async (event: FormEvent) => {
    event.preventDefault();
    // Nothing typed: back to the field
    if (!name.trim()) return nameField.current?.focus();
    const made = await save("new", () => api.makeClass({ name: name.trim(), grade }), (c) => `${c.name} is ready. Its class code is ${c.code.split("").join(" ")}.`);
    if (made) {
      setName("");
      setAdding(false);
    }
  };

  return (
    <section className="paper-review__switch paper-review__owner paper-class" aria-labelledby="my-class">
      <h2 id="my-class" className="paper-review__owner-title">
        My class
      </h2>

      {classes.map((c) => (
        <div key={c._id} className="paper-review__owner-flag" role="group" aria-label={c.name}>
          <h3 className="paper-class__name">
            {c.name} <span className="paper-review__owner-count">Grade {c.grade}</span>
          </h3>
          <p className="paper-class__code-line">
            Class code <span className="paper-class__code" translate="no">
              {c.code}
            </span>
          </p>
          <p className="paper-review__owner-count">
            Kids sign in with this code, their name and their secret words.
          </p>
          {c.kids.length > 0 && (
            <ul className="paper-class__kids">
              {c.kids.map((kid) => (
                <KidRow key={kid.id} kid={kid} onSaid={onSaid} />
              ))}
            </ul>
          )}
          {failed === c._id && (
            <p className="paper-review__failed" role="alert">
              {FAILED}
            </p>
          )}
          <AddAndPrint
            schoolClass={c}
            busy={busy}
            onSaid={onSaid}
            onAdd={(count) =>
              save(
                c._id,
                () => api.addKids(c._id, count),
                (saved) =>
                  count === 1
                    ? `${saved.kids[saved.kids.length - 1]?.name ?? "A kid"} joined ${saved.name}.`
                    : `${count} kids joined ${saved.name}. It has ${saved.kids.length} now.`
              )
            }
          />
        </div>
      ))}

      {classes.length > 0 && !adding ? (
        <button type="button" className="paper-btn paper-class__another" onClick={() => setAdding(true)}>
          Add another class
        </button>
      ) : (
        <form className="paper-review__owner-flag" aria-label="New class" onSubmit={makeClass}>
          <div className="paper-join__field">
            <label htmlFor="new-class-name">Class name</label>
            <input
              id="new-class-name"
              ref={nameField}
              name="class-name"
              className="paper-join__input"
              value={name}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="paper-join__field">
            <label htmlFor="new-class-grade">Grade</label>
            <select
              id="new-class-grade"
              name="grade"
              className="paper-join__input"
              value={grade}
              onChange={(event) => setGrade(event.target.value as (typeof GRADES)[number])}
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  Grade {g}
                </option>
              ))}
            </select>
          </div>
          {failed === "new" && (
            <p className="paper-review__failed" role="alert">
              {FAILED}
            </p>
          )}
          <button type="submit" className="paper-btn paper-btn--action" disabled={busy}>
            {busy ? "Saving…" : "Make a class"}
          </button>
        </form>
      )}
    </section>
  );
}

export default MyClass;
