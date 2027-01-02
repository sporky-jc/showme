import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Routes, Route, Link, Navigate, NavLink, useLocation, useNavigate } from "react-router";
import Logo from "./Logo";
import Home from "../pages/Home";
import PageErrorBoundary from "./PageErrorBoundary";
import { useFeature } from "../features";
import { isParent, useMaybeParent } from "../grownUp";
import { WaitForFeatures } from "./NoFeatures";
import PageLoading from "./PageLoading";
import AreYou from "./AreYou";
import { forgetKidDrafts } from "../drafts";
import { forgetLetIn, isStudent, letIn } from "../gate";
import { CoversProvider, useCoversCount } from "./sayLoading";
import Footer from "./Footer";
import { useDispatch, useSelector } from "react-redux";
import LoadingOverlay from "react-loading-overlay-ts";
import useAuthService from "../service/authService";
import { LoginIsOpenContext, OpenLoginContext } from "./loginPopup";
import useReviewCount from "./useReviewCount";
import { usePageStart } from "./usePageStart";
import usePhoneBar from "./usePhoneBar";
import type { FamilyKid } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";
import { isAxiosError } from "axios";
import { forgetDevice } from "../api";
import { openPage } from "../newVersion";
import type { LoginStart } from "../pages/Login";
import { logoutUser } from "../actions/user";
import { clearAllSentences } from "../actions/usersentences";

// Home is the first page most visitors see, so it ships with the main file.
// Every other page has its own file, so the home page doesn't wait for code
// it doesn't use.
const loadAbout = () => import("../pages/About");
const loadLogin = () => import("../pages/Login");
const loadMyPage = () => import("../pages/MyPage");
const loadWrite = () => import("../pages/Write");
const loadAdmin = () => import("../pages/Admin");
const loadCollection = () => import("../pages/Collection");
const loadFrame = () => import("../pages/Frame");
const loadFilms = () => import("../pages/Films");
const loadSets = () => import("../pages/Sets");
const loadQuiz = () => import("../pages/Quiz");
const loadMyKids = () => import("../pages/MyKids");
const loadPrivacy = () => import("../pages/Privacy");
const loadTerms = () => import("../pages/Terms");

const About = lazy(() => openPage(loadAbout));
const Login = lazy(() => openPage(loadLogin));
const MyPage = lazy(() => openPage(loadMyPage));
const Write = lazy(() => openPage(loadWrite));
const Admin = lazy(() => openPage(loadAdmin));
const Collection = lazy(() => openPage(loadCollection));
const Frame = lazy(() => openPage(loadFrame));
const Films = lazy(() => openPage(loadFilms));
const Sets = lazy(() => openPage(loadSets));
const Quiz = lazy(() => openPage(loadQuiz));
const MyKids = lazy(() => openPage(loadMyKids));
const Privacy = lazy(() => openPage(loadPrivacy));
const Terms = lazy(() => openPage(loadTerms));
// The tester sign-in (tasks/tester-login-plan.md): only builds for previews
// and the staging site set VITE_TESTER_LOGIN (netlify.toml), so production's
// build leaves this page out entirely. No link leads to it.
const TesterLogin = import.meta.env.VITE_TESTER_LOGIN === "on" ? lazy(() => openPage(() => import("../pages/TesterLogin"))) : null;

