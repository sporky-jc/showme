import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import * as api from "../api";
import type { OwnerSettings as Settings, OwnerSettingsBody } from "../api/types";
import { useFeature } from "../features";
import { when } from "./when";

// The two switches
type Flag = Exclude<keyof OwnerSettingsBody, "signUpCeiling" | "autoDecide">;
// Anything in the panel that can be saved: a switch, or the sign-up ceiling
type Setting = keyof OwnerSettingsBody;

// The daily ceiling on new sign-ups: a whole number from 0 to 500
const CEILING_MOST = 500;
const asCeiling = (typed: string) => {
  // A pasted number can come with a space
  if (!/^\d{1,3}$/.test(typed.trim())) return null;
  const number = Number(typed.trim());
  return number <= CEILING_MOST ? number : null;
};

// Only what the contract says (backend/contract/api.ts): anything else hides
// the panel. The highlights switch may be missing while an older server is
// still deployed; then only AI reading shows.
const isSettings = (data: unknown): data is Settings => {
  const tagger = (data as Partial<Settings> | null)?.senseTagger;
  const highlights = (data as Partial<Settings> | null)?.showAiHighlights;
  return (
    typeof tagger === "object" &&
    tagger !== null &&
    typeof tagger.on === "boolean" &&
    typeof tagger.ready === "boolean" &&
    typeof tagger.today === "number" &&
    typeof tagger.perDay === "number" &&
    (highlights === undefined || (typeof highlights === "object" && highlights !== null && typeof highlights.on === "boolean"))
  );
};

// Today's sign-ups and the ceiling, when the server sends them (an older
// server doesn't; then the row is left out)
const signUpsOf = (settings: Settings) => {
  const signUps = (settings as Partial<Settings>).signUps;
  return typeof signUps === "object" && signUps !== null && typeof signUps.today === "number" && typeof signUps.ceiling === "number"
    ? signUps
    : null;
};

// "Scribbles decides" (tasks/decide-mode-plan.md), when the server sends it
// (an older server doesn't; then the group is left out)
const autoDecideOf = (settings: Settings) => {
  const auto = (settings as Partial<Settings>).autoDecide;
  return typeof auto === "object" &&
    auto !== null &&
    (auto.state === "off" || auto.state === "on" || auto.state === "limit") &&
    typeof auto.deployDecides === "boolean" &&
    typeof auto.lastHour === "number" &&
    typeof auto.perHour === "number"
    ? auto
    : null;
};

// What the screen reader hears after "Scribbles decides" changes: the same
// state the panel shows (on but waiting where the site isn't set up for it)
const saidOfAuto = (auto: NonNullable<ReturnType<typeof autoDecideOf>>) =>
  auto.state === "off"
    ? "Scribbles decides: off."
    : auto.state === "limit"
      ? "Scribbles decides: stopped."
      : auto.deployDecides
        ? "Scribbles decides: on."
        : "Scribbles decides: waiting. He starts deciding once this site is set up for it.";

// What the screen reader hears after a change
const SAID: Record<Flag, (on: boolean) => string> = {
  senseTagger: (on) => (on ? "AI reading is on. Kids don't see its highlights yet." : "AI reading is off."),
  showAiHighlights: (on) =>
    on ? "Kids now see the AI highlights in the Gallery." : "Kids see only the word list's highlights.",
};

