import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useSelector, useDispatch, useStore } from "react-redux";
import Scribbles from "../scribbles";
import ScribblesNote from "../components/ScribblesNote";
import { noteKind } from "../components/noteKind";
import type { NoteKind } from "../components/noteKind";
import PageLoading from "../components/PageLoading";
import RecentDecisions from "../components/RecentDecisions";
import PausedFamilies from "../components/PausedFamilies";
import { listed } from "../components/pauseWords";
import ReviewerSwitch from "../components/ReviewerSwitch";
import AtAGlance, { type QueueFilter } from "../components/AtAGlance";
import HaveALook, { HAVE_A_LOOK_ID } from "../components/HaveALook";
import { groupOf, groupPlace, type GroupId } from "../components/queueGroups";
import OwnerSettings from "../components/OwnerSettings";
import MoreToRead from "../components/MoreToRead";
import type { CountsFor } from "../components/useReviewCount";
import { movedOn } from "../components/movedOn";
import * as api from "../api";
import {
  updatePendingApprovalSentences,
  fetchApprovalSentences,
} from "../actions/approvalsentences";
import type { AxiosError } from "axios";
import type { PauseAnswer, PausedFamily, QueueSentence, ReviewDecision, ReviewTip, ReviewTipId } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";

// Some accounts have no last name
const nameOf = ({ author }: QueueSentence) =>
  author.lastName ? `${author.firstName} ${author.lastName}` : author.firstName;

// How long a sentence has waited, in words ("today", "2 days ago"), by the
// calendar: one sent yesterday afternoon reads "yesterday" this morning
const waitedSince = (createdAt: string, now: number) => {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(new Date(createdAt).getTime())) / 86_400_000);
  if (!(days >= 1)) return "today"; // also a missing or future date
  return days === 1 ? "yesterday" : `${days} days ago`;
};

// The show sentence, with the words Scribbles found misspelled marked
const withMisspellings = (show: string, misspelled: string[] = []) => {
  if (misspelled.length === 0) return show;
  const escaped = misspelled.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = show.split(new RegExp(`\\b(${escaped.join("|")})\\b`, "g"));
  // Each part keyed by where it starts in the sentence
  let at = 0;
  return parts.map((part, i) => {
    const start = at;
    at += part.length;
    // The split keeps each match at an odd place
    return i % 2 === 1 ? (
      <mark key={`word-${start}`} className="paper-review__misspelled">
        {part}
        <span className="visually-hidden"> (misspelled)</span>
      </mark>
    ) : (
      <React.Fragment key={`text-${start}`}>{part}</React.Fragment>
    );
  });
};

// How long the buttons stay off after the cards have moved: a double press,
// or a press on its way down, must not decide the card that took the place
// of the one it was meant for
const SETTLE_MS = 800;

// The author of a sentence kept after its kid was removed
// (backend/models/removedKid.ts). Only the question's words lean on this.
const REMOVED_KID = "Removed kid";

// How many tips "Try again" offers before "See all tips"
const TIPS_SHOWN = 3;

