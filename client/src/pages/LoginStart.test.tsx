import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation, useNavigate } from "react-router";
import NavbarComp from "../components/NavbarComp";
import { deviceKnowsAKid } from "../deviceMark";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// A start code (tasks/claude-simple-sign-in-plan.md): scanned (the site opens
// at /start#CODE) or typed in the pop-up's one box. The page says whose code
// it is before anything happens.
const Where = () => {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  return (
    <button data-testid="where" onClick={() => navigate("/start#PQRS6789")}>
      {pathname + hash}
    </button>
  );
};
const OTTER = { id: "kid-1", name: "Brave Otter" };
const FOX = { id: "kid-2", name: "Sunny Fox" };
const REFUSED = "That code didn't work. Ask your grown-up for a new one.";
const FAILED = "That didn't work. Check your internet connection, then try again.";
const PAUSED = "Writing is paused for now. Ask your grown-up.";

type Answers = (config: InternalAxiosRequestConfig) => Outcome | undefined;
const open = ({
  route = "/start#KMTR4827",
  user = {},
  kids = [OTTER],
  remembers = true,
  known = [],
  respond,
  classCodes = true,
  checked = true,
}: {
  route?: string;
  user?: object;
  kids?: { id: string; name: string }[];
  remembers?: boolean;
  known?: { id: string; name: string }[];
  respond?: Answers;
  classCodes?: boolean;
  checked?: boolean;
} = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  let started = false;
  const view = renderWithApp(<><NavbarComp /><Where /></>, {
    route,
    state: {
      user,
      features: { senseHighlights: false, senseCoach: false, classCodes },
      session: { checked, featuresAnswered: true },
    },
    respond: (config) => {
      requests.push(config);
      const own = respond?.(config);
      if (own !== undefined) return own;
      if (config.url === "/auth/start/look") return { status: 200, data: { kids, remembers } };
      if (config.url === "/auth/start") {
        started = true;
        return { status: 200, data: kids.length > 1 ? { whoIsWriting: true } : {} };
      }
      if (config.url === "/auth/device") {
        const names = started && remembers ? [...kids, ...known] : known;
        return { status: 200, data: { kids: names.map((kid) => ({ ...kid, private: false })) } };
      }
      if (config.url === "/Login") {
        return started && kids.length === 1
          ? { status: 200, data: { id: kids[0].id, firstName: kids[0].name, role: "kid", isAdmin: false, loginAge: 1 } }
          : 401;
      }
      return { status: 200, data: [] };
    },
  });
  const sent = (url: string) => requests.filter((each) => each.url === url).map((each) => JSON.parse(String(each.data ?? "null")));
  return { ...view, requests, sent };
};
const title = (name: string) => screen.findByRole("heading", { level: 2, name });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const box = () => screen.getByRole("textbox", { name: "Code" });

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("a scanned start code", () => {
  it("says who it is for, and uses nothing up until Start writing", async () => {
    const { sent, store } = open();

    expect(await title("Hi, Brave Otter!")).toHaveFocus();
    expect(sent("/auth/start/look")).toEqual([{ code: "KMTR4827" }]);
    expect(sent("/auth/start")).toEqual([]);

    await press("Start writing");
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
    expect(sent("/auth/start")).toEqual([{ code: "KMTR4827" }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The grown-up chose already: no question about the device
    expect(screen.queryByText("Is this your family's computer or tablet?")).not.toBeInTheDocument();
  });

  // The keyboard is on "Type your code" while the code is looked up: a
  // heading that only changed its words would not be read out
  it("moves the keyboard to the new heading, so it is read out", async () => {
    const heard: string[] = [];
    const listen = (event: FocusEvent) => heard.push((event.target as Element).textContent ?? "");
    document.addEventListener("focusin", listen);
    open();
    await title("Hi, Brave Otter!");
    document.removeEventListener("focusin", listen);

    expect(heard.slice(-2)).toEqual(["Type your code", "Hi, Brave Otter!"]);
  });

  it("is never in an address the page asks for", async () => {
    const { requests } = open();
    await title("Hi, Brave Otter!");
    await press("Start writing");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(requests.filter((each) => `${each.url}${JSON.stringify(each.params ?? {})}`.includes("KMTR4827"))).toEqual([]);
  });

  it("is gone from the address at once, and closing goes home", async () => {
    open({ checked: false });
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/start$/);
    await title("Type your code");
    await press("Close");

    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  it("a second scan in the same page starts afresh", async () => {
    const { sent } = open();
    await title("Hi, Brave Otter!");
    screen.getByTestId("where").click();

    await waitFor(() => expect(sent("/auth/start/look")).toEqual([{ code: "KMTR4827" }, { code: "PQRS6789" }]));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/start$/);
  });

  it("\"That's not me\" uses nothing up, and goes to an empty box", async () => {
    const { sent } = open();
    await title("Hi, Brave Otter!");
    await press("That's not me");

    expect(await title("Type your code")).toHaveFocus();
    expect(box()).toHaveValue("");
    expect(sent("/auth/start")).toEqual([]);
  });

  it("waits for the check of who is signed in", async () => {
    const { sent, store } = open({ checked: false });
    await title("Type your code");
    expect(sent("/auth/start/look")).toEqual([]);

    store.dispatch({ type: "SESSION_CHECKED" });
    await title("Hi, Brave Otter!");
  });

  it("offline: keeps the code in the box, to try again", async () => {
    let offline = true;
    open({ respond: (config) => (offline && config.url === "/auth/start/look" ? "offline" : undefined) });

    expect(await screen.findByRole("alert")).toHaveTextContent(FAILED);
    expect(box()).toHaveValue("KMTR4827");
    offline = false;
    await press("Next");
    await title("Hi, Brave Otter!");
  });

  it("offline at Start writing: stays on the name, to press again", async () => {
    let offline = true;
    const { store } = open({ respond: (config) => (offline && config.url === "/auth/start" ? "offline" : undefined) });
    await title("Hi, Brave Otter!");
    await press("Start writing");

    expect(await screen.findByRole("alert")).toHaveTextContent(FAILED);
    offline = false;
    await press("Start writing");
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
  });

  it("used by someone else in the meantime: back to the box, with the code and why", async () => {
    open({ respond: (config) => (config.url === "/auth/start" ? { status: 401, data: { message: REFUSED } } : undefined) });
    await title("Hi, Brave Otter!");
    await press("Start writing");

    await title("Type your code");
    expect(screen.getByRole("alert")).toHaveTextContent(REFUSED);
    expect(box()).toHaveValue("KMTR4827");
    expect(box()).toBeInvalid();
  });

  it("a paused family's says why, and doesn't mark the code wrong", async () => {
    open({ respond: (config) => (config.url === "/auth/start/look" ? { status: 403, data: { message: PAUSED, paused: true } } : undefined) });

    expect(await screen.findByRole("alert")).toHaveTextContent(PAUSED);
    expect(box()).not.toBeInvalid();
  });

  it("/start with no code (a reload) shows the box, also on a device that knows kids", async () => {
    const { sent } = open({ route: "/start", known: [FOX] });

    await title("Type your code");
    await waitFor(() => expect(sent("/auth/device")).not.toEqual([]));
    expect(box()).toBeInTheDocument();
    expect(sent("/auth/start/look")).toEqual([]);
  });

  it("is an address like any other with the feature off", async () => {
    const { sent } = open({ classCodes: false });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent("/auth/start/look")).toEqual([]);
  });
});

describe("someone is here already", () => {
  const fox = { id: "kid-2", firstName: "Sunny Fox", role: "kid", isAdmin: false };

  it("names both kids, and Stay changes nothing", async () => {
    const { sent, store } = open({ user: fox });

    expect(await title("Switch to Brave Otter?")).toHaveAccessibleDescription("Sunny Fox is writing here now. Their words are safe.");
    await press("Stay as Sunny Fox");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent("/auth/start")).toEqual([]);
    expect(store.getState().user.id).toBe("kid-2");
  });

  it("Switch signs the other kid in, and leaves the first one's words on the device", async () => {
    window.sessionStorage.setItem("showme.draft:kid-2:new", "Frost crackled");
    const { store } = open({ user: fox });
    store.dispatch({ type: "FETCH_ALL", payload: [{ _id: "s1", title: "day1" }] as never });
    await title("Switch to Brave Otter?");
    await press("Switch to Brave Otter");

    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
    // Nothing of Sunny Fox's is on Brave Otter's page
    expect(store.getState().usersentences).toEqual([]);
    expect(window.sessionStorage.getItem("showme.draft:kid-2:new")).toBe("Frost crackled");
  });

  it("a refused switch leaves the first kid signed in", async () => {
    const { store } = open({ user: fox, respond: (config) => (config.url === "/auth/start" ? { status: 401, data: { message: REFUSED } } : undefined) });
    await title("Switch to Brave Otter?");
    await press("Switch to Brave Otter");

    expect(await screen.findByRole("alert")).toHaveTextContent(REFUSED);
    expect(store.getState().user.id).toBe("kid-2");
  });

  it("tells a grown-up they will be signed out", async () => {
    open({ user: { id: "g-1", role: "grownUp", isAdmin: false } });

    expect(await title("Switch to Brave Otter?")).toHaveAccessibleDescription("A grown-up is signed in here now. They will be signed out.");
    expect(screen.getByRole("button", { name: "Stay signed in" })).toBeInTheDocument();
  });

  it("tells a Google student their unsent words will go", async () => {
    open({ user: { id: "g-2", firstName: "Mia", isAdmin: false } });

    expect(await title("Switch to Brave Otter?")).toHaveAccessibleDescription(
      "Mia is signed in here now. They will be signed out, and words they didn't send will be gone."
    );
    expect(screen.getByRole("button", { name: "Stay as Mia" })).toBeInTheDocument();
  });

  it("nobody signed in, but the device knows another kid: says so", async () => {
    const { sent } = open({ known: [FOX] });

    expect(await title("Switch to Brave Otter?")).toHaveAccessibleDescription("This device knows Sunny Fox.");
    await press("Not now");
    expect(sent("/auth/start")).toEqual([]);
  });

  it("the same kid's own code asks nothing more", async () => {
    open({ user: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false }, known: [OTTER] });

    await title("Hi, Brave Otter!");
  });
});

