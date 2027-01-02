import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router";
import NavbarComp from "./NavbarComp";
import { renderWithApp, type Outcome } from "../test/testUtils";
import { getFeatures } from "../actions/features";
import { checkSession } from "../actions/user";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";

// Going to /login directly (an old bookmark, or typing the address) must open
// the sign-in pop-up over the home page, like the navbar's Login link does,
// instead of showing an empty page. Pages can open the same pop-up: About's
// "Join Us!" and MyPage's "Sign in", for visitors who aren't signed in.

// The app loads each page's code on demand. In a busy test run that can take
// over a second, longer than the tests wait for the page, so load it up front.
beforeAll(() =>
  Promise.all([
    import("../pages/About"),
    import("../pages/Login"),
    import("../pages/MyPage"),
    import("../pages/Collection"),
    import("../pages/Write"),
    import("../pages/MyKids"),
    import("../pages/Frame"),
  ])
);

beforeEach(() => {
  // A pretend Google sign-in script, for the pop-up's button
  vi.stubGlobal("google", {
    accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), prompt: vi.fn() } },
  });
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Shows the current address
const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

describe("NavbarComp", () => {
  it("opens the sign-in pop-up over the home page when visiting /login", async () => {
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      { route: "/login", respond: () => 401 }
    );

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
  });

  it("opens the sign-in pop-up from About's Join Us! when not signed in, staying on About", async () => {
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      { route: "/about", respond: () => 401 }
    );

    await userEvent.click(await screen.findByRole("link", { name: "Join Us!" }));

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/about$/);
  });

  it("opens the sign-in pop-up from My sentences' Sign in button when not signed in", async () => {
    renderWithApp(<NavbarComp />, { route: "/MySentences", respond: () => 401 });

    await userEvent.click(
      await within(await screen.findByRole("main")).findByRole("button", { name: "Sign in" })
    );

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
  });
});

// The main links, the account button and its menu, and the pages' addresses

const maya = { id: "g-maya", firstName: "Maya", lastName: "Rivera", isAdmin: false };

// Draw the nav bar (and the page under it) at `route`
// `logOut` is what the server says to each Log out (200 unless a test says)
const renderNav = (route: string, user: object = {}, logOut: () => Outcome | Promise<Outcome> = () => 200) =>
  renderWithApp(
    <>
      <NavbarComp />
      <Where />
    </>,
    {
      route,
      state: { user },
      respond: (config) => {
        // (a login made in the test is brand new, as the server says)
        if (config.url === "/Login") return Object.keys(user).length ? { status: 200, data: { ...user, loginAge: 0 } } : 401;
        if (config.url === "/Logout") return logOut();
        return { status: 200, data: [] };
      },
    }
  );

// What the logging-out cover lies over: the footer, the skip link, the logo,
// the main links, the account button and the page
const underTheCover = (account: string) => [
  screen.getByRole("contentinfo"),
  screen.getByRole("link", { name: "Skip the menu" }),
  screen.getByRole("link", { name: "Show ME: home" }),
  screen.getByRole("navigation", { name: "Main" }),
  screen.getByRole("button", { name: account }),
  screen.getByRole("main"),
];

// The top bar's quiet status line, for screen readers
const status = () => within(screen.getByRole("banner", { hidden: true })).getByRole("status", { hidden: true });

const mainLinks = () =>
  within(screen.getByRole("navigation", { name: "Main" }))
    .getAllByRole("link")
    .map((link) => `${link.textContent} ${link.getAttribute("href")}`);

