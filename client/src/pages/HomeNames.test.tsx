import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NavbarComp from "../components/NavbarComp";
import { deviceKnowsAKid, markDevice } from "../deviceMark";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Every day: the kids a device knows, on the home page itself
// (tasks/claude-simple-sign-in-plan.md, 4)
type Known = { id: string; name: string; private: boolean; paused?: true };
const OTTER: Known = { id: "kid-1", name: "Brave Otter", private: false };
const FOX: Known = { id: "kid-2", name: "Sunny Fox", private: false };
const PAUSED = "Writing is paused for now. Ask your grown-up.";

type Answers = (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome> | undefined;
const open = ({
  known = [OTTER],
  respond,
  user = {},
  classCodes = true,
  checked = true,
}: { known?: Known[]; respond?: Answers; user?: object; classCodes?: boolean; checked?: boolean } = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  let inside: Known | undefined;
  const view = renderWithApp(<NavbarComp />, {
    route: "/",
    state: {
      user,
      features: { senseHighlights: false, senseCoach: false, classCodes, secondLook: false },
      session: { checked, featuresAnswered: true },
    },
    respond: (config) => {
      requests.push(config);
      const own = respond?.(config);
      if (own !== undefined) return own as Outcome;
      if (config.url === "/auth/device") return { status: 200, data: { kids: known } };
      if (config.url === "/auth/tap") {
        inside = known.find((kid) => kid.id === JSON.parse(String(config.data)).kidId);
        return { status: 200, data: {} };
      }
      if (config.url === "/Login") {
        return inside
          ? { status: 200, data: { id: inside.id, firstName: inside.name, role: "kid", isAdmin: false, loginAge: 1 } }
          : 401;
      }
      return { status: 200, data: [] };
    },
  });
  const sent = (url: string) => requests.filter((each) => each.url === url).map((each) => JSON.parse(String(each.data ?? "null")));
  return { ...view, sent };
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const heading = (name: string, level = 2) => screen.findByRole("heading", { level, name });

beforeEach(() => {
  window.sessionStorage.clear();
  markDevice(true);
});
afterEach(() => vi.restoreAllMocks());

describe("which devices ask", () => {
  it("a browser with no mark asks nothing, and shows Let's write", async () => {
    markDevice(false);
    const { sent } = open();
    expect(await screen.findByRole("button", { name: "Let's write" })).toBeInTheDocument();
    await act(async () => {});

    expect(sent("/auth/device")).toEqual([]);
    expect(screen.queryByRole("button", { name: "Someone else" })).not.toBeInTheDocument();
  });

  it("an answer with no kids takes the mark off, so the next visit doesn't ask", async () => {
    open({ known: [] });
    await waitFor(() => expect(deviceKnowsAKid()).toBe(false));

    expect(screen.getByRole("button", { name: "Let's write" })).toBeInTheDocument();
  });

  it("no answer: Let's write, and the mark stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sent } = open({ respond: (config) => (config.url === "/auth/device" ? "offline" : undefined) });
    await waitFor(() => expect(sent("/auth/device")).toHaveLength(1));
    await act(async () => {});

    expect(screen.getByRole("button", { name: "Let's write" })).toBeInTheDocument();
    expect(deviceKnowsAKid()).toBe(true);
  });

  it("with the feature off, or a grown-up signed in, nothing is asked", async () => {
    const off = open({ classCodes: false });
    expect(await screen.findByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(off.sent("/auth/device")).toEqual([]);
    off.unmount();

    const grownUp = open({ user: { id: "g1", firstName: "Pat", role: "grownUp", isAdmin: false } });
    expect((await screen.findAllByRole("link", { name: "My kids" })).length).toBeGreaterThan(0);
    expect(grownUp.sent("/auth/device")).toEqual([]);
  });

  it("waits for the login check: its late \"nobody\" would sign out a kid who had just got in", async () => {
    const { sent, store } = open({ checked: false });
    await screen.findByRole("button", { name: "Let's write" });
    await act(async () => {});
    expect(sent("/auth/device")).toEqual([]);
    act(() => void store.dispatch({ type: "SESSION_CHECKED" }));

    expect(await heading("Welcome back, Brave Otter!")).toBeInTheDocument();
  });

  it("the mark never says who", async () => {
    open({ known: [OTTER, FOX] });
    await heading("Who's writing?");

    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(/Otter|Fox|kid-/);
  });
});

describe("one kid", () => {
  it("one press gets them in, and the keyboard goes to their page's heading", async () => {
    const { sent, store } = open();
    await heading("Welcome back, Brave Otter!");
    press("Start writing");

    const hi = await heading("Hi Brave Otter!", 1);
    await waitFor(() => expect(hi).toHaveFocus());
    expect(store.getState().user.id).toBe("kid-1");
    expect(sent("/auth/tap")).toEqual([{ kidId: "kid-1" }]);
  });

  it("Someone else opens the pop-up, and gets the keyboard back", async () => {
    open();
    await heading("Welcome back, Brave Otter!");
    expect(screen.queryByRole("button", { name: "Let's write" })).not.toBeInTheDocument();
    screen.getByRole("button", { name: "Someone else" }).focus();
    press("Someone else");
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));

    expect(screen.getByRole("button", { name: "Someone else" })).toHaveFocus();
  });

  it("a press on Let's write before the names come still gives the keyboard back", async () => {
    let answer: (outcome: Outcome) => void = () => {};
    open({ respond: (config) => (config.url === "/auth/device" ? new Promise<Outcome>((done) => (answer = done)) : undefined) });
    const first = await screen.findByRole("button", { name: "Let's write" });
    first.focus();
    await act(async () => answer({ status: 200, data: { kids: [OTTER] } }));

    expect(screen.getByRole("button", { name: "Someone else" })).toHaveFocus();
  });

  it("a second press while the first is going does nothing", async () => {
    const { sent } = open({ respond: (config) => (config.url === "/auth/tap" ? new Promise<Outcome>(() => {}) : undefined) });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    press("Start writing");

    expect(await screen.findByText("Signing you in…")).toBeInTheDocument();
    expect(sent("/auth/tap")).toHaveLength(1);
    press("Someone else");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a notebook kept private asks for the secret words first", async () => {
    const { sent, store } = open({ known: [{ ...OTTER, private: true }] });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    const box = await screen.findByRole("textbox", { name: "Hi, Brave Otter! Type your secret words" });
    expect(sent("/auth/tap")).toEqual([]);

    fireEvent.change(box, { target: { value: "frog map tent" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Start writing" }));
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
    expect(sent("/auth/tap")).toEqual([{ kidId: "kid-1", secret: "frog map tent" }]);
  });
});

describe("more kids", () => {
  it("each has a button with their name", async () => {
    const { store } = open({ known: [OTTER, FOX] });
    const list = await screen.findByRole("list", { name: "Who's writing?" });
    expect(within(list).getAllByRole("button").map((each) => each.textContent)).toEqual(["Brave Otter", "Sunny Fox"]);
    press("Sunny Fox");

    await waitFor(() => expect(store.getState().user.id).toBe("kid-2"));
  });

  it("a paused kid is named, with why, and has no button", async () => {
    open({ known: [OTTER, { ...FOX, paused: true }] });
    await heading("Welcome back, Brave Otter!");

    expect(screen.getByText("Sunny Fox").closest("[role=status]")).toHaveTextContent(`Sunny Fox ${PAUSED}`);
    expect(screen.queryByRole("button", { name: "Sunny Fox" })).not.toBeInTheDocument();
  });

  it("only paused kids: no welcome, and the way in for someone else", async () => {
    open({ known: [{ ...FOX, paused: true }] });

    expect(await screen.findByText(PAUSED)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Someone else" })).toBeInTheDocument();
  });
});

// A page left open: the names are asked for again
describe("coming back to the page", () => {
  const back = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));

  it("a family no longer paused: the kid gets their button back", async () => {
    let paused = true;
    open({ respond: (config) => (config.url === "/auth/device" ? { status: 200, data: { kids: [paused ? { ...OTTER, paused } : OTTER] } } : undefined) });
    expect(await screen.findByText(PAUSED)).toBeInTheDocument();
    paused = false;
    await back();

    expect(await heading("Welcome back, Brave Otter!")).toBeInTheDocument();
    expect(screen.queryByText(PAUSED)).not.toBeInTheDocument();
  });

  it("a device told to forget them: the name goes, and the keyboard goes on", async () => {
    let known = [OTTER];
    open({ respond: (config) => (config.url === "/auth/device" ? { status: 200, data: { kids: known } } : undefined) });
    await heading("Welcome back, Brave Otter!");
    screen.getByRole("button", { name: "Start writing" }).focus();
    known = [];
    await back();

    const write = await screen.findByRole("button", { name: "Let's write" });
    await waitFor(() => expect(write).toHaveFocus());
    expect(screen.queryByText("Brave Otter")).not.toBeInTheDocument();
  });

  it("another tab found nobody and took the mark off: the name goes, with nothing asked", async () => {
    const { sent } = open();
    await heading("Welcome back, Brave Otter!");
    screen.getByRole("button", { name: "Start writing" }).focus();
    markDevice(false);
    await back();

    expect(screen.queryByText("Brave Otter")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Let's write" })).toHaveFocus();
    expect(sent("/auth/device")).toHaveLength(1);
  });

  it("the pop-up found nobody: the name behind it goes too", async () => {
    let known = [OTTER];
    open({ respond: (config) => (config.url === "/auth/device" ? { status: 200, data: { kids: known } } : undefined) });
    await heading("Welcome back, Brave Otter!");
    known = [];
    press("Someone else");
    fireEvent.click(await screen.findByRole("button", { name: "I'm a kid" }));
    await waitFor(() => expect(deviceKnowsAKid()).toBe(false));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByText("Brave Otter")).not.toBeInTheDocument());
  });

  it("another kid in the one place: the keyboard goes to the heading that names them", async () => {
    let known: Known[] = [OTTER, { ...FOX, paused: true }];
    open({ respond: (config) => (config.url === "/auth/device" ? { status: 200, data: { kids: known } } : undefined) });
    await heading("Welcome back, Brave Otter!");
    screen.getByRole("button", { name: "Start writing" }).focus();
    known = [{ ...OTTER, paused: true }, FOX];
    await back();

    const fox = await heading("Welcome back, Sunny Fox!");
    await waitFor(() => expect(fox).toHaveFocus());
  });

  it("the pop-up closing asks again", async () => {
    const { sent } = open();
    await heading("Welcome back, Brave Otter!");
    press("Someone else");
    await screen.findByRole("button", { name: "Not now" });
    const before = sent("/auth/device").length;
    press("Not now");

    await waitFor(() => expect(sent("/auth/device")).toHaveLength(before + 1));
  });

  it("made private since: the press opens the words, with no \"wrong words\" said", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let kid = OTTER;
    open({
      respond: (config) => {
        if (config.url === "/auth/device") return { status: 200, data: { kids: [kid] } };
        return config.url === "/auth/tap" ? { status: 401, data: { message: "Those aren't the right words." } } : undefined;
      },
    });
    await heading("Welcome back, Brave Otter!");
    kid = { ...OTTER, private: true };
    press("Start writing");

    expect(await screen.findByRole("textbox", { name: "Hi, Brave Otter! Type your secret words" })).toBeInTheDocument();
    expect(screen.queryByText(/right words/)).not.toBeInTheDocument();
  });
});

