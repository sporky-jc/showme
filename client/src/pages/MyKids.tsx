import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import * as api from "../api";
import type { Family, MyKid } from "../api/types";
import { WAY_IN } from "../wayIn";

// My kids (spec/SPEC-family-sign-up.md): a grown-up's own family. They add
// a kid with one press (the app picks the kid's name and secret words, so
// no real name is ever typed in), look up or renew the secret words, print
// a sign-in badge, see how many devices know a kid, and keep a notebook private.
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
    <div className="paper-kids__ask" role="group" aria-label={`${label}?`}>
      <p>{warning}</p>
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
  onFamily,
  onSaid,
}: {
  kid: MyKid;
  code: string;
  onFamily: (family: Family) => void;
  onSaid: (said: string) => void;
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

  return (
    <li className="paper-card paper-kids__kid">
      <h3 className="paper-kids__name" translate="no">
        {kid.name}
      </h3>

      <div className="paper-kids__row">
        {secret === null ? (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Show secret for ${kid.name}`}
            disabled={busy}
            onClick={() =>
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
          disabled={busy}
          onClick={() =>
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
            disabled={busy}
            onClick={() =>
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
                onSaid(`${kid.name} has new secret words.`);
              })
            }
          />
        </div>
      )}

      <div className="paper-kids__row">
        <p className="paper-kids__note">{devicesLine(kid)}</p>
        {kid.devices > 0 && (
          <button
            type="button"
            className="paper-btn"
            aria-label={`Sign out ${kid.name} on every device`}
            disabled={busy}
            onClick={() => changeFamily(() => api.forgetKidDevices(kid.id), () => `${kid.name} is signed out on every device.`)}
          >
            Sign out on every device
          </button>
        )}
      </div>

      <label className="paper-kids__private">
        <input
          type="checkbox"
          checked={kid.private}
          disabled={busy}
          onChange={(event) => {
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

      {failed && (
        <p className="paper-review__failed" role="alert">
          {failed}
        </p>
      )}
      {slip !== null && <Slip code={code} name={kid.name} secret={slip} onDone={() => setSlip(null)} />}
    </li>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="paper-kids">
      <h1>My kids</h1>
      {children}
    </div>
  );
}

function MyKids() {
  // undefined: still asking. null: the server didn't answer with families
  // (not signed in, not a grown-up, or no connection).
  const [families, setFamilies] = useState<Family[] | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  // Where the last press failed (a family's id), and why
  const [failed, setFailed] = useState<{ at: string; why: string } | null>(null);
  const [said, setSaid] = useState("");

  useEffect(() => {
    let current = true;
    api
      .fetchFamilies()
      .then(({ data }) => {
        if (current) setFamilies(Array.isArray(data) && data.every(isFamily) ? data : null);
      })
      .catch(() => {
        if (current) setFamilies(null);
      });
    return () => {
      current = false;
    };
  }, []);

  if (families === undefined) {
    return (
      <Shell>
        <p role="status">Getting your family…</p>
      </Shell>
    );
  }
  if (families === null) {
    return (
      <Shell>
        <p>My kids is for grown-ups who have signed up. Sign in, then come back to this page.</p>
        <p>
          <Link to="/" className="paper-btn">
            Back to home
          </Link>
        </p>
      </Shell>
    );
  }

  const replace = (family: Family) => setFamilies((old) => (old ?? []).map((f) => (f._id === family._id ? family : f)));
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

  return (
    <Shell>
      <p className="paper-kids__lead">
        Add a kid, and the app picks a name and three secret words for them. Print their sign-in badge: it has all they need to
        sign in.
      </p>

      {families.map((family, index) => (
        <section key={family._id} className="paper-kids__family" aria-label={families.length > 1 ? `Family ${index + 1}` : "My family"}>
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

          {family.kids.length > 0 && (
            <ul className="paper-kids__list">
              {family.kids.map((kid) => (
                <KidCard key={kid.id} kid={kid} code={family.code} onFamily={replace} onSaid={setSaid} />
              ))}
            </ul>
          )}

          <button
            type="button"
            className="paper-btn paper-btn--action"
            disabled={busy}
            onClick={() =>
              change(family, () => api.addKid(family._id), (saved) => `${saved.kids[saved.kids.length - 1]?.name ?? "A kid"} is added.`)
            }
          >
            {busy ? "Saving…" : "Add a kid"}
          </button>
          {failed?.at === family._id && (
            <p className="paper-review__failed" role="alert">
              {failed.why}
            </p>
          )}
        </section>
      ))}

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
