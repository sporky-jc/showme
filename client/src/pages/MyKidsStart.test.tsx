import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router";
import type { InternalAxiosRequestConfig } from "axios";
import MyKids from "./MyKids";
import { deviceKnowsAKid } from "../deviceMark";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// "Get Brave Otter writing" on My kids (tasks/claude-simple-sign-in-plan.md,
// design B): the panel asks where first, then shows a code or starts here.

type Kid = { id: string; name: string; devices: number; private: boolean; canRename: boolean };
const otter: Kid = { id: "kid-1", name: "Brave Otter", devices: 0, private: false, canRename: true };
const fox: Kid = { id: "kid-2", name: "Sunny Fox", devices: 1, private: false, canRename: false };
const owl: Kid = { id: "kid-3", name: "Calm Owl", devices: 0, private: false, canRename: true };
const family = (kids: Kid[] = [otter, fox]) => ({ _id: "f1", code: "BCDF2345", kids });
const UNTIL = "2026-12-27T16:30:00.000Z";
const TIME = new Date(UNTIL).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const CODES = ["KMTR4827", "WXYZ3456", "GHJK7894"];

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const open = ({
  kids = [otter, fox],
  respond,
}: { kids?: Kid[]; respond?: (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome> | undefined } = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  let made = 0;
  const { store } = renderWithApp(<><MyKids /><Where /></>, {
    route: "/MyKids",
    state: { user: { id: "g-parent", role: "grownUp" } as never },
    respond: (config) => {
      requests.push(config);
      const own = respond?.(config);
      if (own !== undefined) return own as Outcome;
      if (config.url === "/Family/f1/start") return { status: 201, data: { code: CODES[made++], until: UNTIL } };
      if (config.method === "get" && config.url === "/Family") return { status: 200, data: [family(kids)] };
      return 404;
    },
  });
  const codesAsked = () => requests.filter((each) => each.url === "/Family/f1/start").map((each) => JSON.parse(String(each.data)));
  return { requests, codesAsked, store };
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const start = async (name = "Get Brave Otter writing") => fireEvent.click(await screen.findByRole("button", { name }));
const title = (name: string) => screen.findByRole("heading", { level: 2, name });
const OURS = "Our phone, tablet or computer";
const SCHOOL = "A school or library one";
const HERE = "Right here, on this device";
const toCode = async (place = OURS) => {
  await start();
  press(place);
  await title("Get Brave Otter writing");
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the start buttons", () => {
  it("only the first kid with no device gets the coral one, and each says whose it is", async () => {
    open({ kids: [fox, otter, owl] });
    const get = await screen.findByRole("button", { name: "Get Brave Otter writing" });

    expect(get).toHaveClass("paper-btn--action");
    expect(document.querySelectorAll(".paper-kids .paper-btn--action")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Set up another device for Sunny Fox" })).toHaveTextContent("Set up another device");
    expect(screen.getByRole("button", { name: "Get Calm Owl writing" })).toBeInTheDocument();
  });

  it("a paused family's kid, or one being removed, doesn't take the coral one", async () => {
    const paused = { ...family([{ ...owl, id: "kid-8", name: "Shy Mole" }]), _id: "f0", paused: true };
    open({
      respond: (config) =>
        config.url === "/Family" ? { status: 200, data: [paused, family([{ ...otter, removeAt: "2027-01-03T00:00:00.000Z" } as Kid, owl])] } : undefined,
    });

    expect(await screen.findByRole("button", { name: "Get Calm Owl writing" })).toHaveClass("paper-btn--action");
    expect(screen.getByRole("button", { name: "Get Brave Otter writing" })).not.toHaveClass("paper-btn--action");
  });

  it("a paused family has none", async () => {
    open({ respond: (config) => (config.url === "/Family" ? { status: 200, data: [{ ...family(), paused: true }] } : undefined) });

    await screen.findByRole("heading", { name: "Brave Otter" });
    expect(screen.queryByRole("button", { name: /writing$|another device/ })).not.toBeInTheDocument();
  });

  it("the first kid is added with one press, and the panel opens at once and says the name", async () => {
    let added = false;
    open({
      kids: [],
      respond: (config) => {
        if (config.url === "/Family/f1/kids") added = true;
        return added ? { status: config.method === "post" ? 201 : 200, data: config.method === "post" ? family([otter]) : [family([otter])] } : undefined;
      },
    });
    await start("Add your first kid");

    expect(await title("Where will Brave Otter write?")).toHaveFocus();
    expect(await title("Where will Brave Otter write?")).toHaveAccessibleDescription("The app picked the name Brave Otter for your kid.");
    press("Close");
    expect(screen.getByRole("button", { name: "Get Brave Otter writing" })).toHaveFocus();
  });
});

describe("where the kid will write", () => {
  it("is asked before any code is made", async () => {
    const { codesAsked } = open();
    await start();

    expect(await title("Where will Brave Otter write?")).toHaveFocus();
    expect(screen.getByRole("button", { name: OURS })).toHaveAccessibleDescription("It remembers Brave Otter. Next time is one press.");
    expect(screen.getByRole("button", { name: SCHOOL })).toHaveAccessibleDescription("It won't remember Brave Otter. Next time needs a new code.");
    expect(screen.getByRole("button", { name: HERE })).toHaveAccessibleDescription("You will be signed out, and Brave Otter can start.");
    expect(codesAsked()).toEqual([]);
  });

  it("says so when the kid's notebook is private", async () => {
    open({ kids: [{ ...otter, private: true }] });
    await start();

    expect(screen.getByRole("button", { name: OURS })).toHaveAccessibleDescription(
      "It remembers Brave Otter, and asks for their secret words next time."
    );
  });

  it("closing puts the keyboard back on the kid's button, and asks how many devices know them now", async () => {
    let asked = 0;
    open({
      respond: (config) =>
        config.url === "/Family" && config.method === "get"
          ? { status: 200, data: [family([{ ...otter, devices: asked++ ? 1 : 0 }, fox])] }
          : undefined,
    });
    await start();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Set up another device for Brave Otter" })).toHaveFocus();
  });
});

// Chromium closes a dialog by itself when Escape is pressed over and over
const forceShut = () => {
  const box = screen.getByRole("dialog");
  box.removeAttribute("open");
  fireEvent(box, new Event("close"));
};

describe("leaving the panel", () => {
  it("the browser shutting it while a code is on its way: the button opens it again", async () => {
    open({ respond: (config) => (config.url === "/Family/f1/start" ? new Promise<Outcome>(() => {}) : undefined) });
    await start();
    press(OURS);
    forceShut();

    expect(document.querySelector("dialog")).not.toBeInTheDocument();
    await start();
    expect(await title("Where will Brave Otter write?")).toHaveFocus();
  });

  it("while the sign-in changes hands it stays, even if the browser shuts it", async () => {
    open({ respond: (config) => (config.url === "/Family/kids/kid-1/start" ? new Promise<Outcome>(() => {}) : undefined) });
    await start();
    press(HERE);
    press("Start Brave Otter here");
    press("Close");
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    forceShut();

    expect(screen.getByRole("dialog", { name: "Start Brave Otter here" })).toBeInTheDocument();
  });

  it("a family paused meanwhile: the keyboard goes to More, not off the page", async () => {
    let asked = 0;
    open({
      respond: (config) =>
        config.url === "/Family" && config.method === "get" ? { status: 200, data: [{ ...family(), paused: asked++ > 0 }] } : undefined,
    });
    await start();
    press("Close");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Get Brave Otter writing" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "More for Brave Otter" })).toHaveFocus();
    expect(screen.queryByText(/Press the button/)).not.toBeInTheDocument();
  });

  it("an answer that comes after a press changed the family doesn't undo it", async () => {
    let asked = 0;
    let late: (outcome: Outcome) => void = () => {};
    open({
      respond: (config) => {
        if (config.url === "/Family/f1/kids") return { status: 201, data: family([otter, fox, owl]) };
        if (config.url === "/Family" && asked++) return new Promise<Outcome>((done) => (late = done));
        return undefined;
      },
    });
    await start();
    press("Close");
    press("Add a kid");
    await screen.findByRole("heading", { name: "Calm Owl" });
    await act(async () => late({ status: 200, data: [family()] }));

    expect(screen.getByRole("heading", { name: "Calm Owl" })).toBeInTheDocument();
  });
});

describe("a code", () => {
  it("our device: a picture to scan and the code to type, for this site, and that it will remember", async () => {
    const { codesAsked } = open();
    await toCode();

    expect(codesAsked()).toEqual([{ kind: "ours", kidIds: ["kid-1"] }]);
    const panel = screen.getByRole("dialog", { name: "Get Brave Otter writing" });
    expect(await title("Get Brave Otter writing")).toHaveFocus();
    expect(within(panel).getByRole("img")).toHaveAccessibleName("A picture to scan. The code to type does the same.");
    expect(within(panel).getByText("KMTR 4827")).toBeInTheDocument();
    expect(within(panel).getByText("Code: K M T R 4 8 2 7")).toBeInTheDocument();
    expect(within(panel).getByText(`${window.location.host}/start`)).toBeInTheDocument();
    expect(panel).toHaveTextContent(`Works once, until ${TIME}. That device will remember Brave Otter.`);
  });

  it("a school device: remembers nothing, and is for one kid", async () => {
    const { codesAsked } = open();
    await toCode(SCHOOL);

    expect(codesAsked()).toEqual([{ kind: "once", kidIds: ["kid-1"] }]);
    expect(screen.getByRole("dialog")).toHaveTextContent("That device won't remember Brave Otter.");
    expect(screen.queryByRole("button", { name: "Add a brother or sister" })).not.toBeInTheDocument();
  });

  it("changing the place takes the old code away and makes a new one", async () => {
    const { codesAsked } = open();
    await toCode();
    press("Back");
    expect(screen.queryByText("KMTR 4827")).not.toBeInTheDocument();
    press(SCHOOL);

    expect(await screen.findByText("WXYZ 3456")).toBeInTheDocument();
    expect(codesAsked().map((each) => each.kind)).toEqual(["ours", "once"]);
  });

  it("says a second code is over too, not that it is new", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await toCode();
    press("Get another code");
    await screen.findByText("WXYZ 3456");
    const line = within(screen.getByRole("dialog")).getByRole("status");
    expect(line).toHaveTextContent("Here is a new code.");
    act(() => vi.advanceTimersByTime(31 * 60 * 1000));

    expect(line).toHaveTextContent(/^That code doesn't work any more. Get another one.$/);
  });

  it("Get another code swaps it, says so, and keeps the keyboard", async () => {
    const { codesAsked } = open();
    await toCode(SCHOOL);
    const another = screen.getByRole("button", { name: "Get another code" });
    another.focus();
    fireEvent.click(another);
    fireEvent.click(another);

    expect(await screen.findByText("WXYZ 3456")).toBeInTheDocument();
    expect(screen.queryByText("KMTR 4827")).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("Here is a new code. The old one stopped working.");
    expect(another).toHaveFocus();
    expect(codesAsked()).toEqual([
      { kind: "once", kidIds: ["kid-1"] },
      { kind: "once", kidIds: ["kid-1"] },
    ]);
  });

  it("a brother or sister: one new code for both, and the words name both", async () => {
    const { codesAsked } = open();
    await toCode();
    press("Add a brother or sister");

    expect(await title("Who else will use Brave Otter's device?")).toHaveFocus();
    expect(screen.queryByText("KMTR 4827")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sunny Fox" }));
    press("Get the new code");

    expect(await title("Get Brave Otter and Sunny Fox writing")).toHaveFocus();
    expect(codesAsked()[1]).toEqual({ kind: "ours", kidIds: ["kid-1", "kid-2"] });
    expect(screen.getByRole("dialog")).toHaveTextContent("That device will remember Brave Otter and Sunny Fox.");
    // Asked again, they are still ticked
    press("Add a brother or sister");
    expect(screen.getByRole("checkbox", { name: "Sunny Fox" })).toBeChecked();
  });

  it("an only kid has no one to add", async () => {
    open({ kids: [otter] });
    await toCode();

    expect(screen.queryByRole("button", { name: "Add a brother or sister" })).not.toBeInTheDocument();
  });

  it("goes from the screen when its 30 minutes are up", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await toCode();
    // (Once the step's heading has had the keyboard, or it would take it back)
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Get Brave Otter writing" })).toHaveFocus());
    const copy = screen.getByRole("button", { name: "Copy code" });
    copy.focus();
    fireEvent.click(copy);
    // (jsdom has no clipboard: what matters is that an older message is up)
    await screen.findByRole("alert");
    act(() => vi.advanceTimersByTime(29 * 60 * 1000));
    expect(screen.getByText("KMTR 4827")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2 * 60 * 1000));

    expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("That code doesn't work any more. Get another one.");
    expect(screen.getByRole("button", { name: "Get another code" })).toHaveFocus();
    expect(screen.queryByText("KMTR 4827")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("Copy code copies it, or says to type it", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no"));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    open();
    await toCode();
    press("Copy code");
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("Copied."));
    expect(writeText).toHaveBeenCalledWith("KMTR 4827");

    press("Copy code");
    expect(await screen.findByRole("alert")).toHaveTextContent("Copying didn't work here. Type the code instead.");
    vi.unstubAllGlobals();
  });

  it("takes the old code away when the answer about a new one is lost: it may have ended", async () => {
    let made = 0;
    open({ respond: (config) => (config.url === "/Family/f1/start" && made++ ? "offline" : undefined) });
    await toCode();
    press("Get another code");

    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");
    // (It may not have: nobody is told it's dead)
    expect(screen.getByText(`The last code is put away. It may still work until ${TIME}.`)).toBeInTheDocument();
    expect(screen.queryByText("KMTR 4827")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get another code" })).toBeInTheDocument();
  });

  it("asks for no code for more kids than one device can know", async () => {
    const more = Array.from({ length: 8 }, (_, n) => ({ ...fox, id: `more-${n}`, name: `Fox ${n}` }));
    const { codesAsked } = open({ kids: [otter, ...more] });
    await toCode();
    press("Add a brother or sister");
    more.forEach((kid) => fireEvent.click(screen.getByRole("checkbox", { name: kid.name })));
    press("Get the new code");

    expect(await screen.findByRole("alert")).toHaveTextContent("One device can know 8 kids at most.");
    expect(codesAsked()).toHaveLength(1);
  });

  it("says why when none can be made, in the panel, and shows none", async () => {
    let answer: Outcome = "offline";
    open({ respond: (config) => (config.url === "/Family/f1/start" ? answer : undefined) });
    await start();
    press(OURS);
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");

    answer = { status: 409, data: { message: "Writing is paused for now, so nobody can start" } };
    press(OURS);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Writing is paused for now, so nobody can start."));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("right here", () => {
  const kidLogin = { status: 200, data: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false, loginAge: 1 } };
  const toHere = async () => {
    await start();
    press(HERE);
    await title("Start Brave Otter here");
  };

  it("says what will happen before the press", async () => {
    const { requests } = open();
    await toHere();

    const panel = screen.getByRole("dialog");
    expect(panel).toHaveTextContent("Press, then hand this device over. It will remember Brave Otter.");
    expect(panel).toHaveTextContent(
      "You will be signed out of Show ME. You stay signed in to Google here, so a kid could open My kids."
    );
    expect(requests.filter((each) => each.method === "post")).toEqual([]);
  });

  it("one press: the kid is in, let in without a question, on the home page", async () => {
    const { requests, store } = open({
      respond: (config) => (config.url === "/Family/kids/kid-1/start" ? { status: 200, data: {} } : config.url === "/Login" ? kidLogin : undefined),
    });
    await toHere();
    press("Start Brave Otter here");
    press("Start Brave Otter here");

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(store.getState().user).toMatchObject({ id: "kid-1", role: "kid" });
    expect(store.getState().session.letIn).toBe("kid-1");
    expect(requests.filter((each) => each.url === "/Family/kids/kid-1/start")).toHaveLength(1);
    expect(deviceKnowsAKid()).toBe(true);
  });

  it("the server's no keeps the grown-up signed in, and says why", async () => {
    const { store } = open({
      respond: (config) =>
        config.url === "/Family/kids/kid-1/start" ? { status: 409, data: { message: "Something changed for this kid. Try again" } } : undefined,
    });
    await toHere();
    press("Start Brave Otter here");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something changed for this kid. Try again.");
    expect(store.getState().user.id).toBe("g-parent");
    expect(screen.getByRole("button", { name: "Start Brave Otter here" })).not.toHaveAttribute("aria-disabled");
  });

  it("the answer got lost on the way: asks who is in, and goes on as the kid", async () => {
    const { store } = open({
      respond: (config) => (config.url === "/Family/kids/kid-1/start" ? "offline" : config.url === "/Login" ? kidLogin : undefined),
    });
    await toHere();
    press("Start Brave Otter here");

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(store.getState().user.id).toBe("kid-1");
  });

  it("the answer and the check both got lost: pressing again finds the kid is in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let pressed = 0;
    const { store } = open({
      respond: (config) => {
        // The first press worked: the session is the kid's, so the next is refused
        if (config.url === "/Family/kids/kid-1/start") return pressed++ ? { status: 403, data: { message: "Not allowed" } } : "offline";
        if (config.url === "/Login") return pressed > 1 ? kidLogin : "offline";
        return undefined;
      },
    });
    await toHere();
    press("Start Brave Otter here");
    await screen.findByRole("alert");
    press("Start Brave Otter here");

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(store.getState().user.id).toBe("kid-1");
  });

  it("nobody is signed in any more: the grown-up's page goes", async () => {
    const { store } = open({ respond: (config) => (config.url === "/Family/kids/kid-1/start" ? "offline" : config.url === "/Login" ? 401 : undefined) });
    await toHere();
    press("Start Brave Otter here");

    await waitFor(() => expect(store.getState().user).toEqual({}));
  });

  it("offline: nothing changes, to press again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store } = open({ respond: (config) => (["/Family/kids/kid-1/start", "/Login"].includes(config.url ?? "") ? "offline" : undefined) });
    await toHere();
    press("Start Brave Otter here");

    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");
    expect(store.getState().user.id).toBe("g-parent");
  });

  it("the kid is in, but the page can't ask who: nothing of the grown-up's stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store } = open({
      respond: (config) => (config.url === "/Family/kids/kid-1/start" ? { status: 200, data: {} } : config.url === "/Login" ? "offline" : undefined),
    });
    await toHere();
    press("Start Brave Otter here");

    await waitFor(() => expect(store.getState().user).toEqual({}));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
  });
});
