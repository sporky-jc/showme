import React, { useEffect, useRef, useState, type RefObject } from "react";
import { Link, useParams } from "react-router";
import { useDispatch, useSelector, useStore } from "react-redux";
import Scribbles, { SHOW_TIPS, useScribblesCoach, type ScribblesMood, type ScribblesProp } from "../scribbles";
import PageLoading from "../components/PageLoading";
import SignInPrompt from "../components/SignInPrompt";
import { useStudentData } from "../components/useStudentData";
import { createSentence, editSentences, type SaveResult } from "../actions/usersentences";
import { fetchUser } from "../actions/user";
import { endSession, fetchDeviceKids, isLeaving, kidSignIn, slipCodeFor, tapKid } from "../api";
import { keepDraft, kidDraftKey, readDraft, tabDraftKey } from "../drafts";
import type { SignInWhy } from "../api/interceptors";
import { useOpenLogin } from "../components/loginPopup";
import type { AppDispatch, RootState } from "../reducers/types";
import { dayPicture } from "../dayPictures";
import { askOf, nextTell, tellById, withoutAsk } from "../tells";
import RefresherButton from "../components/RefresherButton";
import MoreHelp from "../components/MoreHelp";
import { allDoneBut, standing } from "../components/standing";
import { SENSE_KEYS, SENSE_NAMES, SENSE_TIPS, repeatedTellWord, senseWords } from "../senses";
import { useFeature } from "../features";
import { cheerFor, coachFor, staysCalm } from "./writeCoach";
import type { OwnSentence, TellSentence } from "../api/types";
import type { MAX_CHARACTERS } from "../../../backend/reviewer/contract";

// The five senses in order, each with the questions Scribbles asks (see
// SENSE_TIPS in senses.ts). Pressing a sense again asks its next question.
const SENSES = SENSE_KEYS.map((key) => ({ key, name: SENSE_NAMES[key], tips: SENSE_TIPS[key] }));
// What senseWords finds in a sentence that uses no sense
const NO_SENSES = senseWords("");

// The longest Show sentence the server saves (MAX_CHARACTERS in the
// backend's reviewer/contract.ts). Only its type is imported, so no backend
// code reaches the website, and the type is the number itself: if the
// backend's changes, the type check fails until this matches.
const MAX_LENGTH: typeof MAX_CHARACTERS = 600;
// How close to it the page starts saying how many characters are left
const LENGTH_WARNING = 50;

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// The sentence the server has, as the page shows it once it's sent
type Sent = Pick<OwnSentence, "tell" | "show" | "approved" | "toRedo">;

// What the sent page says, from where the sentence stands (see standing.ts).
// again: the server already had it, from an earlier press whose answer was
// lost on the way back, so it may have been checked since.
const sentWords = (sentence: Sent, again: boolean) => {
  const { label } = standing(sentence);
  if (sentence.approved) {
    return {
      heading: "You already sent this one! It's in the gallery.",
      badge: "paper-status paper-status--done",
      label,
    };
  }
  if (sentence.toRedo) {
    return {
      heading: "You already sent this one! Scribbles sent it back for another try.",
      badge: "paper-status paper-status--retry",
      label,
    };
  }
  return {
    heading: again ? "You already sent this one! Scribbles is checking it." : "Scribbles is checking!",
    badge: "paper-status paper-status--turn",
    label,
  };
};

const PASTE_CUT = "That was too long. Only the first part fit.";

// What the page says when a sentence wasn't saved (see SaveResult)
function problemFor(result: SaveResult, text: string): string {
  switch (result.kind) {
    case "already-sent":
      return "You already sent a sentence for this Tell! Open My sentences to see it.";
    case "missing":
      return "We couldn't find that sentence anymore. Open My sentences to see your sentences.";
    case "too-many":
      return result.message ?? "That's a lot of sending! Wait a minute, then try again.";
    case "refused":
      return text.trim().length > MAX_LENGTH
        ? "Your sentence is too long. Make it shorter."
        : "Scribbles couldn't take that sentence. Change it a little, then press Ask Scribbles again.";
    default:
      return "We couldn't send your sentence. Check your internet connection, then press Ask Scribbles again.";
  }
}

// Why a Google student is asked to sign in again before their sentence can be
// sent, and what the page says. `said`: for a screen reader, when the student
// is busy in the box.
const WHY_SIGN_IN: Record<SignInWhy, { title: string; body: string; said: string }> = {
  hour: {
    title: "It's time to sign in again.",
    body: "Your words are safe. Keep this page open and sign in. Then you can send them.",
    said: "Your sentence wasn't sent. It's time to sign in again.",
  },
  other: {
    title: "Someone else is using Show ME here now.",
    body: "Your words are safe. Keep this page open and sign in again. Then you can send them.",
    said: "Your sentence wasn't sent. Someone else is using Show ME here now. Sign in again to send it.",
  },
};

export const ASK_YOUR_GROWN_UP = "Ask your grown-up to get you back in. Your words are safe here.";
const FAILED = "That didn't work. Check your internet connection, then try again.";

