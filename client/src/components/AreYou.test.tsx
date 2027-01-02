import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { flushSync } from "react-dom";
import NavbarComp from "./NavbarComp";
import { renderWithApp, type Outcome } from "../test/testUtils";
import { checkSession, fetchUser } from "../actions/user";
import { askOnReturn } from "../gate";
import type { OwnSentence, TellSentence } from "../api/types";

// "Are you Mia?" (gate.ts, AreYou.tsx). A login lasts an hour: the next person
// at a shared computer mustn't see a student's work just by opening the site.

beforeAll(() => Promise.all([import("../pages/MyPage"), import("../pages/Login"), import("../pages/Write")]));

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("google", {
    accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), prompt: vi.fn() } },
  });
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete document.documentElement.dataset.gate;
});

const mia = { id: "kid-mia", firstName: "Mia", lastName: "Rivera", isAdmin: false, role: "kid" as const };
const leo = { id: "kid-leo", firstName: "Leo", lastName: "Park", isAdmin: false, role: "kid" as const };
const sentence: OwnSentence = {
  _id: "s1",
  title: "day1",
  tell: "It was cold.",
  show: "Frost bit my secret fingers.",
  approved: false,
  toRedo: false,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const tells: TellSentence[] = [
  { key: 1, id: "day1", technique: "senses", title: "Day 1", tell: "It was cold.", image: "/day1.jpg" },
  { key: 2, id: "day2", technique: "senses", title: "Day 2", tell: "It was hot.", image: "/day2.jpg" },
];

// How this page load came about, as the browser says
const loadedBy = (type: "reload" | "navigate" | "back_forward") =>
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as PerformanceNavigationTiming]);

const mark = (value: object) => sessionStorage.setItem("showMeLetIn", JSON.stringify(value));
const savedMark = () => JSON.parse(sessionStorage.getItem("showMeLetIn") ?? "null");

// Open the site as this browser remembers `user`, the server answering the
// session check with `login` (a status, or the user with how old the login is)
const open = ({
  user = mia as object,
  login = { status: 200, data: { ...mia, loginAge: 600 } } as Outcome | (() => Outcome | Promise<Outcome>),
  logOut = 200 as Outcome,
  route = "/MySentences",
} = {}) => {
  const view = renderWithApp(<NavbarComp />, {
    route,
    state: {
      user,
      usersentences: [sentence],
      tellsentences: tells,
      session: { checked: false, featuresAnswered: true, letIn: undefined },
      features: { senseHighlights: false, senseCoach: false, classCodes: true, secondLook: false },
    },
    respond: (config) => {
      if (config.url === "/Login") return typeof login === "function" ? login() : login;
      if (config.url === "/Logout") return logOut;
      if (config.url === "/MyPage") return { status: 200, data: [sentence] };
      return { status: 200, data: [] };
    },
  });
  onTestFinished(askOnReturn(view.store, () => void view.store.dispatch(fetchUser()), flushSync));
  void view.store.dispatch(checkSession());
  return view;
};

const question = (name = "Mia") => screen.findByRole("heading", { level: 1, name: `Are you ${name}?` });
const myPage = () => screen.findByRole("heading", { level: 1, name: "My sentences" });
const pageEvent = (type: "pagehide" | "pageshow", persisted: boolean) =>
  act(() => {
    const event = new Event(type) as PageTransitionEvent;
    Object.defineProperty(event, "persisted", { value: persisted });
    window.dispatchEvent(event);
  });