describe("the greeting", () => {
  it("is once: coming back to the home page leaves the keyboard alone", async () => {
    open();
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    const hi = await heading("Hi Brave Otter!", 1);
    await waitFor(() => expect(hi).toHaveFocus());
    fireEvent.click(screen.getAllByRole("link", { name: "Gallery" })[0]);
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Hi Brave Otter!" })).not.toBeInTheDocument());
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(screen.getAllByRole("link", { name: "Home" })[0]);

    expect(await heading("Hi Brave Otter!", 1)).not.toHaveFocus();
  });

  it("comes after Try again too, when the page couldn't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let down = true;
    open({ respond: (config) => (config.url === "/MyPage" && down ? 500 : undefined) });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    const again = await screen.findByRole("button", { name: "Try again" });
    await waitFor(() => expect(screen.getByText(/We couldn't load your next sentence/)).toHaveFocus());
    down = false;
    again.focus();
    fireEvent.click(again);

    await waitFor(async () => expect(await heading("Hi Brave Otter!", 1)).toHaveFocus());
  });

  it("comes after the secret words typed with the keyboard too", async () => {
    open({ known: [{ ...OTTER, private: true }] });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    const user = userEvent.setup();
    await user.type(await screen.findByRole("textbox", { name: "Hi, Brave Otter! Type your secret words" }), "frog map tent{Enter}");

    await waitFor(async () => expect(await heading("Hi Brave Otter!", 1)).toHaveFocus());
  });

  it("leaves the keyboard where someone has put it", async () => {
    let answer: (outcome: Outcome) => void = () => {};
    open({ respond: (config) => (config.url === "/MyPage" ? new Promise<Outcome>((done) => (answer = done)) : undefined) });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    const account = await screen.findByRole("button", { name: /^Account/ });
    account.focus();
    await act(async () => answer({ status: 200, data: [] }));
    await heading("Hi Brave Otter!", 1);

    expect(account).toHaveFocus();
  });
});

describe("the mark", () => {
  it("is set when the pop-up finds names, for a device known since before the mark", async () => {
    markDevice(false);
    open();
    press("Let's write");
    fireEvent.click(await screen.findByRole("button", { name: "I'm a kid" }));

    await waitFor(() => expect(deviceKnowsAKid()).toBe(true));
  });

  it("stays when an older answer with no kids comes after it was set", async () => {
    let answer: (outcome: Outcome) => void = () => {};
    open({ respond: (config) => (config.url === "/auth/device" ? new Promise<Outcome>((done) => (answer = done)) : undefined) });
    await act(async () => {});
    markDevice(true);
    await act(async () => answer({ status: 200, data: { kids: [] } }));

    expect(deviceKnowsAKid()).toBe(true);
  });
});

describe("a press that doesn't work", () => {
  const tap = (outcome: Outcome): Answers => (config) => (config.url === "/auth/tap" ? outcome : undefined);
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("offline: says so, and the name stays to press again", async () => {
    open({ respond: tap("offline") });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");

    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");
    expect(screen.getByRole("button", { name: "Start writing" })).not.toHaveAttribute("aria-disabled");
  });

  it("the device doesn't know them any more: their name goes, and the keyboard goes on", async () => {
    const said = "This computer doesn't know you any more. Use your badge, or ask your grown-up.";
    let known = [OTTER];
    open({
      respond: (config) =>
        config.url === "/auth/device" ? { status: 200, data: { kids: known } } : tap({ status: 401, data: { message: said } })(config),
    });
    await heading("Welcome back, Brave Otter!");
    known = [];
    press("Start writing");

    expect(await screen.findByRole("alert")).toHaveTextContent(said);
    expect(screen.queryByText("Brave Otter")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Let's write" })).toHaveFocus();
  });

  it("paused since: the name moves to the paused box", async () => {
    open({ known: [OTTER, FOX], respond: tap({ status: 403, data: { message: PAUSED, paused: true } }) });
    await heading("Who's writing?");
    press("Sunny Fox");

    expect(await screen.findByText(PAUSED)).toBeInTheDocument();
    expect(await heading("Welcome back, Brave Otter!")).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("in, but the page can't tell yet: says so, and pressing again works", async () => {
    let asked = 0;
    const { store } = open({ respond: (config) => (config.url === "/Login" && !asked++ ? "offline" : undefined) });
    await heading("Welcome back, Brave Otter!");
    press("Start writing");
    expect(await screen.findByRole("alert")).toHaveTextContent("You're signed in, but we couldn't open your page.");
    press("Start writing");

    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
  });
});