describe("the nav bar's links", () => {
  it("a signed-in student gets Home, My sentences and Gallery", () => {
    renderNav("/", maya);

    expect(mainLinks()).toEqual(["Home /", "My sentences /MySentences", "Gallery /Gallery"]);
  });

  it("a teacher also gets Teacher", () => {
    renderNav("/", { ...maya, isAdmin: true });

    expect(mainLinks()).toEqual([
      "Home /",
      "My sentences /MySentences",
      "Gallery /Gallery",
      "Teacher /admin",
    ]);
  });

  it("a visitor gets Home (for the phone's bar), Gallery and About, and a Sign in button", async () => {
    renderNav("/", {});

    expect(mainLinks()).toEqual(["Home /", "Gallery /Gallery", "About /about"]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveClass("paper-nav__phone-only");

    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" }));
    // The pop-up (the Welcome page under it has a sign-in button of its own)
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  // The Welcome page has its own big "Sign in with Google", the one coral
  // button there: the top bar's Sign in is an outline on that page only
  it("makes the top Sign in quiet on the home page, and coral everywhere else", () => {
    const home = renderNav("/", {});
    expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toHaveClass(
      "paper-nav__signin--quiet"
    );
    home.unmount();

    renderNav("/Gallery", {});
    expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).not.toHaveClass(
      "paper-nav__signin--quiet"
    );
  });

  it("marks the page you're on", async () => {
    renderNav("/Gallery", maya);

    expect(screen.getByRole("link", { name: "Gallery" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("the logo leads home", () => {
    renderNav("/Gallery", maya);

    expect(screen.getByRole("link", { name: "Show ME: home" })).toHaveAttribute("href", "/");
  });

  // On a phone the links are a bar along the bottom; the Write page hides it
  // (the keyboard needs the room) and gives its space back
  it("steps the phone's bar aside on the Write page only", async () => {
    renderNav("/Write", maya);
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(nav).toHaveClass("paper-nav__links--away");
    expect(screen.getByRole("main")).toHaveClass("paper-page--full");

    await userEvent.click(within(nav).getByRole("link", { name: "Gallery" }));

    expect(nav).not.toHaveClass("paper-nav__links--away");
    expect(screen.getByRole("main")).not.toHaveClass("paper-page--full");
  });

  // On a wide screen this box grows, so the footer after it sits at the
  // window's bottom on a short page (paper.css finds it by this class)
  it("puts the top bar and the page in one box with a class of ours", () => {
    renderNav("/MyKids", maya);
    const page = screen.getByRole("main");
    const shell = page.parentElement;

    expect(shell).toHaveClass("paper-shell");
    expect(shell).toContainElement(screen.getByRole("banner"));
  });
});

// On a phone the links are a bar fixed to the screen's foot. It tells the page
// how tall it is (the page keeps that much room under its last line, and
// whatever the keyboard moves to scrolls clear of it), and when it would cover
// over a third of the window it sits at the end of the page instead
describe("the phone's bar", () => {
  let measure: () => void = () => {};
  let watching: ResizeObserverOptions | undefined;
  let barHeight = 0;
  let phone = true;

  beforeEach(() => {
    barHeight = 0;
    phone = true;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe(_: Element, options?: ResizeObserverOptions) {
          watching = options;
        }
        disconnect() {}
      }
    );
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: phone && query.includes("max-width: 767.98px") }));
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 640);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.matches("nav.paper-nav__links") ? barHeight : 0;
      return { height, width: 0, top: 0, left: 0, bottom: height, right: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty("--paper-bar-h");
  });

  const barSays = () => document.documentElement.style.getPropertyValue("--paper-bar-h");
  const resize = (height: number) => {
    barHeight = height;
    act(() => measure());
  };

  it("tells the page how tall it is, and changes when it does", () => {
    renderNav("/", maya);
    const nav = screen.getByRole("navigation", { name: "Main" });

    resize(92);
    expect(barSays()).toBe("92px");
    resize(140);
    expect(barSays()).toBe("140px");
    expect(nav).not.toHaveClass("paper-nav__links--tall");
  });

  // An iPhone's home-bar gap is padding, which can change without the words
  // moving: the bar's whole box is watched, not just its inside
  // Turning a phone can move a focused bar link to the page's end: follow it
  it("keeps a focused link in sight when the bar moves to the page's end", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    vi.stubGlobal("innerHeight", 320);
    renderNav("/", maya);
    const gallery = screen.getByRole("link", { name: "Gallery" });

    resize(92);
    expect(scrolled).not.toHaveBeenCalled();
    act(() => gallery.focus());
    resize(150);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.contexts[0]).toBe(gallery);
    expect(scrolled).toHaveBeenCalledWith({ block: "center" });
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("watches its whole box, padding too", () => {
    renderNav("/", maya);
    expect(watching).toEqual({ box: "border-box" });
  });

  it("sits at the end of the page when it is over a third of the window, and comes back when it fits", () => {
    vi.stubGlobal("innerHeight", 320);
    renderNav("/", maya);
    const nav = screen.getByRole("navigation", { name: "Main" });

    resize(150);
    expect(nav).toHaveClass("paper-nav__links--tall");
    expect(barSays()).toBe("150px");

    resize(92);
    expect(nav).not.toHaveClass("paper-nav__links--tall");
  });

  // iPhone Safari's toolbar shows and hides as the page scrolls, and the
  // window's height changes with it: that mustn't flip the bar
  it("measures against the tallest the window has been at this width", () => {
    vi.stubGlobal("innerHeight", 375);
    renderNav("/", maya);
    const nav = screen.getByRole("navigation", { name: "Main" });

    resize(110);
    vi.stubGlobal("innerHeight", 320);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(nav).not.toHaveClass("paper-nav__links--tall");

    // Turning the phone is a new width, so it starts over
    vi.stubGlobal("innerWidth", 667);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(nav).toHaveClass("paper-nav__links--tall");
  });

  it("says nothing on a wide screen, where the links are at the top", () => {
    phone = false;
    renderNav("/", maya);

    resize(400);
    expect(barSays()).toBe("");
    expect(screen.getByRole("navigation", { name: "Main" })).not.toHaveClass("paper-nav__links--tall");
  });

  it("says nothing while the Write page hides it, and speaks up once it's back", async () => {
    renderNav("/Write", maya);
    resize(92);
    expect(barSays()).toBe("");

    await userEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Gallery" }));
    resize(92);
    expect(barSays()).toBe("92px");
  });

  it("takes its word back when the nav bar goes away", () => {
    const { unmount } = renderNav("/", maya);
    resize(92);

    unmount();
    expect(barSays()).toBe("");
  });

  // A teacher's four links get the narrow phones' smaller words on a bit
  // wider phones too (paper.css finds the bar by this class)
  it("marks a teacher's bar of four links, and no one else's", () => {
    const { unmount } = renderNav("/", { ...maya, isAdmin: true });
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveClass("paper-nav__links--four");
    unmount();

    renderNav("/", maya);
    expect(screen.getByRole("navigation", { name: "Main" })).not.toHaveClass("paper-nav__links--four");
  });
});

// On a phone the main links are the bar at the screen's foot, so in the page
// they come after it: Tab and a screen reader go top bar, page, then bar
describe("the phone's Tab order", () => {
  let phone = true;
  let changed: () => void = () => {};
  let watched: Element[] = [];

  beforeEach(() => {
    phone = true;
    watched = [];
    vi.stubGlobal("matchMedia", (query: string) => ({
      get matches() {
        return phone && query.includes("max-width: 767.98px");
      },
      addEventListener: (_: string, listener: () => void) => {
        if (query.includes("max-width: 767.98px")) changed = listener;
      },
      removeEventListener: () => {},
    }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(element: Element) {
          watched.push(element);
        }
        disconnect() {}
      }
    );
  });

  const nav = () => screen.getByRole("navigation", { name: "Main" });
  const turn = (toPhone: boolean) => {
    phone = toPhone;
    act(() => changed());
  };
  const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("puts the bar after the page on a phone", () => {
    renderNav("/Gallery", maya);
    expect(screen.getByRole("banner")).not.toContainElement(nav());
    expect(after(screen.getByRole("main"), nav())).toBe(true);
    expect(after(screen.getByRole("button", { name: "Account: Maya Rivera" }), screen.getByRole("main"))).toBe(true);
  });

  it("keeps it in the top bar on a wide screen, as before", () => {
    phone = false;
    renderNav("/Gallery", maya);
    expect(screen.getByRole("banner")).toContainElement(nav());
  });

  it("moves it when the window crosses the phone's edge, keeping the keyboard on the same link", () => {
    phone = false;
    renderNav("/Gallery", maya);
    act(() => within(nav()).getByRole("link", { name: "My sentences" }).focus());

    turn(true);
    expect(screen.getByRole("banner")).not.toContainElement(nav());
    expect(within(nav()).getByRole("link", { name: "My sentences" })).toHaveFocus();

    turn(false);
    expect(screen.getByRole("banner")).toContainElement(nav());
    expect(within(nav()).getByRole("link", { name: "My sentences" })).toHaveFocus();
  });

  it("leaves the keyboard alone when a move finds it elsewhere", () => {
    phone = false;
    renderNav("/Gallery", maya);
    const account = screen.getByRole("button", { name: "Account: Maya Rivera" });
    act(() => account.focus());

    turn(true);
    expect(account).toHaveFocus();
  });

  it("measures the bar where it's drawn now", () => {
    phone = false;
    renderNav("/Gallery", maya);
    turn(true);
    expect(watched.at(-1)).toBe(nav());
  });

  // (A teacher's Teacher link goes with the session; the others stay as a
  // visitor's links)
  it("sends the keyboard to Sign in when a bar link had it and went with the session", async () => {
    const { store } = renderNav("/MySentences", { ...maya, isAdmin: true });
    within(nav()).getByRole("link", { name: /Teacher/ }).focus();
    act(() => {
      store.dispatch({ type: "LOGOUT" });
    });

    await waitFor(() =>
      expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toHaveFocus()
    );
  });
});

// A keyboard user can jump past the top bar's links (WCAG 2.4.1)
describe("the Skip the menu link", () => {
  it("is the first link, and a press moves the keyboard to the page without changing the address", async () => {
    renderNav("/Gallery", maya);
    const skip = screen.getAllByRole("link")[0];
    expect(skip).toHaveAccessibleName("Skip the menu");
    expect(skip).toHaveAttribute("href", "#main");

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main");
    // Not focusable until the skip, so a click on blank space still leaves
    // the keyboard on the page as before
    expect(main).not.toHaveAttribute("tabindex");

    // false: the link's own jump (which adds #main to the address) was stopped
    expect(fireEvent.click(skip)).toBe(false);
    expect(main).toHaveFocus();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/Gallery$/);

    // Leaving the page's box takes the focus stop away again
    fireEvent.blur(main);
    expect(main).not.toHaveAttribute("tabindex");
  });
});

describe("the account button", () => {
  it("shows the first and last initial, and opens a menu with the name, About and Log out", async () => {
    renderNav("/", maya);
    const button = screen.getByRole("button", { name: "Account: Maya Rivera" });

    expect(button).toHaveTextContent("MR");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();

    await userEvent.click(button);

    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Maya Rivera")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  // What the browser keeps between visits is only the last name's first
  // letter (persistConfig.ts): before the server answers, the button looks
  // the same
  it("shows the same initials from what the browser kept, before the server answers", () => {
    renderNav("/", { ...maya, lastName: "R" });

    expect(screen.getByRole("button", { name: "Account: Maya R" })).toHaveTextContent("MR");
  });

  it("shows one initial for someone without a last name", () => {
    renderNav("/", { id: "g-zoe", firstName: "Zoe" });

    expect(screen.getByRole("button", { name: "Account: Zoe" })).toHaveTextContent(/^Z$/);
  });

  it("closes on Escape (keeping the keyboard on the button) and on a press elsewhere", async () => {
    const user = userEvent.setup();
    renderNav("/", maya);
    const button = screen.getByRole("button", { name: "Account: Maya Rivera" });

    await user.click(button);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    await user.click(button);
    await user.click(screen.getByTestId("where"));
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
  });

  it("About closes the menu and opens the page, keeping the keyboard on the button", async () => {
    renderNav("/", maya);
    const button = screen.getByRole("button", { name: "Account: Maya Rivera" });

    await userEvent.click(button);
    await userEvent.click(screen.getByRole("link", { name: "About" }));

    expect(screen.getByTestId("where")).toHaveTextContent(/^\/about$/);
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("closes when the keyboard tabs out of it", async () => {
    const user = userEvent.setup();
    renderNav("/", maya);
    const button = screen.getByRole("button", { name: "Account: Maya Rivera" });

    await user.click(button);
    await user.tab({ shift: true }); // back to the Gallery link

    expect(screen.getByRole("link", { name: "Gallery" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("Log out signs the student out and goes home", async () => {
    const { store } = renderNav("/Gallery", maya);

    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(store.getState().user).toEqual({}));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  // The cover's "Logging out..." is only seen, so a quiet status line in the
  // top bar says it for screen readers too, then says it's done
  it("says Logging out... to screen readers while it works", async () => {
    let answer: (o: Outcome) => void = () => {};
    renderNav("/Gallery", maya, () => new Promise<Outcome>((done) => (answer = done)));
    const status = within(screen.getByRole("banner")).getByRole("status");
    expect(status).toHaveTextContent(/^(Loading)?$/);

    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(status).toHaveTextContent(/^Logging out\.\.\.$/));

    answer(200);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    // A moment after the keyboard moves to Sign in
    await waitFor(() =>
      expect(within(screen.getByRole("banner")).getByRole("status")).toHaveTextContent(/^You're logged out\.$/)
    );
  });

  it.each(["/", "/Gallery"])("says You're logged out. once Log out works, starting from %s", async (route) => {
    renderNav(route, maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
  });

  // The account button went away: the keyboard goes to Sign in, in its place
  it.each(["/", "/Gallery"])("puts the keyboard on Sign in once Log out works, starting from %s", async (route) => {
    renderNav(route, maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    const signIn = await within(screen.getByRole("banner")).findByRole("button", { name: "Sign in" });
    await waitFor(() => expect(signIn).toHaveFocus());
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
  });

  it("says nothing about logging out to someone who signs in right after", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { store } = renderNav("/Gallery", maya);
      await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
      await userEvent.click(screen.getByRole("button", { name: "Log out" }));
      const signIn = await within(screen.getByRole("banner")).findByRole("button", { name: "Sign in" });
      await waitFor(() => expect(signIn).toHaveFocus());

      // Signed in again before "You're logged out." was said
      act(() => {
        store.dispatch({ type: "FIND_USER", payload: maya });
        store.dispatch({ type: "LET_IN", payload: maya.id }); // a sign-in here: brand new
      });
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(status()).toHaveTextContent(/^$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says nothing about logging out once Sign in is pressed right after", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderNav("/Gallery", maya);
      await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
      await userEvent.click(screen.getByRole("button", { name: "Log out" }));
      const signIn = await within(screen.getByRole("banner")).findByRole("button", { name: "Sign in" });
      await waitFor(() => expect(signIn).toHaveFocus());

      // The sign-in pop-up opens before "You're logged out." was said
      fireEvent.click(signIn);
      expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(status()).toHaveTextContent(/^$/);
    } finally {
      vi.useRealTimers();
    }
  });

  // The server says nobody is signed in: the session had already run out
  it("counts a log-out the server answers with 401 as logged out", async () => {
    const { store } = renderNav("/Gallery", maya, () => 401);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(store.getState().user).toEqual({});
    const signIn = within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" });
    await waitFor(() => expect(signIn).toHaveFocus());
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // An old failure must not greet the next person to sign in on this device
  it("shows no old failure to whoever signs in next", async () => {
    const { store } = renderNav("/Gallery", maya, () => 500);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    // Some other request finds the session over (the 401 handler signs them out)
    act(() => {
      store.dispatch({ type: "LOGOUT" });
    });
    act(() => {
      store.dispatch({ type: "FIND_USER", payload: { ...maya, id: "g-sam", firstName: "Sam" } });
      store.dispatch({ type: "LET_IN", payload: "g-sam" }); // a sign-in here: brand new
    });
    expect(screen.getByRole("button", { name: "Account: Sam Rivera" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("goes quiet 10 seconds after You're logged out.", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderNav("/Gallery", maya);
      await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
      await userEvent.click(screen.getByRole("button", { name: "Log out" }));
      await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));

      await act(() => vi.advanceTimersByTimeAsync(9_000));
      expect(status()).toHaveTextContent(/^You're logged out\.$/);
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(status()).toHaveTextContent(/^$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes quiet as soon as someone signs in again", async () => {
    const { store } = renderNav("/Gallery", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));

    act(() => {
      store.dispatch({ type: "FIND_USER", payload: maya });
    });
    // (It may say "Loading" while their home page loads)
    expect(status()).not.toHaveTextContent(/logged out/);
  });

  it("stops its 10-second wait when the top bar goes away", async () => {
    const set = vi.spyOn(window, "setTimeout");
    const clear = vi.spyOn(window, "clearTimeout");
    try {
      const { unmount } = renderNav("/Gallery", maya);
      await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
      await userEvent.click(screen.getByRole("button", { name: "Log out" }));
      await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
      // The wait starts a moment after the words show (an effect), so on a
      // slow machine it may not be there yet
      const wait = await waitFor(() => {
        const at = set.mock.calls.findIndex(([, ms]) => ms === 10_000);
        expect(at).toBeGreaterThan(-1);
        return at;
      });

      unmount();
      expect(clear).toHaveBeenCalledWith(set.mock.results[wait].value);
    } finally {
      set.mockRestore();
      clear.mockRestore();
    }
  });

  // Only a Log out someone pressed: a visitor, or a session that was already
  // over when the page opened, hears nothing
  it("says nothing to someone who didn't log out", async () => {
    renderNav("/Gallery");
    await screen.findByRole("button", { name: "Sign in" });
    expect(status()).toHaveTextContent(/^$/);
  });

  // The cover's own "Logging out..." and its spinner's picture are hidden
  // from screen readers: the status line already says it, once
  it("hides the cover's box from screen readers, over a page that's loading", async () => {
    let answer: (o: Outcome) => void = () => {};
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route: "/Gallery",
        state: { user: maya },
        respond: (config) => {
          if (config.url === "/Login") return { status: 200, data: maya };
          if (config.url === "/Logout") return new Promise<Outcome>((done) => (answer = done));
          // The Gallery keeps its own Loading cover up
          if (config.url === "/Collections") return new Promise<Outcome>(() => {});
          return { status: 200, data: [] };
        },
      }
    );
    const pageCover = await waitFor(() => {
      const cover = screen.getByRole("main").querySelector("._loading_overlay_overlay");
      expect(cover).not.toBeNull();
      return cover!;
    });
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(status()).toHaveTextContent(/^Logging out\.\.\.$/));

    const cover = document.querySelector(".paper-shell > ._loading_overlay_overlay");
    expect(cover).toHaveAttribute("aria-hidden", "true");
    // The page's cover hides its own box (the status line says "Loading")
    expect(pageCover).toHaveAttribute("aria-hidden", "true");
    answer(200);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
  });

  // Under the cover nothing can be reached: not with Tab, not with a press,
  // not by a screen reader. The status line stays, so it can still speak.
  it("puts everything under the cover out of reach while it works, then gives it back", async () => {
    let answer: (o: Outcome) => void = () => {};
    renderNav("/Gallery", maya, () => new Promise<Outcome>((done) => (answer = done)));
    const parts = underTheCover("Account: Maya Rivera");
    const status = within(screen.getByRole("banner")).getByRole("status");
    for (const part of parts) expect(part.closest("[inert]")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(status).toHaveTextContent(/^Logging out\.\.\.$/));
    for (const part of parts) expect(part.closest("[inert]")).not.toBeNull();
    expect(status.closest("[inert]")).toBeNull();

    answer(200);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(document.querySelectorAll("[inert]")).toHaveLength(0);
  });

  it("gives everything back when logging out fails", async () => {
    let answer: (o: Outcome) => void = () => {};
    renderNav("/Gallery", maya, () => new Promise<Outcome>((done) => (answer = done)));
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(document.querySelectorAll("[inert]").length).toBeGreaterThan(0));

    answer(500);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(document.querySelectorAll("[inert]")).toHaveLength(0);
  });

  // The menu closed when Log out was pressed, so the keyboard goes back to
  // the account button, which also reads out what went wrong
  it("puts the keyboard back on the account button when logging out fails, pointing at the message", async () => {
    renderNav("/Gallery", maya, () => 500);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    const alert = await screen.findByRole("alert");
    const account = screen.getByRole("button", { name: "Account: Maya Rivera" });
    await waitFor(() => expect(account).toHaveFocus());
    expect(account).toHaveAccessibleDescription(alert.textContent!);
  });

  it("leaves the keyboard where it went after that, even when the top bar draws again", async () => {
    renderNav("/Gallery", maya, () => 500);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    const account = screen.getByRole("button", { name: "Account: Maya Rivera" });
    await waitFor(() => expect(account).toHaveFocus());

    // Going to a page moves the keyboard there and draws the top bar again
    await userEvent.click(screen.getByRole("link", { name: "Gallery" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/Gallery$/));
    expect(account).not.toHaveFocus();
  });

  // The server cancels the login and deletes its cookie. If it never got the
  // message, the student is still signed in: saying "logged out" would leave
  // the next person on a shared computer signed in as them after a reload.
  it.each([
    ["the server can't be reached", "offline" as const],
    ["the server fails", 500],
  ])("says so and keeps the student signed in when %s, and Log out works when tried again", async (_why, answer) => {
    let down = true;
    const { store } = renderNav("/Gallery", maya, () => (down ? answer : 200));

    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't log you out. Check your internet, then press Log out again."
    );
    expect(store.getState().user).toEqual(maya);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/Gallery$/);
    expect(screen.getByRole("button", { name: "Account: Maya Rivera" })).toBeInTheDocument();

    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(store.getState().user).toEqual({}));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

// A page's "Loading..." cover is only seen: the top bar's status line says
// "Loading" while one is up. "Logging out..." and "You're logged out." come
// first, so a page loading then doesn't cut them off.
// A 401 on any request signs the person out here (the 401 handler in
// api/interceptors.ts): the account button goes away. If it had the
// keyboard, the keyboard goes to Sign in, in its place, not to the page's body.
describe("the keyboard, when what it was on goes away", () => {
  const topSignIn = () => within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" });
  const signOutHere = (store: { dispatch: (action: { type: string }) => unknown }) =>
    act(() => {
      store.dispatch({ type: "LOGOUT" });
    });

  it("goes to Sign in when the account button had it", async () => {
    const { store } = renderNav("/Gallery", maya);
    screen.getByRole("button", { name: "Account: Maya Rivera" }).focus();
    signOutHere(store);

    await waitFor(() => expect(topSignIn()).toHaveFocus());
  });

  it("goes to Sign in when Log out had it, in the open menu", async () => {
    const { store } = renderNav("/Gallery", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    screen.getByRole("button", { name: "Log out" }).focus();
    signOutHere(store);

    await waitFor(() => expect(topSignIn()).toHaveFocus());
  });

  it("goes to Sign in when the keyboard left the account button and came straight back", async () => {
    const { store } = renderNav("/Gallery", maya);
    const account = screen.getByRole("button", { name: "Account: Maya Rivera" });
    account.focus();
    // Shift+Tab, then Tab, quicker than the check that forgets what it left
    within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Gallery" }).focus();
    account.focus();
    await new Promise((done) => setTimeout(done, 20));
    signOutHere(store);

    await waitFor(() => expect(topSignIn()).toHaveFocus());
  });

  it("isn't left on the page's body when a main link had it", async () => {
    const { store } = renderNav("/MySentences", maya);
    within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Gallery" }).focus();
    signOutHere(store);

    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(screen.getByRole("banner")).toContainElement(document.activeElement as HTMLElement);
  });

  it("isn't moved when the session ends before anyone touches anything", async () => {
    const { store } = renderNav("/Gallery", maya);
    signOutHere(store);

    expect(topSignIn()).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it("stays put when a mouse click on the page took it off the account button first", async () => {
    const { store } = renderNav("/Gallery", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("main"));
    // The menu closed; the keyboard is on the page's body, put there by the click
    expect(document.body).toHaveFocus();
    signOutHere(store);

    expect(topSignIn()).toBeInTheDocument();
    await new Promise((done) => setTimeout(done, 50));
    expect(topSignIn()).not.toHaveFocus();
  });

  it("stays put when a mouse click on the page closed the menu while one of its items had it", async () => {
    const { store } = renderNav("/Gallery", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    screen.getByRole("button", { name: "Log out" }).focus();
    // The press closes the menu, so its item goes while it has the keyboard
    await userEvent.click(screen.getByRole("main"));
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    signOutHere(store);

    expect(topSignIn()).toBeInTheDocument();
    await new Promise((done) => setTimeout(done, 50));
    expect(topSignIn()).not.toHaveFocus();
  });

  it("stays put when a mouse press on the top bar's blank space closed the menu while one of its items had it", async () => {
    const { store } = renderNav("/Gallery", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    screen.getByRole("button", { name: "Log out" }).focus();
    await userEvent.click(screen.getByRole("banner"));
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    signOutHere(store);

    expect(topSignIn()).toBeInTheDocument();
    await new Promise((done) => setTimeout(done, 50));
    expect(topSignIn()).not.toHaveFocus();
  });

  it("stays put when Tab took it from the bar into the page", async () => {
    const { store } = renderNav("/Gallery", maya);
    const account = screen.getByRole("button", { name: "Account: Maya Rivera" });
    account.focus();
    const out = document.createElement("button");
    screen.getByRole("main").append(out);
    out.focus();
    signOutHere(store);

    expect(out).toHaveFocus();
    out.remove();
  });

  it("goes back to Sign in when the pop-up opened from Sign in closes, as before", async () => {
    renderNav("/Gallery");
    await userEvent.click(topSignIn());
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(topSignIn()).toHaveFocus();
  });

  it("goes back to Join Us! when the pop-up opened from About closes, as before", async () => {
    renderNav("/about");
    const join = await screen.findByRole("link", { name: "Join Us!" });
    await userEvent.click(join);
    const dialog = await screen.findByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true })); // Escape

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(join).toHaveFocus();
  });
});

describe("the keyboard, after signing in through the pop-up", () => {
  const otter = { id: "kid-1", firstName: "Brave Otter", role: "kid" as const, isAdmin: false };
  // A visitor on a device that knows Brave Otter. Tapping the name signs
  // them in; from then on the server knows them.
  const renderVisitor = (route: string) => {
    let signedIn = false;
    return renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route,
        state: { user: {}, features: { senseHighlights: false, senseCoach: false, classCodes: true } },
        respond: (config) => {
          if (config.url === "/Login") return signedIn ? { status: 200, data: { ...otter, loginAge: 0 } } : 401;
          if (config.url === "/auth/device")
            return { status: 200, data: { kids: [{ id: otter.id, name: otter.firstName, private: false }] } };
          // One sentence, so the Gallery shows Scribbles' invite
          if (config.url === "/Collections")
            return {
              status: 200,
              data: [{ _id: "s1", tell: "t1", show: "The rain drummed.", approved: true, toRedo: false, createdAt: "2026-10-01T00:00:00.000Z", author: { firstName: "Ada" } }],
            };
          // Not at once, as on a real network: the pop-up waits with the
          // name button disabled
          if (config.url === "/auth/tap")
            return new Promise<Outcome>((done) =>
              setTimeout(() => {
                signedIn = true;
                done({ status: 200, data: { user: otter } });
              }, 50)
            );
          return { status: 200, data: [] };
        },
      }
    );
  };
  // Chromium drops the keyboard to the body when the focused button is
  // disabled (as the pop-up does while it signs someone in); test browsers
  // don't, so this does it for them
  const dropFocusWhenDisabled = () => {
    const watch = new MutationObserver(() => {
      const on = document.activeElement as HTMLButtonElement | null;
      if (on?.disabled) on.blur();
    });
    watch.observe(document.body, { attributes: true, attributeFilter: ["disabled"], subtree: true });
    return watch;
  };
  let watch: MutationObserver | undefined;
  afterEach(() => watch?.disconnect());
  const accountButton = () => within(screen.getByRole("banner")).getByRole("button", { name: "Account: Brave Otter" });

  it.each<[string, string, () => HTMLElement, string]>([
    ["Sign in", "/MySentences", () => within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" }), "/MySentences"],
    ["the frame page's own Sign in", "/Frame/s1", () => within(screen.getByRole("main")).getByRole("button", { name: "Sign in" }), "/Frame/s1"],
    ["the Gallery's Write one too", "/Gallery", () => screen.getByRole("button", { name: "Write one too" }), "/"],
  ])("goes to the account button after a kid signs in by keyboard, from %s", async (_name, route, opener, lands) => {
    renderVisitor(route);
    const open = await waitFor(opener);
    watch = dropFocusWhenDisabled();
    open.focus();
    await userEvent.keyboard("{Enter}");
    const name = await screen.findByRole("button", { name: /Brave Otter/ });
    name.focus();
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(accountButton()).toHaveFocus());
    // The next page can take a moment to open, so give a move time to show
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.getByTestId("where").textContent).toBe(lands);
  });

  it("scrolls the account button into sight, since a sign-in can open home part way down", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      renderVisitor("/Gallery");
      const open = await screen.findByRole("button", { name: "Write one too" });
      watch = dropFocusWhenDisabled();
      open.focus();
      await userEvent.keyboard("{Enter}");
      (await screen.findByRole("button", { name: /Brave Otter/ })).focus();
      await userEvent.keyboard("{Enter}");

      await waitFor(() => expect(accountButton()).toHaveFocus());
      const onAccount = focus.mock.contexts.findLastIndex((on) => on === accountButton());
      expect(focus.mock.calls[onAccount][0]?.preventScroll).toBeFalsy();
    } finally {
      focus.mockRestore();
    }
  });

  it("doesn't move the keyboard after a kid signs in with the mouse", async () => {
    // Test browsers count every focus as a keyboard one; here, as after a
    // mouse press in a real one, none is
    const matches = Element.prototype.matches;
    const byMouse = vi
      .spyOn(Element.prototype, "matches")
      .mockImplementation(function (this: Element, selector: string) {
        return selector === ":focus-visible" ? false : matches.call(this, selector);
      });
    try {
      renderVisitor("/MySentences");
      await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" }));
      watch = dropFocusWhenDisabled();
      await userEvent.click(await screen.findByRole("button", { name: /Brave Otter/ }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(accountButton()).toBeInTheDocument());
      expect(accountButton()).not.toHaveFocus();
    } finally {
      byMouse.mockRestore();
    }
  });
});

describe("the status line, after a sign-out nobody here asked for", () => {
  const ended = /^You were logged out\. Sign in again to keep going\.$/;
  // Signed in, with the app's check of who is signed in done (or not yet).
  // `page`: how the page's own requests are answered.
  const renderSignedIn = ({
    route = "/Gallery",
    checked = true,
    logOut = () => 200,
    page = () => ({ status: 200, data: [] }),
  }: {
    route?: string;
    checked?: boolean;
    logOut?: () => Outcome | Promise<Outcome>;
    page?: (url: string) => Outcome | Promise<Outcome>;
  } = {}) =>
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route,
        state: { user: maya, session: { checked, featuresAnswered: true } },
        respond: (config) => {
          if (config.url === "/Login") return { status: 200, data: maya };
          if (config.url === "/Logout") return logOut();
          return page(config.url ?? "");
        },
      }
    );
  // The server says it doesn't know them (a 401): the app signs them out here
  const signOutHere = (store: { dispatch: (action: { type: string }) => unknown }) =>
    act(() => {
      store.dispatch({ type: "LOGOUT" });
    });
  // Everything the status line said, in turn
  const listen = () => {
    const said: string[] = [];
    const watch = new MutationObserver(() => said.push(status().textContent ?? ""));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    return { said, stop: () => watch.disconnect() };
  };

  it("says so once, a moment after the keyboard goes to Sign in, then goes quiet after 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { store } = renderSignedIn();
      screen.getByRole("button", { name: "Account: Maya Rivera" }).focus();
      const heard = listen();
      signOutHere(store);

      await waitFor(() =>
        expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toHaveFocus()
      );
      await waitFor(() => expect(status()).toHaveTextContent(ended));
      expect(heard.said.filter((line) => ended.test(line))).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(9_000));
      expect(status()).toHaveTextContent(ended);
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(status()).toHaveTextContent(/^$/);
      heard.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says so when the keyboard was on the page, and isn't moved", async () => {
    const { store } = renderSignedIn();
    signOutHere(store);

    await waitFor(() => expect(status()).toHaveTextContent(ended));
    expect(document.body).toHaveFocus();
  });

  it("says it over a page's Loading, and not Loading in between", async () => {
    // The Gallery keeps its Loading cover up
    const { store } = renderSignedIn({ page: (url) => (url === "/Collections" ? new Promise<Outcome>(() => {}) : { status: 200, data: [] }) });
    await waitFor(() => expect(status()).toHaveTextContent(/^Loading$/));
    signOutHere(store);
    // Not "Loading" while the keyboard moves, then the new line
    expect(status()).toHaveTextContent(/^$/);

    await waitFor(() => expect(status()).toHaveTextContent(ended));
  });

  it("doesn't say it after Log out, which says its own", async () => {
    renderSignedIn();
    const heard = listen();
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
    heard.stop();
    expect(heard.said.some((line) => ended.test(line))).toBe(false);
  });

  it("says it when the server signs them out after a Log out that failed", async () => {
    const { store } = renderSignedIn({ logOut: () => "offline" });
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await screen.findByRole("alert");
    signOutHere(store);

    await waitFor(() => expect(status()).toHaveTextContent(ended));
  });

  it("says nothing when the site opens with an old session, even if a page hears first", async () => {
    // The check of who is signed in hasn't answered yet; the page's own
    // request answers 401 first
    const { store } = renderSignedIn({ checked: false });
    signOutHere(store);

    await waitFor(() => expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toBeInTheDocument());
    await new Promise((done) => setTimeout(done, 200));
    expect(status()).toHaveTextContent(/^$/);
  });

  it("says nothing when the app's own check of who is signed in answers 401 as the site opens", async () => {
    const { store } = renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route: "/Gallery",
        state: { user: maya, session: { checked: false, featuresAnswered: false } },
        respond: (config) => (config.url === "/Login" ? 401 : { status: 200, data: [] }),
      }
    );
    // The app's 401 rule, as in index.tsx
    const rule = setupInterceptors(store);
    try {
      await act(() => store.dispatch(checkSession()));
    } finally {
      API.interceptors.response.eject(rule);
    }

    expect(store.getState().session.checked).toBe(true);
    expect(store.getState().user).toEqual({});
    await new Promise((done) => setTimeout(done, 200));
    expect(status()).toHaveTextContent(/^$/);
  });

  it("goes quiet as soon as someone signs in again", async () => {
    const { store } = renderSignedIn();
    signOutHere(store);
    await waitFor(() => expect(status()).toHaveTextContent(ended));

    act(() => {
      store.dispatch({ type: "FIND_USER", payload: maya });
    });
    expect(status()).not.toHaveTextContent(/logged out/);
  });
});

describe("the status line while a page loads", () => {
  // The Gallery, with its sentences (and any Log out) held back until the
  // test answers
  const renderGallery = (user: object = {}) => {
    const held: { answer: (o: Outcome) => void; logOut: (o: Outcome) => void } = {
      answer: () => {},
      logOut: () => {},
    };
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route: "/Gallery",
        state: { user },
        respond: (config) => {
          if (config.url === "/Login") return Object.keys(user).length ? { status: 200, data: user } : 401;
          if (config.url === "/Logout") return new Promise<Outcome>((done) => (held.logOut = done));
          if (config.url === "/Collections") return new Promise<Outcome>((done) => (held.answer = done));
          return { status: 200, data: [] };
        },
      }
    );
    return held;
  };

  it("says Loading while the Gallery loads, and nothing once it's done", async () => {
    const held = renderGallery();
    await waitFor(() => expect(status()).toHaveTextContent(/^Loading$/));
    // The cover's own words are still there, once
    expect(screen.getAllByText("Loading...")).toHaveLength(1);

    held.answer({ status: 200, data: [] });
    await waitFor(() => expect(status()).toHaveTextContent(/^$/));
  });

  it("says Logging out... over a page that's loading", async () => {
    const held = renderGallery(maya);
    await waitFor(() => expect(status()).toHaveTextContent(/^Loading$/));

    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(status()).toHaveTextContent(/^Logging out\.\.\.$/));
    // Every text the line takes from here on
    const said: string[] = [];
    const watch = new MutationObserver(() => said.push(status().textContent ?? ""));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    held.logOut(200);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
    watch.disconnect();

    // Not "Loading" for a moment as the Gallery's cover goes
    expect(said).not.toContain("Loading");
  });

  it("keeps You're logged out. when a page starts loading right after, then says Loading", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const held = renderGallery(maya);
      held.answer({ status: 200, data: [] });
      await waitFor(() => expect(status()).toHaveTextContent(/^$/));
      await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));
      await userEvent.click(screen.getByRole("button", { name: "Log out" }));
      held.logOut(200);
      await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));

      // Off to the Gallery again, which loads
      await userEvent.click(
        within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Gallery" })
      );
      await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/Gallery$/));
      expect(screen.getByText("Loading...")).toBeInTheDocument();
      expect(status()).toHaveTextContent(/^You're logged out\.$/);

      // Its 10 seconds over, the page still loading
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(status()).toHaveTextContent(/^Loading$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides the Gallery cover's own box from screen readers, and not the page under it", async () => {
    renderGallery();
    const cover = await waitFor(() => {
      const box = screen.getByRole("main").querySelector("._loading_overlay_overlay");
      expect(box).not.toBeNull();
      return box!;
    });
    expect(cover).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("main").querySelector(".paper-gallery")?.closest("[aria-hidden]")).toBeNull();
  });
});