// The Write page: the next Tell sentence and a big box to show it in, with
// Scribbles beside it. Also where a sentence is edited (/Write/<its id>).
// Once the server has the sentence, the page says Scribbles is checking it.
// States that show only a message (sign in, couldn't load, not found, all
// done) still have the page's name as a heading, for screen readers.
function WriteSentence({ id }: { id: string | undefined }) {
  const user = useSelector((state: RootState) => state.user);
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  // The sense buttons, their tips and the sense hints (see features.ts)
  const senseCoach = useFeature("senseCoach");
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const signedIn = Object.keys(user).length !== 0;

  const { loaded, retry } = useStudentData({ forNext: true });

  // What the student is typing (null until they type: an edit starts from
  // the sentence as it is), the sense Scribbles is asking about, whether the
  // server is being asked, what went wrong if it didn't save, and the
  // sentence it has (again: it already had one for this day).
  const [typed, setTyped] = useState<string | null>(null);
  // The text last looked at, and whether it needed calm words (see staysCalm)
  const [calmFor, setCalmFor] = useState({ text: "", calm: false });
  // An edit that opened on words not sent last time: what the kid picked
  // ("kept" or "saved"), said once to a screen reader. null: not picked.
  const [leftWords, setLeftWords] = useState<"kept" | "saved" | null>(null);
  // The last paste didn't all fit
  const [pasteCut, setPasteCut] = useState(false);
  const pasting = useRef(false);
  // Words that went along to another sentence (takeWords)
  const wentAlong = useRef<string | null>(null);
  const showBox = useRef<HTMLTextAreaElement>(null);
  // Where Scribbles stands
  const talk = useRef<HTMLDivElement>(null);
  const [sense, setSense] = useState<{ index: number; turn: number } | null>(null);
  // Whether Scribbles' bubble still shows that sense's question: typing
  // after asking brings back what he thinks of the sentence
  const [asking, setAsking] = useState(false);
  // Pressing Scribbles adds one general show tip under his words; typing clears it
  const [pokeTip, setPokeTip] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // (A problem may come with the student's sentence to open: the one the
  // server already has for this day.)
  const [problem, setProblem] = useState<{ message: string; open?: string } | null>(null);
  // The words that couldn't be sent: he doesn't cheer until they change
  const [unsent, setUnsent] = useState<string | null>(null);
  // They pressed Ask Scribbles on the very words that are in the gallery
  const [sameAgain, setSameAgain] = useState(false);
  // ... and said to send them again: kept while they sign in or type their
  // secret words, so they're asked once. Gone with a "no", or a key press.
  const [sureOf, setSureOf] = useState<string | null>(null);
  const [sent, setSent] = useState<{ sentence: Sent; again: boolean } | null>(null);
  // The Tell a new sentence is for, held from the moment the page first
  // shows it. Either list can load again while the student is here (the Tells
  // as the site opens, theirs when the server says this Tell was already
  // sent), and without this the page could move on to another Tell with this
  // one's words still in the box. Never let go: every later press is for this
  // Tell too, and leaving the page starts fresh.
  const [heldTell, setHeldTell] = useState<TellSentence | null>(null);
  // A kid whose hour ran out, where the site couldn't start a new session by
  // itself: they type their secret words here, and the save goes through
  // (`known`: this device knows them). See api/interceptors.ts.
  const [wordsNeeded, setWordsNeeded] = useState<{ known: boolean } | null>(null);
  const [secret, setSecret] = useState("");
  const [secretProblem, setSecretProblem] = useState<string | null>(null);
  const openLogin = useOpenLogin();
  // A Google student whose sentence was refused because their hour ran out,
  // or someone else signed in since (`why`): "Sign in" takes the place of
  // "Ask Scribbles". It holds the student as the page had them then (`was`).
  // The server's answer after a sign-in puts a fresh one there, so a new one
  // means they're back (anyone else gets a page of their own: see Write
  // below). `busy`: they were already on something else, such as typing in
  // the box.
  const [askedToSignIn, setAskedToSignIn] = useState<{ was: typeof user; why: SignInWhy; busy: boolean } | null>(null);
  const signInAgain = askedToSignIn?.was === user;
  const whySignIn = askedToSignIn && WHY_SIGN_IN[askedToSignIn.why];
  const busyElsewhere = signInAgain && askedToSignIn.busy;
  const backIn = askedToSignIn !== null && !signInAgain;
  const signInButton = useRef<HTMLButtonElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  // "Ask Scribbles" had the keyboard, and it's gone: "Sign in" gets it (not
  // from someone typing in the box, whose next space would press it: a
  // screen reader is told instead, see "show-said")
  useEffect(() => {
    if (signInAgain && !busyElsewhere) signInButton.current?.focus();
  }, [signInAgain, busyElsewhere]);
  const isKid = user.role === "kid" && typeof user.id === "string";
  // Whether this is the kid's family's own device: it knows them, and their
  // notebook isn't kept private. Only there are their unsaved words kept
  // after the tab is closed (see drafts.ts). Until the server says so: no.
  const [ourDevice, setOurDevice] = useState(false);
  const kidId = isKid ? user.id : undefined;
  useEffect(() => {
    if (!kidId) return;
    let current = true;
    fetchDeviceKids()
      .then(({ data }) => {
        const me = Array.isArray(data?.kids) ? data.kids.find((each) => each.id === kidId) : undefined;
        if (current) setOurDevice(me !== undefined && !me.private);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [kidId]);
  // "Need an idea?": whether the help under the button is open. Null until
  // the student presses it; until then it's open only if a refresher opened
  // by itself (below), so its button is there when the refresher closes.
  const [ideasPressed, setIdeasPressed] = useState<boolean | null>(null);
  const [metRefresher, setMetRefresher] = useState(false);

  // Once sent, the page changes under the reader: move them to its heading
  const sentHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) sentHeading.current?.focus();
  }, [sent]);

  // When the notice above the box goes (a pick, or the first key), the page
  // slides up: keep the box on the screen
  const touched = typed !== null || leftWords !== null;
  useEffect(() => {
    if (touched) showBox.current?.scrollIntoView?.({ block: "nearest" });
  }, [touched]);

  if (!signedIn) {
    return (
      <div className="paper-write">
        <h1 className="visually-hidden">Write</h1>
        <SignInPrompt>Sign in to write your own sentences.</SignInPrompt>
      </div>
    );
  }

  if (sent) {
    const { heading, badge, label } = sentWords(sent.sentence, sent.again);
    const waiting = !sent.sentence.approved && !sent.sentence.toRedo;
    return (
      <div className="paper-write paper-write--sent">
        <div className="paper-write__checking">
          <Scribbles
            mood={sent.sentence.approved ? "happy" : "thinking"}
            prop={sent.sentence.approved ? "check" : "note"}
            size={150}
            live
            decorative
            // Just sent: he catches it. Not for one sent before (again).
            reaction={waiting && !sent.again ? "catch" : undefined}
          />
          <div>
            <h1 ref={sentHeading} tabIndex={-1} aria-describedby={waiting ? "sent-later" : undefined}>
              {heading}
            </h1>
            {/* The sentence may tell of being hurt: no promise of the gallery,
                or of an answer from Scribbles. The same words for every
                sentence, so nothing hints that one was picked out. */}
            {waiting && (
              <div className="paper-write__later" id="sent-later">
                <p>Thank you for writing this. You can come back later and look in My sentences.</p>
                <p>Need to talk about something? Find a grown-up you trust.</p>
              </div>
            )}
          </div>
        </div>
        <div className="paper-stack">
          <div className="paper-stack__card paper-write__sent-card">
            <span className={badge}>{label}</span>
            <p className="paper-write__sent-tell">{withoutAsk(sent.sentence.tell)}</p>
            <p className="paper-write__sent-show">{sent.sentence.show}</p>
          </div>
        </div>
        <div className="paper-write__next">
          <Link to="/" className="paper-btn paper-btn--action">
            Back home
          </Link>
          <Link to="/MySentences" className="paper-btn">
            My sentences
          </Link>
        </div>
      </div>
    );
  }

  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") {
    return (
      <div className="paper-write">
        <h1 className="visually-hidden">Write</h1>
        <div className="page-message" role="alert">
          <p>
            We couldn&apos;t load your sentence. Check your internet
            connection, then try again.
          </p>
          <button type="button" className="paper-btn paper-btn--action" onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Which sentence this is: the one being edited, with the Tell stored with
  // it, or a new one for the next Tell (see tells.ts).
  const editing = (id && userSentences.find((sentence) => sentence._id === id)) || null;
  // Its number, as on My sentences: its place among the student's own
  const number = editing ? userSentences.indexOf(editing) + 1 : undefined;
  // Its Tell in the list: the one the edited sentence's title names, or the
  // next one
  // (The held one as the list has it now: the fresh list may come after, and
  // a Tell saved in this browser earlier can lack its stories to pick from)
  const held = heldTell && (tellById(tellSentences, heldTell.id) ?? heldTell);
  const tellEntry = editing ? tellById(tellSentences, editing.title) : (held ?? nextTell(userSentences, tellSentences, user.startSet));
  if (!id && tellEntry && !heldTell) setHeldTell(tellEntry);
  // The Tell's words as stored with the sentence (or the list's, for a new
  // one), and as shown: without the "(Use a Simile)" ask, which the badge says
  const storedTell = editing ? editing.tell : tellEntry?.tell;
  const tell = storedTell === undefined ? undefined : withoutAsk(storedTell);
  const ask = askOf(tellEntry?.technique);
  const picks = tellEntry?.picks ?? [];
  // Its refresher ("What's a simile?", see RefresherButton). It opens by
  // itself the first time the student writes for a Tell that asks for a
  // technique they haven't seen: on Day 1, the senses. Not while editing,
  // and not before the server has said which ones they've seen.
  const technique = tellEntry?.technique;
  const seen = user.seenRefreshers;
  const firstTime = !editing && technique !== undefined && seen !== undefined && !seen.includes(technique);
  // (It stops being the first time as soon as the profile remembers it.)
  if (firstTime && !metRefresher) setMetRefresher(true);
  const ideasOpen = ideasPressed ?? (metRefresher || Boolean(editing?.toRedo && editing.moreHelp));

  if (id && !editing) {
    return (
      <div className="paper-write">
        <h1 className="visually-hidden">Write</h1>
        <div className="page-message">
          <p>We couldn&apos;t find that sentence.</p>
          <Link to="/MySentences" className="paper-btn paper-btn--action">
            My sentences
          </Link>
        </div>
      </div>
    );
  }

  if (!tell) {
    // Every Tell sentence there is has been written for
    const back = userSentences.filter((sentence) => sentence.toRedo);
    return (
      <div className="paper-write">
        <h1 className="visually-hidden">Write</h1>
        <div className="page-message">
          <p>You showed every sentence! {back.length > 0 ? allDoneBut(back.length) : "Nice work!"}</p>
          <div className="paper-write__next paper-write__next--middle">
            {back.length > 0 && (
              <Link to={`/Write/${back[back.length - 1]._id}`} className="paper-btn paper-btn--action">
                Try again
              </Link>
            )}
            <Link to="/Gallery" className={back.length > 0 ? "paper-btn" : "paper-btn paper-btn--action"}>
              See the gallery
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Their words not yet saved, kept on this device or in this tab (drafts.ts)
  const draftBox = user.id
    ? (isKid ? kidDraftKey : tabDraftKey)(user.id, editing ? editing._id : (tellEntry?.id ?? ""))
    : null;
  // The words typed here go along to the sentence there already is: its page
  // offers them ("words you didn't send last time"), and nothing else would.
  // Not over other unsent words there, and never let go of here before they
  // are kept there. Returns whether they went.
  const takeWords = (id: string) => {
    const there = user.id ? (isKid ? kidDraftKey : tabDraftKey)(user.id, id) : null;
    const now = readDraft(there);
    if (now && now !== wentAlong.current) return false;
    keepDraft(there, text, ourDevice);
    if (readDraft(there) !== text) return false;
    wentAlong.current = text;
    keepDraft(draftBox, null);
    return true;
  };
  // After "Start from my saved sentence" the kept words don't count, even on
  // a device that wouldn't let go of them. Nor does an edit left empty: the
  // saved sentence shows.
  const kept = leftWords === "saved" ? null : readDraft(draftBox);
  const draft = editing && kept?.trim() === "" ? null : kept;
  const text = typed ?? draft ?? editing?.show ?? "";
  // The edit opened on words left from an earlier try, not the saved
  // sentence: say so, until they pick or type. Typing never brings it
  // up: `typed` is null only until the first key press.
  const openedOnLeftWords =
    editing && typed === null && leftWords === null && draft !== null && draft.trim() !== editing.show.trim();
  // The box still holds the very words that came back: no praise for them
  const cameBack = Boolean(editing?.toRedo) && text.trim() === editing?.show.trim();
  // Why they came back, in the words My sentences shows (GET /MyPage)
  const tip = editing?.toRedo ? editing.tip?.text : undefined;
  // Sent back a few times: an example too, and the lesson in sight
  const moreHelp = Boolean(tip && editing?.moreHelp);
  const words = countWords(text);
  const charactersLeft = MAX_LENGTH - text.length;
  // Calm while the sentence may tell of harm (see staysCalm), worked out as
  // the text changes, so a draft with harm in it is calm from the start
  const calm = staysCalm(calmFor, text);
  if (calmFor.text !== text) setCalmFor({ text, calm });
  // Which senses the sentence uses (a hint, see senses.ts), and whether it
  // repeats the Tell's telling word. Without the senseCoach feature (see
  // features.ts) the page doesn't look for senses at all.
  const found = senseCoach ? senseWords(text) : NO_SENSES;
  const used = SENSES.filter(({ key }) => found[key]);
  const tellWord = repeatedTellWord(text, tell);
  const cheer =
    cameBack && !calm && !tellWord ? "Make a change, then send it again." : cheerFor(words, calm, tellWord);
  // What Scribbles says and how he looks (see writeCoach.ts)
  const coach = coachFor({
    tip: sense && asking ? SENSES[sense.index].tips[sense.turn % SENSES[sense.index].tips.length] : null,
    redoUntouched: !calm && (cameBack || (Boolean(editing?.toRedo) && typed === null)),
    tellWord,
    words,
    usedSenses: used.length,
    senseCoach,
    calm,
    unsent: cameBack || unsent === text,
  });

  // The Tell's photo: small beside the Tell on a phone, in a frame of its
  // own on a wide screen (paper.css shows one of the two)
  const picture = dayPicture(tellEntry, "today");

  const askAbout = (index: number) => {
    setSense((now) => ({ index, turn: now?.index === index ? now.turn + 1 : 0 }));
    setAsking(true);
    // His question stands alone: no general tip under it
    setPokeTip(null);
  };

  // Send the sentence to the server. The words stay in the box until it
  // answers, so nothing is lost if it can't be reached; the button is off
  // meanwhile, so a double press can't send the same day twice.
  async function send(event?: React.FormEvent, sure = false) {
    event?.preventDefault();
    if (saving || !tell || text.trim() === "") return;
    // The same words, in the gallery already: a press by mistake would take
    // them out and start their likes over. Ask, but never refuse: a sentence
    // sent again can reach a teacher.
    if (sure) setSureOf(text);
    else if (editing?.approved && text.trim() === editing.show.trim() && sureOf !== text) {
      setSameAgain(true);
      // The question stands alone
      setProblem(null);
      setWordsNeeded(null);
      return;
    }
    setSameAgain(false);
    // A new sentence is for its Tell, named by the Tell's id
    if (!editing && !tellEntry) return;
    setSaving(true);
    setProblem(null);
    // Saved: let go of the draft. Not of newer words, typed on a page that
    // was opened again while this one's answer was on its way. (Compared with
    // the draft, not the text: a full browser may have kept only part of it.)
    const keptAtSend = readDraft(draftBox);
    const letGo = () => {
      if (readDraft(draftBox) === keptAtSend) keepDraft(draftBox, null);
    };
    // The server sets the rest itself: the day's Tell (from the same list),
    // and an edit goes back to waiting to be checked, with a new date
    // A save says which student it is from: the server refuses it if
    // someone else is signed in by now (in another tab)
    const from = user.id;
    const result = editing
      ? await dispatch(editSentences({ from, _id: editing._id, title: editing.title, show: text }))
      : // The Tell goes along only for an older backend; the server looks it up itself
        await dispatch(createSentence({ from, title: tellEntry?.id ?? "", show: text, tell: storedTell }));
    setSaving(false);
    setWordsNeeded(null);
    setAskedToSignIn(null);
    setUnsent(result.kind === "saved" ? null : text);
    if (result.kind === "sign-in-needed") {
      const on = document.activeElement;
      setAskedToSignIn({ was: user, why: result.why, busy: !!on && on !== document.body && !on.matches(".paper-write__send") });
      return;
    }
    if (result.kind === "words-needed") {
      setSecret("");
      setSecretProblem(null);
      setWordsNeeded({ known: result.known });
      return;
    }
    if (result.kind === "ended") {
      setProblem({ message: ASK_YOUR_GROWN_UP });
      return;
    }
    if (result.kind === "saved") {
      letGo();
      dispatch(fetchUser());
      // As the server saved it (trimmed), with the Tell it stored
      setSent({ sentence: { ...result.sentence, tell: result.sentence.tell ?? storedTell ?? tell }, again: false });
      return;
    }
    if (result.kind === "already-sent" && result.sentence) {
      if (result.sentence.show === text.trim()) {
        // This same sentence, saved by an earlier press whose answer was
        // lost on the way back: show it as the server has it
        letGo();
        setSent({ sentence: result.sentence, again: true });
        return;
      }
      // A different one for this day (another tab or device): keep what the
      // student typed, and point to the one already there
      setProblem({
        message: `You already wrote a sentence for this Tell. Open it to change it. ${
          takeWords(result.sentence._id) ? "Your new words will be there too." : "Copy your new words first."
        }`,
        open: result.sentence._id,
      });
      return;
    }
    setProblem({ message: problemFor(result, text) });
  }

  // The kid typed their secret words: start a new session with them, then
  // send the sentence again. On a device that knows them the words alone do
  // it; otherwise the code from their slip goes along, if this page still
  // has it.
  const slipCode = isKid && user.id ? slipCodeFor(user.id) : undefined;
  async function keepGoing(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !wordsNeeded || !user.id) return;
    if (!secret.trim()) return setSecretProblem("Type your secret words.");
    setSaving(true);
    setSecretProblem(null);
    try {
      if (wordsNeeded.known) await tapKid(user.id, secret);
      else await kidSignIn(slipCode ?? "", user.id, secret);
    } catch (error) {
      const data = (error as { response?: { data?: { message?: unknown; waitSeconds?: unknown; paused?: unknown } } } | null)
        ?.response?.data;
      const why = typeof data?.message === "string" && data.message ? data.message : FAILED;
      // The family was paused meanwhile: no words can work, so the box
      // goes and the page says why
      if (data?.paused === true) {
        setSaving(false);
        setWordsNeeded(null);
        return setProblem({ message: why });
      }
      const wait = typeof data?.waitSeconds === "number" ? data.waitSeconds : 0;
      setSecretProblem(
        wait > 0 ? `${why} You can try again in ${wait < 60 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`}.` : why
      );
      setSaving(false);
      return;
    }
    setSaving(false);
    setSecret("");
    // They left while the words were checked: that login ends again, and
    // nothing is sent. What they typed stays in their draft.
    if (isLeaving() || store.getState().user.id !== user.id) {
      await endSession().catch(() => {});
      return;
    }
    // This form goes: the keyboard waits on the button it stood in for
    sendButton.current?.focus();
    await send();
  }

  return (
    <div className="paper-write">
      <div className="paper-write__top">
        <Link to="/" className="paper-write__back">
          <span aria-hidden>←</span> Back home
        </Link>
      </div>

      <div className="paper-stack">
        <form className="paper-stack__card paper-write__card" onSubmit={send}>
          <div className="paper-write__head">
            <div className="paper-write__about">
              {picture && <img className="paper-write__thumb" {...picture} alt="" width={84} height={84} />}
              <h1 className="paper-write__tell">
                <span className="paper-status paper-status--retry">
                  {editing ? `Sentence ${number} · Tell` : "Your next Tell"}
                </span>
                <span className="paper-write__sentence">{tell}</span>
              </h1>
            </div>
            {ask && (
              <div className="paper-write__asks">
                <p id="show-ask" className="paper-status paper-status--turn paper-write__ask">{ask}</p>
              </div>
            )}
            {/* An allusion Tell's stories and heroes to use one of. Words to
                read, not buttons: writing one in is the exercise */}
            {picks.length > 0 && (
              <div className="paper-write__picks">
                <p id="show-choose">Choose one name. Write it in your sentence:</p>
                <ul role="list">
                  {picks.map(({ name, why }, i) => (
                    <li key={name}>
                      <strong id={`show-pick-${i}`}>{name}:</strong> {why}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {editing?.approved && (
              <p className="paper-write__notice">
                This one is in the gallery. If you change it, it leaves the
                gallery, and its likes start over. It can come back once
                it&apos;s checked.
              </p>
            )}
          </div>

          <div className="paper-write__writing">
            {openedOnLeftWords && (
              <div className="paper-write__notice paper-write__left" role="group" aria-labelledby="show-left">
                <p id="show-left">The box has words you didn't send last time.</p>
                <p id="show-saved" className="paper-write__left-saved">Your saved sentence: “{editing.show}”</p>
                {/* The tip is about that sentence, not the words in the box */}
                {tip && <p id="show-tip" className="paper-write__left-saved">Scribbles’ tip: {tip}</p>}
                <div className="paper-write__left-picks">
                  <button
                    type="button"
                    className="paper-btn"
                    onClick={() => {
                      setLeftWords("kept");
                      // Go on from the end of the kept words
                      showBox.current?.focus();
                      showBox.current?.setSelectionRange(text.length, text.length);
                    }}
                  >
                    Keep these words
                  </button>
                  <button
                    type="button"
                    className="paper-btn"
                    // These words are on their way: a failed send needs them
                    disabled={saving}
                    onClick={() => {
                      // With the kept words gone, the box shows the saved sentence
                      keepDraft(draftBox, null);
                      setLeftWords("saved");
                      showBox.current?.focus();
                    }}
                  >
                    Start from my saved sentence
                  </button>
                </div>
              </div>
            )}
            <p id="show-said" className="visually-hidden" role="status">
              {leftWords === "kept" ? "These words stay." : leftWords === "saved" ? "Your saved sentence is in the box." : ""}
              {pasteCut && PASTE_CUT}
              {busyElsewhere && whySignIn?.said}
            </p>
            {tip && !openedOnLeftWords && (
              <p id="show-tip" className="paper-mine__tip-bubble paper-write__tip">
                <span className="paper-mine__tip-label">Scribbles’ tip</span> {tip}
              </p>
            )}
            {moreHelp && <MoreHelp id="show-more" tip={editing?.tip} technique={technique} />}
            <label className="paper-write__label" htmlFor="show-sentence">
              Now show it
            </label>
            <textarea
              id="show-sentence"
              ref={showBox}
              className="paper-write__box"
              rows={4}
              value={text}
              // What's typed after the send isn't in it, and a save lets go
              // of the draft: nothing more goes in until the answer. (Not
              // `disabled`, which would drop the keyboard.)
              readOnly={saving}
              placeholder="Don't just tell me, instead SHOW ME!"
              aria-describedby={[
                openedOnLeftWords && "show-left",
                tip && openedOnLeftWords && "show-saved",
                tip && "show-tip",
                moreHelp && "show-more",
                ask && "show-ask",
                ...(picks.length > 0 ? ["show-choose", ...picks.map((_, i) => `show-pick-${i}`)] : []),
                "show-count",
              ].filter(Boolean).join(" ")}
              maxLength={MAX_LENGTH}
              // The browser cuts a long paste at maxLength with no word of it
              onPaste={(event) => {
                const { selectionStart, selectionEnd } = event.currentTarget;
                const pasted = event.clipboardData.getData("text").replace(/\r\n/g, "\n").length;
                pasting.current = true;
                setPasteCut(text.length - (selectionEnd - selectionStart) + pasted > MAX_LENGTH);
              }}
              data-after-sign-in={(backIn && text.trim() === "") || undefined}
              onChange={(event) => {
                setTyped(event.target.value);
                if (!pasting.current) setPasteCut(false);
                pasting.current = false;
                setLeftWords(null);
                setSameAgain(false);
                setSureOf(null);
                keepDraft(draftBox, event.target.value, ourDevice);
                setAsking(false);
                setPokeTip(null);
              }}
            />
            <p id="show-count" className="paper-write__count">
              <strong>
                {words} {words === 1 ? "word" : "words"}
              </strong>{" "}
              · {cheer}
              {charactersLeft <= LENGTH_WARNING &&
                (charactersLeft >= 0
                  ? ` · ${charactersLeft} ${charactersLeft === 1 ? "character" : "characters"} left`
                  : ` · ${-charactersLeft} too many characters`)}
              {pasteCut && ` · ${PASTE_CUT}`}
            </p>
          </div>

          {/* Right after the box, in the page's order too, so the keyboard
              reaches the button before Scribbles' help */}
          <div className={backIn ? "paper-write__foot paper-write__foot--back" : "paper-write__foot"}>
            {signInAgain ? (
              <div className="paper-write__words">
                <div id="write-sign-in" className="paper-write__sign-in">
                  <p className="paper-write__words-title">{whySignIn?.title}</p>{" "}
                  <p>{whySignIn?.body}</p>
                </div>
                <button
                  type="button"
                  ref={signInButton}
                  className="paper-btn paper-btn--action"
                  aria-describedby="write-sign-in"
                  onClick={() => openLogin()}
                >
                  Sign in
                </button>
              </div>
            ) : (
              <button
                type="submit"
                ref={sendButton}
                className="paper-btn paper-btn--action paper-write__send"
                // Not disabled while sending: the browser would take the
                // keyboard off it, and "press Ask Scribbles again" comes next
                // if it fails. (`send` ignores a press meanwhile.)
                disabled={text.trim() === ""}
                aria-disabled={saving || undefined}
                aria-describedby={backIn ? "write-back-in" : undefined}
                // Where the keyboard goes as the pop-up closes (NavbarComp):
                // here, or to the box if it's empty
                data-after-sign-in={(backIn && text.trim() !== "") || undefined}
              >
                {saving ? "Sending…" : "Ask Scribbles"}
              </button>
            )}
            {sameAgain && (
              <div className="paper-write__notice paper-write__left" role="group" aria-labelledby="show-same">
                <p id="show-same">You didn't change any words. Send it again anyway? It leaves the gallery, and its likes and frame start over.</p>
                <div className="paper-write__left-picks">
                  <button
                    type="button"
                    className="paper-btn"
                    autoFocus
                    aria-describedby="show-same"
                    onClick={() => {
                      setSameAgain(false);
                      setSureOf(null);
                      showBox.current?.focus();
                    }}
                  >
                    Keep it in the gallery
                  </button>
                  <button
                    type="button"
                    className="paper-btn"
                    onClick={() => {
                      // This button goes: the keyboard waits on the other
                      sendButton.current?.focus();
                      void send(undefined, true);
                    }}
                  >
                    Send it again
                  </button>
                </div>
              </div>
            )}
            {backIn && (
              <p id="write-back-in" className="paper-write__words-title">
                You&apos;re signed in!{text.trim() !== "" && " Press Ask Scribbles to send your sentence."}
              </p>
            )}
            {problem && (
              <p className="paper-write__failed" role="alert">
                {problem.message}
                {problem.open && (
                  <>
                    {" "}
                    <Link to={`/Write/${problem.open}`} onClick={() => problem.open && takeWords(problem.open)}>
                      Open my sentence
                    </Link>
                  </>
                )}
              </p>
            )}
            {/* A kid's hour ran out: their secret words get them going again,
                and the sentence is sent. Their own form (the `form` attribute):
                a form can't sit inside the sentence's. */}
            {wordsNeeded && (wordsNeeded.known || slipCode) && (
              <div className="paper-write__words">
                <p className="paper-write__words-title" role="status">
                  Your words are safe here. Type your secret words to keep going.
                </p>
                <label className="paper-write__label" htmlFor="write-secret">
                  Secret words
                </label>
                <input
                  id="write-secret"
                  form="write-secret-form"
                  className="paper-write__secret"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={200}
                  value={secret}
                  aria-invalid={secretProblem !== null}
                  aria-describedby={secretProblem ? "write-secret-help" : undefined}
                  onChange={(event) => setSecret(event.target.value)}
                />
                {secretProblem && (
                  <p id="write-secret-help" className="paper-write__failed" role="alert">
                    {secretProblem}
                  </p>
                )}
                <button type="submit" form="write-secret-form" className="paper-btn" disabled={saving}>
                  Keep going
                </button>
              </div>
            )}
            {/* On a device that doesn't know them, with no code left on the
                page (it was reloaded): their slip gets them back in */}
            {wordsNeeded && !wordsNeeded.known && !slipCode && (
              <div className="paper-write__words">
                <p className="paper-write__words-title" role="alert">
                  Your words are safe here. Sign in with your badge to keep going.
                </p>
                <button type="button" className="paper-btn" onClick={() => openLogin("slip")}>
                  Sign in
                </button>
              </div>
            )}
          </div>

          {/* The Tell's picture, and what Scribbles thinks of the sentence */}
          <div className="paper-write__coach">
            <div className="paper-write__frame">
              <div className="paper-write__window">
                {picture && (
                  <img
                    className="paper-write__photo"
                    {...picture}
                    alt=""
                    width={800}
                    height={500}
                  />
                )}
              </div>
            </div>
            <div className="paper-write__talk" ref={talk}>
              <MovingScribbles
                place={talk}
                sending={saving}
                text={text}
                tellWord={tellWord}
                typed={typed !== null}
                ideasOpen={ideasOpen}
                mood={coach.mood}
                prop={coach.prop}
                onPoke={() => setPokeTip((n) => (n === null ? 0 : (n + 1) % SHOW_TIPS.length))}
                hintId="write-poke"
              />
              <div className="paper-write__say">
                <p className="paper-bubble" aria-live="polite">
                  {coach.text}
                  {pokeTip !== null && <span className="paper-bubble__tip">{SHOW_TIPS[pokeTip]}</span>}
                </p>
                <p className="paper-poke-hint" id="write-poke">
                  Press him for a tip.
                </p>
              </div>
            </div>
          </div>

          {/* All the help, behind one button: the Tell's refresher (with its
              film) and, with the senseCoach feature, the sense buttons and
              their tips */}
          {(technique || senseCoach) && (
            <div className="paper-write__ideas">
              <button
                type="button"
                className="paper-btn paper-write__idea"
                aria-expanded={ideasOpen}
                aria-controls="write-ideas"
                onClick={() => setIdeasPressed(!ideasOpen)}
              >
                Need an idea?
              </button>
              <div id="write-ideas" className="paper-write__idea-box" hidden={!ideasOpen}>
                {technique && <RefresherButton technique={technique} firstTime={firstTime} />}
                {senseCoach && (
                  <div>
                    <p className="paper-write__hint" id="senses-hint">
                      Tap a sense for an idea. It lights up when your sentence uses it.
                    </p>
                    <div className="paper-write__senses" role="group" aria-label="Senses">
                      {SENSES.map(({ key, name }, index) => {
                        const word = found[key];
                        return (
                          <button
                            type="button"
                            key={key}
                            className={word ? "paper-write__sense paper-write__sense--used" : "paper-write__sense"}
                            style={{ "--sense-color": `var(--paper-sense-${key})` } as React.CSSProperties}
                            aria-pressed={sense?.index === index}
                            aria-describedby={word ? `sense-${key}-word` : undefined}
                            onClick={() => askAbout(index)}
                          >
                            {name}
                            {word && (
                              <span className="paper-write__sense-word" id={`sense-${key}-word`} aria-hidden>
                                Used: {word}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </form>
        <form id="write-secret-form" onSubmit={keepGoing} noValidate />
      </div>
    </div>
  );
}

// With an id in the address, that sentence is being edited. Each sentence
// gets a page of its own (the key), so nothing typed for one carries over to
// another.
// The same goes for each student: if the login runs out and someone else
// signs in here (a shared tablet), they don't get the last student's words.
// Scribbles beside the sentence, moving as the student writes (silent: the
// coach's bubble does the talking; scribbles/moves.ts has the safety rules)
function MovingScribbles({
  text,
  tellWord,
  typed,
  ideasOpen,
  mood,
  prop,
  onPoke,
  hintId,
  place,
  sending,
}: {
  text: string;
  tellWord: string | null;
  typed: boolean;
  ideasOpen: boolean;
  mood: ScribblesMood;
  prop: ScribblesProp;
  onPoke: () => void;
  hintId: string;
  place: RefObject<HTMLElement | null>;
  sending: boolean;
}) {
  const moves = useScribblesCoach({ text, tellWord, typed, ideasOpen, place, sending });
  // His face and prop wait for a pause too: each change wakes him, and he
  // holds still while the child types (WCAG 2.2.2). Only a happy face goes
  // at once: the sentence may have turned to harm.
  const [shown, setShown] = useState({ mood, prop });
  const mayChange = moves.state !== "typing" || (shown.mood === "happy" && mood !== "happy");
  if (mayChange && (shown.mood !== mood || shown.prop !== prop)) setShown({ mood, prop });
  return (
    <Scribbles mood={shown.mood} prop={shown.prop} size={110} live decorative moves={moves} onPoke={onPoke} hintId={hintId} />
  );
}

function Write() {
  const { id } = useParams();
  const who = useSelector((state: RootState) => state.user.id);
  return <WriteSentence key={`${who ?? ""}/${id ?? "new"}`} id={id} />;
}

export default Write;