// Once the first page is showing and the browser has nothing else to do,
// download the other pages' files in the background, so opening them later
// is instant instead of waiting for the download at the moment of the click.
const prefetchPages = () => {
  [loadAbout, loadLogin, loadMyPage, loadWrite, loadAdmin, loadCollection, loadFrame, loadFilms, loadSets, loadQuiz].forEach(
    // a failure here is retried on the click, and never reloads the page
    (load) => load().catch(() => {})
  );
};
// Returns a function that cancels the wait, for when the nav bar goes away first
const whenIdle = (callback: () => void) => {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(callback, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(callback, 1000); // Safari has no requestIdleCallback
  return () => clearTimeout(id);
};

// /start: opens the pop-up on the box for a code. A scanned picture opens
// the site at /start#CODE. A browser never sends the part after "#"
// anywhere; it is taken out of the address at once, and kept only in this
// page's memory. `on`: the classCodes feature.
function OpenStart({ on, onOpen }: { on: boolean; onOpen: (start: "code", code: string) => void }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const code = useRef("");
  useEffect(() => {
    if (!hash) return;
    code.current = hash.replace(/[^a-z0-9]/gi, "").slice(0, 40);
    navigate("/start", { replace: true });
  }, [hash, navigate]);
  useEffect(() => {
    if (on && !hash) onOpen("code", code.current);
  }, [on, hash, onOpen]);
  return null;
}

// Going to /login directly (an old bookmark, or typing the address): open the
// sign-in pop-up over the home page, just like the Sign in button does. Login is
// a pop-up, so showing it on a page of its own left that page empty.
function OpenLogin({ onOpen }: { onOpen: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    onOpen();
    navigate("/", { replace: true });
  }, [onOpen, navigate]);
  return null;
}

// The first and last initial for the account button ("MR" for Maya Rivera)
const initials = (first?: string, last?: string) =>
  ((first?.trim()[0] ?? "") + (last?.trim()[0] ?? "")).toUpperCase() || "?";

// What the badge on the Teacher link says to a screen reader, as the link's
// description: "2 to check in, 5 waiting"
const countsSaid = (checkIn: number, waiting: number) =>
  [checkIn > 0 && `${checkIn} to check in`, waiting > 0 && `${waiting} waiting`]
    .filter(Boolean)
    .join(", ");

// The Teacher link, with a badge on its corner when sentences wait: red with
// how many to check in on (Scribbles held them as worrying), or else a quiet
// grey with how many wait. The badge sits beside the link, not inside it,
// so the link's name stays exactly "Teacher" (automated browser tests find
// it by that name); screen readers hear the count as the link's
// description instead ("Teacher, link, 2 to check in, 5 waiting").
function TeacherLink({ checkIn, waiting }: { checkIn: number; waiting: number }) {
  const said = countsSaid(checkIn, waiting);
  return (
    <span className="paper-nav__badged">
      <NavLink to="/admin" aria-describedby={said ? "teacher-count" : undefined}>
        Teacher
      </NavLink>
      {said && (
        // Hidden from screen readers here: they hear it with the link
        <span
          className={checkIn > 0 ? "paper-nav__badge" : "paper-nav__badge paper-nav__badge--quiet"}
          aria-hidden="true"
        >
          {checkIn > 0 ? checkIn : waiting}
          <span id="teacher-count" className="visually-hidden">
            {said}
          </span>
        </span>
      )}
    </span>
  );
}