// The Teacher page, for the reviewer who reads as Scribbles: the sentences
// waiting for review, each on a card with the way to approve it or send it
// back with a tip the student sees. Where Scribbles has read a sentence
// first (the AI reviewer, backend/reviewer/), his note says what he
// suggests; the teacher still decides. A sentence that may mean a student
// needs help comes first, then the longest wait.
// `known`: how many sentences the server says wait, for the same teacher (the
// Teacher link's badge asks). Nothing to compare with until it has answered.
function Admin({ known = null }: { known?: CountsFor | null }) {
  // grab global state from redux store
  const user = useSelector((state: RootState) => state.user);
  // Whether the server has said who is logged in since the page opened. Until
  // then `user` is only who this browser remembers, perhaps a student who
  // used it earlier while an admin has just logged in.
  const sessionChecked = useSelector(
    (state: RootState) => state.session.checked
  );
  const sentencesAwaitingApproval = useSelector(
    (state: RootState) => state.approvalsentences
  );

  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const navigate = useNavigate();
  const isAdmin = user.isAdmin === true;

  // Whether the queue has arrived, the sentence being saved (its buttons and
  // everyone else's wait), what just happened (read out by screen readers),
  // and a decision the server didn't take.
  const [loaded, setLoaded] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [deciding, setSaving] = useState<string | null>(null);
  // The latest queue is wanted: by "Show the latest" (with the counts that
  // said there's more), by pressing "Teacher" while on the page, or by
  // switching where the notes come from ("source", which keeps the keyboard
  // on that switch). Nothing can be pressed until it has come.
  const [wanted, setWanted] = useState<{ by: "button" | "link" | "source"; counted: CountsFor | null } | null>(null);
  const saving = deciding ?? (wanted && "the latest");
  const { key } = useLocation();
  const [visit, setVisit] = useState(key);
  const getLatest = (by: "link" | "source") => {
    if (loaded === "ready") setWanted({ by, counted: null });
    // It never arrived: the same as its "Try again"
    if (loaded === "failed") {
      setLoaded("loading");
      setAttempt((n) => n + 1);
    }
  };
  if (visit !== key) {
    setVisit(key);
    getLatest("link");
  }
  const [said, setSaid] = useState("");
  // Why the last decision didn't count, if it didn't: it couldn't be saved,
  // or the sentence had changed or was already reviewed ("stale")
  const [failed, setFailed] = useState<false | "failed" | "stale" | "latest">(false);
  // "Now", for how long each sentence has waited: read once, when the page
  // opens, so the cards don't change while they're being read
  const [now] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  // The tips a teacher can send back, and the card whose "Try again" is
  // open: the tip chosen there (null: none), and whether every tip shows
  const [tips, setTips] = useState<ReviewTip[]>([]);
  const [choosing, setChoosing] = useState<{ id: string; tip: ReviewTipId | null; all: boolean } | null>(null);
  // How many decisions have been saved here, so the recent decisions (when
  // open) are asked for again after each one
  const [decided, setDecided] = useState(0);
  // Bumped when a sentence may have left "Have a look" some other way (an
  // undo in Recent decisions, a family paused), so only that list asks again
  const [lookAgain, setLookAgain] = useState(0);
  // Which group the queue shows (AtAGlance.tsx), and whether the sentences
  // still being read are unfolded
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [showReading, setShowReading] = useState(false);
  // What the server counts (the badge's numbers, NavbarComp.tsx), against
  // what this page shows. Only counts asked for with this very queue on the
  // page: older ones are about the cards before a decision.
  const counted = loaded === "ready" && known?.queue === sentencesAwaitingApproval ? known : null;
  const missing = {
    waiting: Math.max(0, (counted?.waiting ?? 0) - sentencesAwaitingApproval.length),
    checkIn: Math.max(
      0,
      (counted?.checkIn ?? 0) - sentencesAwaitingApproval.filter((each) => groupOf(each.suggestion) === "needs-you").length
    ),
  };
  const more = missing.waiting > 0 || missing.checkIn > 0;
  // The counts when the latest was last asked for, and the queue it brought:
  // no more than that and still missing some, they can't be shown
  const [latest, setLatest] = useState<CountsFor | null>(null);
  const stuck =
    more && latest !== null && counted !== null && latest.queue === counted.queue && counted.waiting <= latest.waiting && counted.checkIn <= latest.checkIn;
  // The count fell after it: what comes later is new, and can be shown
  if (latest !== null && counted !== null && latest.queue === counted.queue) {
    if (!more) setLatest(null);
    else if (counted.waiting < latest.waiting || counted.checkIn < latest.checkIn)
      setLatest({ ...latest, waiting: Math.min(counted.waiting, latest.waiting), checkIn: Math.min(counted.checkIn, latest.checkIn) });
  }
  // The page as it was when its cards had been still long enough to press.
  // A new list, or a message above the cards that came or went, moves them.
  const above = `${failed} ${more} ${stuck}`;
  const [settled, setSettled] = useState({ queue: sentencesAwaitingApproval, above });
  const holding = settled.queue !== sentencesAwaitingApproval || settled.above !== above;
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setSettled({ queue: sentencesAwaitingApproval, above }), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [holding, sentencesAwaitingApproval, above]);
  const busy = saving !== null || holding;
  // The families paused now, for the teacher who may pause (nobody else is
  // sent any), and the card whose question is open: "Pause Family …?", or
  // "Put this in the gallery?" for a "Check in"
  const [paused, setPaused] = useState<PausedFamily[]>([]);
  const [asking, setAsking] = useState<{ id: string; createdAt: string; about: "pause" | "approve" } | null>(null);
  // (About the words it was opened on: a new date is new words to read)
  const asks = (sentence: QueueSentence, about: "pause" | "approve") =>
    asking?.id === sentence._id && asking.createdAt === sentence.createdAt && asking.about === about;
  // How many are in "Have a look" (HaveALook.tsx), for the glance row
  const [looks, setLooks] = useState(0);

  // Retrieve all sentences pending approval (the server checks again), once
  // the user is an admin. Only when that changes (or on Try again), not on
  // every update of the user or the login check: a second request answered
  // after an approval would bring back the queue from before it.
  useEffect(() => {
    if (!isAdmin) return;
    let current = true;
    dispatch(fetchApprovalSentences()).then((arrived) => {
      if (!current) return;
      // The first cards shown: nothing has moved
      setSettled({ queue: store.getState().approvalsentences, above: "false false false" });
      setLoaded(arrived ? "ready" : "failed");
    });
    return () => {
      current = false;
    };
  }, [isAdmin, dispatch, store, attempt]);

  // The tips for "Try again". Without them, only Scribbles' pick and "No
  // tip" are offered.
  useEffect(() => {
    if (!isAdmin) return;
    let current = true;
    api
      .fetchReviewTips()
      .then(({ data }) => {
        if (current && Array.isArray(data)) {
          setTips(data.filter((tip) => typeof tip?.id === "string" && typeof tip?.text === "string"));
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [isAdmin]);

  // The paused families. Without them (an older server, or the feature is
  // off) the page is as it was.
  useEffect(() => {
    if (!isAdmin) return;
    let current = true;
    api
      .fetchPausedFamilies()
      .then(({ data }) => {
        if (current && Array.isArray(data)) setPaused(data);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [isAdmin, attempt]);

  // The server says this isn't an admin: send back to home page. Not before
  // it has answered, or a remembered student sends an admin away.
  useEffect(() => {
    if (sessionChecked && !isAdmin) navigate("/");
  }, [sessionChecked, isAdmin, navigate]);

  // Where the keyboard goes once a decision has been answered. Used (once)
  // after the redraw that turns the buttons back on.
  // `place`: the name on the card that took its place, never a button there,
  // so a held Enter can't decide a sentence nobody has read.
  // `id`: that card's first button, to press again. Or with `on`: its name
  // (its words may be new), its "Pause Family …", or its question's "Yes".
  const focusNext = useRef<{ id: string; on?: "name" | "pause" | "yes" } | { place: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const waiting = useRef(false);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    // The teacher has moved on while its button was off: leave them there
    if (waiting.current && movedOn()) focusNext.current = null;
    waiting.current = false;
    if (!focusNext.current) return;
    const cards = list.current?.querySelectorAll("li[data-sentence]") ?? [];
    const card =
      "id" in target
        ? list.current?.querySelector(`li[data-sentence="${CSS.escape(target.id)}"]`)
        : cards[Math.min(target.place, cards.length - 1)];
    const on = "id" in target ? target.on : "name";
    const yes = () => card?.querySelector<HTMLElement>(".paper-review__ask button");
    const spot =
      on === "name"
        ? card?.querySelector<HTMLElement>("h2")
        : on === "yes"
          ? yes()
          : on === "pause"
            ? // After a pause that didn't save the question is still open: back
              // to its "Yes, pause" button
              (card?.querySelector<HTMLElement>("button[data-pause]") ?? yes())
            : card?.querySelector<HTMLElement>("button:not([data-pause])");
    // Still off while the cards settle, and a button that's off can't take
    // the keyboard: the redraw that turns it on comes back here
    if (spot instanceof HTMLButtonElement && spot.disabled) {
      waiting.current = true;
      return;
    }
    focusNext.current = null;
    // No card left to go to (the queue is empty, or it couldn't be loaded):
    // the heading
    if (spot) spot.focus();
    else heading.current?.focus();
  });

  // A hold that the teacher didn't start (the count came in) turns off the
  // button (or tip) the keyboard is on, which drops it: it goes back after
  const dropped = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (busy) {
      if ((at instanceof HTMLButtonElement || at instanceof HTMLInputElement) && at.disabled) dropped.current = at;
      return;
    }
    const back = dropped.current;
    dropped.current = null;
    if (back?.isConnected && focusNext.current === null && !movedOn()) back.focus();
  }, [busy]);

  // `sentence` is the one on the card that was pressed, passed in directly:
  // looking it up by position could pick another one if the queue changed
  // between drawing the card and the press. `place` is where its card was.
  async function decide(sentence: QueueSentence, status: ReviewDecision, place: number, tip: ReviewTipId | null = null) {
    if (busy) return;
    setSaving(sentence._id);
    setFailed(false);
    const asked = asks(sentence, "approve");
    const outcome = await dispatch(updatePendingApprovalSentences(status, sentence, tip));
    if (outcome !== "saved") {
      // Ask for the queue again: the sentence may be gone (someone else
      // handled it) or changed (the student edited it, so it comes back with
      // its new words to read), and its old card shouldn't stay to fail again
      const reloaded = await dispatch(fetchApprovalSentences());
      const now = store.getState().approvalsentences.find((each) => each._id === sentence._id);
      const changed = now !== undefined && (now.show !== sentence.show || now.createdAt !== sentence.createdAt);
      const stale = reloaded && (outcome === "stale" || changed);
      // Changed words need reading, so what was open about the old ones
      // goes. So does a question whose card is gone, or it would be open
      // already if the sentence came back.
      if (stale || !now) setAsking(null);
      if (changed) setChoosing(null);
      focusNext.current = { id: sentence._id, on: stale ? "name" : asked ? "yes" : undefined };
      setSaving(null);
      // "Here's the latest" only if the latest did arrive
      setFailed(stale ? "stale" : "failed");
      return;
    }
    focusNext.current = { place };
    setChoosing(null);
    // A question open on another card closes: the keyboard may land there
    setAsking(null);
    setSaving(null);
    setDecided((n) => n + 1);
    // How many are left, so two decisions in a row never read the same
    // (a screen reader stays silent when the words don't change)
    const left = store.getState().approvalsentences.length;
    setSaid(
      (status === "approve"
        ? `Approved ${nameOf(sentence)}'s sentence.`
        : `Sent ${nameOf(sentence)}'s sentence back to try again.`) +
        (left === 0 ? " All caught up!" : ` ${left} waiting.`)
    );
  }

  // The latest queue, when it's wanted (above). Asked for once a save has
  // finished, so an old answer never lands after a decision.
  useEffect(() => {
    if (!wanted || deciding !== null || !isAdmin) return;
    let current = true;
    const from = document.activeElement;
    // (Not fetchApprovalSentences: an answer that a newer ask has replaced
    // must not reach the store either)
    const ask = async () => {
      let queue: QueueSentence[] | null = null;
      try {
        ({ data: queue } = await api.fetchApprovalSentences());
      } catch (error) {
        console.error((error as Error).message);
      }
      if (!current) return;
      setWanted(null);
      if (queue === null) {
        setFailed("latest");
        // Its button was off, which drops the keyboard
        if (wanted.by === "button") heading.current?.focus();
        return;
      }
      dispatch({ type: "FETCH_APPROVAL", payload: queue });
      // (why a decision didn't save stays on the page)
      setFailed((why) => (why === "latest" ? false : why));
      setLatest(wanted.counted && { ...wanted.counted, queue });
      setChoosing(null);
      setAsking(null);
      // Recent decisions and "Have a look" too
      setDecided((n) => n + 1);
      if (wanted.by === "source") return;
      setSaid(`Here's the latest. ${queue.length} waiting.`);
      // (unless the teacher has gone somewhere else meanwhile)
      if (document.activeElement === from || !movedOn()) heading.current?.focus();
    };
    void ask();
    return () => {
      current = false;
    };
  }, [wanted, deciding, isAdmin, dispatch]);

  // The queue and the paused list as the server has them after a pause or
  // an unpause
  const afterPause = ({ queue, paused: now }: PauseAnswer, nowSaid: string) => {
    dispatch({ type: "UPDATE_APPROVAL_SENTENCES", payload: queue });
    setPaused(now);
    setSaid(nowSaid);
    // (a paused family's sentences leave "Have a look" too)
    setLookAgain((n) => n + 1);
  };

  // Pause the family of the sentence on this card. `hidden` is how many of
  // its sentences the page showed waiting.
  async function pause(sentence: QueueSentence, place: number, hidden: number) {
    if (busy) return;
    setSaving(sentence._id);
    setFailed(false);
    try {
      const { data } = await api.pauseFamily(sentence._id);
      focusNext.current = { place };
      setAsking(null);
      // The server's count when its list has the family: a sentence may
      // have come in while the question was open
      const kids = (sentence.familyKids ?? []).join("\n");
      const now = data.paused.find((each) => each.tag === sentence.familyTag && each.kids.join("\n") === kids)?.hidden ?? hidden;
      afterPause(data, `Paused ${sentence.familyTag}. ${now === 1 ? "1 sentence is hidden." : `${now} sentences are hidden.`}`);
    } catch (error) {
      // The sentence was decided, or its family paused, somewhere else (or
      // this teacher may no longer pause): the latest queue and list, so
      // its card doesn't stay to fail again
      const status = (error as AxiosError).response?.status;
      const gone = status === 404 || status === 403;
      const reloaded = await dispatch(fetchApprovalSentences());
      // Waited for, so an old answer can't land after a later pause's
      try {
        const { data } = await api.fetchPausedFamilies();
        if (Array.isArray(data)) setPaused(data);
      } catch {
        // keep the list shown
      }
      // The question closes with its card, so it can't open by itself if
      // the sentence comes back
      const here = store.getState().approvalsentences.some((each) => each._id === sentence._id);
      if ((gone && reloaded) || !here) setAsking(null);
      focusNext.current = { id: sentence._id, on: gone && reloaded ? "name" : "pause" };
      setFailed(gone && reloaded ? "stale" : "failed");
    }
    setSaving(null);
  }

  // Only render page if logged in user is admin; while the server is still
  // being asked, show the usual loader
  if (!isAdmin) {
    return sessionChecked ? null : <PageLoading />;
  }
  if (loaded === "loading") return <PageLoading />;

  // By how much each needs the teacher (queueGroups.ts): a sentence that
  // may mean a student needs help first; within a group, the longest wait
  // first, so nobody is left at the bottom of a growing queue
  const kindOf = (sentence: QueueSentence): NoteKind | null =>
    sentence.suggestion ? noteKind(sentence.suggestion) : null;
  const groupFor = (sentence: QueueSentence) => groupOf(sentence.suggestion);
  const all = [...sentencesAwaitingApproval].sort(
    (a, b) =>
      groupPlace(groupFor(a)) - groupPlace(groupFor(b)) ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const count = all.length;
  const counts: Partial<Record<GroupId, number>> = {};
  for (const sentence of all) counts[groupFor(sentence)] = (counts[groupFor(sentence)] ?? 0) + 1;
  // A group emptied by the teacher's decisions shows everything again
  const showing: QueueFilter = filter !== "all" && !counts[filter] ? "all" : filter;
  // The ones still being read wait, folded, at the bottom of "All"
  const reading = showing === "all" ? all.filter((sentence) => groupFor(sentence) === "reading") : [];
  const queue = all.filter((sentence) =>
    showing === "all" ? groupFor(sentence) !== "reading" || showReading : groupFor(sentence) === showing
  );

  return (
    <div className="paper-review">
      <div className="paper-review__top">
        {/* With nothing waiting he moves down to the "All caught up!" card */}
        {!(loaded === "ready" && count === 0 && !more) && <Scribbles prop="check" size={70} decorative />}
        <h1 ref={heading} tabIndex={-1}>
          Needs your eyes
        </h1>
        {loaded === "ready" && count > 0 && (
          <span className="paper-status paper-status--turn">{count} waiting</span>
        )}
      </div>
      {/* Whether Scribbles is reading new sentences, and the button that
          pauses him (hidden if the server can't say) */}
      <ReviewerSwitch onSaid={setSaid} onSourceChanged={() => getLatest("source")} />
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {/* Right above the cards they filter */}
      {loaded === "ready" && count > 0 && (
        <AtAGlance
          counts={counts}
          total={count}
          noted={all.filter((each) => each.suggestion && !each.suggestion.waiting).length}
          filter={showing}
          onFilter={(to) => {
            setFilter(to);
            // A question would take the keyboard when its card came back
            setAsking(null);
          }}
          disabled={busy}
        />
      )}
      {/* Down to "Have a look" under the queue (also when nothing waits):
          a link, so it reads as moving, not as one more filter */}
      {loaded === "ready" && looks > 0 && (
        <a
          href={`#${HAVE_A_LOOK_ID}`}
          className="paper-review__link paper-review__look-link"
          onClick={(event) => {
            const target = document.getElementById(HAVE_A_LOOK_ID);
            if (!target) return;
            event.preventDefault();
            target.focus();
          }}
        >
          Have a look {looks}
          <span aria-hidden="true"> ↓</span>
        </a>
      )}

      {loaded === "ready" && (
        <MoreToRead
          {...missing}
          stuck={stuck}
          again={failed === "latest" || wanted?.by === "button"}
          loading={saving === "the latest"}
          disabled={busy}
          onShow={() => {
            // (so a second failure is read out again)
            if (failed === "latest") setFailed(false);
            setWanted({ by: "button", counted });
          }}
        />
      )}

      {/* Above the queue, and above "All caught up!" too: the sentence that
          didn't count may have been the last one */}
      {failed && loaded !== "failed" && (
        <p className="paper-review__failed" role="alert">
          {failed === "stale"
            ? "This sentence changed or someone already reviewed it. Here's the latest."
            : failed === "latest"
              ? "We couldn't get the latest. Check your internet connection, then try again."
              : "That didn't save. If the sentence is still here, press the button again."}
        </p>
      )}

      {loaded === "failed" ? (
        <div className="page-message" role="alert">
          <p>
            We couldn&apos;t load the sentences. Check your internet
            connection, then try again.
          </p>
          <button
            type="button"
            className="paper-btn paper-btn--action"
            onClick={() => {
              setLoaded("loading");
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : count === 0 && more ? null : count === 0 ? (
        <div className="paper-review__done">
          <Scribbles mood="happy" prop="check" size={130} decorative />
          <p className="paper-review__caught-up">All caught up!</p>
          <p>No sentences are waiting.</p>
          <Link to="/Gallery" className="paper-btn paper-btn--action">
            See the gallery
          </Link>
        </div>
      ) : (
        <>
          <ol className="paper-review__queue" ref={list}>
            {queue.map((sentence, place) => {
              const name = nameOf(sentence);
              return (
                // Keyed by the sentence, so a card always stays that
                // sentence's card when the queue changes, instead of being
                // reused to show another one
                <li className="paper-review__card" key={sentence._id} data-sentence={sentence._id}>
                  <div className="paper-review__who">
                    <div className="paper-review__name">
                      <h2 tabIndex={-1}>{name}</h2>
                      {sentence.familyTag && <span className="paper-review__family">{sentence.familyTag}</span>}
                    </div>
                    <span className="paper-review__waited">
                      Sent {waitedSince(sentence.createdAt, now)}
                    </span>
                  </div>
                  <p className="paper-review__tell">{sentence.tell}</p>
                  <p className="paper-review__show">
                    {withMisspellings(sentence.show, sentence.suggestion?.misspelled)}
                  </p>
                  {/* What it said before the kid changed it, when those words
                      worried (a worry mark, backend/reviewer/worryMark.ts) */}
                  {sentence.earlierShows?.length ? (
                    <div className="paper-review__earlier">
                      <p className="paper-review__earlier-label">{`Before ${sentence.author.firstName} changed it, it said:`}</p>
                      {sentence.earlierShows.map((words, at) => (
                        <blockquote key={`${at} ${words}`} className="paper-review__earlier-show">
                          {words}
                        </blockquote>
                      ))}
                    </div>
                  ) : null}
                  {sentence.suggestion && (
                    <ScribblesNote suggestion={sentence.suggestion} firstName={sentence.author.firstName} />
                  )}
                  {choosing?.id === sentence._id ? (
                    <TipChooser
                      name={name}
                      firstName={sentence.author.firstName}
                      pick={sentence.suggestion?.verdict === "redo" ? sentence.suggestion.tip?.id ?? null : null}
                      tips={tips}
                      chosen={choosing.tip}
                      all={choosing.all}
                      saving={saving === sentence._id}
                      disabled={busy}
                      onChoose={(tip) => setChoosing({ ...choosing, tip })}
                      onShowAll={() => setChoosing({ ...choosing, all: true })}
                      onCancel={() => {
                        focusNext.current = { id: sentence._id };
                        setChoosing(null);
                      }}
                      onSend={() => decide(sentence, "redo", place, choosing.tip)}
                    />
                  ) : asks(sentence, "pause") && sentence.mayPause && sentence.familyTag ? (
                    <PauseAsk
                      tag={sentence.familyTag}
                      kids={sentence.familyKids ?? []}
                      // Every waiting sentence of that family: the same tag
                      // and the same kids (two families can share a tag)
                      theirs={all.filter(
                        (each) =>
                          each.familyTag === sentence.familyTag &&
                          (each.familyKids ?? []).join("\n") === (sentence.familyKids ?? []).join("\n")
                      )}
                      isCheckIn={(each) => groupFor(each) === "needs-you"}
                      saving={saving === sentence._id}
                      disabled={busy}
                      onYes={(hidden) => pause(sentence, place, hidden)}
                      onKeep={() => {
                        focusNext.current = { id: sentence._id, on: "pause" };
                        setAsking(null);
                      }}
                    />
                  ) : asks(sentence, "approve") && groupFor(sentence) === "needs-you" ? (
                    <ApproveAsk
                      name={name}
                      removed={sentence.author.firstName === REMOVED_KID && !sentence.author.lastName}
                      saving={saving === sentence._id}
                      disabled={busy}
                      onYes={() => decide(sentence, "approve", place)}
                      onNo={() => {
                        focusNext.current = { id: sentence._id };
                        setAsking(null);
                      }}
                    />
                  ) : (
                  <div className="paper-review__decide">
                    {sentence.mayPause && sentence.familyTag && (
                      <button
                        type="button"
                        data-pause
                        className="paper-btn paper-review__cancel paper-review__pause"
                        aria-label={`Pause ${sentence.familyTag}: ${name}'s sentence`}
                        disabled={busy}
                        onClick={() => {
                          setChoosing(null);
                          setAsking({ id: sentence._id, createdAt: sentence.createdAt, about: "pause" });
                        }}
                      >
                        Pause {sentence.familyTag}
                      </button>
                    )}
                    <button
                      type="button"
                      className={
                        sentence.suggestion?.verdict === "approve" && kindOf(sentence) === "ready"
                          ? "paper-btn paper-review__approve paper-review__pick"
                          : "paper-btn paper-review__approve"
                      }
                      aria-label={
                        saving === sentence._id ? `Saving: ${name}'s sentence` : `Approve: ${name}'s sentence`
                      }
                      disabled={busy}
                      onClick={() => {
                        // One that may mean a kid needs help is asked about first
                        if (groupFor(sentence) !== "needs-you") return decide(sentence, "approve", place);
                        setChoosing(null);
                        setAsking({ id: sentence._id, createdAt: sentence.createdAt, about: "approve" });
                      }}
                    >
                      {saving === sentence._id ? "Saving…" : "Approve"}
                    </button>
                    <button
                      type="button"
                      className={
                        kindOf(sentence) === "again"
                          ? "paper-btn paper-review__again paper-review__pick"
                          : "paper-btn paper-review__again"
                      }
                      aria-label={`Try again: ${name}'s sentence`}
                      disabled={busy}
                      onClick={() => {
                        // Scribbles' tip is chosen to start with, when he has one
                        const suggested = sentence.suggestion;
                        setAsking(null);
                        setChoosing({
                          id: sentence._id,
                          tip: suggested?.verdict === "redo" ? suggested.tip?.id ?? null : null,
                          all: false,
                        });
                      }}
                    >
                      Try again
                    </button>
                  </div>
                  )}
                </li>
              );
            })}
          </ol>
          {reading.length > 0 && !showReading && (
            <button type="button" className="paper-btn paper-review__show-reading" onClick={() => setShowReading(true)}>
              Show {reading.length} still being read
            </button>
          )}
        </>
      )}
      {/* Under the queue: what Scribbles decided after a helper was
          worried, for the teacher to look at */}
      {loaded === "ready" && (
        <HaveALook
          refresh={decided + lookAgain}
          onCount={setLooks}
          onQueue={(queue) => {
            dispatch({ type: "UPDATE_APPROVAL_SENTENCES", payload: queue });
            setDecided((n) => n + 1);
          }}
          onSaid={setSaid}
          saving={saving}
          onSaving={setSaving}
          holding={holding}
        />
      )}
      {loaded === "ready" && (
        <PausedFamilies
          families={paused}
          onAnswer={afterPause}
          onEmpty={() => heading.current?.focus()}
          saving={saving}
          onSaving={setSaving}
        />
      )}
      {/* Under the queue (or "All caught up!"): taking back an approval or
          a "Try again", which puts the sentence back in the queue above
          (and takes it off "Have a look") */}
      {loaded === "ready" && (
        <RecentDecisions
          refresh={decided}
          onQueue={(queue) => {
            dispatch({ type: "UPDATE_APPROVAL_SENTENCES", payload: queue });
            setLookAgain((n) => n + 1);
          }}
          onSaid={setSaid}
          saving={saving}
          onSaving={setSaving}
        />
      )}
      {/* At the bottom: the site owner's settings, which nobody else sees */}
      <OwnerSettings onSaid={setSaid} />
    </div>
  );
}

// "Pause Family QX7M", pressed: the card asks first. It names the family's
// kids (two families can share a tag) and says what pausing does. The
// keyboard lands on "Keep it as it is"; each button is described by the
// lines above it, so a screen reader reads them.
function PauseAsk({
  tag,
  kids,
  theirs,
  isCheckIn,
  saving,
  disabled,
  onYes,
  onKeep,
}: {
  tag: string;
  kids: string[];
  theirs: QueueSentence[];
  isCheckIn: (sentence: QueueSentence) => boolean;
  saving: boolean;
  disabled: boolean;
  onYes: (hidden: number) => void;
  onKeep: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  const lines = useId();
  const hidden = theirs.length;
  const checkIn = theirs.filter(isCheckIn).length;

  return (
    <div
      className="paper-review__ask"
      role="group"
      aria-label={`Pause ${tag}?`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !disabled) onKeep();
      }}
    >
      <p className="paper-review__ask-title" aria-hidden="true">
        Pause {tag}?
      </p>
      <div id={lines}>
        <p>
          {kids.length > 0 && (
            <strong>
              {kids.length === 1 ? "Kid" : "Kids"}: <span translate="no">{listed(kids)}</span>.{" "}
            </strong>
          )}
          They can&apos;t sign in or write until you unpause. Their grown-up sees that the site&apos;s owner paused
          the family.
        </p>
        <p>
          <strong>{hidden === 1 ? "This sentence" : `${hidden} of their sentences`}</strong> will leave this page
          until you unpause.{" "}
          {checkIn > 0 && (
            <strong>
              {hidden === 1
                ? "It is a \u201cCheck in\u201d."
                : checkIn === 1
                  ? "1 of them is a \u201cCheck in\u201d."
                  : `${checkIn} of them are \u201cCheck in\u201d.`}{" "}
            </strong>
          )}
          Nothing is deleted.
        </p>
      </div>
      <div className="paper-review__decide">
        <button
          type="button"
          className="paper-btn paper-review__send"
          aria-describedby={lines}
          disabled={disabled}
          onClick={() => onYes(hidden)}
        >
          {saving ? "Saving…" : `Yes, pause ${tag}`}
        </button>
        <button
          ref={keep}
          type="button"
          className="paper-btn paper-review__cancel"
          aria-describedby={lines}
          disabled={disabled}
          onClick={onKeep}
        >
          Keep it as it is
        </button>
      </div>
    </div>
  );
}

// "Approve", pressed on a "Check in" card: the card asks first, since the
// kid may need help and an approved sentence is public. The keyboard lands on
// "Not now", and "Yes" waits a moment, so a double press can't answer it.
function ApproveAsk({
  name,
  removed,
  saving,
  disabled,
  onYes,
  onNo,
}: {
  name: string;
  // Kept after its kid was removed: either decision deletes it
  removed: boolean;
  saving: boolean;
  disabled: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  const [early, setEarly] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEarly(false), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const lines = useId();
  const title = removed ? "Done with this sentence?" : "Put this in the gallery?";

  return (
    <div
      className="paper-review__ask"
      role="group"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !disabled) onNo();
      }}
    >
      <p className="paper-review__ask-title" aria-hidden="true">
        {title}
      </p>
      <p id={lines}>
        {removed
          ? "Someone may need help. This kid was removed, so this deletes the sentence. It won't go in the gallery."
          : "Someone may need help. If you approve it, anyone can read it in the gallery."}
      </p>
      <div className="paper-review__decide">
        <button
          type="button"
          className="paper-btn paper-review__send"
          aria-label={saving ? `Saving: ${name}'s sentence` : undefined}
          aria-describedby={lines}
          disabled={disabled || early}
          onClick={onYes}
        >
          {saving ? "Saving…" : removed ? "Yes, delete it" : "Yes, approve it"}
        </button>
        <button
          ref={no}
          type="button"
          className="paper-btn paper-review__cancel"
          aria-describedby={lines}
          disabled={disabled}
          onClick={onNo}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

// "Try again", opened: which tip the student sees with it. Scribbles' pick
// (when he has one) is chosen to start with; a few more tips, then all of
// them on request, or none.
function TipChooser({
  name,
  firstName,
  pick,
  tips,
  chosen,
  all,
  saving,
  disabled,
  onChoose,
  onShowAll,
  onCancel,
  onSend,
}: {
  name: string;
  firstName: string;
  pick: ReviewTipId | null;
  tips: ReviewTip[];
  chosen: ReviewTipId | null;
  all: boolean;
  saving: boolean;
  disabled: boolean;
  onChoose: (tip: ReviewTipId | null) => void;
  onShowAll: () => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  // Keyboard users land on the chosen tip when it opens
  useEffect(() => {
    group.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, []);

  const others = tips.filter((tip) => tip.id !== pick);
  const shown = all ? others : others.slice(0, pick ? TIPS_SHOWN - 1 : TIPS_SHOWN);
  // Scribbles' pick, even if the list of tips couldn't be loaded
  const picked = pick ? tips.find((tip) => tip.id === pick) : undefined;
  const options: { id: ReviewTipId | null; text: string; isPick?: boolean }[] = [
    ...(pick ? [{ id: pick, text: picked?.text ?? "Scribbles' tip", isPick: true }] : []),
    ...shown.map((tip) => ({ id: tip.id, text: tip.text })),
    // "No tip" stays chosen if it was, even when it's off the short list
    { id: null, text: "No tip, just \u201cTry again\u201d" },
  ];
  const groupName = `tip-${name}`;

  return (
    <div className="paper-review__choose">
      <div className="paper-review__tips" role="radiogroup" aria-label={`Which tip should ${firstName} see?`} ref={group}>
        <p className="paper-review__tips-question" aria-hidden="true">
          Which tip should {firstName} see?
        </p>
        {options.map((option) => (
          <label
            key={option.id ?? "none"}
            className={chosen === option.id ? "paper-review__tip paper-review__tip--chosen" : "paper-review__tip"}
          >
            <input
              type="radio"
              name={groupName}
              checked={chosen === option.id}
              disabled={disabled}
              onChange={() => onChoose(option.id)}
            />
            <span>{option.text}</span>
            {option.isPick && <span className="paper-review__tip-pick">Scribbles&apos; pick</span>}
          </label>
        ))}
        {!all && others.length > shown.length && (
          <button type="button" className="paper-review__all-tips" onClick={onShowAll} disabled={disabled}>
            See all tips
          </button>
        )}
      </div>
      <div className="paper-review__decide">
        <button type="button" className="paper-btn paper-review__cancel" onClick={onCancel} disabled={disabled}>
          Cancel
        </button>
        <button
          type="button"
          className="paper-btn paper-review__send"
          aria-label={saving ? `Saving: ${name}'s sentence` : `Send back: ${name}'s sentence`}
          disabled={disabled}
          onClick={onSend}
        >
          {saving ? "Saving…" : chosen ? "Send back with this tip" : "Send back"}
        </button>
      </div>
    </div>
  );
}

export default Admin;
