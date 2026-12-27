import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEWEST_YES, YES } from "../saidYes";
import type { Mock } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import Login, { type LoginStart } from "./Login";
import { renderWithApp } from "../test/testUtils";
import type { Outcome, Respond } from "../test/testUtils";

// A pretend Google sign-in script: records what the page asks it to do.
let google: {
  accounts: {
    id: {
      initialize: Mock<(config: google.accounts.id.IdConfiguration) => void>;
      renderButton: Mock;
      prompt: Mock;
    };
  };
};
// A pretend Cloudflare "are you a person" script, the same way
type CheckOptions = Parameters<Turnstile["render"]>[1];
let check: { render: Mock<(box: HTMLElement, options: CheckOptions) => string>; reset: Mock; remove: Mock };
const CHECK_KEY = "1x00000000000000000000AA";
beforeEach(() => {
  check = { render: vi.fn(() => "widget-1"), reset: vi.fn(), remove: vi.fn() };
  vi.stubGlobal("turnstile", check);
  google = {
    accounts: {
      id: {
        initialize: vi.fn(),
        renderButton: vi.fn(),
        prompt: vi.fn(),
      },
    },
  };
  vi.stubGlobal("google", google);
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Shows the current address, so tests can see where Login navigated to
const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

// Our backend said yes, but the page couldn't then ask who is signed in
// (tasks/claude-sign-in-message-plan.md)
const COULDNT_OPEN =
  "You're signed in, but we couldn't open your page. Try again. If it still won't open, check your internet connection.";
const DIDNT_HOLD = "That didn't work. Sign in again.";
// What GET /Login answers, one after the other; the last one stays
const loginAnswers = (...answers: Outcome[]) => {
  let next = 0;
  return (config: InternalAxiosRequestConfig): Outcome | undefined =>
    config.url === "/Login" ? answers[Math.min(next++, answers.length - 1)] : undefined;
};
const loginsOf = (requests: InternalAxiosRequestConfig[]) => requests.filter((r) => r.url === "/Login");

const renderLogin = ({
  onHide = vi.fn(),
  respond,
  route = "/Collections",
}: { onHide?: Mock<() => void>; respond?: Respond; route?: string } = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="*" element={<><Login show onHide={onHide} /><Where /></>} />
    </Routes>,
    {
      respond: (config) => {
        requests.push(config);
        if (respond) return respond(config);
        if (config.url === "/auth") return { status: 200, data: { user: {} } };
        if (config.url === "/Login") return { status: 200, data: { firstName: "Ada" } };
        return 200;
      },
      route,
    }
  );
  return { ...view, requests, onHide };
};

describe("Login", () => {
  it("sets up Google's sign-in button with our client id", async () => {
    renderLogin();

    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    expect(google.accounts.id.initialize.mock.calls[0][0].client_id).toBe("test-client-id");
    expect(google.accounts.id.renderButton).toHaveBeenCalledWith(
      document.getElementById("signInDiv"),
      expect.anything()
    );
  });

  it("after Google signs someone in: logs in with our backend, closes, and goes to Today (the home page)", async () => {
    const { requests, onHide } = renderLogin();
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    await act(() => callback!({ credential: "google-id-token", select_by: "btn" }));

    const auth = requests.find((r) => r.url === "/auth");
    expect(JSON.parse(auth!.data)).toEqual({ token: "google-id-token" });
    expect(requests.some((r) => r.url === "/Login")).toBe(true);
    expect(onHide).toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  // MyPage asks a visitor to sign in, and then shows their sentences
  it("stays on MyPage when the sign-in started there", async () => {
    renderLogin({ route: "/MyPage" });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    await act(() => callback!({ credential: "google-id-token", select_by: "btn" }));

    expect(screen.getByTestId("where")).toHaveTextContent("/MyPage");
  });

  // So does a sentence's frame page, whichever way its address is typed
  it.each(["/Frame/s1", "/frame/s1"])("stays on %s when the sign-in started there", async (route) => {
    renderLogin({ route });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    await act(() => callback!({ credential: "google-id-token", select_by: "btn" }));

    expect(screen.getByTestId("where").textContent).toBe(route);
  });

  it("stays put if our backend rejects the sign-in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { onHide } = renderLogin({ respond: (c) => (c.url === "/auth" ? 401 : 200) });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    await act(() => callback!({ credential: "bad", select_by: "btn" }));

    expect(onHide).not.toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent("/Collections");
  });

  it("is a dialog that says why to sign in, with Google's button in it", async () => {
    renderLogin();

    const dialog = await screen.findByRole("dialog", { name: "Hi! Ready to write?" });
    expect(dialog).toHaveTextContent("Sign in to save your Show sentences and get them into the gallery.");
    expect(dialog).toContainElement(document.getElementById("signInDiv"));
  });

  // Read before the button is pressed
  it("asks a student under 13 to ask first, above Google's button, then links to Terms and Privacy", async () => {
    renderLogin();
    await screen.findByRole("dialog");

    const ask = screen.getByText("Under 13? Ask a parent or teacher first.");
    // Tab skips a plain line: it is read with the heading the keyboard starts on
    expect(screen.getByRole("heading", { name: "Hi! Ready to write?" })).toHaveAccessibleDescription(ask.textContent!);
    const google = document.getElementById("signInDiv")!;
    const terms = screen.getByRole("link", { name: "Terms (opens in a new tab)" });
    const privacy = screen.getByRole("link", { name: "Privacy (opens in a new tab)" });
    const inOrder = [ask, google, terms, privacy, screen.getByRole("button", { name: "Not now" })];
    inOrder.slice(1).forEach((next, i) =>
      expect(inOrder[i].compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    );
    expect(terms).toHaveAttribute("href", "/terms");
    expect(privacy).toHaveAttribute("href", "/privacy");
    for (const link of [terms, privacy]) expect(link).toHaveAttribute("target", "_blank");
  });

  it("closes with Not now, the close button, Escape, or a press outside the card", async () => {
    const { onHide } = renderLogin();
    const dialog = await screen.findByRole("dialog", { name: "Hi! Ready to write?" });

    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent(dialog, new Event("cancel", { cancelable: true })); // Escape
    fireEvent.click(dialog); // the dimmed page around the card
    expect(onHide).toHaveBeenCalledTimes(4);

    // A press inside the card doesn't
    fireEvent.click(screen.getByRole("heading", { name: "Hi! Ready to write?" }));
    expect(onHide).toHaveBeenCalledTimes(4);
  });

  it("stays open when a press starts inside the card and is let go outside it", async () => {
    const { onHide } = renderLogin();
    const dialog = await screen.findByRole("dialog", { name: "Hi! Ready to write?" });

    // e.g. selecting the card's text: the browser "clicks" the dialog itself
    fireEvent.pointerDown(screen.getByText(/Sign in to save/));
    fireEvent.click(dialog);
    expect(onHide).not.toHaveBeenCalled();

    // A press from start to finish on the dimmed page still closes it
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  // One fixed line, never the server's own words ("Invalid Google token",
  // "Google authentication failed"), which aren't for kids
  it.each([
    ["refuses it", { status: 401, data: { message: "Invalid Google token" } }],
    ["can't finish it", { status: 500, data: { message: "Google authentication failed" } }],
    ["doesn't answer", "offline"],
  ] as const)("says the sign-in didn't work when our backend %s", async (_what, outcome) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderLogin({ respond: (c) => (c.url === "/auth" ? outcome : 200) });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await act(() => callback!({ credential: "bad", select_by: "btn" }));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("That didn't work. Check your internet connection, then try again.");
    expect(alert).not.toHaveTextContent(/Google/);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("takes the line away while the next try is signing in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let tries = 0;
    renderLogin({
      respond: (c) => (c.url === "/auth" ? (++tries === 1 ? 500 : new Promise(() => {})) : 200),
    });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];
    await act(() => callback!({ credential: "bad", select_by: "btn" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();

    act(() => void callback!({ credential: "good", select_by: "btn" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Signing you in…");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps Google's button after a sign-in our backend refuses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderLogin({ respond: (c) => (c.url === "/auth" ? 401 : 200) });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const box = document.getElementById("signInDiv");
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    await act(() => callback!({ credential: "bad", select_by: "btn" }));

    // The same box Google drew into, shown again
    expect(document.getElementById("signInDiv")).toBe(box);
    expect(box).toBeVisible();
  });

  it("opens at its top, though the focus scrolled it while it slid up", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement) {
      const box = this.closest("dialog");
      if (box) box.scrollTop = 207;
    });
    renderLogin();
    expect((await screen.findByRole("dialog", { name: "Hi! Ready to write?" })).scrollTop).toBe(0);
    expect(focus).toHaveBeenCalled();
    focus.mockRestore();
  });

  it("gives the keyboard back to what opened it when it closes", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const view = renderLogin();
    await screen.findByRole("dialog", { name: "Hi! Ready to write?" });
    expect(screen.getByRole("heading", { name: "Hi! Ready to write?" })).toHaveFocus();

    view.unmount();

    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("says it's signing in while our backend answers", async () => {
    let answer: (value: number) => void = () => {};
    renderLogin({
      respond: (c) => (c.url === "/auth" ? new Promise<number>((resolve) => (answer = resolve)) : 200),
    });
    await waitFor(() => expect(google.accounts.id.initialize).toHaveBeenCalled());
    const { callback } = google.accounts.id.initialize.mock.calls[0][0];

    act(() => {
      void callback!({ credential: "google-id-token", select_by: "btn" });
    });

    expect(await screen.findByRole("status")).toHaveTextContent("Signing you in…");
    await act(async () => answer(200));
  });

  describe("when the page can't ask who is signed in", () => {
    beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
    const signInWith = async (answers: ReturnType<typeof loginAnswers>, onHide?: Mock<() => void>) => {
      const view = renderLogin({ onHide, respond: (c) => answers(c) ?? 200 });
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      const { callback } = google.accounts.id.initialize.mock.calls[0][0];
      await act(() => callback!({ credential: "google-id-token", select_by: "btn" }));
      return view;
    };

    it.each<Outcome>(["offline", 500, 429, 403])("stays open and says so (%s), with the keyboard on the line", async (outcome) => {
      const { onHide } = await signInWith(loginAnswers(outcome));

      expect(screen.getByText(COULDNT_OPEN)).toHaveFocus();
      expect(screen.getByRole("dialog", { name: "One more try!" })).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // or it's read twice
      expect(document.getElementById("signInDiv")).not.toBeVisible();
      expect(screen.queryByText(/Under 13\?/)).not.toBeInTheDocument(); // no Google button to ask about
      expect(screen.queryByRole("link", { name: /Terms/ })).not.toBeInTheDocument();
      expect(onHide).not.toHaveBeenCalled();
      expect(screen.getByTestId("where")).toHaveTextContent("/Collections");
    });

    it("Try again asks only who is signed in, then goes where the sign-in would have", async () => {
      const { requests, onHide } = await signInWith(loginAnswers("offline", { status: 200, data: { firstName: "Ada" } }));
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));

      await waitFor(() => expect(onHide).toHaveBeenCalledTimes(1));
      expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
      expect(requests.filter((r) => r.url === "/auth")).toHaveLength(1);
      expect(loginsOf(requests)).toHaveLength(2);
    });

    it("two presses ask once, the button keeps the keyboard meanwhile, and a second failure is read again", async () => {
      let answer: (value: Outcome) => void = () => {};
      const slow = new Promise<Outcome>((resolve) => (answer = resolve));
      let asked = 0;
      const { requests } = renderLogin({ respond: (c) => (c.url === "/Login" ? (++asked === 1 ? "offline" : slow) : 200) });
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      await act(() => google.accounts.id.initialize.mock.calls[0][0].callback!({ credential: "t", select_by: "btn" }));
      const status = screen.getByRole("status");
      expect(status).toBeEmptyDOMElement();

      const button = screen.getByRole("button", { name: "Try again" });
      await userEvent.dblClick(button);
      expect(status).toHaveTextContent("Signing you in…");
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toHaveFocus();

      await act(async () => answer("offline"));
      expect(loginsOf(requests)).toHaveLength(2);
      await waitFor(() => expect(screen.getByText(COULDNT_OPEN)).toHaveFocus());
      expect(status).toBeEmptyDOMElement();
      expect(button).not.toHaveAttribute("aria-disabled");
    });

    it.each(["Not now", "Close"])("%s during another try: a late answer closes nothing and moves nobody", async (name) => {
      let answer: (value: Outcome) => void = () => {};
      const slow = new Promise<Outcome>((resolve) => (answer = resolve));
      let asked = 0;
      const { onHide } = renderLogin({ respond: (c) => (c.url === "/Login" ? (++asked === 1 ? "offline" : slow) : 200) });
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      await act(() => google.accounts.id.initialize.mock.calls[0][0].callback!({ credential: "t", select_by: "btn" }));
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await userEvent.click(screen.getByRole("button", { name }));
      expect(onHide).toHaveBeenCalledTimes(1);

      await act(async () => answer({ status: 200, data: { firstName: "Ada" } }));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(onHide).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("where")).toHaveTextContent("/Collections");
    });

    it("another Google answer during a slow Try again takes over, and the keyboard isn't lost", async () => {
      const answers: ((value: Outcome) => void)[] = [];
      let asked = 0;
      const { onHide } = renderLogin({
        respond: (c) =>
          c.url === "/Login" ? (++asked === 1 ? "offline" : new Promise<Outcome>((resolve) => answers.push(resolve))) : 200,
      });
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      const { callback } = google.accounts.id.initialize.mock.calls[0][0];
      await act(() => callback!({ credential: "t", select_by: "btn" }));
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      act(() => void callback!({ credential: "t2", select_by: "auto" }));

      expect(screen.getByRole("heading", { name: "Hi! Ready to write?" })).toHaveFocus();
      await waitFor(() => expect(answers).toHaveLength(2));
      await act(async () => answers[0]("offline"));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(screen.queryByText(COULDNT_OPEN)).not.toBeInTheDocument();
      await act(async () => answers[1]({ status: 200, data: { firstName: "Ada" } }));
      await waitFor(() => expect(onHide).toHaveBeenCalledTimes(1));
    });

    it("reads a second failure again even when the press doesn't move the keyboard (Safari)", async () => {
      await signInWith(loginAnswers("offline"));
      const line = screen.getByText(COULDNT_OPEN);
      const read = vi.fn();
      line.addEventListener("focus", read);
      fireEvent.click(screen.getByRole("button", { name: "Try again" })); // moves no focus
      await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    });

    it("a sign-in that didn't hold: Sign in again brings back the same Google button, and the keyboard", async () => {
      const { onHide } = await signInWith(loginAnswers("offline", 401));
      const box = document.getElementById("signInDiv");
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));

      await waitFor(() => expect(screen.getByText(DIDNT_HOLD)).toHaveFocus());
      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Sign in again" }));

      expect(screen.getByRole("heading", { name: "Hi! Ready to write?" })).toHaveFocus();
      expect(document.getElementById("signInDiv")).toBe(box);
      expect(box).toBeVisible();
      expect(screen.getByText(/Under 13\?/)).toBeVisible();
      expect(onHide).not.toHaveBeenCalled();
    });
  });

  it("doesn't set up Google's button if the popup closes within 300ms", () => {
    vi.useFakeTimers();
    const { unmount } = renderLogin();

    unmount();
    act(() => vi.advanceTimersByTime(1000));

    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
  });
});

// With the classCodes feature on (spec/SPEC-family-sign-up.md): a grown-up
// signs up here, and someone the site knows signs in behind a plain link.
describe("Login, with the classCodes feature on", () => {
  const renderWays = (
    respond?: (config: InternalAxiosRequestConfig) => Outcome | undefined,
    route = "/Collections",
    start?: LoginStart,
    // null: the server sent no key for the sign-up step's check
    signUpCheckKey: string | null = CHECK_KEY,
    forgetId?: string
  ) => {
    const requests: InternalAxiosRequestConfig[] = [];
    const onHide = vi.fn();
    renderWithApp(
      <Routes>
        <Route path="*" element={<><Login show start={start} forgetId={forgetId} onHide={onHide} /><Where /></>} />
      </Routes>,
      {
        route,
        state: { features: { senseHighlights: false, senseCoach: false, classCodes: true }, signUpCheckKey },
        respond: (config) => {
          requests.push(config);
          const own = respond?.(config);
          if (own !== undefined) return own;
          if (config.url === "/auth") return { status: 200, data: { user: { role: "grownUp", isAdmin: false } } };
          if (config.url === "/Login") return { status: 200, data: { role: "grownUp", isAdmin: false } };
          return 200;
        },
      }
    );
    return { requests, onHide };
  };
  // The grown-up's two ways: Sign up (the year first), or Sign in with Google
  const toSignUp = async () => {
    await userEvent.click(screen.getByRole("button", { name: "I'm a grown-up" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
  };
  const toGoogle = async () => {
    await userEvent.click(screen.getByRole("button", { name: "I'm a grown-up" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
  };
  const answerYear = async (year: string) => {
    await toSignUp();
    await userEvent.type(screen.getByLabelText("What year were you born?"), year);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
  };
  const thisYear = new Date().getFullYear();
  const googleSays = (token = "google-id-token") =>
    act(() => google.accounts.id.initialize.mock.calls.at(-1)![0].callback!({ credential: token, select_by: "btn" }));

  // What the newest check widget was drawn with, and its answers
  const drawn = () => check.render.mock.calls.at(-1)![1];
  const checkSays = (token = "check-token") => act(() => drawn().callback(token));
  // The sign-up step with the box ticked and the check drawn
  const toCheck = async () => {
    await answerYear("1985");
    await userEvent.click(screen.getByRole("checkbox", { name: "I am the parent or guardian of the kids I add, and I say yes to the points above" }));
    await waitFor(() => expect(check.render).toHaveBeenCalled());
  };

  beforeEach(() => window.localStorage.clear());

  it("keeps the greeting and Not now, asks who's here, and shows no Google until it is asked for", async () => {
    const { onHide } = renderWays();

    expect(screen.getByRole("dialog", { name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who's here?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm a kid" })).toHaveAccessibleDescription("I want to write");
    expect(screen.getByRole("button", { name: "I'm a grown-up" })).toHaveAccessibleDescription("Set up my kids");
    // The ways in for each come on the next step, not here
    expect(screen.queryByRole("button", { name: /Google/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I have my badge" })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    expect(google.accounts.id.prompt).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onHide).toHaveBeenCalled();
  });

  it("asks a grown-up what year they were born before anything else", async () => {
    renderWays();

    await toSignUp();

    expect(screen.getByLabelText("What year were you born?")).toBeInTheDocument();
    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it.each([["85"], ["abcd"], ["1850"], [String(thisYear + 1)], [""]])("asks again for the year %j", async (year) => {
    renderWays();
    await toSignUp();
    if (year) await userEvent.type(screen.getByLabelText("What year were you born?"), year);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Type the year with four numbers, like 1985.");
    expect(screen.getByLabelText("What year were you born?")).toBeInvalid();
  });

  it("tells someone under 18 to ask a grown-up, never shows Google, and says the same for a day", async () => {
    const { requests } = renderWays();

    await answerYear(String(thisYear - 10));

    expect(screen.getByText("Ask a grown-up to sign you up.")).toBeInTheDocument();
    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    // Nothing typed is stored or sent: only when to stop saying it
    // (the timestamp's digits can hold the year by chance, so look for it as its own word)
    const typedYear = new RegExp(`\\b${thisYear - 10}\\b`);
    expect(Object.values({ ...window.localStorage }).filter((v) => typedYear.test(v))).toEqual([]);
    expect(Object.keys({ ...window.localStorage })).toEqual(["showme.askAGrownUpUntil"]);
    expect(window.localStorage.getItem("showme.askAGrownUpUntil")).toMatch(/^\d+$/);
    const until = Number(window.localStorage.getItem("showme.askAGrownUpUntil"));
    expect(until - Date.now()).toBeGreaterThan(23.9 * 60 * 60 * 1000);
    expect(until - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    expect(requests.filter((r) => r.method !== "get")).toEqual([]);
  });

  it("gives the same answer on that device without asking again, until the day is up", async () => {
    window.localStorage.setItem("showme.askAGrownUpUntil", String(Date.now() + 60_000));
    renderWays();

    await toSignUp();

    expect(screen.getByText("Ask a grown-up to sign you up.")).toBeInTheDocument();
    expect(screen.queryByLabelText("What year were you born?")).not.toBeInTheDocument();
  });

  it("lets a grown-up sign in with Google with no year asked, even on a device that told someone to ask a grown-up", async () => {
    window.localStorage.setItem("showme.askAGrownUpUntil", String(Date.now() + 60_000));
    renderWays();

    await toGoogle();

    expect(screen.queryByLabelText("What year were you born?")).not.toBeInTheDocument();
    expect(screen.queryByText("Ask a grown-up to sign you up.")).not.toBeInTheDocument();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
  });

  it("shows a grown-up their two ways, with Sign up the one coral button", async () => {
    renderWays();
    await userEvent.click(screen.getByRole("button", { name: "I'm a grown-up" }));

    expect(screen.getByRole("heading", { name: "For grown-ups" })).toHaveFocus();
    const coral = screen.getAllByRole("button").filter((button) => button.classList.contains("paper-btn--action"));
    expect(coral.map((button) => button.textContent)).toEqual(["Sign up"]);
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
  });

  it("asks the year again once the day is up", async () => {
    window.localStorage.setItem("showme.askAGrownUpUntil", String(Date.now() - 1));
    renderWays();

    await toSignUp();

    expect(screen.getByLabelText("What year were you born?")).toBeInTheDocument();
  });

  it("links the sign-up step to Terms and Privacy, in a new tab so the step stays open", async () => {
    renderWays();

    await answerYear("1985");

    const link = screen.getByRole("link", { name: "Privacy (opens in a new tab)" });
    expect(link).toHaveAttribute("href", "/privacy");
    expect(link).toHaveAttribute("target", "_blank");
    const terms = screen.getByRole("link", { name: "Terms (opens in a new tab)" });
    expect(terms).toHaveAttribute("href", "/terms");
    expect(terms).toHaveAttribute("target", "_blank");
    expect(screen.getByText(/We don't keep your name\./)).toBeInTheDocument();
  });

  it("gives the sign-up step its own heading, which takes the keyboard, and ties the box to the points", async () => {
    renderWays();
    await answerYear("1985");

    const heading = screen.getByRole("heading", { level: 2, name: "Sign up your kids" });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription("Please read this first. Your kids need your yes to use Show ME.");
    expect(screen.getByRole("dialog", { name: "Sign up your kids" })).toBeInTheDocument();
    expect(screen.queryByText(/Sign in to save your Show sentences/)).not.toBeInTheDocument();
    const points = screen.getAllByRole("listitem");
    expect(points.map((point) => point.textContent)).toEqual(YES[NEWEST_YES].points);
    expect(screen.getByRole("checkbox")).toHaveAccessibleDescription(/Anyone can read them\./);

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { level: 2, name: "Hi! Ready to write?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "For grown-ups" })).toHaveFocus();
  });

  it("shows Google to a grown-up only once the box is ticked, then signs them up and lands on My kids", async () => {
    const { requests, onHide } = renderWays();

    await answerYear("1985");

    const box = screen.getByRole("checkbox", { name: "I am the parent or guardian of the kids I add, and I say yes to the points above" });
    expect(box).not.toBeChecked();
    expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    // The year is gone: nothing keeps it
    expect(JSON.stringify({ ...window.localStorage })).toBe("{}");

    await userEvent.click(box);
    // The check comes first; Google's button once it has passed
    await waitFor(() => expect(check.render).toHaveBeenCalled());
    expect(google.accounts.id.renderButton).not.toHaveBeenCalled();
    await checkSays();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    expect(google.accounts.id.prompt).not.toHaveBeenCalled();

    await googleSays();

    const auth = requests.find((r) => r.url === "/auth");
    expect(JSON.parse(auth!.data)).toEqual({ token: "google-id-token", signUp: true, saidYes: "2026-12-26", check: "check-token" });
    expect(onHide).toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/MyKids");
  });

  it("asks for the yes again after Back: the box never comes back ticked", async () => {
    renderWays();
    await toCheck();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
    await userEvent.type(screen.getByLabelText("What year were you born?"), "1985");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByText("Tick the box to go on.")).toBeInTheDocument();
  });

  it("takes Google away again when the box is unticked", async () => {
    renderWays();
    await answerYear("1985");
    const box = screen.getByRole("checkbox");

    await userEvent.click(box);
    await waitFor(() => expect(check.render).toHaveBeenCalledTimes(1));
    await checkSays();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalledTimes(1));
    await userEvent.click(box);

    expect(screen.getByText("Tick the box to go on.")).toBeInTheDocument();
    expect(document.querySelector(".paper-signin__google")).toBeNull();
    // The check goes too, and a new tick starts it afresh
    expect(check.remove).toHaveBeenCalledWith("widget-1");
    expect(screen.queryByText("That worked. You can sign up now.")).not.toBeInTheDocument();
    await userEvent.click(box);
    await waitFor(() => expect(check.render).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Google's button comes after this check.")).toBeInTheDocument();
    expect(document.querySelector(".paper-signin__google")).toBeNull();
  });

  describe("the sign-up step's check that you are a person", () => {
    it("draws the check with this site's key, for sign-up, with its words before it", async () => {
      renderWays();
      await toCheck();

      const group = screen.getByRole("group", { name: "First, a quick check that you are a person." });
      expect(group).toContainElement(check.render.mock.calls[0][0]);
      expect(drawn()).toMatchObject({ sitekey: CHECK_KEY, action: "sign-up", theme: "light", retry: "never", "refresh-expired": "auto" });
      expect(screen.getByRole("status")).toHaveTextContent("Google's button comes after this check.");
    });

    it("picks the small widget where the card has under 300px of room", async () => {
      const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(272);
      renderWays();
      await toCheck();
      expect(drawn().size).toBe("compact");
      width.mockReturnValue(342);
      await userEvent.click(screen.getByRole("checkbox"));
      await userEvent.click(screen.getByRole("checkbox"));
      await waitFor(() => expect(check.render).toHaveBeenCalledTimes(2));
      expect(drawn().size).toBe("normal");
      width.mockRestore();
    });

    it("says so once when the check passes, and leaves the keyboard where it was", async () => {
      renderWays();
      await toCheck();
      const box = screen.getByRole("checkbox");
      box.focus();
      await checkSays();

      expect(screen.getByRole("status")).toHaveTextContent("That worked. You can sign up now.");
      expect(box).toHaveFocus();
      // A renewed check changes nothing a screen reader would say again
      const said = screen.getByRole("status").firstChild;
      await act(() => drawn()["expired-callback"]());
      await checkSays("second-token");
      expect(screen.getByRole("status").firstChild).toBe(said);
    });

    it("keeps Google's button when the check runs out, and sends the newest token", async () => {
      const { requests } = renderWays();
      await toCheck();
      await checkSays("first-token");
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      await act(() => drawn()["expired-callback"]());
      expect(document.querySelector(".paper-signin__google")).not.toBeNull();
      await checkSays("second-token");
      await googleSays();

      expect(JSON.parse(requests.find((r) => r.url === "/auth")!.data).check).toBe("second-token");
    });

    it("holds Google's answer while the check is being renewed, then signs up without a second press", async () => {
      const { requests } = renderWays();
      await toCheck();
      await checkSays("first-token");
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      await act(() => drawn()["expired-callback"]());
      await googleSays();

      expect(requests.some((r) => r.url === "/auth")).toBe(false);
      expect(screen.getByText("One more moment. Finish the check above to go on.")).toBeInTheDocument();
      await checkSays("fresh-token");
      await waitFor(() => expect(requests.some((r) => r.url === "/auth")).toBe(true));
      expect(JSON.parse(requests.find((r) => r.url === "/auth")!.data)).toMatchObject({ token: "google-id-token", check: "fresh-token" });
    });

    it("starts the check again after the server refuses, and never sends a used token twice", async () => {
      const { requests } = renderWays((config) =>
        config.url === "/auth" ? { status: 429, data: { message: "Sign-up is full for today. Please come back tomorrow." } } : undefined
      );
      await toCheck();
      await checkSays("first-token");
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      await googleSays();

      expect(await screen.findByRole("alert")).toHaveTextContent("Sign-up is full for today. Please come back tomorrow.");
      await waitFor(() => expect(check.reset).toHaveBeenCalledWith("widget-1"));
      // Google pressed again before the fresh check is back: held, not sent
      await googleSays();
      expect(requests.filter((r) => r.url === "/auth")).toHaveLength(1);
      await checkSays("second-token");
      await waitFor(() => expect(requests.filter((r) => r.url === "/auth")).toHaveLength(2));
      expect(JSON.parse(requests.filter((r) => r.url === "/auth")[1].data).check).toBe("second-token");
    });

    it("says so when the check fails, with Try again, which starts it afresh and keeps the keyboard's place", async () => {
      renderWays();
      await toCheck();
      await act(() => {
        drawn()["error-callback"]();
      });

      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't check that you are a person. Please try again.");
      expect(check.remove).toHaveBeenCalledWith("widget-1");
      expect(document.querySelector(".paper-signin__google")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByText("First, a quick check that you are a person.")).toHaveFocus();
      await waitFor(() => expect(check.render).toHaveBeenCalledTimes(2));
    });

    it("takes back That worked, Google's button and a held answer when the check fails after it passed", async () => {
      const { requests } = renderWays();
      await toCheck();
      await checkSays();
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      // Google answered while the check was being renewed: held
      await act(() => drawn()["expired-callback"]());
      await googleSays();
      expect(screen.getByText("One more moment. Finish the check above to go on.")).toBeInTheDocument();
      await act(() => {
        drawn()["error-callback"]();
      });

      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't check that you are a person. Please try again.");
      expect(screen.queryByText("That worked. You can sign up now.")).not.toBeInTheDocument();
      expect(screen.queryByText("One more moment. Finish the check above to go on.")).not.toBeInTheDocument();
      expect(document.querySelector(".paper-signin__google")).toBeNull();
      // Try again, pass: Google is asked afresh, and the old answer is never sent
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(check.render).toHaveBeenCalledTimes(2));
      await checkSays("new-token");
      expect(requests.some((r) => r.url === "/auth")).toBe(false);
      expect(screen.getByText("That worked. You can sign up now.")).toBeInTheDocument();
    });

    it("moves the keyboard to Try again when what it was on goes away", async () => {
      renderWays();
      await toCheck();
      // Inside Cloudflare's frame
      const inside = document.createElement("button");
      check.render.mock.calls[0][0].append(inside);
      inside.focus();
      await act(() => {
        drawn()["error-callback"]();
      });
      expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
    });

    it("asks for the script again on Try again when it loaded but left nothing to call", async () => {
      vi.stubGlobal("turnstile", undefined);
      const asked = () => document.head.querySelectorAll('script[src*="challenges.cloudflare.com"]');
      renderWays();
      await answerYear("1985");
      await userEvent.click(screen.getByRole("checkbox"));
      await waitFor(() => expect(asked()).toHaveLength(1));
      act(() => {
        (asked()[0] as HTMLScriptElement).onload!(new Event("load"));
      });
      await screen.findByRole("alert");
      expect(asked()).toHaveLength(0);
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(asked()).toHaveLength(1));
    });

    it("says a second failure afresh", async () => {
      renderWays();
      await toCheck();
      await act(() => {
        drawn()["error-callback"]();
      });
      const first = screen.getByRole("alert");
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(check.render).toHaveBeenCalledTimes(2));
      await act(() => {
        drawn()["error-callback"]();
      });
      expect(screen.getByRole("alert")).not.toBe(first);
    });

    it("says the same when Cloudflare's script can't load", async () => {
      vi.stubGlobal("turnstile", undefined);
      renderWays();
      await answerYear("1985");
      await userEvent.click(screen.getByRole("checkbox"));
      const script = await waitFor(() => {
        const found = document.head.querySelector<HTMLScriptElement>('script[src^="https://challenges.cloudflare.com/turnstile/"]');
        expect(found).not.toBeNull();
        return found!;
      });
      expect(script.src).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
      act(() => {
        script.onerror!(new Event("error"));
      });
      expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't check that you are a person. Please try again.");
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    });

    it("is shut when the server sent no key: no box, no check, no Google, and a way back", async () => {
      renderWays(undefined, "/Collections", undefined, null);
      await answerYear("1985");

      expect(screen.getByText("Sign-up isn't open right now.")).toHaveFocus();
      expect(screen.queryByText(/Sign up with Google to add your kids/)).not.toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
      expect(check.render).not.toHaveBeenCalled();
      expect(google.accounts.id.renderButton).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    });

    it("asks for Cloudflare's script nowhere but here: not on a kid's steps, and not to sign in", async () => {
      vi.stubGlobal("turnstile", undefined);
      const asked = () => document.head.querySelector('script[src*="challenges.cloudflare.com"]');
      renderWays();
      await toGoogle();
      await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
      expect(asked()).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
      await userEvent.type(screen.getByLabelText("What year were you born?"), "1985");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      // On the sign-up step, but the box isn't ticked yet
      expect(asked()).toBeNull();
    });
  });

  it("signs in a Google student through I'm a kid, then I use Google, sending no sign-up", async () => {
    const student = { role: "googleStudent", isAdmin: false, firstName: "Ada" };
    const { requests } = renderWays((config) =>
      config.url === "/auth" ? { status: 200, data: { user: student } } : config.url === "/Login" ? { status: 200, data: student } : undefined
    );

    await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));
    await userEvent.click(screen.getByRole("button", { name: "I use Google" }));
    expect(screen.queryByLabelText("What year were you born?")).not.toBeInTheDocument();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    expect(google.accounts.id.prompt).not.toHaveBeenCalled();
    await googleSays();

    expect(JSON.parse(requests.find((r) => r.url === "/auth")!.data)).toEqual({ token: "google-id-token" });
    expect(screen.getByTestId("where").textContent).toBe("/");
  });

  it.each([
    ["a teacher, a grown-up too, goes home", { role: "grownUp", isAdmin: true }, "/"],
    ["a returning parent lands on My kids", { role: "grownUp", isAdmin: false }, "/MyKids"],
  ])("%s", async (_what, user, where) => {
    renderWays((config) =>
      config.url === "/auth" ? { status: 200, data: { user } } : config.url === "/Login" ? { status: 200, data: user } : undefined
    );

    await toGoogle();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    await googleSays();

    expect(screen.getByTestId("where").textContent).toBe(where);
  });

  // A frame page is a student's: a parent still goes to their own page
  it("takes a parent who signs in on a frame page to My kids", async () => {
    const user = { role: "grownUp", isAdmin: false };
    renderWays(
      (config) =>
        config.url === "/auth" ? { status: 200, data: { user } } : config.url === "/Login" ? { status: 200, data: user } : undefined,
      "/Frame/s1"
    );

    await toGoogle();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    await googleSays();

    expect(screen.getByTestId("where").textContent).toBe("/MyKids");
  });

  it("reads out the server's No account yet line when the account isn't known, and stays open", async () => {
    const line = "No account yet. Grown-ups can sign up. Kids with a badge: tap 'I'm a kid', then 'I have my badge'.";
    const { onHide } = renderWays((config) => (config.url === "/auth" ? { status: 404, data: { message: line } } : undefined));

    await toGoogle();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    await googleSays();

    expect(await screen.findByRole("alert")).toHaveTextContent(line);
    expect(onHide).not.toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/Collections");
  });

  it("says so plainly when the sign-in can't reach us", async () => {
    renderWays((config) => (config.url === "/auth" ? "offline" : undefined));

    await toGoogle();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    await googleSays();

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work.");
  });

  it("goes back one step at a time, to where each step came from", async () => {
    renderWays();
    const back = () => userEvent.click(screen.getByRole("button", { name: "Back" }));

    await toSignUp();
    await back();
    expect(screen.getByRole("heading", { name: "For grown-ups" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await back();
    expect(screen.getByRole("heading", { name: "For grown-ups" })).toBeInTheDocument();
    await back();
    expect(screen.getByRole("heading", { name: "Who's here?" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));
    await userEvent.click(screen.getByRole("button", { name: "I use Google" }));
    await back();
    expect(screen.getByRole("heading", { name: "How do you get in?" })).toBeInTheDocument();
    await back();
    expect(screen.getByRole("heading", { name: "Who's here?" })).toBeInTheDocument();
  });

  it("a parent whose page couldn't open still lands on My kids after Try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const answers = loginAnswers(500, { status: 200, data: { role: "grownUp", isAdmin: false } });
    const { onHide } = renderWays((config) => answers(config));
    await toGoogle();
    await waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled());
    await googleSays();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

    await waitFor(() => expect(onHide).toHaveBeenCalled());
    expect(screen.getByTestId("where").textContent).toBe("/MyKids");
  });

  // A kid's way in: the code on their slip, their picked name, their words
  describe("I have my badge", () => {
    const KIDS = [
      { id: "kid-1", name: "Brave Otter" },
      { id: "kid-2", name: "Calm Heron" },
    ];
    const family = (config: InternalAxiosRequestConfig): Outcome | undefined => {
      if (config.url === "/auth/class") return { status: 200, data: { kids: KIDS } };
      if (config.url === "/Login") return { status: 200, data: { firstName: "Brave Otter", role: "kid" } };
      return undefined;
    };
    const toSlip = async () => {
      await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));
      await userEvent.click(screen.getByRole("button", { name: "I have my badge" }));
    };
    const typeCode = async (code = "abcd 2345") => {
      await toSlip();
      await userEvent.type(screen.getByLabelText("Type the code on your badge"), code);
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
    };
    const bodyOf = (config?: InternalAxiosRequestConfig) => JSON.parse(String(config?.data));

    const corals = () => screen.getAllByRole("button").filter((button) => button.classList.contains("paper-btn--action"));

    it("I'm a kid is the one coral button on the first screen, right after Close", () => {
      renderWays();

      expect(corals()).toHaveLength(1);
      expect(corals()[0]).toHaveAccessibleName("I'm a kid");
      expect(screen.getAllByRole("button")[1]).toBe(corals()[0]);
    });

    it("then I have my badge is the one coral button, with the kid's other ways in", async () => {
      renderWays();
      await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));

      expect(screen.getByRole("heading", { name: "How do you get in?" })).toHaveFocus();
      expect(corals()).toHaveLength(1);
      expect(corals()[0]).toHaveAccessibleName("I have my badge");
      expect(corals()[0]).toHaveAccessibleDescription("The paper with your code on it");
      expect(screen.getByRole("button", { name: "I use Google" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "I forgot" })).toBeInTheDocument();
      expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    });

    it("a kid who signs in from the Write page stays there", async () => {
      const { onHide } = renderWays(family, "/write");
      await typeCode();
      await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
      await userEvent.type(screen.getByLabelText(/Type your secret words/), "red kite river");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
      await userEvent.click(await screen.findByRole("button", { name: "No, it's at school or a library" }));

      await waitFor(() => expect(onHide).toHaveBeenCalled());
      expect(screen.getByTestId("where")).toHaveTextContent("/write");
    });

    it("asks for the code, then shows the family's names in two columns", async () => {
      const { requests } = renderWays(family);
      await typeCode();

      expect(bodyOf(requests.find((config) => config.url === "/auth/class"))).toEqual({ code: "abcd 2345" });
      expect(await screen.findByText("Tap your name")).toHaveFocus();
      const names = screen.getByRole("list");
      expect(names).toHaveClass("paper-signin__names");
      expect(screen.getByRole("button", { name: "Brave Otter" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
      expect(google.accounts.id.initialize).not.toHaveBeenCalled();
    });

    it("says so when no family has the code, and keeps what was typed", async () => {
      const line = "No family has that code. Check it, then try again.";
      renderWays((config) => (config.url === "/auth/class" ? { status: 404, data: { message: line } } : undefined));
      await typeCode("WRONG123");

      expect(await screen.findByRole("alert")).toHaveTextContent(line);
      expect(screen.getByLabelText("Type the code on your badge")).toHaveValue("WRONG123");
      expect(screen.getByLabelText("Type the code on your badge")).toHaveAccessibleDescription(line);
    });

    it("says a paused family's line without marking the code wrong", async () => {
      renderWays((config) => (config.url === "/auth/class" ? { status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } } : undefined));
      await typeCode();

      const line = await screen.findByRole("alert");
      expect(line).toHaveTextContent("Writing is paused for now. Ask your grown-up.");
      expect(line).toHaveClass("paper-signin__paused");
      const box = screen.getByLabelText("Type the code on your badge");
      expect(box).toHaveAccessibleDescription("Writing is paused for now. Ask your grown-up.");
      expect(box).not.toBeInvalid();
      expect(box).toHaveValue("abcd 2345");
    });

    it("asks for a code before sending anything", async () => {
      const { requests } = renderWays(family);
      await toSlip();
      await userEvent.click(screen.getByRole("button", { name: "Next" }));

      expect(screen.getByRole("alert")).toHaveTextContent("Type the code on your badge.");
      expect(requests.some((config) => config.url === "/auth/class")).toBe(false);
    });

    it("signs the kid in with the code, the name they tapped and their secret words", async () => {
      const { requests, onHide } = renderWays(family);
      await typeCode();
      await userEvent.click(await screen.findByRole("button", { name: "Calm Heron" }));
      await userEvent.type(screen.getByLabelText("Hi, Calm Heron! Type your secret words"), "red  Kite river");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
      await userEvent.click(await screen.findByRole("button", { name: "No, it's at school or a library" }));

      await waitFor(() => expect(onHide).toHaveBeenCalled());
      expect(bodyOf(requests.find((config) => config.url === "/auth/kid"))).toEqual({
        code: "abcd 2345",
        kidId: "kid-2",
        secret: "red  Kite river",
      });
      expect(requests.some((config) => config.url === "/Login")).toBe(true);
      expect(screen.getByTestId("where")).toHaveTextContent("/");
    });

    it("says why wrong words were refused, and how long to wait", async () => {
      const line = "Too many tries. Wait a bit, then try again.";
      const { onHide } = renderWays((config) =>
        config.url === "/auth/kid" ? { status: 429, data: { message: line, waitSeconds: 90 } } : family(config)
      );
      await typeCode();
      await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
      await userEvent.type(screen.getByLabelText(/Type your secret words/), "not my words");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(`${line} You can try again in 2 minutes.`);
      expect(screen.getByLabelText(/Type your secret words/)).toHaveValue("not my words");
      expect(onHide).not.toHaveBeenCalled();
    });

    it("\"I forgot\" says what to do, on the code step and the words step", async () => {
      renderWays(family);
      await toSlip();
      await userEvent.click(screen.getByRole("button", { name: "I forgot" }));
      expect(screen.getByRole("status")).toHaveTextContent(
        "Ask your grown-up. They can see your badge on My kids, or get you a number."
      );

      await userEvent.type(screen.getByLabelText("Type the code on your badge"), "ABCD2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
      await userEvent.click(screen.getByRole("button", { name: "I forgot" }));
      expect(screen.getByRole("status")).toHaveTextContent("Ask your grown-up.");
    });

    it("Back goes one step at a time, and the code is still there", async () => {
      renderWays(family);
      await typeCode();
      await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByText("Tap your name")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByLabelText("Type the code on your badge")).toHaveValue("abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("heading", { name: "How do you get in?" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("button", { name: "I'm a grown-up" })).toBeInTheDocument();
    });

    it("says so when the family has no kids yet", async () => {
      renderWays((config) => (config.url === "/auth/class" ? { status: 200, data: { kids: [] } } : undefined));
      await typeCode();

      expect(await screen.findByText("No kids here yet. Ask your grown-up to add you.")).toBeInTheDocument();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });

    // After a first slip sign-in on a device: one question
    describe("Is this your family's computer or tablet?", () => {
      const slipIn = async () => {
        await typeCode();
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
        await userEvent.type(screen.getByLabelText(/Type your secret words/), "red kite river");
        await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
        return screen.findByText("Is this your family's computer or tablet?");
      };
      const sent = (requests: InternalAxiosRequestConfig[], url: string) =>
        requests.filter((config) => config.url === url && config.method === "post");

      it("asks once the words are right, with two buttons alike and neither coral", async () => {
        const { requests, onHide } = renderWays(family);
        expect(await slipIn()).toHaveFocus();

        const yes = screen.getByRole("button", { name: "Yes, it's ours" });
        const no = screen.getByRole("button", { name: "No, it's at school or a library" });
        expect(yes.className).toBe(no.className);
        expect(yes).not.toHaveClass("paper-btn--action");
        // Nothing is told to the server, and the pop-up stays, until an answer
        expect(sent(requests, "/auth/device")).toHaveLength(0);
        expect(onHide).not.toHaveBeenCalled();
      });

      it("\"Yes, it's ours\" makes the device know the kid, then lets them in", async () => {
        const { requests, onHide } = renderWays(family);
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name: "Yes, it's ours" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(sent(requests, "/auth/device")).toHaveLength(1);
        expect(requests.some((config) => config.url === "/Login")).toBe(true);
      });

      it("\"No\" leaves nothing on the device, and lets them in", async () => {
        const { requests, onHide } = renderWays(family);
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name: "No, it's at school or a library" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(sent(requests, "/auth/device")).toHaveLength(0);
      });

      it("closing it counts as No: nothing on the device, and the kid is still let in", async () => {
        const { requests, onHide } = renderWays(family);
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name: "Close" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(sent(requests, "/auth/device")).toHaveLength(0);
        expect(requests.some((config) => config.url === "/Login")).toBe(true);
      });

      it.each(["Yes, it's ours", "Close"])("%s, but the page can't open: says so, and Try again lets the kid in", async (name) => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const answers = loginAnswers("offline", { status: 200, data: { firstName: "Brave Otter", role: "kid" } });
        const { requests, onHide } = renderWays((config) => answers(config) ?? family(config));
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name }));

        await waitFor(() => expect(screen.getByText(COULDNT_OPEN)).toHaveFocus());
        expect(onHide).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Try again" }));
        await waitFor(() => expect(onHide).toHaveBeenCalledTimes(1));
        expect(sent(requests, "/auth/kid")).toHaveLength(1);
      });

      it("a sign-in that didn't hold starts afresh, with no button stuck", async () => {
        renderWays((config) => loginAnswers(401)(config) ?? family(config));
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name: "Yes, it's ours" }));
        await userEvent.click(await screen.findByRole("button", { name: "Sign in again" }));

        expect(await slipIn()).toHaveFocus();
      });

      it("lets the kid in even when \"Yes\" can't reach us", async () => {
        const { onHide } = renderWays((config) =>
          config.url === "/auth/device" && config.method === "post" ? "offline" : family(config)
        );
        await slipIn();
        await userEvent.click(screen.getByRole("button", { name: "Yes, it's ours" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
      });

      it("isn't asked on a device that knows the kid already", async () => {
        const { requests, onHide } = renderWays((config) =>
          config.url === "/auth/device" && config.method === "get"
            ? { status: 200, data: { kids: [{ ...KIDS[0], private: false }] } }
            : family(config)
        );
        await screen.findByText("Who's writing?");
        await typeCode();
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
        await userEvent.type(screen.getByLabelText(/Type your secret words/), "red kite river");
        await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(sent(requests, "/auth/device")).toHaveLength(0);
      });
    });

    // On a device that knows kids
    describe("Who's writing?", () => {
      const KNOWN = [
        { id: "kid-1", name: "Brave Otter", private: false },
        { id: "kid-2", name: "Calm Heron", private: true },
      ];
      const device = (config: InternalAxiosRequestConfig): Outcome | undefined =>
        config.url === "/auth/device" && config.method === "get" ? { status: 200, data: { kids: KNOWN } } : family(config);
      const tapsOf = (requests: InternalAxiosRequestConfig[]) =>
        requests.filter((config) => config.url === "/auth/tap").map(bodyOf);

      it("shows a button for each kid the device knows, above the other ways in", async () => {
        renderWays(device);

        expect(await screen.findByText("Who's writing?")).toBeInTheDocument();
        const names = screen.getByRole("list", { name: "Who's writing?" });
        expect(names).toHaveClass("paper-signin__names");
        expect(screen.getByRole("button", { name: "Brave Otter" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
        // Then someone else's way in, the same two as on any device
        expect(screen.getByText("Someone else?")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "I'm a kid" })).toHaveClass("paper-btn--action");
        expect(screen.getByRole("button", { name: "I'm a grown-up" })).toBeInTheDocument();
        // Nobody can forget another kid from here
        expect(screen.queryByRole("button", { name: /forget/i })).not.toBeInTheDocument();
      });

      describe("with a paused family", () => {
        const PAUSED_LINE = "Writing is paused for now. Ask your grown-up.";
        const withPaused = (kids: object[]) => (config: InternalAxiosRequestConfig): Outcome | undefined =>
          config.url === "/auth/device" && config.method === "get" ? { status: 200, data: { kids } } : family(config);

        it("puts paused names and the line in one box, with nothing to press, and keeps the others' buttons", async () => {
          renderWays(withPaused([{ ...KNOWN[0], paused: true }, { id: "kid-3", name: "Sunny Fox", private: false, paused: true }, KNOWN[1]]));

          const box = (await screen.findByText(PAUSED_LINE)).closest("p")!;
          expect(box).toHaveTextContent("Brave Otter and Sunny Fox");
          expect(box.closest('[role="status"]')).not.toBeNull();
          expect(screen.queryByRole("button", { name: "Brave Otter" })).not.toBeInTheDocument();
          expect(screen.queryByRole("button", { name: "Sunny Fox" })).not.toBeInTheDocument();
          expect(within(screen.getByRole("list", { name: "Who's writing?" })).getAllByRole("button")).toHaveLength(1);
          expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
          // The box comes right after the heading, before the names
          const heading = screen.getByText("Who's writing?");
          expect(heading.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
          expect(box.compareDocumentPosition(screen.getByRole("list", { name: "Who's writing?" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it("shows no list when every name is paused, and still offers the other ways in", async () => {
          renderWays(withPaused([{ ...KNOWN[0], paused: true }]));

          expect((await screen.findByText(PAUSED_LINE)).closest("p")).toHaveTextContent("Brave Otter");
          expect(screen.getByText("Who's writing?")).toBeInTheDocument();
          expect(screen.queryByRole("list")).not.toBeInTheDocument();
          expect(screen.getByRole("button", { name: "I'm a kid" })).toBeInTheDocument();
        });

        it("writes three names with commas and an and", async () => {
          renderWays(
            withPaused([
              { ...KNOWN[0], paused: true },
              { ...KNOWN[1], paused: true },
              { id: "kid-3", name: "Sunny Fox", private: false, paused: true },
            ])
          );

          expect((await screen.findByText(PAUSED_LINE)).closest("p")).toHaveTextContent("Brave Otter, Calm Heron and Sunny Fox");
        });

        it("has the status box in the page before any name comes, and it is empty with nobody paused", async () => {
          renderWays(device);

          const box = document.querySelector('.paper-signin__step [role="status"]');
          expect(box).not.toBeNull();
          await screen.findByText("Who's writing?");
          expect(box).toBeEmptyDOMElement();
        });

        it("moves a name into the box when a tap says the family was just paused", async () => {
          const { onHide } = renderWays((config) => (config.url === "/auth/tap" ? { status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } } : device(config)));
          await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));

          expect((await screen.findByText(PAUSED_LINE)).closest("p")).toHaveTextContent("Brave Otter");
          expect(screen.queryByRole("button", { name: "Brave Otter" })).not.toBeInTheDocument();
          expect(screen.getByRole("button", { name: "Calm Heron" })).toBeEnabled();
          expect(screen.queryByRole("alert")).not.toBeInTheDocument();
          expect(onHide).not.toHaveBeenCalled();
          // The pressed button is gone: the keyboard isn't left nowhere
          expect(screen.getByText("Who's writing?")).toHaveFocus();
        });

        it("says the line, not 'wrong words', when a private kid's words meet a pause, and Back shows them as paused", async () => {
          renderWays((config) => (config.url === "/auth/tap" ? { status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } } : device(config)));
          await userEvent.click(await screen.findByRole("button", { name: "Calm Heron" }));
          const box = screen.getByLabelText("Hi, Calm Heron! Type your secret words");
          await userEvent.type(box, "red kite river");
          await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

          expect(await screen.findByRole("alert")).toHaveClass("paper-signin__paused");
          expect(box).toHaveAttribute("aria-invalid", "false");
          await userEvent.click(screen.getByRole("button", { name: "Back" }));
          expect((await screen.findByText(PAUSED_LINE)).closest("p")).toHaveTextContent("Calm Heron");
          expect(screen.queryByRole("button", { name: "Calm Heron" })).not.toBeInTheDocument();
        });
      });

      it("shows nothing extra on a device that knows nobody", async () => {
        const { requests } = renderWays(family);
        await waitFor(() => expect(requests.some((config) => config.url === "/auth/device")).toBe(true));

        expect(screen.queryByText("Who's writing?")).not.toBeInTheDocument();
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
      });

      it("tapping a name gets that kid in, with no words typed", async () => {
        const { requests, onHide } = renderWays(device);
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(tapsOf(requests)).toEqual([{ kidId: "kid-1" }]);
        expect(requests.some((config) => config.url === "/Login")).toBe(true);
        expect(screen.queryByText("Is this your family's computer or tablet?")).not.toBeInTheDocument();
      });

      it("a sign-in that didn't hold: Sign in again, and every name works", async () => {
        const answers = loginAnswers(401, 401, { status: 200, data: { firstName: "Calm Heron", role: "kid" } });
        const { onHide } = renderWays((config) => answers(config) ?? device(config));
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));
        await waitFor(() => expect(screen.getByText(DIDNT_HOLD)).toHaveFocus());
        await userEvent.click(screen.getByRole("button", { name: "Sign in again" }));
        expect(screen.getByRole("heading", { name: "Hi! Ready to write?" })).toHaveFocus();

        for (const last of [false, true]) {
          await userEvent.click(await screen.findByRole("button", { name: "Calm Heron" }));
          await userEvent.type(screen.getByLabelText("Hi, Calm Heron! Type your secret words"), "red kite river");
          await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
          if (!last) await userEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
        }
        await waitFor(() => expect(onHide).toHaveBeenCalledTimes(1));
      });

      it("a kid whose notebook is kept private types their secret words first", async () => {
        const { requests, onHide } = renderWays(device);
        await userEvent.click(await screen.findByRole("button", { name: "Calm Heron" }));

        // Nothing is sent before the words: an empty try would count as a wrong one
        expect(tapsOf(requests)).toEqual([]);
        await userEvent.type(screen.getByLabelText("Hi, Calm Heron! Type your secret words"), "red kite river");
        await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

        await waitFor(() => expect(onHide).toHaveBeenCalled());
        expect(tapsOf(requests)).toEqual([{ kidId: "kid-2", secret: "red kite river" }]);
        expect(requests.some((config) => config.url === "/auth/kid")).toBe(false);
      });

      it("Back from a private kid's words goes to Who's writing?", async () => {
        renderWays(device);
        await userEvent.click(await screen.findByRole("button", { name: "Calm Heron" }));
        await userEvent.click(screen.getByRole("button", { name: "Back" }));

        expect(screen.getByText("Who's writing?")).toBeInTheDocument();
      });

      it("says so, and takes the name away, when the device doesn't know the kid any more", async () => {
        const line = "This computer doesn't know you any more. Use your badge, or ask your grown-up.";
        const { onHide } = renderWays((config) =>
          config.url === "/auth/tap" ? { status: 401, data: { message: line } } : device(config)
        );
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(line);
        expect(screen.queryByRole("button", { name: "Brave Otter" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
        expect(onHide).not.toHaveBeenCalled();
      });

      // Only the server's "no" takes a name away. A bad connection, a
      // server fault or "too soon" leave it there to tap again.
      it.each([
        ["there is no connection", "offline" as const, "That didn't work. Check your internet connection, then try again."],
        ["the server has a fault", { status: 500, data: { message: "Something went wrong. Try again." } }, "Something went wrong. Try again."],
        ["it is too soon to try again", { status: 429, data: { message: "Too many tries. Wait a bit." } }, "Too many tries. Wait a bit."],
      ])("keeps the name when %s", async (_why, outcome, line) => {
        renderWays((config) => (config.url === "/auth/tap" ? outcome : device(config)));
        await userEvent.click(await screen.findByRole("button", { name: "Brave Otter" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(line);
        expect(screen.getByRole("button", { name: "Brave Otter" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
      });

      it("comes first when the Welcome page's button asked for the slip", async () => {
        renderWays(device, "/", "slip");

        expect(await screen.findByText("Who's writing?")).toBeInTheDocument();
        expect(screen.queryByLabelText("Type the code on your badge")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "I'm a kid" })).toBeInTheDocument();
      });
    });

    it("opens on the code when the Welcome page's button asked for the slip", () => {
      renderWays(family, "/", "slip");

      expect(screen.getByLabelText("Type the code on your badge")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "I'm a grown-up" })).not.toBeInTheDocument();
    });
  });

  describe("I have a number", () => {
    const signedIn = (config: InternalAxiosRequestConfig): Outcome | undefined => {
      if (config.url === "/auth/number") return { status: 200, data: {} };
      if (config.url === "/Login") return { status: 200, data: { firstName: "Brave Otter", role: "kid" } };
      return undefined;
    };
    const numbersOf = (requests: InternalAxiosRequestConfig[]) =>
      requests.filter((config) => config.url === "/auth/number").map((config) => JSON.parse(String(config.data)));
    const toNumber = async () => {
      await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));
      await userEvent.click(screen.getByRole("button", { name: "I have a number" }));
    };
    const oneFamily = (also: (config: InternalAxiosRequestConfig) => Outcome | undefined) => (config: InternalAxiosRequestConfig) =>
      config.url === "/auth/device" && config.method === "get"
        ? { status: 200, data: { kids: [{ id: "kid-1", name: "Brave Otter", private: false }], oneFamily: true } }
        : also(config);

    it("says a paused family's line without marking the number wrong", async () => {
      renderWays(oneFamily((config) => (config.url === "/auth/number" ? { status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } } : undefined)));
      await screen.findByText("Who's writing?");
      await toNumber();
      const box = screen.getByRole("textbox");
      await userEvent.type(box, "123456");
      await userEvent.click(screen.getByRole("button", { name: /^(Next|Start writing|Go)$/ }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Writing is paused for now. Ask your grown-up.");
      expect(box).not.toBeInvalid();
    });

    it("sits under I have my badge, which stays the one coral button", async () => {
      renderWays();
      await userEvent.click(screen.getByRole("button", { name: "I'm a kid" }));

      const number = screen.getByRole("button", { name: "I have a number" });
      expect(number).toHaveAccessibleDescription("from my grown-up");
      expect(number).not.toHaveClass("paper-btn--action");
      const buttons = screen.getAllByRole("button");
      expect(buttons.indexOf(number)).toBe(buttons.indexOf(screen.getByRole("button", { name: "I have my badge" })) + 1);
    });

    it("on a new device: the family code, then the number, and the kid is in", async () => {
      const { requests, onHide } = renderWays(signedIn);
      await toNumber();

      expect(screen.getByLabelText("Type your family code")).toHaveAccessibleDescription("Your grown-up has it. It's on your badge too.");
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      // Nothing is sent for the code alone: it goes with the number
      expect(numbersOf(requests)).toEqual([]);
      const box = screen.getByLabelText("Type the number from your grown-up");
      expect(box).toHaveAttribute("inputmode", "numeric");
      expect(box).toHaveAttribute("autocomplete", "one-time-code");
      await userEvent.type(box, "482 913");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      await waitFor(() => expect(onHide).toHaveBeenCalled());
      expect(numbersOf(requests)).toEqual([{ number: "482 913", code: "abcd 2345" }]);
      expect(requests.some((config) => config.url === "/Login")).toBe(true);
      expect(screen.queryByText("Is this your family's computer or tablet?")).not.toBeInTheDocument();
    });

    it("sends the number once: Try again asks only who is signed in", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const answers = loginAnswers("offline", 401);
      const { requests, onHide } = renderWays(oneFamily((config) => answers(config) ?? signedIn(config)));
      await screen.findByText("Who's writing?");
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482913");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
      await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

      expect(await screen.findByText(DIDNT_HOLD)).toHaveFocus();
      expect(numbersOf(requests)).toHaveLength(1);
      expect(onHide).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Sign in again" }));
      expect(await screen.findByRole("button", { name: "Brave Otter" })).toBeEnabled();
    });

    it("asks for what's missing and sends nothing", async () => {
      const { requests } = renderWays(signedIn);
      await toNumber();
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Type the family code.");

      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
      expect(screen.getByRole("alert")).toHaveTextContent("Type the number.");
      expect(numbersOf(requests)).toEqual([]);
    });

    it("reads out the server's words for a wrong number, and stays open", async () => {
      const { onHide } = renderWays((config) =>
        config.url === "/auth/number"
          ? { status: 401, data: { message: "That number didn't work. Ask your grown-up for a new one." } }
          : undefined
      );
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482 931");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("That number didn't work. Ask your grown-up for a new one.");
      expect(screen.getByLabelText("Type the number from your grown-up")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("Type the number from your grown-up")).toHaveAccessibleDescription(
        "That number didn't work. Ask your grown-up for a new one."
      );
      expect(onHide).not.toHaveBeenCalled();
    });

    it("on a device that knows one family: no code, with Use a code for anyone else", async () => {
      const { requests, onHide } = renderWays(oneFamily(signedIn));
      await screen.findByText("Who's writing?");
      await toNumber();

      expect(screen.queryByLabelText("Type your family code")).not.toBeInTheDocument();
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482913");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      await waitFor(() => expect(onHide).toHaveBeenCalled());
      expect(numbersOf(requests)).toEqual([{ number: "482913" }]);
    });

    it("Use a code asks for the family code first", async () => {
      renderWays(oneFamily(signedIn));
      await screen.findByText("Who's writing?");
      await toNumber();
      await userEvent.click(screen.getByRole("button", { name: "Use a code" }));

      expect(screen.getByLabelText("Type your family code")).toBeInTheDocument();
    });

    it("a number for several kids: the device knows them now, and each taps their name", async () => {
      let known: { id: string; name: string; private: boolean }[] = [];
      const { onHide } = renderWays((config) => {
        if (config.url === "/auth/device" && config.method === "get") return { status: 200, data: { kids: known } };
        if (config.url === "/auth/number") {
          known = [
            { id: "kid-1", name: "Brave Otter", private: false },
            { id: "kid-2", name: "Calm Heron", private: false },
          ];
          return { status: 200, data: { whoIsWriting: true } };
        }
        return undefined;
      });
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482913");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      expect(await screen.findByText("Who's writing?")).toHaveFocus();
      expect(screen.getByRole("button", { name: "Brave Otter" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Calm Heron" })).toBeInTheDocument();
      expect(onHide).not.toHaveBeenCalled();
    });

    // "Forget me" found the kid wasn't signed in any more (tasks/review-small-fixes-plan.md, PR 6)
    describe("after a \"Forget me\" that found the kid signed out", () => {
      const line = "Tap your name, then press Forget me again.";
      const otterLive = { id: "kid-1", name: "Brave Otter", private: false };
      const foxLive = { id: "kid-2", name: "Calm Heron", private: false };

      it("says to tap their name, in a box a screen reader is already watching", async () => {
        let answer: (o: Outcome) => void = () => {};
        const later = new Promise<Outcome>((done) => (answer = done));
        renderWays(
          (config) => (config.url === "/auth/device" && config.method === "get" ? (later as unknown as Outcome) : undefined),
          "/",
          "forget-again",
          CHECK_KEY,
          "kid-1"
        );
        await screen.findByRole("heading", { name: "Hi! Ready to write?" });
        // Before the names come: the box is there, and empty
        const boxes = screen.getAllByRole("status");
        expect(boxes.some((box) => box.textContent === "")).toBe(true);
        expect(screen.queryByText(line)).not.toBeInTheDocument();

        answer({ status: 200, data: { kids: [otterLive, foxLive] } });
        const said = await screen.findByText(line);
        expect(said.closest("[role=status]")).toBeInTheDocument();
        expect(boxes).toContain(said.closest("[role=status]"));
      });

      it.each<[string, { id: string; name: string; private: boolean; paused?: boolean }[]]>([
        ["their family is paused", [{ ...otterLive, paused: true }, foxLive]],
        ["the device no longer lists them", [foxLive]],
        ["the device knows no kid", []],
      ])("says nothing of it when %s", async (_, kids) => {
        let answered = false;
        renderWays(
          (config) => {
            if (config.url !== "/auth/device" || config.method !== "get") return undefined;
            answered = true;
            return { status: 200, data: { kids } };
          },
          "/",
          "forget-again",
          CHECK_KEY,
          "kid-1"
        );
        await waitFor(() => expect(answered).toBe(true));
        if (kids.length) await screen.findByText("Who's writing?");
        // A moment for the answer to be drawn
        await act(async () => {});
        expect(screen.queryByText(line)).not.toBeInTheDocument();
      });

      it("has no such line when the sheet opens any other way", async () => {
        renderWays(
          (config) =>
            config.url === "/auth/device" && config.method === "get" ? { status: 200, data: { kids: [otterLive] } } : undefined,
          "/"
        );
        await screen.findByText("Who's writing?");
        expect(screen.queryByText(line)).not.toBeInTheDocument();
      });
    });

    it("a device that knows kids of more than one family still asks for the code", async () => {
      renderWays((config) =>
        config.url === "/auth/device" && config.method === "get"
          ? { status: 200, data: { kids: [{ id: "kid-1", name: "Brave Otter", private: false }] } }
          : undefined
      );
      await screen.findByText("Who's writing?");
      await toNumber();

      expect(screen.getByLabelText("Type your family code")).toBeInTheDocument();
    });

    it("a code of only dashes or spaces counts as no code", async () => {
      renderWays();
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "- -");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));

      expect(screen.getByRole("alert")).toHaveTextContent("Type the family code.");
    });

    it("Back after a wrong number leaves the old message behind", async () => {
      renderWays((config) =>
        config.url === "/auth/number" ? { status: 401, data: { message: "That number didn't work. Ask your grown-up for a new one." } } : undefined
      );
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482931");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));
      await screen.findByRole("alert");
      await userEvent.click(screen.getByRole("button", { name: "Back" }));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Type your family code")).not.toHaveAttribute("aria-invalid", "true");
    });

    it("says what to do if the names can't be loaded after a number for several kids", async () => {
      let asked = 0;
      renderWays((config) => {
        if (config.url === "/auth/device" && config.method === "get") return asked++ === 0 ? { status: 200, data: { kids: [] } } : 500;
        if (config.url === "/auth/number") return { status: 200, data: { whoIsWriting: true } };
        return undefined;
      });
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.type(screen.getByLabelText("Type the number from your grown-up"), "482913");
      await userEvent.click(screen.getByRole("button", { name: "Start writing" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("You're set up. Close this and open it again to see your names.");
    });

    it("goes back one step at a time", async () => {
      renderWays();
      await toNumber();
      await userEvent.type(screen.getByLabelText("Type your family code"), "abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByLabelText("Type your family code")).toHaveValue("abcd 2345");
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("heading", { name: "How do you get in?" })).toBeInTheDocument();
    });
  });
});

describe("Google's script", () => {
  it("is not on the page until someone is about to sign in with Google", async () => {
    const html = (await import("../../index.html?raw")).default;

    expect(html).not.toContain("accounts.google.com");
  });
});
