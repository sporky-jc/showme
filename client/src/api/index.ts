import { markDevice, timesMarked } from "../deviceMark";
import { NEWEST_YES } from "../saidYes";
import axios, { AxiosError } from "axios";
import type { AxiosRequestConfig } from "axios";
import type {
  DeviceKids,
  Family,
  FamilyRoster,
  EditSentenceBody,
  KidLoginBody,
  WhoIsWriting,
  StartCodeAnswer,
  StartLook,
  StartRequestBody,
  Features,
  FeaturesAnswer,
  GallerySentence,
  LoginBody,
  Look,
  NewSentenceBody,
  OwnSentence,
  QueueSentence,
  ReviewBody,
  ReviewCounts,
  ReviewDecision,
  OwnerSettings,
  OwnerSettingsBody,
  PauseAnswer,
  PauseBody,
  PausedFamily,
  SeenBody,
  SetBody,
  TellSet,
  UnpauseBody,
  ReviewerStatus,
  ReviewerSwitchBody,
  ReviewTip,
  ReviewTipId,
  SentenceLikes,
  SentenceWithAuthor,
  RecentDecision,
  ToLookAt,
  DecisionsQuery,
  TapBody,
  Technique,
  TellSentence,
  UndoAnswer,
  UndoBody,
  User,
  UserInfo,
} from "./types";

// Every request goes to /api on this same site. A proxy forwards it to the
// backend: the proxy in vite.config.ts during `npm start`, public/_redirects on Netlify.
// Because the browser only ever talks to this site, it automatically sends the
// httpOnly login cookie with each request; no code here touches the token.
export const API = axios.create({ baseURL: "/api" });

// Which features being tried out are on for this site's backend
// The features on: index.html may have asked already (see earlyOrAsk below)
export const fetchFeatures = () => earlyOrAsk<FeaturesAnswer>("/features");

// retrieve tell sentences
export const fetchTellSentences = () => API.get<TellSentence[]>("/");

// exchange the Google ID token for our login cookie
// `signUp`: a grown-up signing up, who read the newest words and ticked yes
// (saidYes.ts, with the classCodes feature)
// `check`: the token from the sign-up step's "are you a person" check
export const loginUser = (token: string, signUp = false, check?: string) =>
  API.post("/auth", (signUp ? { token, signUp: true, saidYes: NEWEST_YES, check } : { token }) satisfies LoginBody);

// A kid's way in with their slip (the classCodes feature): the family's
// code gets its kids' picked names, then the code, the name tapped and the
// secret words sign the kid in
export const findFamily = (code: string) => API.post<FamilyRoster>("/auth/class", { code });
export const kidSignIn = async (code: string, kidId: string, secret: string) => {
  const answer = await API.post("/auth/kid", { code, kidId, secret } satisfies KidLoginBody);
  slipCode = { kidId, code };
  return answer;
};
// The code the kid who is signed in typed from their slip, kept only while
// this page stays open (never stored): if their hour runs out on a device
// that doesn't know them, their secret words alone get them back in
// (pages/Write.tsx). Gone with a reload, or when someone else signs in.
let slipCode: { kidId: string; code: string } | null = null;
export const slipCodeFor = (kidId: string) => (slipCode?.kidId === kidId ? slipCode.code : undefined);

// "Who's writing?": the kids this device knows (the server reads the
// device's cookie; the page can't), and the tap that gets one of them in,
// with their secret words if their notebook is kept private
// Each answer keeps the page's own yes-or-no mark right (deviceMark.ts)
export const fetchDeviceKids = async () => {
  const before = timesMarked();
  const answer = await API.get<DeviceKids>("/auth/device");
  const kids = answer.data?.kids;
  if (Array.isArray(kids) && (kids.length > 0 || timesMarked() === before)) markDevice(kids.length > 0);
  return answer;
};
export const tapKid = (kidId: string, secret?: string) =>
  API.post("/auth/tap", (secret === undefined ? { kidId } : { kidId, secret }) satisfies TapBody);
// "Forget me on this computer": this device stops knowing the signed-in
// kid, and their session here ends. No other device is touched.
export const forgetDevice = () => whileLeaving(() => API.post("/auth/device/forget", {}));
// "Yes, it's ours": this device knows the signed-in kid from now on
export const rememberDevice = async () => {
  await API.post("/auth/device", {});
  markDevice(true);
};
// A start code, scanned or typed (tasks/claude-simple-sign-in-plan.md): who
// it is for, which uses nothing up, then using it. The code goes only in the
// body, never in an address. One for several kids answers `whoIsWriting`.
export const lookAtStartCode = (code: string) => API.post<StartLook>("/auth/start/look", { code });
export const startWithCode = (code: string) =>
  API.post<WhoIsWriting | Record<string, unknown>>("/auth/start", { code });