// The account button (the signed-in person's initials) and its menu: who is
// signed in, About, and Log out.
// A kid (`kid`) has no Log out. Their menu shows their whole picked name, so
// they can see whose notebook is open, then "Let someone else write" (back
// to "Who's writing?"; this device still knows them) and "Forget me on this
// computer", which asks first. Neither signs them out on another device.
function AccountMenu({
  firstName,
  lastName,
  onLogOut,
  kid,
  inert,
  buttonRef: button,
  describedBy,
}: {
  firstName?: string;
  lastName?: string;
  onLogOut: () => void;
  kid?: { onSomeoneElse: () => void; onForget: () => void };
  // Out of reach while the logging-out cover is up
  inert?: boolean;
  // The account button, so the top bar can put the keyboard back on it
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  // The id of a message the button is read out with
  describedBy?: string;
}) {
  const [open, setOpen] = useState(false);
  // "Forget me on this computer" was pressed: the menu asks before it does it
  const [askingToForget, setAskingToForget] = useState(false);
  const forgetQuestion = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (askingToForget) forgetQuestion.current?.focus();
  }, [askingToForget]);

  const wrapper = useRef<HTMLDivElement>(null);
  const name = [firstName, lastName].filter(Boolean).join(" ");

  // While it's open: a press anywhere else closes it, and so does Escape,
  // which also puts the keyboard back on the button
  useEffect(() => {
    if (!open) return;
    const pressedOutside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", pressedOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", pressedOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, button]);

  return (
    <div
      className="paper-account"
      ref={wrapper}
      inert={inert}
      // Tabbing out of the menu closes it too
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={button}
        className="paper-account__button"
        aria-label={`Account: ${name}`}
        aria-expanded={open}
        aria-controls="account-menu"
        aria-describedby={describedBy}
        onClick={() => {
          setOpen(!open);
          // Each time the menu opens it starts from its first choices
          setAskingToForget(false);
        }}
      >
        {initials(firstName, lastName)}
      </button>
      {open && (
        <div className="paper-account__menu" id="account-menu">
          <p className="paper-account__name">{name}</p>
          <Link
            to="/about"
            onClick={() => {
              // The link is about to go away: keep the keyboard on the button
              button.current?.focus();
              setOpen(false);
            }}
          >
            About
          </Link>
          {!kid && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onLogOut();
              }}
            >
              Log out
            </button>
          )}
          {kid && !askingToForget && (
            <>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  kid.onSomeoneElse();
                }}
              >
                Let someone else write
              </button>
              <button type="button" onClick={() => setAskingToForget(true)}>
                Forget me on this computer
              </button>
            </>
          )}
          {kid && askingToForget && (
            <>
              <p ref={forgetQuestion} tabIndex={-1} className="paper-account__ask">
                You will need your badge to get back in.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  kid.onForget();
                }}
              >
                Forget me
              </button>
              <button
                type="button"
                onClick={() => {
                  setAskingToForget(false);
                  button.current?.focus();
                  setOpen(false);
                }}
              >
                Keep me
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function NavbarComp() {
  // get user from global react redux store
  const user = useSelector((state: RootState) => state.user);
  const location = useLocation();
  const classCodes = useFeature("classCodes");
  const featuresAnswered = useSelector((state: RootState) => state.session.featuresAnswered);
  // A grown-up who signed up for their kids: My kids, and no writing
  const parent = isParent(user, classCodes);
  const signedIn = Object.keys(user).length !== 0;

  const authService = useAuthService();
  // Teachers only: how many sentences wait for them, for the Teacher link
  const counts = useReviewCount(signedIn && user.isAdmin === true);
  // Each page opens at its top, with its own name on the tab
  usePageStart(counts?.checkIn ?? 0);

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loading, setLoading] = useState(false);
  // Log out was pressed, but the server couldn't be told (see authService)
  const [logOutFailed, setLogOutFailed] = useState(false);
  // Log out (or a kid's "Forget me") just worked: the status line says so,
  // for 10 seconds or until someone signs in again
  const [loggedOut, setLoggedOut] = useState(false);
  // How many pages' "Loading..." covers are up, said as "Loading" below
  const [covers, changeCovers] = useCoversCount();
  const [wasSignedIn, setWasSignedIn] = useState(signedIn);
  // Logging out just worked: Sign in gets the keyboard, then the line is said
  const [justLeft, setJustLeft] = useState(false);
  // Log out, "Let someone else write" or "Forget me" was pressed: the
  // sign-out that comes is one they asked for
  const [askedToLeave, setAskedToLeave] = useState(false);
  // The server signed them out (a 401) and nobody here asked: the status
  // line says so, a moment later (`endedSoon`), for 10 seconds. Not before
  // the app has checked who is signed in: as the site opens with an old
  // session, nothing was lost on this page.
  const checked = useSelector((state: RootState) => state.session.checked);
  // A student this page hasn't let in yet (gate.ts): until they say who they
  // are, "Are you ...?" takes the page's place, and the top bar has only
  // the logo. Before the app has checked who is signed in, "Loading...".
  const letInId = useSelector((state: RootState) => state.session.letIn);
  const gated = isStudent(user) && letInId !== user.id;
  const asking = gated && checked;
  // A grown-up who signed up doesn't write: the pages for writers lead them to
  // My kids. Only once the login check is over: until then `user` is who this
  // browser remembers, and the page may be a kid's.
  const maybeParent = useMaybeParent() && !parent;
  const forWriters = (page: React.ReactElement) =>
    maybeParent ? <WaitForFeatures /> : !parent ? page : checked ? <Navigate to="/MyKids" replace /> : <PageLoading />;
  // With the question up, a reload must ask again
  useEffect(() => {
    if (asking) forgetLetIn();
  }, [asking]);
  const [endedSoon, setEndedSoon] = useState(false);
  const [ended, setEnded] = useState(false);
  if (signedIn !== wasSignedIn) {
    setWasSignedIn(signedIn);
    if (signedIn) {
      setLoggedOut(false);
      setJustLeft(false);
      setEndedSoon(false);
      setEnded(false);
    } else if (askedToLeave) {
      setAskedToLeave(false);
    } else if (checked) {
      setEndedSoon(true);
    }
    // An old failure is no one's business once someone signs in or out
    setLogOutFailed(false);
  }
  useEffect(() => {
    if (!loggedOut) return;
    const quiet = setTimeout(() => setLoggedOut(false), 10_000);
    return () => clearTimeout(quiet);
  }, [loggedOut]);
  // A moment after the keyboard moves (a screen reader can drop a polite
  // message when the focus moves with it), as after Log out
  useEffect(() => {
    if (!endedSoon) return;
    const say = setTimeout(() => {
      setEndedSoon(false);
      setEnded(true);
    }, 100);
    return () => clearTimeout(say);
  }, [endedSoon]);
  useEffect(() => {
    if (!ended) return;
    const quiet = setTimeout(() => setEnded(false), 10_000);
    return () => clearTimeout(quiet);
  }, [ended]);
  // A Log out (or a kid's choice) that failed leaves them signed in: a
  // sign-out that comes later isn't the one they asked for
  const leaveFailed = (failed: boolean) => {
    if (failed) setAskedToLeave(false);
    setLogOutFailed(failed);
  };

  // When logging out fails, the keyboard goes back to the account button
  // (the menu closed when Log out was pressed). Only when the failure first
  // shows, once the button is no longer out of reach.
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (logOutFailed) accountButton.current?.focus();
  }, [logOutFailed]);

  // When logging out works, the account button is gone: the keyboard goes to
  // Sign in, in its place. Then, a moment later, the status line says so
  // (a screen reader can drop a polite message when the focus moves with it).
  const signInButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!justLeft) return;
    signInButton.current?.focus();
    const say = setTimeout(() => {
      setJustLeft(false);
      setLoggedOut(true);
    }, 100);
    return () => clearTimeout(say);
  }, [justLeft]);

  // When someone is signed out here (a 401 on any request, or the sign-in
  // pop-up closing after "Let someone else write"), what had the keyboard can
  // go away with them: the account button, its menu, the pop-up. The browser
  // then drops the keyboard to the page's body; it goes to Sign in instead.
  // The same after someone signs in through the pop-up: it goes to the
  // account button, in Sign in's place.
  // `lastFocus` is what has the keyboard now, and whether it's in the top bar
  // or the pop-up (asked now: once it's gone from the page, it can't be).
  const topBar = useRef<HTMLElement>(null);
  // The main links: on a phone a bar at the screen's foot, drawn after the
  // page (see below)
  const [bar, tallBar, phone] = usePhoneBar();
  const lastFocus = useRef<{ on: Element; inBar: boolean } | null>(null);
  useEffect(() => {
    const inBar = (on: Element) =>
      !!topBar.current?.contains(on) || !!bar.current?.contains(on) || !!on.closest?.(".paper-signin");
    // Only what the keyboard moved to: a mouse user's click isn't kept, so
    // nothing moves (or scrolls) for them later
    const focusIn = (event: FocusEvent) => {
      const on = event.target as Element;
      lastFocus.current = on.matches?.(":focus-visible") ? { on, inBar: inBar(on) } : null;
    };
    // A press anywhere but on it forgets it too (a press can close the
    // account menu while one of its items still has the keyboard)
    const pressed = (event: PointerEvent) => {
      if (!lastFocus.current?.on.contains(event.target as Node)) lastFocus.current = null;
    };
    // The keyboard left it while it's still on the page (a mouse click on the
    // page, say): forget it. Checked a moment later, since the browser says
    // an element that is being removed is still on the page. Not a button
    // the pop-up disables or hides while it signs someone in: the browser
    // drops the keyboard from it, and it goes with the pop-up.
    const focusOut = (event: FocusEvent) => {
      const off = event.target as Element;
      if (off.closest?.(".paper-signin") && (off.matches?.(":disabled") || off.closest?.("[hidden]"))) return;
      setTimeout(() => {
        // (Not if the keyboard is back on it: Shift+Tab, then Tab)
        if (off.isConnected && off !== document.activeElement && lastFocus.current?.on === off) lastFocus.current = null;
      });
    };
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    document.addEventListener("pointerdown", pressed, true);
    return () => {
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
      document.removeEventListener("pointerdown", pressed, true);
    };
  }, [bar]);
  const atStart = /^\/start\/?$/i.test(location.pathname);
  const atHome = atStart || location.pathname === "/";
  const justIn = useSelector((state: RootState) => state.session.justIn);
  const greets = atHome && !!justIn && justIn === user.id;
  // After someone signs in or out or the pop-up closes (and after the pop-up
  // gives the keyboard back to what opened it, when that's still here)
  useEffect(() => {
    const last = lastFocus.current;
    if (showLoginModal || document.activeElement !== document.body) return;
    // A page may have a better place after a sign-in (Write, once a student
    // is back to send their sentence). Asked first: Google's button is in a
    // frame, and the keyboard going into it leaves nothing in `lastFocus`.
    const place = signedIn && document.querySelector<HTMLElement>("[data-after-sign-in]");
    if (place) return place.focus();
    if (!last?.inBar || last.on.isConnected) return;
    // A kid who has just got in, on the home page: it greets them (Today.tsx)
    if (signedIn && greets) return;
    // After a sign-out the keyboard was lost anyway: the page needn't scroll.
    // A sign-in can open another page (home), left part way down: the
    // account button is scrolled into sight.
    if (signedIn) accountButton.current?.focus();
    else signInButton.current?.focus({ preventScroll: true });
    // (`greets` is only for the moment they get in)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, showLoginModal]);

  // "Loading" while a page's cover is up. Not just after logging out, while
  // the keyboard moves to Sign in: the page that was loading goes a moment
  // later, and "You're logged out." comes next.
  const sayLoading = covers > 0 && !justLeft && !endedSoon;

  // The cover's own "Logging out..." and spinner are hidden from screen
  // readers: the status line says it. Only the cover's box over the whole
  // page, not a page's own Loading cover. The library takes no prop for it.
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (loading) shell.current?.querySelector(":scope > ._loading_overlay_overlay")?.setAttribute("aria-hidden", "true");
  }, [loading]);

  // In the app the navbar never goes away, but in tests each one is removed
  // after its test; a download still waiting then would land in a later test
  useEffect(() => whenIdle(prefetchPages), []);

  // Function to handle showing the login modal (the same function between
  // draws, so OpenLogin's effect runs once)
  const [loginStart, setLoginStart] = useState<LoginStart | undefined>(undefined);
  // The kid whose "Forget me" found them signed out (with "forget-again")
  const [forgetId, setForgetId] = useState<string | undefined>(undefined);
  // The kid whose name was pressed on the home page (with "words")
  const [pressedKid, setPressedKid] = useState<FamilyKid | undefined>(undefined);
  // A scanned start code, and how many times /start opened the pop-up: a
  // second scan opens it afresh
  const [scanned, setScanned] = useState({ code: "", times: 0 });
  const handleShowLoginModal = useCallback((start?: unknown, code = "", kid?: FamilyKid) => {
    setScanned(({ times }) => ({ code: start === "code" ? code : "", times: start === "code" ? times + 1 : times }));
    setLoginStart(start === "slip" || start === "code" || start === "forget-again" || start === "words" ? start : undefined);
    setPressedKid(kid);
    setShowLoginModal(true);
    // Not "You're logged out." over the pop-up's own name
    setJustLeft(false);
  }, []);

  // Function to handle hiding the login modal. useCallback keeps it the same
  // function between draws, so Login doesn't set up Google's button again
  // every time this nav bar redraws.
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const handleHideLoginModal = useCallback(() => {
    setShowLoginModal(false);
    if (atStart) navigate("/", { replace: true });
    // A kid who got in on another page (Write) isn't greeted later. (From the
    // Gallery they go home, where the account button has the keyboard.)
    if (!atHome) dispatch({ type: "JUST_IN", payload: undefined });
  }, [atStart, atHome, navigate, dispatch]);

  // Sign out whoever is signed in, or open the sign-in pop-up
  const signInorOut = () => {
    if (signedIn) setAskedToLeave(true);
    return authService(user, setLoading, handleShowLoginModal, leaveFailed, () => setJustLeft(true));
  };

  // A kid's menu (spec/SPEC-family-sign-up.md). For a kid the server's
  // log-out only ends this device's session, and "forget" only takes this
  // device off their list: neither signs them out anywhere else.
  const isKid = user.role === "kid";
  const leave = async (how: () => Promise<boolean>, after?: () => void) => {
    setLogOutFailed(false);
    setAskedToLeave(true);
    setLoading(true);
    const left = await how();
    setLoading(false);
    if (!left) return leaveFailed(true);
    dispatch(clearAllSentences());
    navigate("/");
    after?.();
  };
  // "Let someone else write": back to "Who's writing?"
  const someoneElse = () => leave(() => dispatch(logoutUser()), handleShowLoginModal);
  // "Forget me on this computer", once the kid said yes. If they aren't
  // signed in any more (their sign-in ran out, or was ended), the server
  // can't tell who to forget: they're signed out here, and "Who's writing?"
  // says to tap their name, then forget again, if it still lists them.
  const forgetMe = () => {
    let ranOut = false;
    const id = user.id;
    return leave(
      async () => {
        try {
          await forgetDevice();
        } catch (error) {
          if (!isAxiosError(error) || error.response?.status !== 401) return false;
          ranOut = true;
          dispatch({ type: "LOGOUT" });
          return true;
        }
        if (user.id) forgetKidDrafts(user.id);
        dispatch({ type: "LOGOUT" });
        return true;
      },
      () => {
        if (!ranOut) return setJustLeft(true);
        setForgetId(id);
        handleShowLoginModal("forget-again");
      }
    );
  };

  // On a phone the main links are a bar along the bottom of the screen. It
  // steps aside on the Write page, where the keyboard needs the room (the
  // page has its own way back). The class names are written out in full so
  // the build keeps their styles (see vite.config.ts).
  const writing = /^\/write(\/|$)/i.test(location.pathname);
  // A teacher's bar has four links: on a phone they take smaller words sooner
  const linksClass = [
    "paper-nav__links",
    writing && "paper-nav__links--away",
    signedIn && user.isAdmin && "paper-nav__links--four",
    tallBar && "paper-nav__links--tall",
  ]
    .filter(Boolean)
    .join(" ");
  const pageClass = writing ? "paper-page paper-page--full" : "paper-page";

  // "Skip the menu" moves the keyboard to the page itself. The press is
  // handled here so the address doesn't gain #main, and the page's box can
  // take the focus only until it leaves, so a click on blank space still
  // leaves the keyboard where it was before.
  const mainRef = useRef<HTMLElement>(null);
  const skipToPage = (event: React.MouseEvent) => {
    event.preventDefault();
    mainRef.current?.setAttribute("tabindex", "-1");
    mainRef.current?.focus();
  };

  // NavLink marks the page you're on, which shows in orange
  const mainLinks = (
    <nav ref={bar} className={linksClass} aria-label="Main" inert={loading}>
      {signedIn ? (
        <>
          <NavLink to="/" end>
            Home
          </NavLink>
          {!parent && !maybeParent && <NavLink to="/MySentences">My sentences</NavLink>}
          <NavLink to="/Gallery">Gallery</NavLink>
          {parent && <NavLink to="/MyKids">My kids</NavLink>}
          {user.isAdmin && <TeacherLink checkIn={counts?.checkIn ?? 0} waiting={counts?.waiting ?? 0} />}
        </>
      ) : (
        <>
          {/* Only in the phone's bottom bar: on a wide screen the logo
              is the way home */}
          <NavLink to="/" end className="paper-nav__phone-only">
            Home
          </NavLink>
          <NavLink to="/Gallery">Gallery</NavLink>
          <NavLink to="/about">About</NavLink>
        </>
      )}
    </nav>
  );

  // The top bar (logo, main links, account) and the routes for each page
  return (
    <>
      {/* paper-shell: on a wide screen this box grows, so the footer sits at
          the window's bottom on a short page (paper.css) */}
      <LoadingOverlay ref={shell} className="paper-shell" active={loading} spinner text="Logging out...">
        {/* Pages' "Loading..." covers tell the status line they're up */}
        <CoversProvider value={changeCovers}>
          {/* While the cover is up, each part under it is inert: no Tab, no
              press, nothing for a screen reader. Not the whole top bar, so
              its status line can still say "Logging out..." */}
          <a href="#main" className="paper-skip" onClick={skipToPage} inert={loading}>
            Skip the menu
          </a>
          <header className="paper-nav" ref={topBar}>
            {/* The cover's "Logging out..." is only seen: this says it for
                screen readers, then that it's done. After a sign-out nobody
                here asked for (a 401), it says that. It says "Loading" while
                a page's cover is up, and is empty the rest of the time. Not
                after "Let someone else write", whose sign-in pop-up is read
                out instead. */}
            <p role="status" className="visually-hidden">
              {loading
                ? "Logging out..."
                : loggedOut
                  ? "You're logged out."
                  : ended
                    ? "You were logged out. Sign in again to keep going."
                    : sayLoading
                      ? "Loading"
                      : ""}
            </p>
            <Link to="/" className="paper-nav__logo" aria-label="Show ME: home" inert={loading}>
              <Logo size={24} />
            </Link>
            {/* On a wide screen the main links are here, where they're seen */}
            {!phone && !gated && mainLinks}
            {gated ? null : signedIn ? (
              <AccountMenu
                // A grown-up who signed up has no name here: only their email is kept
                firstName={parent ? "Grown-up" : user.firstName}
                lastName={user.lastName}
                onLogOut={signInorOut}
                kid={isKid ? { onSomeoneElse: someoneElse, onForget: forgetMe } : undefined}
                inert={loading}
                buttonRef={accountButton}
                describedBy={logOutFailed ? "logout-failed" : undefined}
              />
            ) : (
              <button
                type="button"
                // Quiet on the Welcome page, whose own "Sign in with Google"
                // is the one coral button there (paper.css)
                className={
                  location.pathname === "/"
                    ? "paper-btn paper-btn--action paper-nav__signin paper-nav__signin--quiet"
                    : "paper-btn paper-btn--action paper-nav__signin"
                }
                onClick={signInorOut}
                inert={loading}
                ref={signInButton}
              >
                Sign in
              </button>
            )}
          </header>
          {logOutFailed && signedIn && !gated && (
            <p className="paper-nav__failed" role="alert" id="logout-failed">
              {isKid
                ? "That didn't work. Check your internet, then try again."
                : "We couldn't log you out. Check your internet, then press Log out again."}
            </p>
          )}
          <main
            id="main"
            ref={mainRef}
            className={pageClass}
            inert={loading}
            onBlur={(event) => event.target === event.currentTarget && event.currentTarget.removeAttribute("tabindex")}
          >
            {asking ? (
              <AreYou
                firstName={user.firstName}
                failed={logOutFailed}
                onYes={() => {
                  letIn(user.id!);
                  dispatch({ type: "LET_IN", payload: user.id! });
                  // The pressed button is gone: the keyboard goes to the page
                  mainRef.current?.setAttribute("tabindex", "-1");
                  mainRef.current?.focus();
                }}
                onNo={someoneElse}
              />
            ) : gated ? (
              <PageLoading />
            ) : (
            <PageErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageLoading />}>
                {/* Lets pages open the sign-in pop-up (see loginPopup.ts) */}
                <OpenLoginContext.Provider value={handleShowLoginModal}>
                <LoginIsOpenContext.Provider value={showLoginModal}>
                  <Routes>
                    <Route path="/admin" element={<Admin known={counts} />} />
                    <Route path="/Gallery" element={<Collection />} />
                    <Route path="/about" element={<About />} />
                    <Route
                      path="/login"
                      element={<OpenLogin onOpen={handleShowLoginModal} />}
                    />
                    <Route path="/MySentences" element={forWriters(<MyPage />)} />
                    {/* The pages' old addresses (bookmarks, links in old emails) */}
                    <Route path="/Collections" element={<Navigate to="/Gallery" replace />} />
                    <Route path="/MyPage" element={<Navigate to="/MySentences" replace />} />
                    {/* A new sentence, or with an id, an edit of that one */}
                    <Route path="/Write/:id?" element={forWriters(<Write />)} />
                    {/* The frame an approved sentence has in the gallery */}
                    <Route path="/Frame/:id" element={forWriters(<Frame />)} />
                    {/* Every explainer film, for anyone */}
                    <Route path="/Films" element={<Films />} />
                    <Route path="/Sets" element={forWriters(<Sets key={user.id} />)} />
                    <Route path="/Quiz" element={forWriters(<Quiz key={user.id} />)} />
                    {/* A grown-up's own family (the classCodes feature). No link
                        leads here yet: it is reached by its address. */}
                    {classCodes && <Route path="/MyKids" element={<MyKids />} />}
                    {/* Where a scanned start code opens: the pop-up, over the home page */}
                    {classCodes && <Route path="/start" element={<Home />} />}
                    {/* For grown-ups: what is kept, whether family sign-up is
                        on or off (its words differ) */}
                    <Route path="/privacy" element={<Privacy />} />
                    {/* The rules, for students and grown-ups */}
                    <Route path="/terms" element={<Terms />} />
                    {TesterLogin && <Route path="/tester" element={<TesterLogin />} />}
                    <Route path="/" element={<Home />} />
                    {/* An address no page has (a typo, an old bookmark) goes
                        home: once the features are answered, since /MyKids
                        above is only a page when its feature is on */}
                    <Route path="*" element={featuresAnswered ? <Navigate to="/" replace /> : <PageLoading />} />
                  </Routes>
                </LoginIsOpenContext.Provider>
                </OpenLoginContext.Provider>
              </Suspense>
            </PageErrorBoundary>
            )}
          </main>
          {/* On a phone they're a bar at the screen's foot: drawn after the
              page, so Tab and screen readers reach them last, as they're seen */}
          {phone && !gated && mainLinks}
          {/* Not a route's own page: "Are you Mia?" takes the pages' place */}
          {atStart && <OpenStart on={classCodes} onOpen={handleShowLoginModal} />}
          {/* Conditionally render the LoginModal */}
          {showLoginModal && (
            <PageErrorBoundary>
              <Suspense fallback={null}>
                <Login key={scanned.times} show={showLoginModal} start={loginStart} code={scanned.code} onSwitching={setAskedToLeave} forgetId={forgetId} kid={pressedKid} onHide={handleHideLoginModal} />
              </Suspense>
            </PageErrorBoundary>
          )}
        </CoversProvider>
      </LoadingOverlay>
      {/* Drawn here, after the cover's box (not under it), so it can be
          out of reach while logging out too */}
      <Footer inert={loading} />
    </>
  );
}

export default React.memo(NavbarComp);