// A grown-up who signed up for their kids (the classCodes feature): no name,
// not a teacher, and they don't write
describe("a grown-up who signed up for their kids", () => {
  const parent = { id: "g-parent", isAdmin: false, role: "grownUp" as const };
  const renderParent = (route: string, user: object = parent, classCodes = true) =>
    renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route,
        state: { user, features: { senseHighlights: false, senseCoach: false, classCodes }, session: { checked: false, featuresAnswered: true, featuresKnown: true } },
        respond: (config) => {
          if (config.url === "/Login") return { status: 200, data: user };
          if (config.url === "/features") return { status: 200, data: { senseHighlights: false, senseCoach: false, classCodes } };
          if (config.url === "/Family") return { status: 200, data: [{ _id: "f1", code: "BCDF2345", kids: [] }] };
          return { status: 200, data: [] };
        },
      }
    );

  it("opens the Privacy page while family sign-up is on", async () => {
    renderParent("/privacy", {});
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/privacy");
  });

  it("gets Home, Gallery and My kids, and no My sentences", () => {
    renderParent("/Gallery");

    expect(mainLinks()).toEqual(["Home /", "Gallery /Gallery", "My kids /MyKids"]);
  });

  // Before the features are known, or when they never come: not a student's page
  it.each(["/MySentences", "/Write"])("never opens %s while the features aren't known", async (route) => {
    const { store } = renderWithApp(<NavbarComp />, {
      route,
      state: { user: parent, session: { checked: true, featuresAnswered: false, featuresKnown: false } },
      respond: (config) => (config.url === "/Login" ? { status: 200, data: parent } : config.url === "/features" ? "offline" : { status: 200, data: [] }),
    });
    expect(mainLinks()).toEqual(["Home /", "Gallery /Gallery"]);
    await act(() => store.dispatch(getFeatures([])));
    expect(await screen.findByText(/We couldn't load this page\./)).toBeInTheDocument();
    expect(screen.queryByText(/haven't written a sentence yet|You showed every sentence/)).not.toBeInTheDocument();
  });

  it("has an account button that says Grown-up, since no name is kept", async () => {
    renderParent("/Gallery");

    const button = screen.getByRole("button", { name: "Account: Grown-up" });
    expect(button).toHaveTextContent("G");
    await userEvent.click(button);
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("sees the welcome page at Home, with My kids where a visitor is asked to sign in", async () => {
    renderParent("/");

    const main = screen.getByRole("main");
    expect(await within(main).findByRole("link", { name: "My kids" })).toHaveAttribute("href", "/MyKids");
    expect(within(main).queryByRole("button", { name: /Sign in with Google/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start showing" })).not.toBeInTheDocument();
  });

  it("is an ordinary signed-in user while the feature is off", () => {
    renderParent("/Gallery", { ...parent, firstName: "Ada" }, false);

    expect(mainLinks()).toEqual(["Home /", "My sentences /MySentences", "Gallery /Gallery"]);
  });

  it("a teacher, who is a grown-up too, keeps the teacher's links", () => {
    renderParent("/Gallery", { ...maya, isAdmin: true, role: "grownUp" });

    expect(mainLinks()).toEqual(["Home /", "My sentences /MySentences", "Gallery /Gallery", "Teacher /admin"]);
  });

  // The browser only remembers who used it last until the server has said who
  // is signed in. The page may be a kid's, on a computer a parent used.
  describe.each([
    ["/MySentences", "Sign in to write your own sentences and see them here.", "My sentences"],
    ["/Write", "Sign in to write your own sentences.", "Write"],
    ["/Write/abc", "Sign in to write your own sentences.", "Write"],
    ["/Frame/abc", "Sign in to pick a frame for your sentence.", "Pick a frame"],
  ])("on %s", (route, signInWords, heading) => {
    const openPage = () => {
      const view = renderParent(route);
      const where = () => screen.getByTestId("where").textContent;
      return { ...view, where };
    };

    it("waits for the login check, then is led to My kids", async () => {
      const { store, where } = openPage();
      expect(await screen.findByText("Loading...")).toBeInTheDocument();
      expect(where()).toBe(route);

      act(() => void store.dispatch({ type: "SESSION_CHECKED" }));

      expect(await screen.findByRole("heading", { name: "My kids" })).toBeInTheDocument();
      expect(where()).toBe("/MyKids");
    });

    it("a remembered parent whose login ended: whoever is here now is asked to sign in, on the same page", async () => {
      const { store, where } = openPage();

      act(() => void store.dispatch({ type: "LOGOUT" }));
      act(() => void store.dispatch({ type: "SESSION_CHECKED" }));

      expect(await screen.findByText(signInWords)).toBeInTheDocument();
      expect(where()).toBe(route);
    });

    it("a remembered parent, but a kid is signed in: the kid keeps the page", async () => {
      const { store, where } = openPage();

      act(() => void store.dispatch({ type: "FIND_USER", payload: { ...maya, role: "kid" } }));
      act(() => void store.dispatch({ type: "SESSION_CHECKED" }));

      await userEvent.click(await screen.findByRole("button", { name: `I'm ${maya.firstName}` }));
      expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      expect(where()).toBe(route);
    });
  });

  // Teachers can write, so they can pick frames too; and with the feature off
  // nobody is a parent
  describe.each([
    ["a teacher", { ...maya, isAdmin: true, role: "grownUp" }, true],
    ["a grown-up while the feature is off", { ...parent, firstName: "Ada" }, false],
  ])("%s", (_who, user, classCodes) => {
    it.each([
      ["/MySentences", "My sentences"],
      ["/Write", "Write"],
      ["/Write/abc", "Write"],
      ["/Frame/abc", "Pick a frame"],
    ])("stays on %s", async (route, heading) => {
      const { store } = renderParent(route, user, classCodes);
      act(() => void store.dispatch({ type: "SESSION_CHECKED" }));

      expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      expect(screen.getByTestId("where").textContent).toBe(route);
    });
  });
});

describe("the pages' old addresses", () => {
  it("/Collections forwards to /Gallery", async () => {
    renderNav("/Collections", {});

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/Gallery$/));
    expect(await screen.findByRole("heading", { name: "Show ME gallery" })).toBeInTheDocument();
  });

  it("/MyPage forwards to /MySentences", async () => {
    renderNav("/MyPage", maya);

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/MySentences$/));
    expect(await screen.findByRole("heading", { name: "My sentences" })).toBeInTheDocument();
  });
});

// An address no page has (a typo, an old bookmark) used to show an empty
// page. It waits until the server has said which features are on, since one
// of them adds a page (/MyKids), then goes home.
describe("an address no page has", () => {
  const features = (classCodes: boolean) => ({ senseHighlights: false, senseCoach: false, classCodes });
  const renderAt = (route: string, answer: () => unknown) => {
    const view = renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route,
        state: { user: maya },
        respond: (config) => {
          if (config.url === "/Login") return { status: 200, data: maya };
          if (config.url === "/features") return answer() as never;
          if (config.url === "/Family") return { status: 200, data: [{ _id: "f1", code: "BCDF2345", kids: [] }] };
          return { status: 200, data: [] };
        },
      }
    );
    // The app asks as it opens (App.tsx)
    void view.store.dispatch(getFeatures([]));
    return view;
  };
  const where = () => screen.getByTestId("where");

  it("goes home once the features are answered, showing the loader until then", async () => {
    let answer!: (value: unknown) => void;
    renderAt("/nope", () => new Promise((resolve) => (answer = resolve)));

    expect(await screen.findByText("Loading...")).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/nope$/);
    answer({ status: 200, data: features(false) });

    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/));
  });

  it("a reload of /MyKids waits for a late answer, then is My kids, not home", async () => {
    let answer!: (value: unknown) => void;
    renderAt("/MyKids", () => new Promise((resolve) => (answer = resolve)));

    expect(await screen.findByText("Loading...")).toBeInTheDocument();
    answer({ status: 200, data: features(true) });

    expect(await screen.findByRole("heading", { name: "My kids" })).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/MyKids$/);
  });

  it("has the Privacy page while family sign-up is off, with the words for that", async () => {
    renderAt("/privacy", () => ({ status: 200, data: features(false) }));

    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/privacy$/);
    expect(screen.getByText(/what Show ME keeps about students/)).toBeInTheDocument();
  });

  it("opens the Terms page even when the features can't be asked", async () => {
    renderAt("/terms", () => "offline");
    expect(await screen.findByRole("heading", { level: 1, name: "Terms" })).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/terms$/);
  });

  it("shows neither Privacy page's words when the features can't be asked", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    renderAt("/privacy", () => "offline");

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load this page.");
    expect(where()).toHaveTextContent(/^\/privacy$/);
    expect(screen.queryByText(/what Show ME keeps/)).not.toBeInTheDocument();
  });

  it("goes home when the features can't be asked", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    renderAt("/MyKids", () => "offline");

    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/));
  });
});