// retrieve the signed-in user's info
// (with how old the login is: see gate.ts)
export const fetchUser = () => API.get<UserInfo>("/Login");

// Whose page is asking: if someone else has signed in since, in another tab,
// the server refuses (403 `wrongWriter`) rather than send their sentences or
// change their account
const pageOf = (person: string) => (person ? { headers: { "X-Page-Of": person } } : undefined);
// The mark on a save that isn't a kid's, and on the list asked for after one
// (see the 401 rule in interceptors.ts)
const NOT_KID = { notKid: true } as object;
// retrieve/create/update user sentences on mypage
// (`kid`: whether it's a kid's page. This one is asked for after a save.)
export const fetchUserSentences = (student: string, kid: boolean) =>
  API.get<OwnSentence[]>("/MyPage", { ...pageOf(student), ...(kid ? undefined : NOT_KID) });
// The same, when a student's page first loads: index.html may have asked
// already (see earlyOrAsk and earlyStart.ts). It is used only for the
// student whose login started it, so another student who signs in later on
// the same page never gets it; one asked for anyone else is thrown away.
export const fetchOwnSentencesAtStart = (student: string) => {
  const askedFor = window.earlyRequestsFor?.["/MyPage"];
  if (askedFor !== undefined) delete window.earlyRequestsFor?.["/MyPage"];
  if (askedFor !== student) takeEarlyRequest("/MyPage");
  return earlyOrAsk<OwnSentence[]>("/MyPage", pageOf(student));
};
// And when the student signs out, one no page used is thrown away, so it
// doesn't stay on the page for whoever comes next. (A fresh page has nobody
// signed in until the remembered login is back: that isn't signing out.)
export const forgetOwnSentencesOnSignOut = (store: {
  getState: () => { user: object };
  subscribe: (listener: () => void) => unknown;
}) => {
  const signedIn = () => Object.keys(store.getState().user).length > 0;
  let was = signedIn();
  return store.subscribe(() => {
    const is = signedIn();
    const signedOut = was && !is;
    was = is;
    if (!signedOut) return;
    delete window.earlyRequests?.["/MyPage"];
    delete window.earlyRequestsFor?.["/MyPage"];
  });
};
// `kid`: whether it's a kid's save
export const createSentence = (newSentence: NewSentenceBody, kid: boolean) =>
  API.post<OwnSentence>("/MyPage", newSentence, kid ? undefined : NOT_KID);
export const editUserSentences = (editedSentence: EditSentenceBody, kid: boolean) =>
  API.patch<OwnSentence>("/MyPage", editedSentence, kid ? undefined : NOT_KID);

// logout User
export const logoutUser = () => whileLeaving(endSession);
// Ends whatever session this browser has. For a login that came back after
// its kid left; someone who asks to log out goes through logoutUser.
export const endSession = () => API.post("/Logout");
// Whether someone has asked to log out and the server hasn't answered yet.
// They still show as signed in then, but nothing may sign them back in.
let leaving = 0;
export const isLeaving = () => leaving > 0;
async function whileLeaving<T>(ask: () => Promise<T>) {
  leaving += 1;
  try {
    return await ask();
  } finally {
    leaving -= 1;
  }
}

// The student has seen a refresher, so it won't open by itself again
export const markRefresherSeen = (student: string, technique: Technique) =>
  API.put<User>(`/Login/refreshers/${encodeURIComponent(technique)}`, undefined, pageOf(student));

// The set of Tells this student starts at. `from` is whose page this is: the
// server refuses it when someone else is signed in by now.
export const chooseSet = (choice: SetBody) => API.put<User>("/Login/set", choice);

// Pick the frame an approved sentence has in the gallery
export const setSentenceLook = (id: string, look: Look) =>
  API.put<OwnSentence>(`/MyPage/${encodeURIComponent(id)}/look`, look);

// retrieve/approve/reject sentences awaiting approval
export const fetchApprovalSentences = () =>
  API.get<QueueSentence[]>("/Admin");
