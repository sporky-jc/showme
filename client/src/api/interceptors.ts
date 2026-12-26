import type { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from "axios";
import type { Dispatch } from "@reduxjs/toolkit";
import type { AppAction } from "../reducers/types";
import type { DeviceKids, SaveRefused } from "./types";
import { API, isLeaving } from "./index";

// A kid's save that was refused because nobody, or somebody else, was signed
// in: what the Write page should do about it (see the rule below)
// - "words": ask the kid for their secret words (`known`: this device knows
//   them, so the words alone get them back in)
// - "ended": their login was ended on purpose; only their grown-up can get
//   them back in
export type KidSaveProblem = { kind: "words"; known: boolean } | { kind: "ended" };
export const kidSaveProblemOf = (error: unknown): KidSaveProblem | undefined =>
  (error as { kidSave?: KidSaveProblem } | null)?.kidSave;

// A save that isn't a kid's (a Google student's or a teacher's), marked as it
// is sent (api/index.ts), and the list asked for after one. Refused because
// nobody is signed in now ("hour": the hour is up, or they were logged out on
// another device) or someone else is ("other"), nobody is signed out of the
// page: Write keeps the words and asks its student to sign in again.
export type SignInWhy = "hour" | "other";
const notKid = (config: InternalAxiosRequestConfig | undefined) => (config as { notKid?: true } | undefined)?.notKid === true;
export const signInNeeded = (error: unknown): SignInWhy | undefined => (error as { signIn?: SignInWhy } | null)?.signIn;

// A kid's save, and who it is from: a POST or PATCH /MyPage whose body says
// `from` and isn't marked as someone else's
const kidOf = (config: InternalAxiosRequestConfig | undefined): string | undefined => {
  if (notKid(config)) return undefined;
  if (config?.url !== "/MyPage" || !["post", "patch"].includes(config.method ?? "")) return undefined;
  try {
    const body: unknown = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
    const from = (body as { from?: unknown } | null)?.from;
    return typeof from === "string" ? from : undefined;
  } catch {
    return undefined;
  }
};

// The 401 rule. Every response from the backend passes through here before the
// rest of the app sees it. A 401 means "I don't know who you are": the login
// expired, was logged out on another device, or was never there. So forget the
// user everywhere with one LOGOUT action (but see `notKid` above).
// The login requests themselves are skipped: a rejected login just means "try
// again" (wrong secret words mustn't sign a kid out of the page they are on).
//
// A kid's save is the exception: a session that runs out must never cost a
// kid their sentence (spec/SPEC-family-sign-up.md). When one is refused
// because the hour is up (401), or because another kid signed in here since
// (403 `wrongWriter`), then:
// - on a device that knows the kid, a new session is started with nothing
//   asked, and the save is sent again. Saves refused at the same moment
//   share that one new session.
// - a kid whose notebook is kept private, or on a device that doesn't know
//   them, is asked for their secret words by the Write page ("words").
// - a login ended on purpose says so ("ended"), and so does a paused
//   family: the kid asks their grown-up, and isn't asked for words.
// The kid is not signed out of the page meanwhile, so their words stay.
// All this only while that kid is here: one who left, or is leaving ("Let
// someone else write"), is never signed back in by a late answer to their save.
// Returns the interceptor's id so tests can remove it again.
export const setupInterceptors = (
  store: { dispatch: Dispatch<AppAction>; getState: () => { user: { id?: string } } },
  api: AxiosInstance = API
) => {
  // One renewal at a time for each kid
  const renewing = new Map<string, Promise<KidSaveProblem | "renewed">>();
  const renew = (kidId: string) => {
    const running = renewing.get(kidId);
    if (running) return running;
    const left = () => isLeaving() || store.getState().user.id !== kidId;
    const started = (async (): Promise<KidSaveProblem | "renewed"> => {
      let known = false;
      try {
        const { data } = await api.get<DeviceKids>("/auth/device");
        const kid = Array.isArray(data?.kids) ? data.kids.find((each) => each.id === kidId) : undefined;
        known = kid !== undefined;
        // Their family is paused: their words can't get them back in, so
        // they aren't asked for them
        if (kid?.paused) return { kind: "ended" };
        // Never a tap without words for a private kid: it would count as a
        // wrong try
        if (!kid || kid.private || left()) return { kind: "words", known };
        await api.post("/auth/tap", { kidId });
        // They left while it was on its way, and their log-out may have come
        // too early to end it: end the new session again
        if (left()) {
          await api.post("/Logout");
          return { kind: "words", known };
        }
        return "renewed";
      } catch (error) {
        if ((error as AxiosError<SaveRefused>).response?.data?.paused === true) return { kind: "ended" };
        return { kind: "words", known };
      }
    })().finally(() => renewing.delete(kidId));
    renewing.set(kidId, started);
    return started;
  };

  return api.interceptors.response.use(
    (response) => response,
    async (error: AxiosError<SaveRefused>) => {
      const config = error.config as (InternalAxiosRequestConfig & { sentAgain?: boolean }) | undefined;
      const status = error.response?.status;
      const kidId = kidOf(config);
      const paused = status === 403 && error.response?.data?.paused === true;
      const refusedLogin = status === 401 || paused || (status === 403 && error.response?.data?.wrongWriter === true);
      if (kidId && config && refusedLogin) {
        let problem: KidSaveProblem;
        if (paused || (status === 401 && error.response?.data?.ended === true)) {
          problem = { kind: "ended" };
        } else if (config.sentAgain) {
          // Renewed once already, and still refused: ask the kid
          problem = { kind: "words", known: true };
        } else {
          const renewed = await renew(kidId);
          if (renewed === "renewed") return api.request({ ...config, sentAgain: true } as InternalAxiosRequestConfig);
          problem = renewed;
        }
        return Promise.reject(Object.assign(error, { kidSave: problem }));
      }

      if (notKid(config)) {
        const refused = error.response?.data;
        const other = status === 403 && (refused?.wrongWriter === true || refused?.otherWriter === true);
        const signIn: SignInWhy | undefined = status === 401 ? "hour" : other ? "other" : undefined;
        if (signIn) return Promise.reject(Object.assign(error, { signIn }));
      }

      // (Google's, and a kid's code, tap or secret words: all under /auth)
      const isLoginRequest = error.config?.url === "/auth" || error.config?.url?.startsWith("/auth/") === true;
      if (status === 401 && !isLoginRequest) {
        store.dispatch({ type: "LOGOUT" });
      }
      // Pass the error on so the code that made the request can react too.
      return Promise.reject(error);
    }
  );
};