// Once "Switch" is pressed the server may already have switched: the other
// button can't promise anything any more
describe("while the code is being used", () => {
  const fox = { id: "kid-2", firstName: "Sunny Fox", role: "kid", isAdmin: false };
  const held = () => {
    let answer: (o: Outcome) => void = () => {};
    const later = new Promise<Outcome>((done) => (answer = done));
    return { later: later as unknown as Outcome, answer: (o: Outcome) => answer(o) };
  };

  it("Stay does nothing, and the screen says the same until they are in", async () => {
    const use = held();
    const who = held();
    let used = false;
    const { store } = open({
      user: fox,
      respond: (config) => (config.url === "/auth/start" ? ((used = true), use.later) : used && config.url === "/Login" ? who.later : undefined),
    });
    await title("Switch to Brave Otter?");
    await press("Switch to Brave Otter");
    await press("Stay as Sunny Fox");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    use.answer({ status: 200, data: {} });
    await waitFor(() => expect(store.getState().user).toEqual({}));
    expect(await title("Switch to Brave Otter?")).toBeInTheDocument();
    who.answer({ status: 200, data: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false, loginAge: 1 } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(store.getState().user.id).toBe("kid-1");
  });

  it("\"That's not me\" does nothing", async () => {
    const use = held();
    open({ respond: (config) => (config.url === "/auth/start" ? use.later : undefined) });
    await title("Hi, Brave Otter!");
    await press("Start writing");
    await press("That's not me");

    expect(screen.getByRole("heading", { level: 2, name: "Hi, Brave Otter!" })).toBeInTheDocument();
    use.answer("offline");
    await screen.findByRole("alert");
    await press("That's not me");
    await title("Type your code");
  });

  it("the box can't change while it is looked up, and a late answer moves nobody", async () => {
    const look = held();
    open({ respond: (config) => (config.url === "/auth/start/look" ? look.later : undefined) });
    await title("Type your code");
    await waitFor(() => expect(box()).toHaveAttribute("readonly"));
    await press("Back");
    look.answer({ status: 200, data: { kids: [OTTER], remembers: true } });
    await new Promise((later) => setTimeout(later, 50));

    expect(screen.queryByRole("heading", { name: "Hi, Brave Otter!" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm a kid" })).toBeInTheDocument();
  });

  it("a kid's own code never signs them out on the way", async () => {
    const { store } = open({ user: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false } });
    const seen: unknown[] = [];
    store.subscribe(() => seen.push(store.getState().user.id));
    await title("Hi, Brave Otter!");
    await press("Start writing");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(new Set(seen)).toEqual(new Set(["kid-1"]));
  });
});

describe("a code for brothers and sisters", () => {
  it("names them all, then asks who's writing, with nobody signed in", async () => {
    const { store } = open({ kids: [OTTER, FOX], user: { id: "kid-9", firstName: "Quiet Owl", role: "kid", isAdmin: false } });
    await title("Switch to Brave Otter and Sunny Fox?");
    await press("Switch to Brave Otter and Sunny Fox");

    // (The home page behind the pop-up has the names too)
    const popUp = within(screen.getByRole("dialog"));
    expect(await popUp.findByText("Who's writing?")).toBeInTheDocument();
    expect(popUp.getByRole("button", { name: "Brave Otter" })).toBeInTheDocument();
    expect(popUp.getByRole("button", { name: "Sunny Fox" })).toBeInTheDocument();
    expect(store.getState().user).toEqual({});
    // They chose this: nobody is told they were logged out
    await new Promise((later) => setTimeout(later, 150));
    expect(screen.queryByText(/logged out|signed out/i)).not.toBeInTheDocument();
  });

  it.each([true, false])("the home page asks for names next time only if the device remembers (%s)", async (remembers) => {
    const { store } = open({ remembers });
    await title("Hi, Brave Otter!");
    await press("Start writing");
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));

    expect(deviceKnowsAKid()).toBe(remembers);
  });

  it("says what to do if the names can't be loaded afterwards", async () => {
    let started = false;
    open({
      kids: [OTTER, FOX],
      respond: (config) => {
        if (config.url === "/auth/start") started = true;
        return started && config.url === "/auth/device" ? 500 : undefined;
      },
    });
    await title("Hi, Brave Otter and Sunny Fox!");
    await press("Start writing");

    expect(await screen.findByRole("alert")).toHaveTextContent("You're set up. Close this and open it again to see your names.");
  });
});

describe("the one box", () => {
  const toBox = async () => {
    await userEvent.click((await screen.findAllByRole("button", { name: "Sign in" }))[0]);
    await userEvent.click(await screen.findByRole("button", { name: "I'm a kid" }));
  };
  const type = async (code: string) => {
    await userEvent.type(box(), code);
    await press("Next");
  };

  it("is where I'm a kid goes, with one coral button and the small ways under it", async () => {
    open({ route: "/" });
    await toBox();

    expect(await title("Type your code")).toHaveFocus();
    expect(screen.getByRole("heading", { level: 2 })).toHaveAccessibleDescription("It is from your grown-up, or on your badge.");
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelectorAll(".paper-btn--action")).toHaveLength(1);
    expect(screen.getByText("No code? Ask your grown-up.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I have a number" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I use Google" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I have my badge" })).not.toBeInTheDocument();
  });

  it("empty: says so, with the keyboard on the box", async () => {
    const { sent } = open({ route: "/" });
    await toBox();
    await press("Next");

    expect(box()).toHaveFocus();
    expect(box()).toHaveAccessibleDescription("Type your code first.");
    expect(sent("/auth/start/look")).toEqual([]);
  });

  it("takes a start code, lowercase and with a space", async () => {
    const { sent } = open({ route: "/" });
    await toBox();
    await type("kmtr 4827");

    await title("Hi, Brave Otter!");
    expect(sent("/auth/start/look")).toEqual([{ code: "kmtr 4827" }]);
    expect(sent("/auth/class")).toEqual([]);
  });

  it("takes a badge's code too, and goes on to the names", async () => {
    open({
      route: "/",
      respond: (config) =>
        config.url === "/auth/start/look"
          ? { status: 401, data: { message: REFUSED } }
          : config.url === "/auth/class"
            ? { status: 200, data: { kids: [OTTER, FOX] } }
            : undefined,
    });
    await toBox();
    await type("BCDF2345");

    expect(await screen.findByText("Tap your name")).toHaveFocus();
  });

  it("says who is signed in before a badge lets someone else in, and lets them stay", async () => {
    const badge = {
      user: { id: "g-9", firstName: "Maya", role: "googleStudent", isAdmin: false },
      respond: (config: { url?: string }) =>
        config.url === "/auth/start/look"
          ? { status: 401, data: { message: REFUSED } }
          : config.url === "/auth/class"
            ? { status: 200, data: { kids: [OTTER, FOX] } }
            : undefined,
    };
    const { store, sent } = open(badge as never);
    await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
    const box = await screen.findByRole("textbox", { name: "Hi, Brave Otter! Type your secret words" });
    expect(box).toHaveAccessibleDescription("Maya is signed in here now. They will be signed out, and words they didn't send will be gone.");

    await press("Stay as Maya");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent("/auth/kid")).toEqual([]);
    expect(store.getState().user.id).toBe("g-9");
  });

  it("signs out whoever was here as a badge lets someone else in", async () => {
    let inNow = false;
    const { store } = open({
      user: { id: "g-9", firstName: "Maya", role: "googleStudent", isAdmin: false },
      respond: (config) => {
        if (config.url === "/auth/start/look") return { status: 401, data: { message: REFUSED } };
        if (config.url === "/auth/class") return { status: 200, data: { kids: [OTTER, FOX] } };
        if (config.url === "/auth/kid") {
          inNow = true;
          return 200;
        }
        if (config.url === "/Login" && inNow)
          return { status: 200, data: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false, loginAge: 1 } };
        return undefined;
      },
    });
    store.dispatch({ type: "FETCH_ALL", payload: [{ _id: "s1", title: "day1" }] as never });
    await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
    await userEvent.type(await screen.findByRole("textbox", { name: /secret words/ }), "milk flag bump");
    await press("Switch to Brave Otter");

    // While the last question is up, nobody here is Maya any more
    expect(await screen.findByText("Is this your family's computer or tablet?")).toBeInTheDocument();
    expect(store.getState().user.id).toBeUndefined();
    expect(store.getState().usersentences).toEqual([]);
    await press("No, it's at school or a library");
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
  });

  // Slow internet: the pop-up is closed before the server says yes
  it("lets the kid in when the pop-up was closed while their words were sent", async () => {
    let yes = () => {};
    let inNow = false;
    const { store } = open({
      respond: (config) => {
        if (config.url === "/auth/start/look") return { status: 401, data: { message: REFUSED } };
        if (config.url === "/auth/class") return { status: 200, data: { kids: [OTTER, FOX] } };
        if (config.url === "/auth/kid")
          return new Promise((done) => {
            yes = () => {
              inNow = true;
              done(200);
            };
          }) as never;
        if (config.url === "/Login" && inNow)
          return { status: 200, data: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false, loginAge: 1 } };
        return undefined;
      },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
    await userEvent.type(await screen.findByRole("textbox", { name: /secret words/ }), "milk flag bump");
    await press("Start writing");
    await press("Close");
    yes();
    await waitFor(() => expect(store.getState().user.id).toBe("kid-1"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has no question for a kid who types their own badge", async () => {
    open({
      user: { id: "kid-1", firstName: "Brave Otter", role: "kid", isAdmin: false },
      respond: (config) =>
        config.url === "/auth/start/look"
          ? { status: 401, data: { message: REFUSED } }
          : config.url === "/auth/class"
            ? { status: 200, data: { kids: [OTTER, FOX] } }
            : undefined,
    });
    await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
    expect(await screen.findByRole("button", { name: "Start writing" })).toBeInTheDocument();
    expect(screen.queryByText(/is signed in here now/)).not.toBeInTheDocument();
  });

  it("has one answer for a code that is neither, tied to the box, and keeps it", async () => {
    open({
      route: "/",
      respond: (config) =>
        config.url === "/auth/start/look"
          ? { status: 401, data: { message: REFUSED } }
          : config.url === "/auth/class"
            ? { status: 404, data: { message: "No family has that code. Check it, then try again." } }
            : undefined,
    });
    await toBox();
    await type("WRONG123");

    expect(await screen.findByRole("alert")).toHaveTextContent(REFUSED);
    expect(box()).toHaveValue("WRONG123");
    expect(box()).toBeInvalid();
    expect(box()).toHaveAccessibleDescription(REFUSED);
  });
});
