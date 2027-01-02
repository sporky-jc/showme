import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useDispatch, useSelector } from "react-redux";
import Scribbles, { SHOW_TIPS } from "../scribbles";
import { JoinedLine, JoinedStamp } from "../components/GalleryJoined";
import { useNewApprovals } from "../components/useNewApprovals";
import { LeavingNote } from "../components/Leaving";
import { useLeaving } from "../components/useLeaving";
import PageLoading from "../components/PageLoading";
import { allDoneBut, standing } from "../components/standing";
import { useStudentData } from "../components/useStudentData";
import type { TellSet } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";
import { dayPicture } from "../dayPictures";
import { askOf, hintFor, nextTell, withoutAsk } from "../tells";
import { SETS } from "../sets";
import { useFeature } from "../features";
import { SENSE_KEYS, SENSE_NAMES, SENSE_TIPS, leastUsedSense, senseCounts } from "../senses";

// How many of the student's latest sentences to show under their next Tell
const LATEST = 3;

// A signed-in student's home: their next Tell sentence with the way to start
// writing, and where their latest sentences stand.
function Today() {
  const user = useSelector((state: RootState) => state.user);
  const dispatch = useDispatch<AppDispatch>();
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  // The next Tell is the first one the student hasn't written for, so it's only
  // known once their list and the Tell sentences have arrived. Without both,
  // say so: a guess would show the wrong Tell, or "all done".
  // Scribbles' sense tip is part of the senseCoach feature (see features.ts)
  const senseCoach = useFeature("senseCoach");
  // How many times Scribbles has been pressed for a tip (see below)
  const [pokes, setPokes] = useState(0);
  const { loaded, retry } = useStudentData({ forNext: true });
  // They have just picked a set (pages/Sets.tsx): said once, and the keyboard
  // goes there, as the button they pressed is gone. Kept by this page for this
  // student, and taken off the address: not said again after Back or a reload,
  // nor to a brother or sister who starts here next.
  const navigate = useNavigate();
  const arrived = (useLocation().state as { picked?: TellSet } | null)?.picked;
  const [pick] = useState(() => ({ set: arrived, by: user.id }));
  const picked = pick.by === user.id ? pick.set : undefined;
  useEffect(() => {
    if (arrived) navigate(".", { replace: true, state: null });
  }, [arrived, navigate]);
  const pickedLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (picked && loaded === "ready") pickedLine.current?.focus();
  }, [picked, loaded]);
  // Sentences approved since the student last looked: celebrated once
  const fresh = useNewApprovals(user.id, userSentences, loaded === "ready");
  // The note for a student whose account is about to be deleted
  const heading = useRef<HTMLHeadingElement>(null);
  const leaving = useLeaving(heading);

  // A kid who has just started (a name on the home page, a code, or "Start
  // here" on My kids): what they pressed is gone, so the keyboard goes to
  // their name once the page is here (or to what went wrong), and it is read
  // out. Once: not when they come back to this page, or reload it.
  const justIn = useSelector((state: RootState) => !!user.id && state.session.justIn === user.id);
  useEffect(() => {
    if (!justIn || loaded === "loading") return;
    if (document.activeElement === document.body) heading.current?.focus();
    // (After "Try again", the greeting is still to come)
    if (loaded === "ready") dispatch({ type: "JUST_IN", payload: undefined });
  }, [justIn, loaded, dispatch]);

  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") {
    return (
      <div className="paper-today">
        <LeavingNote leaving={leaving} />
        <div className="page-message" role="alert">
          <p ref={heading} tabIndex={-1}>
            We couldn&apos;t load your next sentence. Check your internet
            connection, then try again.
          </p>
          <button
            type="button"
            className="paper-btn paper-btn--action"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // The first Tell they haven't written for (see tells.ts), or none: all done
  const today = nextTell(userSentences, tellSentences, user.startSet);
  // (A list saved before there were sets has none)
  const hasSets = tellSentences.some((tell) => tell.level);
  // null: the server says nobody has picked. Missing: a server from before sets.
  const unplaced = hasSets && !user.isAdmin && user.startSet === null && userSentences.length === 0;
  // What the next Tell asks for beyond the senses, as a badge (see tells.ts)
  const ask = askOf(today?.technique);
  const approved = userSentences.filter((sentence) => sentence.approved);
  const shown = approved.length;
  // How often each sense is used in the sentences that made it into the
  // gallery (see senses.ts)
  const used = senseCounts(approved.map((sentence) => sentence.show));
  // Scribbles' tip for today: the sense the student uses least, with one of
  // its questions (a different one from Tell to Tell)
  const tipSense = leastUsedSense(used);
  const tipName = SENSE_NAMES[tipSense];
  const tips = SENSE_TIPS[tipSense];
  const turn = (today?.key ?? 0) % tips.length;
  const tip = tips[turn];
  // The stickers Scribbles wears: the senses in the student's approved
  // sentences. Only an approval counts, so nothing waiting or sent back does.
  const stickers = senseCoach ? SENSE_KEYS.filter((sense) => used[sense] > 0) : [];
  // What Scribbles says when pressed: with the sense coach, more of the
  // same sense's questions, starting after the one on the card; else
  // general show tips. Nothing until the first press.
  const pokeTips = senseCoach ? tips : SHOW_TIPS;
  const pokeStart = senseCoach ? turn + 1 : 0;
  const said = pokes > 0 ? pokeTips[(pokeStart + pokes - 1) % pokeTips.length] : "";
  // Something is waiting for review: Scribbles is "checking" it
  const checking = userSentences.some((sentence) => !sentence.approved && !sentence.toRedo);
  // Newest first, each with the Tell stored with it
  const newest = [...userSentences].reverse();
  const back = newest.filter((sentence) => sentence.toRedo);
  // The newest always shows, and one new to the gallery, for its stamp. Then
  // those sent back, however old: else a student who writes on never sees
  // the tip.
  const stamped = newest.slice(0, LATEST).filter(({ _id }) => fresh.has(_id));
  const picks = new Set([...newest.slice(0, 1), ...stamped, ...back, ...newest].map(({ _id }) => _id));
  const kept = new Set([...picks].slice(0, LATEST));
  const latest = newest
    .filter(({ _id }) => kept.has(_id))
    .map((sentence) => ({ sentence, tell: sentence.tell }));

  return (
    <div className="paper-today">
      <div className="paper-today__hello">
        <h1 ref={heading} tabIndex={-1}>Hi {user.firstName}!</h1>
        {shown > 0 && (
          <span className="paper-status paper-status--done">
            {shown} {shown === 1 ? "sentence" : "sentences"} shown
          </span>
        )}
      </div>

      <LeavingNote leaving={leaving} />

      {picked && (
        <p className="paper-today__picked" ref={pickedLine} tabIndex={-1}>
          You picked {SETS[picked].name}. Here is your next Tell.
        </p>
      )}

      {/* Someone new, who hasn't picked a set or written yet. Only offered:
          their first Tell stays right under it, and writing it means Starter. */}
      {unplaced && (
        <section className="paper-card paper-today__quiz" aria-labelledby="today-quiz">
          <div>
            <h2 id="today-quiz">Find your starting place</h2>
            <p>Answer a few quick questions, and Scribbles will find sentences that fit you.</p>
          </div>
          <div className="paper-today__quiz-ways">
            <Link to="/Quiz" className="paper-btn paper-btn--action">
              Take the quiz
            </Link>
            <Link to="/Sets" className="paper-btn">
              Pick for myself
            </Link>
          </div>
        </section>
      )}

      {/* The card, and Scribbles: beside it on a wide screen, under it on a phone */}
      <div className={today ? "paper-today__hero" : "paper-today__hero paper-today__hero--done"}>
        <div className="paper-stack">
          {today ? (
            <div className="paper-stack__card paper-today__card">
              <div className="paper-today__tell">
                <div className="paper-today__what">
                  <h2 className="paper-status paper-status--retry">Your next Tell</h2>
                  {/* The set it is in: not always the one they started at */}
                  {today.level && <span className="paper-status paper-today__set">{SETS[today.level].name}</span>}
                </div>
                <p className="paper-today__sentence">“{withoutAsk(today.tell)}”</p>
                {ask && <span className="paper-status paper-status--turn">{ask}</span>}
                <p className="paper-today__hint">{hintFor(today.technique)}</p>
                <Link to="/Write" className="paper-btn paper-btn--action paper-today__start">
                  Start showing
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M4 20l1.2-4.6L16.5 4.1a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z" />
                    <path d="M14.5 6l3.5 3.5" />
                  </svg>
                </Link>
                {/* After the button, so the button stays on a phone's first screen */}
                {senseCoach && (
                  <p
                    className="paper-today__tip"
                    style={{ "--tip-color": `var(--paper-sense-${tipSense})` } as CSSProperties}
                  >
                    <strong className="paper-today__tip-try">
                      {used[tipSense] === 0
                        ? `Try ${tipName} today!`
                        : `You use ${tipName} the least. Try it today!`}
                    </strong>{" "}
                    {tip}
                  </p>
                )}
              </div>
              {/* Scenery for the sentence beside it, which says it all. The
                  biggest thing on the page, so it is fetched first. */}
              <img className="paper-today__photo" {...dayPicture(today, "today")} alt="" fetchPriority="high" />
            </div>
          ) : (
            // Every Tell sentence there is has been written for
            <div className="paper-stack__card paper-today__card paper-today__card--finished">
              <div className="paper-today__tell">
                <h2 className="paper-status paper-status--done">All done</h2>
                <p className="paper-today__sentence">You showed every sentence!</p>
                <p className="paper-today__hint">{back.length > 0 ? allDoneBut(back.length) : "Nice work!"}</p>
                {back.length > 0 && (
                  <Link to={`/Write/${back[0]._id}`} className="paper-btn paper-btn--action paper-today__start">
                    Try again
                  </Link>
                )}
                <Link to="/Gallery" className={back.length > 0 ? "paper-btn" : "paper-btn paper-btn--action paper-today__start"}>
                  See the gallery
                </Link>
              </div>
            </div>
          )}
        </div>
        <div className="paper-today__scribbles">
          {/* A sentence new to the gallery: he holds up his check and
              cheers, once */}
          <Scribbles
            mood={fresh.size > 0 ? "happy" : checking ? "thinking" : today ? "idle" : "happy"}
            prop={fresh.size > 0 ? "check" : checking ? "note" : "none"}
            reaction={fresh.size > 0 ? "cheer" : undefined}
            size={120}
            live
            onPoke={today ? () => setPokes((now) => now + 1) : undefined}
            hintId={stickers.length > 0 ? "today-poke today-stickers" : "today-poke"}
            stickers={stickers}
            naps
          />
          {/* Beside him: the tip once he's pressed, over "Press him for a
              tip." while there's a Tell to write, and his stickers in words */}
          {(today || stickers.length > 0) && (
            <div className="paper-bubble paper-today__talk">
              {today && (
                <>
                  <p className="paper-today__say" aria-live="polite">
                    {said}
                  </p>
                  <p className="paper-poke-hint" id="today-poke">
                    Press him for a tip.
                  </p>
                </>
              )}
              {stickers.length > 0 && (
                <p className="paper-poke-hint" id="today-stickers">
                  Stickers you earned: {stickers.map((sense) => SENSE_NAMES[sense]).join(", ")}.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {latest.length > 0 && (
        <section className="paper-today__mine" aria-labelledby="today-mine">
          <div className="paper-today__mine-top">
            <h2 id="today-mine">My sentences</h2>
            <Link to="/MySentences" className="paper-today__all">
              See all<span className="visually-hidden"> my sentences</span>
            </Link>
          </div>
          {fresh.size > 0 && <JoinedLine count={fresh.size} />}
          {checking && (
            // No promise of the gallery (see the sent page in Write.tsx)
            <p className="paper-today__later">You can come back later and look again.</p>
          )}
          <ul>
            {latest.map(({ sentence, tell }) => {
              const { note, label } = standing(sentence);
              return (
                <li key={sentence._id}>
                  {/* One Scribbles sent back opens ready to rewrite */}
                  <Link
                    to={sentence.toRedo ? `/Write/${sentence._id}` : "/MySentences"}
                    className={fresh.has(sentence._id) ? `${note} paper-note--fresh` : note}
                  >
                    <span className="paper-note__status">{label}</span>
                    <span className="paper-note__show">{sentence.show}</span>
                    {fresh.has(sentence._id) && <JoinedStamp />}
                    {tell && <span className="visually-hidden">for “{withoutAsk(tell)}”</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {hasSets && !unplaced && (
        <section className="paper-card paper-today__films" aria-labelledby="today-sets">
          <div>
            <h2 id="today-sets">Sets</h2>
            <p>Too easy? Too hard? Start at another set.</p>
          </div>
          <Link to="/Sets" className="paper-btn">
            Change my set
          </Link>
        </section>
      )}

      <section className="paper-card paper-today__films" aria-labelledby="today-films">
        <div>
          <h2 id="today-films">Films</h2>
          <p>Short films about ways to show.</p>
        </div>
        <Link to="/Films" className="paper-btn">
          Watch a film
        </Link>
      </section>
    </div>
  );
}

export default Today;
