import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InternalAxiosRequestConfig } from "axios";
import NavbarComp from "../components/NavbarComp";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { fetchUser } from "../actions/user";
import { renderWithApp } from "../test/testUtils";
import type { OwnSentence, TellSentence } from "../api/types";

// The way back in for a Google student whose sentence was refused because
// someone else signed in since, in another tab (one browser, one login), or
// because their hour ran out. The whole app: the real page, pop-up and 401
// rule, a pretend server that keeps who is signed in, and a pretend Google
// button.

beforeAll(() => Promise.all([import("./Write"), import("./Login")]));

const ada = { id: "g-ada", firstName: "Ada", lastName: "Lovelace", isAdmin: false, role: "googleStudent" as const, seenRefreshers: ["senses" as const] };
const ben = { ...ada, id: "g-ben", firstName: "Ben", lastName: "Hale" };
const WORDS = "Rain drummed on the tin roof.";
const tells: TellSentence[] = [1, 2, 3].map((n) => ({
  key: n, id: `day${n}`, technique: "senses", title: `Day ${n}`, tell: `Tell ${n}`, image: `/day${n}.jpg`,
}));
const adas: OwnSentence = {
  _id: "a1", title: "day1", tell: "Tell 1", show: "Ada's first words.", approved: false, toRedo: false, createdAt: "2026-12-01T00:00:00.000Z",
};