// A kid's menu (spec/SPEC-family-sign-up.md): their whole picked name, "Let
// someone else write" and "Forget me on this computer". No Log out.
describe("a kid's account menu", () => {
  const otter = { id: "kid-1", firstName: "Brave Otter", role: "kid" as const, isAdmin: false };
  const renderKid = (answer: (url: string) => Outcome | Promise<Outcome> | undefined = () => undefined) => {
    const sent: string[] = [];
    const view = renderWithApp(
      <>
        <NavbarComp />
        <Where />
      </>,
      {
        route: "/MySentences",
        // The app has checked who is signed in, so a sign-out nobody here
        // asked for would be said
        state: {
          user: otter,
          features: { senseHighlights: false, senseCoach: false, classCodes: true },
          session: { checked: true, featuresAnswered: true },
        },
        respond: (config) => {
          if (config.method !== "get") sent.push(`${config.method} ${config.url}`);
          const own = answer(config.url ?? "");
          if (own !== undefined) return own;
          if (config.url === "/Login") return { status: 200, data: otter };
          if (config.url === "/auth/device") return { status: 200, data: { kids: [] } };
          return { status: 200, data: [] };
        },
      }
    );
    return { ...view, sent };
  };
  const openMenu = () => userEvent.click(screen.getByRole("button", { name: "Account: Brave Otter" }));
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    // Test browsers ignore inert: here, as in real ones, nothing under the
    // logging-out cover can take the keyboard
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, options) {
      if (!this.closest("[inert]")) focus.call(this, options);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the whole picked name and the kid's two choices, and no Log out", async () => {
    renderKid();
    await openMenu();

    expect(document.querySelector(".paper-account__name")).toHaveTextContent(/^Brave Otter$/);
    expect(screen.getByRole("button", { name: "Let someone else write" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forget me on this computer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
  });

  it("keeps Log out, and none of a kid's choices, for everyone else", async () => {
    renderNav("/", maya);
    await userEvent.click(screen.getByRole("button", { name: "Account: Maya Rivera" }));

    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Let someone else write" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Forget me on this computer" })).not.toBeInTheDocument();
  });

  it("\"Let someone else write\" ends the session here, keeps the device knowing them, and opens the sign-in pop-up", async () => {
    window.localStorage.setItem("showme.draft:kid-1:day3", "Half a thought");
    const { sent, store } = renderKid();
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "Let someone else write" }));

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(sent).toEqual(["post /Logout"]);
    expect(store.getState().user).toEqual({});
    // The move home shows a moment after the pop-up does
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    // Their unsaved words wait for them: the device still knows them
    expect(window.localStorage.getItem("showme.draft:kid-1:day3")).toBe("Half a thought");
    // The pop-up's own name is read out instead: nothing, also once a
    // sign-out nobody asked for would have been said
    await new Promise((done) => setTimeout(done, 200));
    expect(status()).toHaveTextContent(/^$/);
    // and the keyboard is in the pop-up, not on Sign in
    const dialog = screen.getByRole("dialog", { name: "Hi! Ready to write?" });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
  });

  it("doesn't say Loading over the sign-in pop-up, when \"Let someone else write\" leaves a page that's loading", async () => {
    // My sentences keeps its Loading cover up
    renderKid((url) => (url === "/MyPage" ? new Promise<Outcome>(() => {}) : undefined));
    await waitFor(() => expect(status()).toHaveTextContent(/^Loading$/));
    await openMenu();
    const said: string[] = [];
    const watch = new MutationObserver(() => said.push(status().textContent ?? ""));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    await userEvent.click(screen.getByRole("button", { name: "Let someone else write" }));

    expect(await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    watch.disconnect();
    expect(said).toContain("Logging out...");
    expect(said.slice(said.indexOf("Logging out...") + 1)).not.toContain("Loading");
    expect(status()).toHaveTextContent(/^$/);
  });

  it.each(["Not now", "Escape"])(
    "puts the keyboard on Sign in when the pop-up after \"Let someone else write\" closes with %s",
    async (how) => {
      renderKid();
      await openMenu();
      await userEvent.click(screen.getByRole("button", { name: "Let someone else write" }));
      const dialog = await screen.findByRole("dialog", { name: "Hi! Ready to write?" });
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
      await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
      // Sign in was under the cover: the pop-up has nothing to give it back to
      expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).not.toHaveFocus();

      // Test browsers have no modal dialog: its Escape is its "cancel" event
      if (how === "Escape") fireEvent(dialog, new Event("cancel", { cancelable: true }));
      else {
        // By keyboard: a mouse user's keyboard place isn't moved
        within(dialog).getByRole("button", { name: "Not now" }).focus();
        await userEvent.keyboard("{Enter}");
      }

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() =>
        expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toHaveFocus()
      );
    }
  );

  it("\"Forget me on this computer\" asks first, and does nothing until the kid says so", async () => {
    const { sent, store } = renderKid();
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "Forget me on this computer" }));

    expect(screen.getByText("You will need your badge to get back in.")).toHaveFocus();
    expect(sent).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Keep me" }));
    expect(sent).toEqual([]);
    expect(store.getState().user).toMatchObject({ id: "kid-1" });
    expect(screen.queryByText("You will need your badge to get back in.")).not.toBeInTheDocument();
    // Opened again, the menu starts from its first choices
    await openMenu();
    expect(screen.getByRole("button", { name: "Forget me on this computer" })).toBeInTheDocument();
  });

  it("\"Forget me\" takes the kid off this device only, with their unsaved words, and goes home", async () => {
    window.localStorage.setItem("showme.draft:kid-1:day3", "Half a thought");
    window.sessionStorage.setItem("showme.draft:kid-1:s1", "An edit");
    window.localStorage.setItem("showme.draft:kid-2:day3", "A sister's words");
    const { sent, store } = renderKid();
    const said: string[] = [];
    const watch = new MutationObserver(() => said.push(status().textContent ?? ""));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "Forget me on this computer" }));
    await userEvent.click(screen.getByRole("button", { name: "Forget me" }));

    await waitFor(() => expect(store.getState().user).toEqual({}));
    // Only this device's own route: no log-out that could reach another device
    expect(sent).toEqual(["post /auth/device/forget"]);
    // Home comes just after the sign-out (leave() navigates once it's done)
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(window.localStorage.getItem("showme.draft:kid-1:day3")).toBeNull();
    expect(window.sessionStorage.getItem("showme.draft:kid-1:s1")).toBeNull();
    expect(window.localStorage.getItem("showme.draft:kid-2:day3")).toBe("A sister's words");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole("banner")).getByRole("button", { name: "Sign in" })).toHaveFocus()
    );
    await waitFor(() => expect(status()).toHaveTextContent(/^You're logged out\.$/));
    await new Promise((done) => setTimeout(done, 200));
    watch.disconnect();
    // They asked to be forgotten: not "You were logged out..."
    expect(said.some((line) => line.startsWith("You were logged out"))).toBe(false);
  });

  // The kid isn't signed in any more on this device, which still knows them:
  // they tap their name to sign in again, then forget (tasks/review-small-fixes-plan.md, PR 6)
  it("\"Forget me\" after the sign-in ran out opens \"Who's writing?\" and says what to do", async () => {
    window.localStorage.setItem("showme.draft:kid-1:day3", "Half a thought");
    const { store } = renderKid((asked) =>
      asked === "/auth/device/forget"
        ? 401
        : asked === "/auth/device"
          ? { status: 200, data: { kids: [{ id: "kid-1", name: "Brave Otter", private: false }] } }
          : undefined
    );
    await openMenu();
    await userEvent.click(screen.getByRole("button", { name: "Forget me on this computer" }));
    await userEvent.click(screen.getByRole("button", { name: "Forget me" }));

    await waitFor(() => expect(store.getState().user).toEqual({}));
    // The sheet's heading takes the keyboard, as it always does; the line
    // comes in a status box by "Who's writing?" and the kid's name
    const heading = await screen.findByRole("heading", { name: "Hi! Ready to write?" });
    await waitFor(() => expect(heading).toHaveFocus());
    const line = await screen.findByText("Tap your name, then press Forget me again.");
    expect(line.closest("[role=status]")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Brave Otter/ })).toBeInTheDocument();
    expect(status()).not.toHaveTextContent(/You were logged out/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Not forgotten yet: their unsaved words stay until they are
    expect(window.localStorage.getItem("showme.draft:kid-1:day3")).toBe("Half a thought");
  });

  it.each<[string, string, string[]]>([
    ["Let someone else write", "/Logout", ["Let someone else write"]],
    ["Forget me", "/auth/device/forget", ["Forget me on this computer", "Forget me"]],
  ])("puts everything under the cover out of reach while \"%s\" works", async (_name, url, presses) => {
    let answer: (o: Outcome) => void = () => {};
    const waiting = new Promise<Outcome>((done) => (answer = done));
    renderKid((asked) => (asked === url ? waiting : undefined));
    const parts = underTheCover("Account: Brave Otter");
    await openMenu();
    for (const name of presses) await userEvent.click(screen.getByRole("button", { name }));

    await waitFor(() => expect(screen.getByRole("main")).toHaveAttribute("inert"));
    for (const part of parts) expect(part.closest("[inert]")).not.toBeNull();
    expect(within(screen.getByRole("banner")).getByRole("status").closest("[inert]")).toBeNull();

    answer(200);
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(document.querySelectorAll("[inert]")).toHaveLength(0);
  });

  it.each<[string, string, string[]]>([
    ["Let someone else write", "/Logout", ["Let someone else write"]],
    ["Forget me", "/auth/device/forget", ["Forget me on this computer", "Forget me"]],
  ])("says so and keeps the kid signed in when \"%s\" can't reach us", async (_name, url, presses) => {
    window.localStorage.setItem("showme.draft:kid-1:day3", "Half a thought");
    const { store } = renderKid((asked) => (asked === url ? "offline" : undefined));
    await openMenu();
    for (const name of presses) await userEvent.click(screen.getByRole("button", { name }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That didn't work. Check your internet, then try again.");
    const account = screen.getByRole("button", { name: "Account: Brave Otter" });
    await waitFor(() => expect(account).toHaveFocus());
    expect(account).toHaveAccessibleDescription(alert.textContent!);
    expect(store.getState().user).toMatchObject({ id: "kid-1" });
    expect(screen.getByTestId("where")).toHaveTextContent("/MySentences");
    expect(window.localStorage.getItem("showme.draft:kid-1:day3")).toBe("Half a thought");
  });
});
