import type { Request, Response } from "express";
import { MemoryStore, rateLimit } from "express-rate-limit";
import { readSession } from "./auth.js";
import { isTestAccount } from "../config/testAccounts.js";
import { SESSION_COOKIE, sessionCookieOptions } from "../config/session.js";

// How many staging test logins the server takes in a minute for each set of
// test accounts: a full QA Wolf suite needs a few dozen. Staging's runs have
// one set and previews' the other (the pass says which, see testLoginDoor).
// It isn't counted by sender: these requests carry no login to tell senders
// apart, and all arrive through Netlify's proxy. Only requests with a valid
// pass get this far (the route checks it first, see testLoginDoor), so wrong
// passes can't use it up, and a signed pass can't be guessed.
export const TEST_LOGINS_PER_MINUTE = 60;
export const testLoginRateLimitStore = new MemoryStore();

export const testLoginRateLimit = rateLimit({
  store: testLoginRateLimitStore,
  windowMs: 60 * 1000,
  limit: TEST_LOGINS_PER_MINUTE,
  keyGenerator: (_req: Request, res: Response) => `test-login:${res.locals.testSet}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many test logins. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many like requests (loading likes, liking, unliking) one signed-in user
// may send in a minute. Far more than anyone clicking hearts needs, while
// stopping a script from loading the database with them.
export const LIKE_REQUESTS_PER_MINUTE = 120;

// Limits each signed-in user, not each IP address: every request reaches the
// backend through Netlify's proxy (client/public/_redirects), so all students
// would share one address and one limit. It goes before the auth middleware,
// so that auth's own database lookup is limited too. So it reads the user
// from the login cookie itself: readSession checks the token's signature,
// which can't be forged, without touching the database.
//
// A request that auth then answers 401 is taken off the count again (see
// notCountedWhenRefused): a login cancelled by a logout still names its
// user here, and a copy of it must not use up that user's allowance.
//
// The count is kept in this server instance's memory. Cloud Functions may run
// several instances, each counting on its own, so this damps abuse rather
// than enforcing an exact limit.
// (Exported so the tests can start each test with every count at zero.)
export const likesRateLimitStore = new MemoryStore();

// For every per-user limit: a request auth refuses (401: no login, or one
// that was cancelled) doesn't count against the user it names
const notCountedWhenRefused = {
  skipFailedRequests: true,
  requestWasSuccessful: (_req: Request, res: { statusCode: number }) => res.statusCode !== 401,
};

export const likesRateLimit = rateLimit({
  store: likesRateLimitStore,
  windowMs: 60 * 1000,
  limit: LIKE_REQUESTS_PER_MINUTE,
  keyGenerator: (req: Request) => {
    const session = readSession(req);
    return session ? `user:${session.id}` : "signed-out";
  },
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  // These check how the IP address is read. This limiter never reads it,
  // and Netlify's forwarding headers would only make them log warnings.
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may load the Teacher page's tips
// (GET /Admin/tips) in a minute: once per page visit is all it needs. Counted
// per user from the login cookie, before auth's database lookup, the same
// way as the likes above.
export const REVIEW_TIP_REQUESTS_PER_MINUTE = 30;
export const reviewTipsRateLimitStore = new MemoryStore();

export const reviewTipsRateLimit = rateLimit({
  store: reviewTipsRateLimitStore,
  windowMs: 60 * 1000,
  limit: REVIEW_TIP_REQUESTS_PER_MINUTE,
  keyGenerator: (req: Request) => {
    const session = readSession(req);
    return session ? `user:${session.id}` : "signed-out";
  },
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many sentences one signed-in user may save (POST and PATCH /MyPage),
// in a minute and in a day. Every save is sent to the AI reviewer, whose
// daily allowance everyone shares, so one account mustn't be able to use it
// up. A student writes one sentence a day and edits it a few times; a class
// lesson, or an automated browser test (the most a QA Wolf test saves is
// about a page of My sentences, 9), stays far below both. Counted per user
// from the login cookie, before auth's database lookup, like the likes above;
// and, like theirs, the counts are kept in each server instance's memory, so
// they damp abuse rather than enforce an exact limit. Requests without a
// valid login aren't counted: auth answers them 401, and a shared count
// would have one signed-out visitor's requests block another's with 429.
export const SENTENCE_WRITES_PER_MINUTE = 20;
export const SENTENCE_WRITES_PER_DAY = 200;
export const sentenceWritesPerMinuteStore = new MemoryStore();
export const sentenceWritesPerDayStore = new MemoryStore();

const perUser = (req: Request) => {
  const session = readSession(req);
  return session ? `user:${session.id}` : "signed-out";
};

const sentenceWritesPerMinute = rateLimit({
  store: sentenceWritesPerMinuteStore,
  windowMs: 60 * 1000,
  limit: SENTENCE_WRITES_PER_MINUTE,
  keyGenerator: perUser,
  skip: (req: Request) => !readSession(req),
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many saves. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

const sentenceWritesPerDay = rateLimit({
  store: sentenceWritesPerDayStore,
  windowMs: 24 * 60 * 60 * 1000,
  limit: SENTENCE_WRITES_PER_DAY,
  keyGenerator: perUser,
  // The staging test login's accounts (ids starting "test-") are shared by
  // every run of the automated browser tests, all day long, so they would
  // add up to the daily limit where no student would. They only exist on
  // staging, which has its own reviewer allowance, and they still have the
  // per-minute limit.
  skip: (req: Request) => {
    const session = readSession(req);
    return !session || isTestAccount(session.id);
  },
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "That's a lot of saving for one day! Try again tomorrow." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// Both limits, for POST and PATCH /MyPage (routes/routes.ts)
export const sentenceWritesRateLimit = [sentenceWritesPerMinute, sentenceWritesPerDay];

// How many times one signed-in user may pick a sentence's look in the gallery
// (PUT /MyPage/:id/look) in a minute. A student tries a few frames, never dozens a minute. Kept apart from the sentence-save limits:
// a look isn't sent to the AI reviewer, so it mustn't use up a day's saves.
export const LOOK_WRITES_PER_MINUTE = 30;
export const lookRateLimitStore = new MemoryStore();

export const lookRateLimit = rateLimit({
  store: lookRateLimitStore,
  windowMs: 60 * 1000,
  limit: LOOK_WRITES_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many tries. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many refreshers one signed-in user may mark as seen in a minute
// (PUT /Login/refreshers/:technique): one per refresher opened, never dozens.
export const REFRESHER_WRITES_PER_MINUTE = 30;
export const refresherRateLimitStore = new MemoryStore();

export const refresherRateLimit = rateLimit({
  store: refresherRateLimitStore,
  windowMs: 60 * 1000,
  limit: REFRESHER_WRITES_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many tries. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in student may change the set they start at in a
// minute (PUT /Login/set): enough to try all three a few times.
export const SET_WRITES_PER_MINUTE = 20;
export const setRateLimitStore = new MemoryStore();

export const setRateLimit = rateLimit({
  store: setRateLimitStore,
  windowMs: 60 * 1000,
  limit: SET_WRITES_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many tries. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may load or use the Teacher page's
// "Recent decisions" (GET /Admin/decisions, PATCH /Admin/undo) in a minute:
// a teacher opens the list, goes back a few pages ("Show older") and takes
// back a few decisions, never dozens a minute. Counted per user from the
// login cookie, before auth's database lookup, like the tips above.
export const DECISION_REQUESTS_PER_MINUTE = 30;
export const decisionsRateLimitStore = new MemoryStore();

export const decisionsRateLimit = rateLimit({
  store: decisionsRateLimitStore,
  windowMs: 60 * 1000,
  limit: DECISION_REQUESTS_PER_MINUTE,
  keyGenerator: (req: Request) => {
    const session = readSession(req);
    return session ? `user:${session.id}` : "signed-out";
  },
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may load "Have a look" or press its
// "Seen" (GET /Admin/looks, PATCH /Admin/seen) in a minute. The Teacher page
// asks for the list after each decision, so a teacher deciding quickly sends
// a few a minute. Kept apart from Recent decisions' limit, so deciding fast
// never blocks an undo. Counted per user, like the tips above.
export const LOOK_REQUESTS_PER_MINUTE = 60;
export const looksRateLimitStore = new MemoryStore();

export const looksRateLimit = rateLimit({
  store: looksRateLimitStore,
  windowMs: 60 * 1000,
  limit: LOOK_REQUESTS_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may ask how many sentences wait for
// them (GET /Admin/count, the badge on the Teacher link) in a minute. The
// site asks when a page loads, every few minutes while the tab is showing,
// and after each decision on the Teacher page: a teacher deciding quickly
// sends a few a minute, never dozens. Counted per user from the login
// cookie, before auth's database lookup, like the tips above.
export const REVIEW_COUNT_REQUESTS_PER_MINUTE = 60;
export const reviewCountRateLimitStore = new MemoryStore();

export const reviewCountRateLimit = rateLimit({
  store: reviewCountRateLimitStore,
  windowMs: 60 * 1000,
  limit: REVIEW_COUNT_REQUESTS_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may read or flip Scribbles' off switch
// (GET and PATCH /Admin/reviewer) in a minute. The Teacher page reads it
// once when it opens, and a teacher pauses or turns him back on now and
// then, never dozens of times a minute. Counted per user from the login
// cookie, before auth's database lookup, like the tips above.
export const REVIEWER_SWITCH_REQUESTS_PER_MINUTE = 30;
export const reviewerSwitchRateLimitStore = new MemoryStore();

export const reviewerSwitchRateLimit = rateLimit({
  store: reviewerSwitchRateLimitStore,
  windowMs: 60 * 1000,
  limit: REVIEWER_SWITCH_REQUESTS_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// My kids (the /Family routes): a grown-up adds kids one press each, and
// looks up a secret now and then. Counted per user, like the switch above.
export const CLASSES_REQUESTS_PER_MINUTE = 120;
export const classesRateLimitStore = new MemoryStore();

export const classesRateLimit = rateLimit({
  store: classesRateLimitStore,
  windowMs: 60 * 1000,
  limit: CLASSES_REQUESTS_PER_MINUTE,
  keyGenerator: perUser,
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many requests one signed-in user may send in a minute to the routes
// that only look up who they are and what is theirs: GET /MyPage, GET /Login,
// GET /Admin and PATCH /Admin, counted together. None is asked on a timer:
// opening the app sends one, a page one more, and a teacher deciding as fast
// as the page allows about one a second. Counted per user from the login
// cookie, before auth's database lookup, like the likes above.
//
// A request without a valid login isn't counted: auth answers it 401 without
// touching the database, and one shared count would have one signed-out
// visitor's requests block another's (the app asks GET /Login every time it
// opens). The staging test login's accounts (ids starting "test-") aren't
// counted either: every run of the automated browser tests shares them, so
// many runs at once would add up where no one person would.
//
// (A 401 comes off the count only once it is answered, so a canceled login
// could hold the count up only with this many requests in flight at once on
// one server; a server takes far fewer at a time: see concurrency in
// index.ts.)
export const SIGNED_IN_REQUESTS_PER_MINUTE = 300;
export const signedInRateLimitStore = new MemoryStore();

export const signedInRateLimit = rateLimit({
  store: signedInRateLimitStore,
  windowMs: 60 * 1000,
  limit: SIGNED_IN_REQUESTS_PER_MINUTE,
  keyGenerator: perUser,
  skip: (req: Request) => {
    const session = readSession(req);
    return !session || isTestAccount(session.id);
  },
  ...notCountedWhenRefused,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// How many times one signed-in user may log out (POST /Logout) in a minute.
// Its own count: logging out answers 200 even to a login that was canceled
// before, so those can't be taken off a count the way a 401 is. Kept apart,
// a copy of an old login can't use up the count the pages above need. And
// counted per login, not just per user (the token's version goes into the
// key): log-outs sent with a copy of a login that was canceled before must
// not use up the count of the user's login of today, or its own log-out
// would be refused and the login never canceled. A log-out with no login
// isn't counted: it touches nothing. Nor are the staging test accounts, as
// above.
//
// Past the limit the browser is still told to delete its cookie, as every
// log-out that brings one is (controllers/routes.ts): this computer is
// signed out even when the login itself couldn't be canceled this time.
export const LOGOUTS_PER_MINUTE = 30;
export const logoutRateLimitStore = new MemoryStore();

export const logoutRateLimit = rateLimit({
  store: logoutRateLimitStore,
  windowMs: 60 * 1000,
  limit: LOGOUTS_PER_MINUTE,
  keyGenerator: (req: Request) => {
    const session = readSession(req);
    return session ? `user:${session.id}:${session.v ?? 0}` : "signed-out";
  },
  skip: (req: Request) => {
    const session = readSession(req);
    return !session || isTestAccount(session.id);
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many tries. Wait a minute, then try again." },
  handler: (_req, res, _next, options) => {
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
    res.status(options.statusCode).json(options.message);
  },
  validate: { xForwardedForHeader: false, forwardedHeader: false },
});

// Scribbles' worker on the VM (POST /worker/work, /worker/answers and
// /worker/release): a worker asks for a batch, then posts each sentence's
// answers, so a busy one makes well under this. Counted per address, and
// only after the key is checked (routes/routes.ts), so calls without the
// key can't use it up. The key is long and random (workerKey.ts): guessing
// it needs no slowing.
export const WORKER_REQUESTS_PER_MINUTE = 240;
export const workerRateLimitStore = new MemoryStore();

export const workerRateLimit = rateLimit({
  store: workerRateLimitStore,
  windowMs: 60 * 1000,
  limit: WORKER_REQUESTS_PER_MINUTE,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Wait a minute, then try again." },
});