let rule: number | undefined;
let google: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn>; prompt: ReturnType<typeof vi.fn> };
beforeEach(() => {
  google = { initialize: vi.fn(), renderButton: vi.fn(), prompt: vi.fn() };
  vi.stubGlobal("google", { accounts: { id: google } });
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id");
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  if (rule !== undefined) API.interceptors.response.eject(rule);
  rule = undefined;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Ada's Write page, with `now` the one signed in on the server
// (`hold`: a refusal waits for it)
const open = ({ route = "/write", now = ada, hold }: { route?: string; now?: typeof ada; hold?: Promise<void> } = {}) => {
  const server = { now: now as typeof ada | null, lists: { [ada.id]: [adas], [ben.id]: [] } as Record<string, OwnSentence[]>, full: { yes: false } };
  const saves: { from?: string; title: string; show: string; method?: string }[] = [];
  const down = { yes: false }; // the server can't be reached
  const wrong = { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } };
  const view = renderWithApp(<NavbarComp />, {
    route,
    state: {
      user: ada,
      usersentences: [],
      tellsentences: tells,
      session: { checked: true, featuresAnswered: true, letIn: ada.id },
      features: { senseHighlights: false, senseCoach: false, classCodes: false, secondLook: false },
    },
    respond: (config: InternalAxiosRequestConfig) => {
      // (Nobody is signed in: the hour is up)
      if (server.now === null && !config.url?.startsWith("/auth")) {
        const ranOut = { status: 401, data: { message: "Unauthorized" } };
        return hold ? hold.then(() => ranOut) : ranOut;
      }
      if (config.url === "/Login") return { status: 200, data: { ...server.now, loginAge: 1 } };
      if (config.url === "/auth") {
        // Google's token names who signed in
        server.now = JSON.parse(String(config.data)).token === "ben" ? ben : ada;
        return { status: 200, data: { user: server.now } };
      }
      if (config.url === "/Logout" && down.yes) return "offline";
      if (config.url !== "/MyPage") return { status: 200, data: {} };
      if (config.method === "get") {
        return config.headers.get("X-Page-Of") === server.now!.id ? { status: 200, data: server.lists[server.now!.id] } : wrong;
      }
      if (down.yes) return "offline";
      const body = JSON.parse(String(config.data));
      if (server.full.yes) {
        server.now = null; // the hour runs out right after this answer
        return 409;
      }
      if (body.from !== server.now!.id) return hold ? hold.then(() => wrong) : wrong;
      saves.push({ ...body, method: config.method });
      return { status: 201, data: { ...adas, _id: "new", title: body.title, show: body.show } };
    },
  });
  rule = setupInterceptors(view.store);
  return { ...view, server, saves, down };
};
const box = () => screen.findByLabelText("Now show it");
const ask = () => screen.queryByRole("button", { name: "Ask Scribbles" });
const signInHere = () => within(screen.getByRole("main")).queryByRole("button", { name: "Sign in" });
// Google says who signed in, through the pop-up
const googleSignsIn = async (who: "ada" | "ben") => {
  await waitFor(() => expect(google.initialize).toHaveBeenCalled());
  await act(async () => {
    await google.initialize.mock.calls.at(-1)![0].callback({ credential: who });
  });
};
const refusedFor = async (view: ReturnType<typeof open>, words = WORDS) => {
  await userEvent.clear(await box());
  await userEvent.type(await box(), words);
  view.server.now = ben; // in the other tab
  await userEvent.click(ask()!);
  await screen.findByText("Someone else is using Show ME here now.");
};

describe("a sentence refused because someone else signed in", () => {
  it("keeps the words, and has one button: Sign in", async () => {
    const view = open();
    await refusedFor(view);

    expect(await box()).toHaveValue(WORDS);
    expect(ask()).not.toBeInTheDocument();
    expect(signInHere()).toHaveFocus();
    expect(signInHere()).toHaveAccessibleDescription(
      "Someone else is using Show ME here now. Your words are safe. Keep this page open and sign in again. Then you can send them."
    );
    expect(view.saves).toEqual([]);
    expect(view.store.getState().user.id).toBe(ada.id);
    // Never kept for good, only in this tab (drafts.ts)
    expect(JSON.stringify({ ...localStorage })).not.toContain("tin roof");
  });

  it.each([
    ["a new sentence", "/write", { method: "post", title: "day2" }],
    ["an edit", "/write/a1", { method: "patch", title: "day1" }],
  ])("sends %s once the student is back", async (_, route, sent) => {
    const view = open({ route });
    await refusedFor(view);
    // From the keyboard, as a screen reader's user does it
    await userEvent.keyboard("{Enter}");
    await googleSignsIn("ada");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signInHere()).not.toBeInTheDocument();
    expect(await box()).toHaveValue(WORDS);
    expect(view.saves).toEqual([]); // the student presses it
    await waitFor(() => expect(ask()).toHaveFocus());
    expect(ask()).toHaveAccessibleDescription("You're signed in! Press Ask Scribbles to send your sentence.");

    await userEvent.click(ask()!);
    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(view.saves).toEqual([expect.objectContaining({ ...sent, from: ada.id, show: WORDS })]);
  });

  // Google's button is in a frame: the keyboard goes into it from the page
  it("gives Ask Scribbles the keyboard after Google's own frame had it", async () => {
    google.renderButton.mockImplementation((place: HTMLElement) => {
      const frame = document.createElement("iframe");
      frame.tabIndex = 0;
      place.replaceChildren(frame);
    });
    await refusedFor(open());
    await userEvent.keyboard("{Enter}");
    const frame = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(".paper-signin iframe");
      expect(found).not.toBeNull();
      return found!;
    });
    // As in a browser: the page sees the keyboard leave, and nothing arrive
    await act(async () => {
      frame.addEventListener("focusin", (event) => event.stopPropagation());
      frame.focus();
      await new Promise((later) => setTimeout(later));
    });
    expect(frame).toHaveFocus();
    await googleSignsIn("ada");

    await waitFor(() => expect(ask()).toHaveFocus());
  });

  it("goes to the box instead when it was emptied meanwhile", async () => {
    await refusedFor(open());
    await userEvent.clear(await box());
    await userEvent.click(signInHere()!);
    await googleSignsIn("ada");

    await waitFor(async () => expect(await box()).toHaveFocus());
    expect(screen.getByText("You're signed in!")).toBeInTheDocument();
  });

  it("leaves the keyboard with a student who is typing, and tells a screen reader", async () => {
    let answer!: () => void;
    const view = open({ hold: new Promise((resolve) => (answer = resolve)) });
    await userEvent.type(await box(), WORDS);
    view.server.now = ben;
    await userEvent.click(ask()!);
    await userEvent.type(await box(), " Then");
    answer();
    await screen.findByText("Someone else is using Show ME here now.");

    expect(await box()).toHaveFocus();
    expect(document.getElementById("show-said")).toHaveTextContent("Your sentence wasn't sent.");
  });

  it("goes back to Sign in when the pop-up is closed", async () => {
    await refusedFor(open());
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Not now" }));

    expect(signInHere()).toHaveFocus();
    expect(await box()).toHaveValue(WORDS);
  });

  it("never shows the words to someone else who signs in there", async () => {
    const view = open();
    await refusedFor(view);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ben");

    await waitFor(() => expect(view.store.getState().user.id).toBe(ben.id));
    expect(await box()).toHaveValue("");
    expect(document.body.innerHTML).not.toContain("tin roof");
    expect(screen.queryByText(/You're signed in!/)).not.toBeInTheDocument();
  });

  it("says only what went wrong when the next press fails another way", async () => {
    const view = open();
    await refusedFor(view);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ada");
    view.down.yes = true;
    await userEvent.click(ask()!);

    await screen.findByRole("alert");
    expect(screen.queryByText(/You're signed in!/)).not.toBeInTheDocument();
    expect(await box()).toHaveValue(WORDS);
  });

  it("asks again if someone else is signed in once more", async () => {
    const view = open();
    await refusedFor(view);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ada");
    view.server.now = ben;
    await userEvent.click(ask()!);

    expect(await screen.findByText("Someone else is using Show ME here now.")).toBeInTheDocument();
    expect(screen.queryByText(/You're signed in!/)).not.toBeInTheDocument();
    expect(await box()).toHaveValue(WORDS);
    expect(view.saves).toEqual([]);
  });
});

describe("a sentence refused because the hour ran out", () => {
  const ranOut = async (view: ReturnType<typeof open>) => {
    await userEvent.clear(await box());
    await userEvent.type(await box(), WORDS);
    view.server.now = null;
    await userEvent.click(ask()!);
    await screen.findByText("It's time to sign in again.");
  };

  it("keeps the words and the page, and has one button: Sign in", async () => {
    const view = open();
    await ranOut(view);

    expect(await box()).toHaveValue(WORDS);
    expect(ask()).not.toBeInTheDocument();
    expect(signInHere()).toHaveFocus();
    expect(signInHere()).toHaveAccessibleDescription(
      "It's time to sign in again. Your words are safe. Keep this page open and sign in. Then you can send them."
    );
    expect(screen.queryByText(/Someone else/)).not.toBeInTheDocument();
    expect(view.store.getState().user.id).toBe(ada.id);
    expect(JSON.stringify({ ...localStorage })).not.toContain("tin roof");
  });

  it.each([
    ["a new sentence", "/write", { method: "post", title: "day2" }],
    ["an edit", "/write/a1", { method: "patch", title: "day1" }],
  ])("sends %s once the student is back", async (_, route, sent) => {
    const view = open({ route });
    await ranOut(view);
    await userEvent.keyboard("{Enter}");
    await googleSignsIn("ada");

    await waitFor(() => expect(ask()).toHaveFocus());
    expect(await box()).toHaveValue(WORDS);
    expect(view.saves).toEqual([]);
    await userEvent.click(ask()!);
    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(view.saves).toEqual([expect.objectContaining({ ...sent, from: ada.id, show: WORDS })]);
  });

  it("does the same when it runs out as the page asks what was already sent", async () => {
    const view = open();
    view.server.full.yes = true;
    await userEvent.type(await box(), WORDS);
    await userEvent.click(ask()!);

    expect(await screen.findByText("It's time to sign in again.")).toBeInTheDocument();
    expect(await box()).toHaveValue(WORDS);
    expect(view.store.getState().user.id).toBe(ada.id);
  });

  it("tells a screen reader why, when the student is typing", async () => {
    let answer!: () => void;
    const view = open({ hold: new Promise((resolve) => (answer = resolve)) });
    await userEvent.type(await box(), WORDS);
    view.server.now = null;
    await userEvent.click(ask()!);
    await userEvent.type(await box(), " Then");
    answer();
    await screen.findByText("It's time to sign in again.");

    expect(await box()).toHaveFocus();
    expect(document.getElementById("show-said")).toHaveTextContent(
      "Your sentence wasn't sent. It's time to sign in again."
    );
  });

  it("never shows the words to someone else who signs in there", async () => {
    const view = open();
    await ranOut(view);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ben");

    await waitFor(() => expect(view.store.getState().user.id).toBe(ben.id));
    expect(await box()).toHaveValue("");
    expect(document.body.innerHTML).not.toContain("tin roof");
  });

  it("says who is here if someone else has signed in by the next press", async () => {
    const view = open();
    await ranOut(view);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ada");
    view.server.now = ben;
    await userEvent.click(ask()!);

    expect(await screen.findByText("Someone else is using Show ME here now.")).toBeInTheDocument();
    expect(screen.queryByText("It's time to sign in again.")).not.toBeInTheDocument();
    expect(await box()).toHaveValue(WORDS);
  });
});

// Words typed and not sent stay in the tab for the student who typed them
// (drafts.ts): what brings them back, and what makes them go
describe("words typed and not sent", () => {
  const kept = () => JSON.stringify({ ...sessionStorage }).includes("tin roof");
  const typed = async (view = open()) => {
    await userEvent.type(await box(), WORDS);
    expect(kept()).toBe(true);
    return view;
  };
  const logOut = async () => {
    await userEvent.click(screen.getByRole("button", { name: /Ada/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  };

  it("come back after Back home and in again", async () => {
    await typed();
    await userEvent.click(screen.getByRole("link", { name: /Back home/ }));
    await userEvent.click((await screen.findAllByRole("link", { name: "Start showing" }))[0]);

    expect(await box()).toHaveValue(WORDS);
  });

  it("go when the student logs out", async () => {
    await typed();
    await logOut();

    await waitFor(() => expect(screen.queryByLabelText("Now show it")).not.toBeInTheDocument());
    expect(kept()).toBe(false);
  });

  it("stay when logging out fails", async () => {
    const view = await typed();
    view.down.yes = true;
    await logOut();

    expect(await screen.findByText(/We couldn't log you out/)).toBeInTheDocument();
    expect(kept()).toBe(true);
    expect(await box()).toHaveValue(WORDS);
  });

  it("go on a log out the server answers with 401 too", async () => {
    const view = await typed();
    view.server.now = null;
    await logOut();

    await waitFor(() => expect(view.store.getState().user).toEqual({}));
    await waitFor(() => expect(kept()).toBe(false));
  });

  it("come back when the hour ran out elsewhere and the same student signs in again", async () => {
    const view = await typed();
    act(() => {
      view.store.dispatch({ type: "LOGOUT" }); // the 401 rule, on any other request
    });
    expect(kept()).toBe(true);
    await userEvent.click(signInHere()!);
    await googleSignsIn("ada");

    expect(await box()).toHaveValue(WORDS);
  });

  it("go when someone else signs in here", async () => {
    const view = await typed();
    act(() => {
      view.store.dispatch({ type: "LOGOUT" });
    });
    await userEvent.click(signInHere()!);
    await googleSignsIn("ben");

    expect(await box()).toHaveValue("");
    expect(kept()).toBe(false);
  });

  // Another tab signed someone in: this tab only hears of it
  it("stay when a check in the background names another student, until they say they are here", async () => {
    const view = await typed();
    view.server.now = ben;
    await act(async () => {
      await view.store.dispatch(fetchUser());
    });
    expect(await screen.findByRole("heading", { name: "Are you Ben?" })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("tin roof");
    expect(kept()).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "I'm Ben" }));

    expect(await box()).toHaveValue("");
    expect(kept()).toBe(false);
  });

  it("stay when someone says I'm not Ben: only Ben's own go", async () => {
    const view = await typed();
    view.server.now = ben;
    await act(async () => {
      await view.store.dispatch(fetchUser());
    });
    await userEvent.click(await screen.findByRole("button", { name: "I'm not Ben" }));

    await waitFor(() => expect(view.store.getState().user).toEqual({}));
    expect(kept()).toBe(true);
  });

  it("don't stop a log out where the browser keeps nothing", async () => {
    const blocked = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      const view = open();
      await userEvent.type(await box(), WORDS);
      await logOut();
      await waitFor(() => expect(view.store.getState().user).toEqual({}));
    } finally {
      blocked.mockRestore();
    }
  });

  // Never asked "Are you ...?", so nothing else would say they are here
  it("go when the server says a teacher is signed in", async () => {
    const view = await typed();
    view.server.now = { ...ben, isAdmin: true, role: "grownUp" } as never;
    await act(async () => {
      await view.store.dispatch(fetchUser());
    });

    expect(kept()).toBe(false);
  });
});