describe("Are you ...?", () => {
  it("asks a student whose login is old, and shows the page once they say I'm Mia", async () => {
    open();

    expect(await question()).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "I'm Mia" }));

    expect(await myPage()).toBeInTheDocument();
    expect(savedMark()).toEqual({ id: mia.id });
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("shows nothing of theirs while it asks: no last name, no sentence, no links or account", async () => {
    open();
    await question();

    const everything = document.body.innerHTML;
    expect(everything).not.toContain("Rivera");
    expect(everything).not.toContain("secret fingers");
    expect(everything).not.toContain("It was cold");
    const banner = screen.getByRole("banner");
    expect(within(banner).getAllByRole("link")).toHaveLength(1); // the logo
    expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /My sentences|Gallery|Write/ })).not.toBeInTheDocument();
  });

  it("shows Loading, not the question or the page, until the server answers", async () => {
    let answer: (outcome: Outcome) => void = () => {};
    open({ login: () => new Promise<Outcome>((done) => (answer = done)) });

    expect(await screen.findByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("secret fingers");

    answer({ status: 200, data: { ...mia, loginAge: 600 } });
    expect(await question()).toBeInTheDocument();
  });

  it("doesn't ask a student who only just signed in, whatever this computer's clock says", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2001-01-01"));
    open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });

    expect(await myPage()).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
    expect(savedMark()).toEqual({ id: mia.id });
  });

  it("never keeps how old the login is", async () => {
    const { store } = open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });
    await myPage();

    expect(JSON.stringify(store.getState())).not.toContain("loginAge");
    expect(JSON.stringify({ ...localStorage })).not.toContain("loginAge");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("loginAge");
  });

  it("doesn't ask on a reload a moment after signing in on this page", async () => {
    const first = open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });
    await myPage();
    pageEvent("pagehide", false);
    first.unmount();

    loadedBy("reload");
    let answer: (outcome: Outcome) => void = () => {};
    open({ login: () => new Promise<Outcome>((done) => (answer = done)) });

    // The page shows at once, while the check runs
    expect(await myPage()).toBeInTheDocument();
    answer({ status: 200, data: { ...mia, loginAge: 30 } });
    await act(async () => {});
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
  });

  it.each([
    ["a new tab, a link or a typed address", "navigate" as const, 1000],
    ["Back or Forward, or a tab the browser brought back", "back_forward" as const, 1000],
    ["a reload long after the page was left", "reload" as const, 20000],
    ["a reload left in the future (a clock moved)", "reload" as const, -5000],
  ])("asks on %s", async (_name, type, ago) => {
    mark({ id: mia.id, leftAt: Date.now() - ago });
    loadedBy(type);
    open();

    expect(await question()).toBeInTheDocument();
  });

  it.each([
    ["a new tab", { id: mia.id }, "navigate" as const],
    ["a closed tab brought back", { id: mia.id, leftAt: Date.now() - 60000 }, "back_forward" as const],
  ])("asks on a reload pressed while %s was still loading", async (_name, saved, type) => {
    let answer: (outcome: Outcome) => void = () => {};
    mark(saved);
    loadedBy(type);
    const first = open({ login: () => new Promise<Outcome>((done) => (answer = done)) });
    await screen.findByText("Loading...");
    pageEvent("pagehide", false);
    first.unmount();
    answer({ status: 401 });

    loadedBy("reload");
    open();
    expect(await question()).toBeInTheDocument();
  });

  it("asks on a reload when the mark is for another student", async () => {
    mark({ id: leo.id, leftAt: Date.now() - 1000 });
    loadedBy("reload");
    open();

    expect(await question()).toBeInTheDocument();
  });

  it("asks again on a reload while the question is up (it took the mark away)", async () => {
    mark({ id: mia.id, leftAt: Date.now() - 1000 });
    loadedBy("navigate");
    const first = open();
    await question();
    pageEvent("pagehide", false);
    first.unmount();

    loadedBy("reload");
    open();
    expect(await question()).toBeInTheDocument();
  });

  it.each([
    ["the server fails", { status: 500 } as Outcome],
    ["the server is busy", { status: 429 } as Outcome],
    ["it is offline", "offline" as Outcome],
  ])("asks when %s", async (_name, login) => {
    open({ login });

    expect(await question()).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("secret fingers");
  });

  it("asks when the server says another student is signed in", async () => {
    const { store } = open();
    await userEvent.click(await screen.findByRole("button", { name: "I'm Mia" }));
    await myPage();

    act(() => {
      store.dispatch({ type: "FIND_USER", payload: leo });
    });
    expect(await question("Leo")).toBeInTheDocument();
    expect(savedMark()).toBeNull();
  });

  // Another tab can sign someone in quietly (a kid's save renews their
  // login): a brand-new login found by a check in the background lets no one in
  it("asks when a background check finds another student's brand-new login", async () => {
    let answer: Outcome = { status: 200, data: { ...mia, loginAge: 600 } };
    const { store } = open({ login: () => answer });
    await userEvent.click(await screen.findByRole("button", { name: "I'm Mia" }));
    await myPage();

    answer = { status: 200, data: { ...leo, loginAge: 3 } };
    await act(() => store.dispatch(fetchUser()));

    expect(await question("Leo")).toBeInTheDocument();
  });

  it("doesn't ask when a normal page load fires pageshow, and keeps the mark", async () => {
    open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });
    await myPage();

    pageEvent("pageshow", false);

    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
    expect(savedMark()).toEqual({ id: mia.id });
  });

  it("never asks on switching tabs and back", async () => {
    open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });
    await myPage();

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });

    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
  });

  it("hides the page as the browser keeps it, and asks when it comes back", async () => {
    open({ login: { status: 200, data: { ...mia, loginAge: 5 } } });
    await myPage();

    pageEvent("pagehide", false);
    expect(document.documentElement.dataset.gate).toBeUndefined();
    pageEvent("pagehide", true);
    expect(document.documentElement.dataset.gate).toBe("");

    pageEvent("pageshow", true);
    expect(document.documentElement.dataset.gate).toBeUndefined();
    expect(screen.getByRole("heading", { level: 1, name: "Are you Mia?" })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("secret fingers");
    // and still asks once the check that follows has answered (a login under
    // a minute old too: only a sign-in or a page start lets that in)
    await act(async () => {});
    expect(await question()).toBeInTheDocument();
  });

  // The words she typed and hasn't sent (drafts.ts) wait behind the question
  it("brings a Google student's typed words back after Back, once they say I'm Mia", async () => {
    const google = { ...mia, id: "g-mia", role: "googleStudent" as const, seenRefreshers: ["senses" as const] };
    open({ user: google, login: { status: 200, data: { ...google, loginAge: 5 } }, route: "/Write" });
    await userEvent.type(await screen.findByLabelText("Now show it"), "Half a thought");

    pageEvent("pagehide", true);
    pageEvent("pageshow", true);
    await question();
    expect(document.body.innerHTML).not.toContain("Half a thought");
    await userEvent.click(screen.getByRole("button", { name: "I'm Mia" }));

    expect(await screen.findByLabelText("Now show it")).toHaveValue("Half a thought");
  });

  it("lets go of a Google student's typed words when someone says I'm not Mia", async () => {
    const google = { ...mia, id: "g-mia", role: "googleStudent" as const, seenRefreshers: ["senses" as const] };
    open({ user: google, login: { status: 200, data: { ...google, loginAge: 5 } }, route: "/Write" });
    await userEvent.type(await screen.findByLabelText("Now show it"), "Half a thought");
    pageEvent("pagehide", true);
    pageEvent("pageshow", true);
    await userEvent.click(await screen.findByRole("button", { name: "I'm not Mia" }));

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("Half a thought");
  });

  it("ignores a young login's answer to a request sent before the page came back", async () => {
    const answers: ((outcome: Outcome) => void)[] = [];
    open({ login: () => new Promise<Outcome>((done) => answers.push(done)) });
    await screen.findByText("Loading...");

    pageEvent("pageshow", true);
    answers[0]({ status: 200, data: { ...mia, loginAge: 5 } });
    await act(async () => {});
    answers[1]?.({ status: 200, data: { ...mia, loginAge: 900 } });

    expect(await question()).toBeInTheDocument();
  });

  it("asks after Back to a page that was let in by a reload", async () => {
    mark({ id: mia.id, leftAt: Date.now() - 1000 });
    loadedBy("reload");
    open();
    await myPage();

    pageEvent("pagehide", true);
    pageEvent("pageshow", true);

    expect(await question()).toBeInTheDocument();
  });

  it.each([
    ["a kid", mia],
    ["a Google student", { ...mia, id: "g-mia", role: "googleStudent" as const }],
  ])("I'm not Mia logs %s out and opens the sign-in pop-up", async (_name, student) => {
    const { store } = open({ user: student, login: { status: 200, data: { ...student, loginAge: 600 } } });
    await userEvent.click(await screen.findByRole("button", { name: "I'm not Mia" }));

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(store.getState().user).toEqual({});
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
  });

  it("stays, and says so, when I'm not Mia can't log out", async () => {
    open({ logOut: { status: 500 } });
    const notMe = await screen.findByRole("button", { name: "I'm not Mia" });
    await userEvent.click(notMe);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn't work. Check your internet, then press I'm not Mia again. Or ask a grown-up."
    );
    await waitFor(() => expect(notMe).toHaveFocus());
    expect(screen.getByRole("heading", { level: 1, name: "Are you Mia?" })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("secret fingers");
  });

  it.each([
    ["a teacher", { id: "g-t", firstName: "Tess", lastName: "Grant", isAdmin: true, role: "googleStudent" as const }],
    ["a grown-up", { id: "g-p", email: "p@example.com", isAdmin: false, role: "grownUp" as const }],
  ])("never asks %s", async (_name, user) => {
    open({ user, login: { status: 200, data: { ...user, loginAge: 600 } }, route: "/Gallery" });

    await waitFor(() => expect(screen.getByRole("banner")).toHaveTextContent(/./));
    await act(async () => {});
    expect(screen.queryByRole("heading", { name: /Are you|Is this you/ })).not.toBeInTheDocument();
  });

  it("never asks a visitor", async () => {
    open({ user: {}, login: { status: 401 }, route: "/Gallery" });

    expect(await within(screen.getByRole("banner")).findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Are you|Is this you/ })).not.toBeInTheDocument();
  });

  it("works when the browser won't let the page keep anything (I'm Mia holds, no loop)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "I'm Mia" }));

    expect(await myPage()).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
  });
});