export const updatePendingApprovalSentences = (
  status: ReviewDecision,
  sentence: SentenceWithAuthor | QueueSentence,
  // With "redo": the tip the student sees, or none
  tip: ReviewTipId | null = null
) => {
  // The sentence as the page shows it, without Scribbles' suggestion (the
  // server only reads its id and date, see ReviewBody). The server answers
  // with the queue as it is after this decision.
  const { suggestion: _suggestion, ...shown } = sentence as QueueSentence;
  return API.patch<QueueSentence[]>("/Admin", {
    status,
    sentence: shown,
    tip,
  } satisfies ReviewBody);
};
// The tips a teacher can send back with "Try again"
export const fetchReviewTips = () => API.get<ReviewTip[]>("/Admin/tips");

// How many sentences wait for the signed-in teacher, and how many to check
// in on: the badge on the Teacher link (components/useReviewCount.ts)
export const fetchReviewCounts = () => API.get<ReviewCounts>("/Admin/count");

// Scribbles' off switch on the Teacher page (components/ReviewerSwitch.tsx):
// whether he's on, paused or off (set by the deploy), and pausing him or
// turning him back on. Both answer with how he is now.
export const fetchReviewerStatus = () => API.get<ReviewerStatus>("/Admin/reviewer");
export const setReviewerPaused = (paused: boolean) =>
  API.patch<ReviewerStatus>("/Admin/reviewer", { paused } satisfies ReviewerSwitchBody);
// Which suggestions the Teacher page's cards show: the old reviewer's, the
// review line's, or the deploy's default again
export const setSuggestionsFrom = (suggestionsFrom: NonNullable<ReviewerSwitchBody["suggestionsFrom"]>) =>
  API.patch<ReviewerStatus>("/Admin/reviewer", { suggestionsFrom } satisfies ReviewerSwitchBody);

// The Owner settings on the Teacher page (components/OwnerSettings.tsx),
// which only the site's owner gets an answer for: the sense tagger's two
// switches. A change names only the switches it changes.
export const fetchOwnerSettings = () => API.get<OwnerSettings>("/Admin/owner");
export const changeOwnerSettings = (changes: OwnerSettingsBody) => API.patch<OwnerSettings>("/Admin/owner", changes);

// The sentences approved or sent back most recently, and taking one of those
// decisions back so it waits for review again. `status` is the decision
// being taken back. The server answers with the queue and the recent
// decisions as they are after it.
// (Scribbles' own only, and older ones: decide mode, tasks/decide-mode-plan.md)
export const fetchRecentDecisions = (params?: DecisionsQuery) =>
  API.get<RecentDecision[]>("/Admin/decisions", params ? { params } : undefined);
export const undoDecision = (status: ReviewDecision, sentence: SentenceWithAuthor) =>
  API.patch<UndoAnswer>("/Admin/undo", {
    status,
    // Only its id and date: the server checks it still has the decision and
    // the words the page showed (see UndoBody)
    sentence: { _id: sentence._id, createdAt: sentence.createdAt },
  } satisfies UndoBody);

// "Have a look" (components/HaveALook.tsx): the sentences Scribbles decided
// after the big helper cleared a helper's worry, and a teacher's "Seen" on
// one, which answers the list as it is after it
export const fetchLooks = () => API.get<ToLookAt[]>("/Admin/looks");
export const markSeen = (sentence: SentenceWithAuthor) =>
  API.patch<ToLookAt[]>("/Admin/seen", { sentence: { _id: sentence._id, createdAt: sentence.createdAt } } satisfies SeenBody);

// Pause a family (components/PausedFamilies.tsx, pages/Admin.tsx): the
// paused families this teacher may unpause; pausing the family of a waiting
// sentence; unpausing one. Both changes answer the queue and the list.
export const fetchPausedFamilies = () => API.get<PausedFamily[]>("/Admin/family/paused");
export const pauseFamily = (sentence: string) =>
  API.post<PauseAnswer>("/Admin/family/pause", { sentence } satisfies PauseBody);
export const unpauseFamily = (family: string) =>
  API.post<PauseAnswer>("/Admin/family/unpause", { family } satisfies UnpauseBody);