// The Owner settings, at the bottom of the Teacher page, for the site's owner
// only: the server answers nobody else (backend/middlewares/owner.ts), so for
// every other teacher nothing shows. First comes "Scribbles decides"
// (tasks/decide-mode-plan.md): whether Scribbles approves and sends back the
// easy sentences himself, where the site is set up for it. Last comes the
// daily ceiling on new
// sign-ups with today's count (backend/models/signUpDay.ts): the owner types
// a new number and saves; 0 closes sign-up. Before it, two feature flags
// (backend/models/ownerSettings.ts), for the sense tagger (backend/tagger/,
// Stage A of tasks/sense-words-plan.md):
// - AI reading: two free AIs read each approved sentence and save the sense
//   words they agree on, from the next run (within 10 minutes). Kids see
//   nothing of it.
// - AI highlights for kids: the Gallery lights up those words too, from the
//   next page load.
// So the AI can be measured in the background, then shown, or hidden again.
function OwnerSettings({ onSaid }: { onSaid: (said: string) => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState<Setting | null>(null);
  const [failed, setFailed] = useState<Setting | null>(null);
  // The sign-up ceiling as typed, and whether the last Save found it wasn't
  // a number that can be saved
  const [typed, setTyped] = useState("");
  const [badNumber, setBadNumber] = useState(false);
  // Counts the Saves that found a bad number, to send the keyboard back to
  // the box once the words about it are on the page (so they can't push the
  // box out of view after it was scrolled to)
  const [badTries, setBadTries] = useState(0);
  // Counts the ceiling Saves the server answered, well or not
  const [answers, setAnswers] = useState(0);
  const ceilingBox = useRef<HTMLInputElement>(null);
  const ceilingForm = useRef<HTMLFormElement>(null);
  // "Let Scribbles decide again?" after a stop at the hourly limit, and
  // where the keyboard goes once it opens or closes
  const [sure, setSure] = useState(false);
  const autoButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"keep" | "button" | null>(null);
  // The row is about family sign-up, which can be off for the whole site
  const signUpOn = useFeature("classCodes");
  // Sense highlights can be off for the whole site (see features.ts), as
  // they are on production. Then kids see none, whatever this switch says.
  const lit = useFeature("senseHighlights");

  useEffect(() => {
    let current = true;
    api
      .fetchOwnerSettings()
      .then(({ data }) => {
        if (current && isSettings(data)) {
          setSettings(data);
          setTyped(String(signUpsOf(data)?.ceiling ?? ""));
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (badTries === 0) return;
    ceilingBox.current?.focus();
    // Enter in the box leaves the keyboard where it is, so nothing scrolls:
    // bring the box back if the new words pushed it off the screen
    ceilingBox.current?.scrollIntoView?.({ block: "nearest" });
  }, [badTries]);

  // An answer can put new words above the box (a notice, or that the save
  // failed). On a phone they push the box and Save under the bottom menu:
  // bring the keyboard's place back into view.
  useEffect(() => {
    if (answers === 0) return;
    const place = document.activeElement;
    if (place && ceilingForm.current?.contains(place)) place.scrollIntoView?.({ block: "nearest" });
  }, [answers]);

  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (target === "keep" ? keepButton : autoButton).current?.focus();
  });

  if (!settings) return null;
  const tagger = settings.senseTagger;
  const auto = autoDecideOf(settings);
  const highlights = settings.showAiHighlights as Settings["showAiHighlights"] | undefined;

  const change = async (flag: Flag, on: boolean) => {
    setSaving(flag);
    setFailed(null);
    try {
      const { data } = await api.changeOwnerSettings({ [flag]: on });
      if (!isSettings(data)) throw new Error("Unexpected answer");
      setSettings(data);
      onSaid(SAID[flag](flag === "senseTagger" ? data.senseTagger.on : (data.showAiHighlights?.on ?? on)));
    } catch {
      setFailed(flag);
    }
    setSaving(null);
  };

  // Let Scribbles decide, or stop him. Its time is saved with it, so only
  // what the review line settles after this is decided by him.
  // The button stays where it is while saving (aria-disabled, and a second
  // press does nothing), so the keyboard keeps its place; focus moves only
  // when the "Sure?" step closes.
  const changeAutoDecide = async (on: boolean) => {
    if (saving !== null) return;
    setSaving("autoDecide");
    setFailed(null);
    try {
      const { data } = await api.changeOwnerSettings({ autoDecide: on ? "on" : "off" });
      const auto = isSettings(data) ? autoDecideOf(data) : null;
      if (!auto) throw new Error("Unexpected answer");
      setSettings(data as Settings);
      onSaid(saidOfAuto(auto));
      if (sure) {
        setSure(false);
        focusNext.current = "button";
      }
    } catch {
      // A "Sure?" that didn't save stays open, on its safe answer
      setFailed("autoDecide");
      if (sure) focusNext.current = "keep";
    }
    setSaving(null);
  };

  // Save the sign-up ceiling (the button, or Enter in the box)
  const saveCeiling = async (event: FormEvent) => {
    event.preventDefault();
    // A second press while one is saving does nothing. (The button isn't
    // switched off for it: that would drop the keyboard's place.)
    if (saving !== null) return;
    const ceiling = asCeiling(typed);
    if (ceiling === null) {
      setBadNumber(true);
      setFailed(null);
      setBadTries((tries) => tries + 1);
      return;
    }
    setBadNumber(false);
    setSaving("signUpCeiling");
    setFailed(null);
    try {
      const { data } = await api.changeOwnerSettings({ signUpCeiling: ceiling });
      if (!isSettings(data)) throw new Error("Unexpected answer");
      setSettings(data);
      const saved = signUpsOf(data)?.ceiling ?? ceiling;
      setTyped(String(saved));
      const full = (signUpsOf(data)?.today ?? 0) >= saved ? " Sign-up is full for today." : "";
      onSaid(saved === 0 ? "Saved. Sign-up is closed." : `Saved. Up to ${saved} new sign-ups a day.${full}`);
    } catch {
      setFailed("signUpCeiling");
    }
    setSaving(null);
    setAnswers((count) => count + 1);
  };

  const signUps = signUpOn ? signUpsOf(settings) : null;

  const failedNote = (flag: Setting) =>
    failed === flag && (
      <p className="paper-review__failed" role="alert">
        That didn&apos;t change. Check your internet connection, then press the button again.
      </p>
    );

  return (
    <section className="paper-review__switch paper-review__owner" aria-labelledby="owner-settings">
      <h2 id="owner-settings" className="paper-review__owner-title">
        Owner settings
      </h2>

      {auto && (
        <div className="paper-review__owner-flag" role="group" aria-label="Scribbles decides">
          {auto.state === "off" ? (
            <p className="paper-review__switch-state">
              <strong>Scribbles decides: off.</strong> Scribbles only suggests. Teachers make every choice.
            </p>
          ) : auto.state === "limit" ? (
            <p className="paper-review__switch-state">
              <strong>Scribbles decides: stopped.</strong> He reached {auto.perHour} decisions in an hour, so he
              stopped. Check Recent decisions before you let him decide again. He can start again once he has made
              fewer than {auto.perHour} in the last hour ({auto.lastHour} now).
            </p>
          ) : auto.deployDecides ? (
            <>
              {/* True to backend/reviewer/decide.ts: a worry the big helper cleared, or a worrying word the helpers did, gets a "look" mark;
                  a certain trick only the safety model worried about (h202) is sent back with no note. Keep these words in step. */}
              <p className="paper-review__switch-state">
                <strong>Scribbles decides: on{auto.changedAt ? `, since ${when(auto.changedAt)}` : ""}.</strong> He
                approves and sends back the easy ones. After two tries he sends a writing miss back with more help, and it
                shows in &quot;Have a look.&quot; A spelling miss waits for a teacher then. A worry waits for a teacher, unless the big helper says
                it&apos;s OK. So does a word that can be a worry, unless all his helpers say it&apos;s OK. Then Scribbles may decide it, and it shows there too. A trick to fool him may just be
                sent back.
              </p>
              <p className="paper-review__owner-count">
                {auto.lastHour} decisions in the last hour. He stops at {auto.perHour}.
              </p>
            </>
          ) : (
            <p className="paper-review__switch-state">
              <strong>Scribbles decides: waiting.</strong> This site isn&apos;t set up for Scribbles to decide yet, so he
              only suggests here. He starts deciding once it is.
            </p>
          )}
          {failedNote("autoDecide")}
          {!sure && (
            <button
              ref={autoButton}
              type="button"
              className={auto.state === "off" ? "paper-btn paper-btn--action" : "paper-btn"}
              aria-disabled={saving !== null || undefined}
              onClick={() => {
                if (saving !== null) return;
                if (auto.state === "limit") {
                  focusNext.current = "keep";
                  setFailed(null);
                  setSure(true);
                } else {
                  changeAutoDecide(auto.state === "off");
                }
              }}
            >
              {saving === "autoDecide"
                ? "Saving…"
                : auto.state === "off"
                  ? "Let Scribbles decide"
                  : auto.state === "limit"
                    ? "Let Scribbles decide again"
                    : "Stop Scribbles deciding"}
            </button>
          )}
          {sure && (
            <div className="paper-review__switch-confirm" role="group" aria-label="Let Scribbles decide again?">
              <p>
                Let Scribbles decide again? He starts with new sentences only. Sentences waiting now stay for a
                teacher.
              </p>
              <div className="paper-review__decide">
                <button
                  type="button"
                  className="paper-btn"
                  aria-disabled={saving !== null || undefined}
                  onClick={() => changeAutoDecide(true)}
                >
                  {saving === "autoDecide" ? "Saving…" : "Yes, let him decide"}
                </button>
                <button
                  ref={keepButton}
                  type="button"
                  className="paper-btn"
                  aria-disabled={saving !== null || undefined}
                  onClick={() => {
                    if (saving !== null) return;
                    focusNext.current = "button";
                    setSure(false);
                  }}
                >
                  Keep him stopped
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="paper-review__owner-flag" role="group" aria-label="AI reading">
        <p className="paper-review__switch-state">
          <strong>AI reading: {tagger.on ? "on" : "off"}.</strong>{" "}
          {tagger.on
            ? "Two AIs read each sentence you approve and save the sense words they agree on."
            : "The AIs don't read new sentences."}
        </p>
        <p className="paper-review__owner-count">
          Read today: {tagger.today} of {tagger.perDay} sentences.
        </p>
        {!tagger.ready && <p className="paper-review__owner-count">It needs the Cloudflare keys before it can run.</p>}
        {failedNote("senseTagger")}
        <button
          type="button"
          className={tagger.on ? "paper-btn" : "paper-btn paper-btn--action"}
          disabled={saving !== null}
          onClick={() => change("senseTagger", !tagger.on)}
        >
          {saving === "senseTagger" ? "Saving…" : tagger.on ? "Turn AI reading off" : "Turn AI reading on"}
        </button>
      </div>

      {highlights && !lit && (
        <div className="paper-review__owner-flag" role="group" aria-label="AI highlights for kids">
          <p className="paper-review__switch-state">
            <strong>AI highlights for kids: off on this site.</strong> Sense highlights are switched off here, so
            kids see plain sentences. What the AIs found stays hidden.
          </p>
        </div>
      )}

      {highlights && lit && (
        <div className="paper-review__owner-flag" role="group" aria-label="AI highlights for kids">
          <p className="paper-review__switch-state">
            <strong>AI highlights for kids: {highlights.on ? "on" : "off"}.</strong>{" "}
            {highlights.on
              ? "The Gallery lights up the sense words both AIs agreed on."
              : "Kids see only the word list's highlights. What the AIs found stays hidden."}
          </p>
          {failedNote("showAiHighlights")}
          <button
            type="button"
            className={highlights.on ? "paper-btn" : "paper-btn paper-btn--action"}
            disabled={saving !== null}
            onClick={() => change("showAiHighlights", !highlights.on)}
          >
            {saving === "showAiHighlights"
              ? "Saving…"
              : highlights.on
                ? "Hide AI highlights from kids"
                : "Show AI highlights to kids"}
          </button>
        </div>
      )}

      {signUps && (
        <div className="paper-review__owner-flag" role="group" aria-label="New sign-ups">
          <p className="paper-review__switch-state">
            <strong>
              New sign-ups today: {signUps.today} of {signUps.ceiling}.
            </strong>{" "}
            {signUps.ceiling > 0 && signUps.today < signUps.ceiling && (
              <span>When the day is full, sign-up stops until tomorrow.</span>
            )}
          </p>
          {/* There when the page opens, so plain words: an alert would cut
              in on every visit to the Teacher page */}
          {signUps.ceiling === 0 ? (
            <p className="paper-review__owner-full">
              <strong>Sign-up is closed.</strong> To open it, make the number bigger than 0.
            </p>
          ) : (
            signUps.today >= signUps.ceiling && (
              <p className="paper-review__owner-full">
                <strong>Sign-up is full for today.</strong> It opens again tomorrow. To open it now, make the number
                bigger.
              </p>
            )
          )}
          <form ref={ceilingForm} className="paper-review__owner-ceiling" onSubmit={saveCeiling} noValidate>
            <label htmlFor="owner-ceiling">Most new sign-ups a day</label>
            <p id="owner-ceiling-hint" className="paper-review__owner-count">
              From 0 to 500. 0 closes sign-up.
            </p>
            {badNumber && (
              <p key={badTries} id="owner-ceiling-bad" className="paper-review__failed" role="alert">
                Type a whole number from 0 to 500.
              </p>
            )}
            {failedNote("signUpCeiling")}
            <div className="paper-review__owner-ceiling-row">
              <input
                id="owner-ceiling"
                ref={ceilingBox}
                className="paper-review__owner-box"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={typed}
                aria-invalid={badNumber || undefined}
                aria-describedby={badNumber ? "owner-ceiling-hint owner-ceiling-bad" : "owner-ceiling-hint"}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setBadNumber(false);
                }}
              />
              <button
                type="submit"
                className={typed !== String(signUps.ceiling) ? "paper-btn paper-btn--action" : "paper-btn"}
                aria-disabled={saving !== null || undefined}
              >
                {saving === "signUpCeiling" ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

export default OwnerSettings;