// Two people signed in from two tabs of one browser share its one login.
// Ada's tab is open on About; Ben (or a grown-up) has signed in in the other.
describe("a page whose student isn't the one signed in any more", () => {
  const ada = { id: "111", firstName: "Ada", lastName: "Lovelace", isAdmin: false, role: "googleStudent" as const };
  const ben = { ...ada, id: "222", firstName: "Ben", lastName: "Hale" };
  const bens = { ...sentence, _id: "b1", show: "Ben's own words." };

  const goToMySentences = async (now: { id: string }, login: Outcome, asking: object = ada) => {
    const asked: string[] = [];
    const view = renderWithApp(<NavbarComp />, {
      route: "/about",
      state: {
        user: asking,
        usersentences: [],
        tellsentences: tells,
        session: { checked: true, featuresAnswered: true, letIn: (asking as { id: string }).id },
        features: { senseHighlights: false, senseCoach: false, classCodes: true, secondLook: false },
      },
      respond: (config) => {
        const pageOf = config.headers.get("X-Page-Of");
        asked.push(`${config.method} ${config.url}`);
        if (config.url === "/Login") return login;
        if (config.url !== "/MyPage") return { status: 200, data: [] };
        // As the server answers: only the list of whoever is signed in
        if (pageOf && pageOf !== now.id) return { status: 403, data: { message: "no", wrongWriter: true } };
        return { status: 200, data: [bens] };
      },
    });
    await userEvent.click((await screen.findAllByRole("link", { name: "My sentences" }))[0]);
    return { ...view, asked };
  };

  it.each([
    ["a Google student's", ada],
    ["a kid's", { ...ada, id: "kid-ada", role: "kid" as const }],
  ])("%s asks 'Are you Ben?', even seconds after Ben signed in, and shows nothing of Ben's first", async (_, asking) => {
    const { asked, store } = await goToMySentences(ben, { status: 200, data: { ...ben, loginAge: 5 } }, asking);

    expect(await question("Ben")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("Ben's own words");
    expect(asked.filter((each) => each === "get /MyPage")).toHaveLength(1);
    expect(asked.filter((each) => each === "get /Login")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "I'm Ben" }));
    expect(await screen.findByText(/Ben's own words/)).toBeInTheDocument();
    expect(store.getState().user.id).toBe(ben.id);
  });

  it.each([
    ["a teacher", { ...ben, isAdmin: true }],
    ["a grown-up", { id: "222", email: "g@example.com", isAdmin: false, role: "grownUp" }],
  ])("becomes %s's page without asking, as any page does", async (_, grown) => {
    const { store } = await goToMySentences(grown, { status: 200, data: { ...grown, loginAge: 5 } });

    await waitFor(() => expect(store.getState().user.id).toBe("222"));
    expect(screen.queryByRole("heading", { name: /Are you/ })).not.toBeInTheDocument();
  });

  it("offers Try again if the server can't say who is signed in", async () => {
    const { asked } = await goToMySentences(ben, 500);

    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(asked.filter((each) => each === "get /Login")).toHaveLength(1);
    expect(document.body.innerHTML).not.toContain("Ben's own words");
  });
});