// My kids (pages/MyKids.tsx): a grown-up's own family. Every change answers
// with the family as it is now; a kid's secret words come one at a time.
export const fetchFamilies = () => API.get<Family[]>("/Family");
export const addKid = (familyId: string) => API.post<Family>(`/Family/${familyId}/kids`);
export const renewFamilyCode = (familyId: string) => API.post<Family>(`/Family/${familyId}/code`);
export const fetchKidSecret = (kidId: string) => API.get<{ secret: string }>(`/Family/kids/${kidId}/secret`);
export const renewKidSecret = (kidId: string) => API.post<{ secret: string }>(`/Family/kids/${kidId}/secret`);
export const renameKid = (kidId: string) => API.post<Family>(`/Family/kids/${kidId}/name`);
export const setKidPrivate = (kidId: string, keepPrivate: boolean) =>
  API.put<Family>(`/Family/kids/${kidId}/private`, { private: keepPrivate });
export const setKidSet = (kidId: string, set: TellSet) => API.put<Family>(`/Family/kids/${kidId}/set`, { set });
export const forgetKidDevices = (kidId: string) => API.delete<Family>(`/Family/kids/${kidId}/devices`);
// "Remove" a kid and "Delete my account": each press sets a date 7 days on,
// and "Keep" takes it off again. (The server only takes these with a JSON
// body, so each sends an empty one.) The account's two say whose page the
// press is from.
export const removeKid = (kidId: string) => API.post<Family>(`/Family/kids/${kidId}/remove`, {});
export const keepKid = (kidId: string) => API.post<Family>(`/Family/kids/${kidId}/keep`, {});
export const deleteMyAccount = (person: string) => API.post<Family[]>("/Family/delete", {}, pageOf(person));
export const keepMyAccount = (person: string) => API.post<Family[]>("/Family/keep", {}, pageOf(person));
// The same two for a student who signs in with Google: only ever their own
// account, and the answer is the student as they are now
export const deleteStudentAccount = (student: string) => API.post<User>("/MyAccount/delete", {}, pageOf(student));
export const keepStudentAccount = (student: string) => API.post<User>("/MyAccount/keep", {}, pageOf(student));
// "Get Brave Otter writing": a start code, shown only in this answer. It
// ends every other code any of these kids are in.
export const makeStartCode = (familyId: string, body: StartRequestBody) =>
  API.post<StartCodeAnswer>(`/Family/${familyId}/start`, body);
// "Right here": the kid is signed in on this device, in place of the grown-up
export const startHere = (kidId: string) => API.post(`/Family/kids/${kidId}/start`, {});

// Likes on the gallery page, for signed-in users only: every approved
// sentence's likes, and liking or unliking one (each answers with that
// sentence's likes after the change)
export const fetchLikes = () => API.get<SentenceLikes[]>("/Collections/likes");
export const likeSentence = (id: string) =>
  API.put<SentenceLikes>(`/Collections/${encodeURIComponent(id)}/like`);
export const unlikeSentence = (id: string) =>
  API.delete<SentenceLikes>(`/Collections/${encodeURIComponent(id)}/like`);

// On a fresh load of some pages, index.html starts a request before the app's
// code has even downloaded (see vite.config.ts). Each one is handed over once:
// coming back to the page later asks the server again, for a fresh answer.
const takeEarlyRequest = (path: string) => {
  const early = window.earlyRequests?.[path];
  if (early) delete window.earlyRequests?.[path];
  return early;
};

// The answer index.html already asked for, if it did. It goes through axios
// as if axios had asked, so a failure (a server error, an old login) is
// reported and handled just as usual, without asking a second time. Only
// when there was no answer at all (e.g. offline) is the server asked again.
async function earlyOrAsk<T>(path: string, options?: AxiosRequestConfig): Promise<{ data: T }> {
  const early = takeEarlyRequest(path);
  if (!early) return API.get<T>(path, options);
  let got: Response;
  let body: string;
  try {
    got = await early;
    body = await got.text();
  } catch {
    return API.get<T>(path, options);
  }
  let used = false;
  return API.get<T>(path, {
    ...options,
    adapter: (config) => {
      // If anything sends this request again, really ask
      if (used) return axios.getAdapter(API.defaults.adapter, config)(config);
      used = true;
      const response = {
        data: body,
        status: got.status,
        statusText: got.statusText,
        headers: Object.fromEntries(got.headers.entries()),
        config,
        request: {},
      };
      // As axios's own way of asking does: a failing status is an error
      const { status } = response;
      if (!status || !config.validateStatus || config.validateStatus(status)) return Promise.resolve(response);
      const code = status >= 400 && status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE;
      return Promise.reject(
        new AxiosError(`Request failed with status code ${status}`, code, config, response.request, response)
      );
    },
  });
}

// retrieve approved sentences: index.html may have asked already
export const fetchApprovedSentences = () => earlyOrAsk<GallerySentence[]>("/Collections");
