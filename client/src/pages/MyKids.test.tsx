import { afterEach, describe, expect, it, vi } from "vitest";
import { YES } from "../saidYes";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import MyKids from "./MyKids";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// My kids: a grown-up's own family. They add a kid (the app picks the name
// and secret words), show or renew the secret, print a slip, pick another
// name until the kid's first sign-in, see and end the kid's devices, keep a
// notebook private, and make a new code.

type Kid = { id: string; name: string; devices: number; private: boolean; canRename: boolean; removeAt?: string };
const otter: Kid = { id: "kid-1", name: "Brave Otter", devices: 0, private: false, canRename: true };
const fox: Kid = { id: "kid-2", name: "Quiet Fox", devices: 2, private: false, canRename: false };
const family = (kids: Kid[] = [otter], code = "BCDF2345") => ({ _id: "f1", code, kids });

const parent = { id: "g-parent", firstName: "Ana", role: "grownUp" as const };

const renderKids = (
  respond: (config: InternalAxiosRequestConfig) => Outcome | undefined = () => undefined,
  families: Outcome = { status: 200, data: [family()] },
  state: Parameters<typeof renderWithApp>[1] = {}
) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const { store } = renderWithApp(<MyKids />, {
    state: { user: parent },
    ...state,
    respond: (config) => {
      requests.push(config);
      const own = respond(config);
      if (own !== undefined) return own;
      if (config.method === "get" && config.url === "/Family") return families;
      if (config.method === "get" && config.url?.endsWith("/secret")) return { status: 200, data: { secret: "frog map tent" } };
      return 404;
    },
  });
  const sent = () => requests.filter((r) => r.url !== "/Family").map((r) => `${r.method} ${r.url}`);
  return { sent, requests, store };
};
const card = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
const said = () => screen.getAllByRole("status").map((el) => el.textContent).join(" ");

afterEach(() => vi.restoreAllMocks());

describe("My kids", () => {
  it("has one button with no kids yet: Add a kid", async () => {
    renderKids(undefined, { status: 200, data: [family([])] });

    expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    // (and, at the page's foot, "Delete my account")
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Add a kid", "Delete my account"]);
    // A first load never moves focus
    expect(document.body).toHaveFocus();
    expect(screen.queryByText(/Family code/)).not.toBeInTheDocument();
  });

  it("adds a kid with one press, and says their name", async () => {
    const { sent } = renderKids(
      (config) => (config.method === "post" && config.url === "/Family/f1/kids" ? { status: 201, data: family([otter]) } : undefined),
      { status: 200, data: [family([])] }
    );

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));

    expect(await screen.findByRole("heading", { name: "Brave Otter" })).toBeInTheDocument();
    expect(sent()).toEqual(["post /Family/f1/kids"]);
    expect(said()).toContain("Brave Otter is added.");
    expect(screen.getByText("BCDF 2345")).toBeInTheDocument();
  });

  it("says why when the family is full", async () => {
    renderKids((config) =>
      config.method === "post" ? { status: 409, data: { message: "A family can have 6 kids at most" } } : undefined
    );

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("A family can have 6 kids at most.");
  });

  describe("while the family is paused", () => {
    const paused = { status: 200, data: [{ ...family(), paused: true }] } as Outcome;

    it("says so once, under the heading, with no alert, and offers no Add a kid, number or New secret", async () => {
      renderKids(undefined, paused);

      const notice = (await screen.findByText("Writing is paused for now.")).closest("div")!;
      expect(notice).toHaveTextContent("The site's owner paused your family.");
      expect(notice).toHaveTextContent("You can't add a kid, get a number or make new secret words until then. Your kids' sentences are safe.");
      expect(notice).not.toHaveAttribute("role");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(document.body).toHaveFocus();
      expect(screen.queryByRole("button", { name: "Add a kid" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Get a number" })).not.toBeInTheDocument();
      expect(screen.queryByText("Get a number for your kid")).not.toBeInTheDocument();

      const otterCard = await card("Brave Otter");
      fireEvent.click(within(otterCard).getByRole("button", { name: "Show secret for Brave Otter" }));
      expect(await within(otterCard).findByText("frog map tent")).toBeInTheDocument();
      expect(within(otterCard).queryByRole("button", { name: "New secret for Brave Otter" })).not.toBeInTheDocument();
    });

    it("keeps New code, the badge, Keep private and Sign out on every device", async () => {
      renderKids(undefined, paused);
      const otterCard = await card("Brave Otter");

      expect(screen.getByRole("button", { name: "New code" })).toBeInTheDocument();
      expect(within(otterCard).getByRole("checkbox")).toBeInTheDocument();
      expect(within(otterCard).getByRole("button", { name: /Show secret/ })).toBeInTheDocument();
      expect(within(otterCard).getByRole("button", { name: /Print badge/ })).toBeInTheDocument();
    });

    it("says so for a paused family with no kids yet", async () => {
      renderKids(undefined, { status: 200, data: [{ ...family([]), paused: true }] });

      expect(await screen.findByText("Writing is paused for now.")).toBeInTheDocument();
      expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Delete my account"]);
    });

    it("shows no notice for a family that isn't paused", async () => {
      renderKids();
      await card("Brave Otter");

      expect(screen.queryByText("Writing is paused for now.")).not.toBeInTheDocument();
    });
  });

  it("shows a kid's secret words only when asked, and hides them again", async () => {
    const { sent } = renderKids();
    const otterCard = await card("Brave Otter");
    expect(screen.queryByText("frog map tent")).not.toBeInTheDocument();

    fireEvent.click(within(otterCard).getByRole("button", { name: "Show secret for Brave Otter" }));

    expect(await within(otterCard).findByText("frog map tent")).toBeInTheDocument();
    expect(sent()).toEqual(["get /Family/kids/kid-1/secret"]);
    fireEvent.click(within(otterCard).getByRole("button", { name: "Hide secret for Brave Otter" }));
    expect(screen.queryByText("frog map tent")).not.toBeInTheDocument();
  });

  it("warns before New secret, and keeps the old words on a no", async () => {
    const { sent } = renderKids((config) =>
      config.method === "post" && config.url === "/Family/kids/kid-1/secret" ? { status: 200, data: { secret: "sun jet pond" } } : undefined
    );
    const otterCard = await card("Brave Otter");
    fireEvent.click(within(otterCard).getByRole("button", { name: "Show secret for Brave Otter" }));
    fireEvent.click(await within(otterCard).findByRole("button", { name: "New secret for Brave Otter" }));

    const ask = within(otterCard).getByRole("group", { name: "New secret for Brave Otter?" });
    expect(ask).toHaveTextContent("Old badges stop working.");
    expect(within(ask).getByRole("button", { name: "Keep the old words" })).toHaveFocus();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep the old words" }));
    expect(sent()).toEqual(["get /Family/kids/kid-1/secret"]);
    expect(within(otterCard).getByRole("button", { name: "New secret for Brave Otter" })).toHaveFocus();

    fireEvent.click(within(otterCard).getByRole("button", { name: "New secret for Brave Otter" }));
    fireEvent.click(within(otterCard).getByRole("button", { name: "Yes, new secret" }));
    expect(await within(otterCard).findByText("sun jet pond")).toBeInTheDocument();
    expect(sent()).toContain("post /Family/kids/kid-1/secret");
  });

  it("warns before New code, then shows the new one", async () => {
    const { sent } = renderKids((config) =>
      config.method === "post" && config.url === "/Family/f1/code" ? { status: 200, data: family([otter], "XYZW6789") } : undefined
    );

    fireEvent.click(await screen.findByRole("button", { name: "New code" }));
    expect(screen.getByRole("group", { name: "New code?" })).toHaveTextContent("Old badges stop working.");
    expect(sent()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Yes, new code" }));

    expect(await screen.findByText("XYZW 6789")).toBeInTheDocument();
    expect(sent()).toEqual(["post /Family/f1/code"]);
  });

  it("picks another name only for a kid who hasn't signed in yet", async () => {
    const { sent } = renderKids(
      (config) =>
        config.method === "post" && config.url === "/Family/kids/kid-1/name"
          ? { status: 200, data: family([{ ...otter, name: "Calm Owl" }, fox]) }
          : undefined,
      { status: 200, data: [family([otter, fox])] }
    );

    expect(within(await card("Quiet Fox")).queryByRole("button", { name: /Pick another name/ })).not.toBeInTheDocument();
    fireEvent.click(within(await card("Brave Otter")).getByRole("button", { name: "Pick another name for Brave Otter" }));

    expect(await screen.findByRole("heading", { name: "Calm Owl" })).toBeInTheDocument();
    expect(sent()).toEqual(["post /Family/kids/kid-1/name"]);
    expect(said()).toContain("Brave Otter is now Calm Owl.");
  });

  it("says how many devices know a kid, and signs them out on every one", async () => {
    const { sent } = renderKids(
      (config) => (config.method === "delete" ? { status: 200, data: family([otter, { ...fox, devices: 0 }]) } : undefined),
      { status: 200, data: [family([otter, fox])] }
    );
    const otterCard = await card("Brave Otter");
    const foxCard = await card("Quiet Fox");

    expect(otterCard).toHaveTextContent("No device knows Brave Otter yet.");
    expect(within(otterCard).queryByRole("button", { name: /Sign out/ })).not.toBeInTheDocument();
    expect(foxCard).toHaveTextContent("2 devices know Quiet Fox.");
    fireEvent.click(within(foxCard).getByRole("button", { name: "Sign out Quiet Fox on every device" }));

    await waitFor(() => expect(foxCard).toHaveTextContent("No device knows Quiet Fox yet."));
    expect(sent()).toEqual(["delete /Family/kids/kid-2/devices"]);
  });

  it("keeps a notebook private with a real checkbox and label", async () => {
    const { requests } = renderKids((config) =>
      config.method === "put" ? { status: 200, data: family([{ ...otter, private: true }]) } : undefined
    );
    const box = within(await card("Brave Otter")).getByRole("checkbox", { name: /Keep this notebook private/ });
    expect(box).not.toBeChecked();

    fireEvent.click(box);

    await waitFor(() => expect(box).toBeChecked());
    const put = requests.find((r) => r.method === "put")!;
    expect(put.url).toBe("/Family/kids/kid-1/private");
    expect(JSON.parse(put.data)).toEqual({ private: true });
  });

  it("prints a badge with the code, the name and the secret words, then forgets it", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    renderKids();

    fireEvent.click(within(await card("Brave Otter")).getByRole("button", { name: "Print badge for Brave Otter" }));

    const slip = await screen.findByRole("list", { name: "Badge for Brave Otter" });
    // The print window opens in an effect, a moment after the badge shows
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(slip).toHaveTextContent("Code: BCDF 2345");
    expect(slip).toHaveTextContent("Your name: Brave Otter");
    expect(slip).toHaveTextContent("Your secret words: frog map tent");
    // The way in, button by button, in the pop-up's own words
    expect(slip).toHaveTextContent("Tap “Let's write”, then “I'm a kid”, then “I have my badge”");

    fireEvent(window, new Event("afterprint"));
    await waitFor(() => expect(screen.queryByRole("list", { name: "Badge for Brave Otter" })).not.toBeInTheDocument());
  });

  it("has the honest line about Google", async () => {
    renderKids();

    expect(await screen.findByText(/Use My kids on your own phone\. On a device that knows your Google account, a kid could open this page\./)).toBeInTheDocument();
  });

  it.each([401, 403, 404])("tells someone who isn't a signed-up grown-up so (%i), and shows no family", async (status) => {
    renderKids(undefined, status);

    expect(await screen.findByText(/My kids is for grown-ups who have signed up/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a kid" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
  });

  // No answer, a server fault, or an answer that isn't a family: nothing
  // says this grown-up isn't signed up, so the page offers to ask again
  const NO_ANSWER = "We couldn't get your family. Try again in a bit.";
  it.each([
    ["there is no connection", "offline" as const],
    ["the server has a fault", 500],
    ["the answer isn't a family", { status: 200, data: [{ _id: "f1", code: "BCDF2345", kids: [{ id: "kid-1" }] }] }],
  ])("says so, with Try again, when %s", async (_why, outcome) => {
    renderKids(undefined, outcome);

    expect(await screen.findByRole("alert")).toHaveTextContent(NO_ANSWER);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(screen.queryByText(/My kids is for grown-ups who have signed up/)).not.toBeInTheDocument();
    // The line showed as the page opened: focus isn't moved
    expect(document.body).toHaveFocus();
  });

  it("asks again on Try again, and puts focus on the heading when the family comes", async () => {
    let online = false;
    const { requests } = renderKids((config) =>
      config.url === "/Family" && !online
        ? "offline"
        : config.method === "post" && config.url === "/Family/f1/kids"
          ? { status: 201, data: family([otter]) }
          : undefined
    );
    const again = await screen.findByRole("button", { name: "Try again" });

    online = true;
    fireEvent.click(again);
    // While it asks, focus waits on the heading
    expect(screen.getByRole("status")).toHaveTextContent("Getting your family…");
    expect(screen.getByRole("heading", { name: "My kids" })).toHaveFocus();

    const add = await screen.findByRole("button", { name: "Add a kid" });
    expect(screen.getByRole("heading", { name: "My kids" })).toHaveFocus();
    expect(requests.filter((r) => r.url === "/Family")).toHaveLength(2);

    // The button can be found a moment before the page has noted that focus
    // followed the answer: let that finish, or the next change would be
    // taken for the first answer and move focus after all
    await act(async () => {});

    // Only once: a later change to the family leaves focus where it is
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(add);
    await waitFor(() => expect(said()).toContain("is added."));
    expect(screen.getByRole("heading", { name: "My kids" })).not.toHaveFocus();
  });

  it("leaves focus alone when the person moved on while it asked again", async () => {
    renderKids(undefined, "offline");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    elsewhere.focus();

    await screen.findByRole("button", { name: "Try again" });
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });

  it("moves no focus for a new sign-in after a Try again", async () => {
    let online = false;
    const { store } = renderKids((config) => (config.url === "/Family" && !online ? "offline" : undefined));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus());

    online = true;
    act(() => void store.dispatch({ type: "FIND_USER", payload: { id: "g-other", role: "grownUp" } as never }));

    expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it("puts focus back on Try again when asking again fails too", async () => {
    renderKids(undefined, "offline");

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    // A press on blank page while it asks: focus is on nothing
    (document.activeElement as HTMLElement).blur();

    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus());
    expect(screen.getByRole("alert")).toHaveTextContent(NO_ANSWER);
  });

  it("asks again when someone signs in on the page", async () => {
    let signedIn = false;
    const { store } = renderKids((config) => (config.url === "/Family" && !signedIn ? 401 : undefined), undefined, { state: { user: {} } });
    expect(await screen.findByText(/My kids is for grown-ups who have signed up/)).toBeInTheDocument();

    signedIn = true;
    act(() => void store.dispatch({ type: "FIND_USER", payload: { id: "g-parent", role: "grownUp" } as never }));

    expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
  });

  it("drops the family at once when they sign out, and asks again", async () => {
    let signedIn = true;
    const { store } = renderKids((config) => (config.url === "/Family" && !signedIn ? 401 : undefined));
    act(() => void store.dispatch({ type: "FIND_USER", payload: { id: "g-parent", role: "grownUp" } as never }));
    await card("Brave Otter");

    signedIn = false;
    act(() => void store.dispatch({ type: "LOGOUT" }));

    expect(screen.queryByRole("heading", { name: "Brave Otter" })).not.toBeInTheDocument();
    expect(await screen.findByText(/My kids is for grown-ups who have signed up/)).toBeInTheDocument();
  });

  // A press that's saving leaves its button where it is, so the keyboard
  // stays on it; nothing on the card does anything until it's done
  // (tasks/review-small-fixes-plan.md, PR 7)
  describe("while a press saves", () => {
    const busyFox = { ...fox, canRename: true };
    const heldUntil = () => {
      let release: () => void = () => {};
      const held = new Promise<void>((done) => (release = done));
      return { held, release: () => release() };
    };

    it.each([
      ["Show secret for Quiet Fox", "button"],
      ["Print badge for Quiet Fox", "button"],
      ["Pick another name for Quiet Fox", "button"],
      ["Sign out Quiet Fox on every device", "button"],
      ["Keep this notebook private", "checkbox"],
    ] as const)("%s keeps the keyboard, and every other control waits", async (name, role) => {
      const { held, release } = heldUntil();
      const { sent } = renderKids(
        (config) => {
          if (config.method === "get" && config.url === "/Family") return undefined;
          return held.then(() =>
            config.url?.endsWith("/secret") ? { status: 200, data: { secret: "frog map tent" } } : { status: 200, data: family([busyFox]) }
          ) as unknown as Outcome;
        },
        { status: 200, data: [family([busyFox])] }
      );
      const foxCard = await card("Quiet Fox");
      const control = within(foxCard).getByRole(role, { name: new RegExp(name) });
      control.focus();
      fireEvent.click(control);
      await waitFor(() => expect(control).toHaveAttribute("aria-disabled", "true"));
      expect(control).not.toBeDisabled();
      expect(control).toHaveFocus();
      const first = sent();
      expect(first).toHaveLength(1);

      for (const other of [
        within(foxCard).getByRole("button", { name: "Show secret for Quiet Fox" }),
        within(foxCard).getByRole("button", { name: "Print badge for Quiet Fox" }),
        within(foxCard).getByRole("button", { name: "Pick another name for Quiet Fox" }),
        within(foxCard).getByRole("button", { name: "Sign out Quiet Fox on every device" }),
        within(foxCard).getByRole("checkbox", { name: /Keep this notebook private/ }),
      ]) {
        expect(other).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(other);
      }
      expect(sent()).toEqual(first);
      expect(within(foxCard).getByRole("checkbox", { name: /Keep this notebook private/ })).not.toBeChecked();

      release();
      await waitFor(() => expect(control).not.toHaveAttribute("aria-disabled"));
    });

    it("Add a kid keeps the keyboard and adds one kid, however often it's pressed", async () => {
      const { held, release } = heldUntil();
      const { sent } = renderKids((config) =>
        config.method === "post" ? (held.then(() => ({ status: 201, data: family([otter, fox]) })) as unknown as Outcome) : undefined
      );
      const add = await screen.findByRole("button", { name: "Add a kid" });
      add.focus();
      fireEvent.click(add);
      await waitFor(() => expect(add).toHaveAttribute("aria-disabled", "true"));
      expect(add).toHaveTextContent("Saving…");
      expect(add).not.toBeDisabled();
      expect(add).toHaveFocus();
      fireEvent.click(add);
      fireEvent.click(add);
      expect(sent()).toEqual(["post /Family/f1/kids"]);

      release();
      await waitFor(() => expect(add).toHaveTextContent("Add a kid"));
      expect(add).not.toHaveAttribute("aria-disabled");
    });
  });

  it("says so when a press fails, and keeps what was there", async () => {
    renderKids((config) => (config.method === "post" ? 500 : undefined));

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work.");
    expect(screen.getByRole("heading", { name: "Brave Otter" })).toBeInTheDocument();
  });

  describe("Get a number", () => {
    const until = new Date(Date.now() + 30 * 60_000).toISOString();
    const time = new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const two = family([otter, fox]);
    const numberFor = (config: InternalAxiosRequestConfig): Outcome | undefined =>
      config.method === "post" && config.url === "/Family/f1/number" ? { status: 201, data: { number: "482913", until } } : undefined;
    const box = async () => (await screen.findByRole("heading", { name: "Get a number for your kid" })).closest("form")!;
    const bodyOf = (requests: InternalAxiosRequestConfig[]) =>
      JSON.parse(String(requests.find((r) => r.url === "/Family/f1/number")?.data));

    it("asks where they'll use it and which kids, and sends nothing until a kid is ticked", async () => {
      const { sent } = renderKids(numberFor, { status: 200, data: [two] });
      const form = await box();

      expect(within(form).getByRole("radio", { name: /This is our device/ })).toBeChecked();
      expect(within(form).getByRole("radio", { name: /Just this once/ })).not.toBeChecked();
      expect(within(form).getByRole("checkbox", { name: "Brave Otter" })).not.toBeChecked();
      expect(within(form).getByRole("checkbox", { name: "Quiet Fox" })).not.toBeChecked();
      // Not coral: "Add a kid" stays the page's one coral button
      expect(within(form).getByRole("button", { name: "Get a number" })).not.toHaveClass("paper-btn--action");

      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Pick a kid.");
      expect(sent()).toEqual([]);
    });

    it("This is our device: gets one number for the ticked kids and shows it big, read out digit by digit", async () => {
      const { requests } = renderKids(numberFor, { status: 200, data: [two] });
      const form = await box();
      fireEvent.click(within(form).getByRole("checkbox", { name: "Brave Otter" }));
      fireEvent.click(within(form).getByRole("checkbox", { name: "Quiet Fox" }));
      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));

      const heading = await screen.findByRole("heading", { name: "Number for Brave Otter and Quiet Fox" });
      expect(bodyOf(requests)).toEqual({ kind: "ours", kidIds: ["kid-1", "kid-2"] });
      // Focus follows the answer a moment after it shows: wait for it
      await waitFor(() => expect(heading).toHaveFocus());
      expect(screen.getByText("482 913")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("4 8 2, 9 1 3")).toHaveClass("visually-hidden");
      expect(screen.getByText(`Works until ${time} (30 minutes).`, { exact: false })).toBeInTheDocument();
      expect(screen.getByText("The device they type it on will keep Brave Otter and Quiet Fox.")).toBeInTheDocument();
      expect(screen.getByText(/tap “Let's write”, then “I'm a kid”, then “I have a number”/)).toBeInTheDocument();
      expect(said()).toContain("The number is ready.");
    });

    it("Done puts the number away, and My kids says until when one works", async () => {
      renderKids(numberFor, { status: 200, data: [two] });
      const form = await box();
      fireEvent.click(within(form).getByRole("checkbox", { name: "Brave Otter" }));
      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));
      fireEvent.click(await screen.findByRole("button", { name: "Done" }));

      expect(screen.queryByText("482 913")).not.toBeInTheDocument();
      expect(screen.getByText(`A number works until ${time}.`)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Get a number for your kid" })).toHaveFocus();
    });

    it("Just this once: one kid only, and the device won't keep them", async () => {
      const { requests } = renderKids(numberFor, { status: 200, data: [two] });
      const form = await box();
      fireEvent.click(within(form).getByRole("checkbox", { name: "Brave Otter" }));
      fireEvent.click(within(form).getByRole("checkbox", { name: "Quiet Fox" }));
      fireEvent.click(within(form).getByRole("radio", { name: /Just this once/ }));

      // The kids are a pick-one list now, and only the first one stays picked
      expect(within(form).getByRole("radio", { name: "Brave Otter" })).toBeChecked();
      expect(within(form).getByRole("radio", { name: "Quiet Fox" })).not.toBeChecked();
      expect(within(form).queryByRole("checkbox")).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole("radio", { name: "Quiet Fox" }));
      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));

      expect(await screen.findByRole("heading", { name: "Number for Quiet Fox" })).toBeInTheDocument();
      expect(bodyOf(requests)).toEqual({ kind: "once", kidIds: ["kid-2"] });
      expect(screen.getByText("It works once. The device won't keep Quiet Fox.")).toBeInTheDocument();
    });

    it("says until when a number works, from the family's answer", async () => {
      renderKids(undefined, { status: 200, data: [{ ...two, number: { live: true, until, died: false } }] });

      expect(await screen.findByText(`A number works until ${time}.`)).toBeInTheDocument();
    });

    it("says so when someone tried wrong numbers", async () => {
      renderKids(undefined, { status: 200, data: [{ ...two, number: { live: false, died: true } }] });

      expect(await screen.findByText("Someone tried wrong numbers, so that number stopped working. Press New code.")).toBeInTheDocument();
    });

    it("says why when the number can't be made, and shows none", async () => {
      renderKids(
        (config) => (config.url === "/Family/f1/number" ? { status: 409, data: { message: "Your family is paused" } } : undefined),
        { status: 200, data: [two] }
      );
      const form = await box();
      fireEvent.click(within(form).getByRole("checkbox", { name: "Brave Otter" }));
      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Your family is paused.");
      expect(screen.queryByRole("heading", { name: /Number for/ })).not.toBeInTheDocument();
    });

    it("New secret, New code or Sign out on every device ends the number on the page too", async () => {
      renderKids(
        (config) =>
          numberFor(config) ??
          (config.method === "post" && config.url === "/Family/kids/kid-1/secret" ? { status: 200, data: { secret: "sun jet pond" } } : undefined),
        { status: 200, data: [two] }
      );
      const form = await box();
      fireEvent.click(within(form).getByRole("checkbox", { name: "Brave Otter" }));
      fireEvent.click(within(form).getByRole("button", { name: "Get a number" }));
      await screen.findByRole("heading", { name: "Number for Brave Otter" });

      const otterCard = await card("Brave Otter");
      fireEvent.click(within(otterCard).getByRole("button", { name: "Show secret for Brave Otter" }));
      fireEvent.click(await within(otterCard).findByRole("button", { name: "New secret for Brave Otter" }));
      fireEvent.click(within(otterCard).getByRole("button", { name: "Yes, new secret" }));

      await waitFor(() => expect(screen.queryByRole("heading", { name: "Number for Brave Otter" })).not.toBeInTheDocument());
      expect(screen.queryByText(`A number works until ${time}.`)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Get a number for your kid" })).toBeInTheDocument();
    });

    it("says nothing about a number once its time is up", async () => {
      renderKids(undefined, { status: 200, data: [{ ...two, number: { live: true, until: "2020-01-01T00:00:00.000Z", died: false } }] });

      await box();
      expect(screen.queryByText(/A number works until/)).not.toBeInTheDocument();
    });

    it("has no box for a family with no kids yet", async () => {
      renderKids(undefined, { status: 200, data: [family([])] });

      expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Get a number for your kid" })).not.toBeInTheDocument();
    });
  });

  // Task 18: "Remove" a kid and "Delete my account". Each waits 7 days,
  // and "Keep" calls it off.
  describe("removing a kid", () => {
    // (Midday, so it is Wednesday in every time zone the tests may run in)
    const DAY = "2026-12-16T12:00:00.000Z";
    const waiting = { ...fox, removeAt: DAY };
    const posts = (requests: InternalAxiosRequestConfig[]) => requests.filter((r) => r.method === "post");

    it("asks first, with what will happen, and Keep changes nothing", async () => {
      const { sent } = renderKids(undefined, { status: 200, data: [family([otter, fox])] });
      const fox1 = await card("Quiet Fox");

      fireEvent.click(within(fox1).getByRole("button", { name: "Remove Quiet Fox" }));

      const ask = within(fox1).getByRole("group", { name: "Remove Quiet Fox?" });
      // The warning is read with the question
      expect(ask).toHaveAccessibleDescription(/deleted for good/);
      expect(ask).toHaveTextContent(
        "Remove Quiet Fox? In 7 days, Quiet Fox and all their sentences are deleted for good, and old badges stop working. You can change your mind until then."
      );
      const keep = within(ask).getByRole("button", { name: "Keep Quiet Fox" });
      expect(keep).toHaveFocus();
      fireEvent.click(keep);

      expect(within(fox1).getByRole("button", { name: "Remove Quiet Fox" })).toHaveFocus();
      expect(sent()).toEqual([]);
      // Each kid has their own
      expect(within(await card("Brave Otter")).getByRole("button", { name: "Remove Brave Otter" })).toBeInTheDocument();
    });

    it("on yes, shows the day at the top of the card with Keep, and says so", async () => {
      const { requests } = renderKids(
        (config) => (config.url === "/Family/kids/kid-2/remove" ? { status: 200, data: family([otter, waiting]) } : undefined),
        { status: 200, data: [family([otter, fox])] }
      );
      const fox1 = await card("Quiet Fox");
      fireEvent.click(within(fox1).getByRole("button", { name: "Remove Quiet Fox" }));
      fireEvent.click(within(fox1).getByRole("button", { name: "Yes, remove" }));

      expect(await within(fox1).findByText("Quiet Fox will be removed on Wednesday, December 16.")).toBeInTheDocument();
      await waitFor(() => expect(within(fox1).getByRole("button", { name: "Keep Quiet Fox" })).toHaveFocus());
      expect(within(fox1).getByText("Until then nothing changes. After that, their sentences are deleted for good and old badges stop working.")).toBeInTheDocument();
      expect(said()).toContain("Quiet Fox will be removed on Wednesday, December 16.");
      // The server only takes it with a JSON body
      expect(posts(requests).map((r) => [r.url, r.data])).toEqual([["/Family/kids/kid-2/remove", "{}"]]);
      // The notice comes right after the name; no Remove while it waits; the rest still works
      expect(fox1.querySelector("h3")?.nextElementSibling).toHaveClass("paper-kids__wait");
      expect(within(fox1).queryByRole("button", { name: "Remove Quiet Fox" })).not.toBeInTheDocument();
      expect(within(fox1).getByRole("button", { name: "Show secret for Quiet Fox" })).not.toHaveAttribute("aria-disabled");
      expect(within(await card("Brave Otter")).queryByText(/will be removed/)).not.toBeInTheDocument();
    });

    it("Keep calls it off", async () => {
      const { requests } = renderKids(
        (config) => (config.url === "/Family/kids/kid-2/keep" ? { status: 200, data: family([otter, fox]) } : undefined),
        { status: 200, data: [family([otter, waiting])] }
      );
      const fox1 = await card("Quiet Fox");
      const keep = within(fox1).getByRole("button", { name: "Keep Quiet Fox" });
      expect(keep).toHaveClass("paper-btn--action");

      fireEvent.click(keep);

      const remove = await within(fox1).findByRole("button", { name: "Remove Quiet Fox" });
      await waitFor(() => expect(remove).toHaveFocus());
      expect(within(fox1).queryByText(/will be removed/)).not.toBeInTheDocument();
      expect(said()).toContain("Quiet Fox will not be removed.");
      expect(posts(requests).map((r) => [r.url, r.data])).toEqual([["/Family/kids/kid-2/keep", "{}"]]);
    });

    it("says why when Keep comes too late, and when a press fails", async () => {
      renderKids(
        (config) =>
          config.url === "/Family/kids/kid-2/keep"
            ? { status: 409, data: { message: "This kid is being removed" } }
            : config.url === "/Family/kids/kid-1/remove"
              ? "offline"
              : undefined,
        { status: 200, data: [family([otter, waiting])] }
      );
      const fox1 = await card("Quiet Fox");
      const keep = within(fox1).getByRole("button", { name: "Keep Quiet Fox" });
      keep.focus();
      fireEvent.click(keep);
      // Beside the button, and the keyboard is still on it
      expect(await within(keep.closest("div")!).findByRole("alert")).toHaveTextContent("This kid is being removed.");
      expect(keep).toHaveFocus();

      const otter1 = await card("Brave Otter");
      fireEvent.click(within(otter1).getByRole("button", { name: "Remove Brave Otter" }));
      fireEvent.click(within(otter1).getByRole("button", { name: "Yes, remove" }));
      expect(await within(otter1).findByRole("alert")).toHaveTextContent("That didn't work.");
      expect(within(otter1).queryByText(/will be removed/)).not.toBeInTheDocument();
    });
  });

  describe("your yes", () => {
    // (Midday, so it is the same day in every time zone the tests may run in)
    const saidYes = { at: "2026-12-27T12:00:00.000Z", words: "2026-12-26" };
    const mine = (more: object = {}): Outcome => ({ status: 200, data: [{ ...family(), saidYes, ...more }] });
    const yes = () => screen.getByRole("region", { name: "Your yes" });

    it("says the day, and opens and shuts the words that parent saw", async () => {
      renderKids(undefined, mine());
      await card("Brave Otter");

      expect(yes()).toHaveTextContent("You said yes for your kids on December 27, 2026. To take it back, delete your account.");
      const read = within(yes()).getByRole("button", { name: "Read what you said yes to" });
      expect(read).toHaveAttribute("aria-expanded", "false");
      expect(within(yes()).queryByRole("list")).not.toBeInTheDocument();
      fireEvent.click(read);
      expect(read).toHaveAttribute("aria-expanded", "true");
      expect(within(yes()).getAllByRole("listitem").map((point) => point.textContent)).toEqual(YES["2026-12-26"].points);
      expect(yes()).toHaveTextContent(YES["2026-12-26"].tick);
      fireEvent.click(read);
      expect(within(yes()).queryByRole("list")).not.toBeInTheDocument();
    });

    it("doesn't say to delete an account that is being deleted already", async () => {
      renderKids(undefined, mine({ deleteAt: "2026-12-30T12:00:00.000Z" }));
      await card("Brave Otter");
      expect(yes()).toHaveTextContent("You said yes for your kids on December 27, 2026.");
      expect(yes()).not.toHaveTextContent("To take it back");
    });

    it("still says the day when the words are newer than this page", async () => {
      renderKids(undefined, mine({ saidYes: { ...saidYes, words: "2099-01-01" } }));
      await card("Brave Otter");
      expect(yes()).toHaveTextContent("December 27, 2026");
      expect(within(yes()).queryByRole("button")).not.toBeInTheDocument();
    });

    it.each([
      ["a parent with no saved yes", undefined, {}],
      ["a teacher or the owner, who can't delete their account here", mine(), { state: { user: { ...parent, isAdmin: true } } }],
    ])("isn't there for %s", async (_who, families, state) => {
      renderKids(undefined, families, state);
      await card("Brave Otter");
      expect(screen.queryByRole("region", { name: "Your yes" })).not.toBeInTheDocument();
    });
  });

  describe("deleting my account", () => {
    // (Midday, so it is Wednesday in every time zone the tests may run in)
    const DAY = "2026-12-16T12:00:00.000Z";
    const leaving = () => screen.getByRole("region", { name: "Leaving Show ME" });

    it("sits in its own part at the page's foot, and asks first", async () => {
      const { sent } = renderKids();
      await card("Brave Otter");

      expect(within(leaving()).getByRole("heading", { level: 2, name: "Leaving Show ME" })).toBeInTheDocument();
      expect(leaving()).toHaveTextContent("This deletes your kids, their sentences and your account.");
      // After every family, before the last note
      expect(leaving().compareDocumentPosition(screen.getByRole("region", { name: "My family" }))).toBe(Node.DOCUMENT_POSITION_PRECEDING);
      fireEvent.click(within(leaving()).getByRole("button", { name: "Delete my account" }));

      const ask = within(leaving()).getByRole("group", { name: "Delete my account?" });
      expect(ask).toHaveTextContent(
        "Delete your account? In 7 days your kids, all their sentences and your account are deleted for good. You can't sign up again for 30 days. You can change your mind until then."
      );
      fireEvent.click(within(ask).getByRole("button", { name: "Keep my account" }));

      expect(within(leaving()).getByRole("button", { name: "Delete my account" })).toHaveFocus();
      expect(sent()).toEqual([]);
    });

    it("on yes, says the day at the top of the page with Keep, and the part at the foot goes", async () => {
      const { requests } = renderKids((config) =>
        config.url === "/Family/delete" ? { status: 200, data: [{ ...family(), deleteAt: DAY }] } : undefined
      );
      await card("Brave Otter");
      fireEvent.click(within(leaving()).getByRole("button", { name: "Delete my account" }));
      fireEvent.click(within(leaving()).getByRole("button", { name: "Yes, delete it" }));

      const notice = (await screen.findByText("Your account will be deleted on Wednesday, December 16.", { selector: "strong" })).closest("div")!;
      expect(notice).toHaveTextContent("Until then nothing changes. After that, your kids, their sentences and your account are deleted for good.");
      expect(notice.compareDocumentPosition(screen.getByRole("region", { name: "My family" }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(within(notice).getByRole("button", { name: "Keep my account" })).toHaveClass("paper-btn--action");
      // The pressed button is gone: the keyboard is on the one in its place
      await waitFor(() => expect(within(notice).getByRole("button", { name: "Keep my account" })).toHaveFocus());
      expect(screen.queryByRole("region", { name: "Leaving Show ME" })).not.toBeInTheDocument();
      expect(said()).toContain("Your account will be deleted on Wednesday, December 16.");
      expect(requests.filter((r) => r.method === "post").map((r) => [r.url, r.data])).toEqual([["/Family/delete", "{}"]]);
      // Nothing else changes during the wait
      expect(screen.getByRole("button", { name: "Add a kid" })).not.toHaveAttribute("aria-disabled");
    });

    it("Keep calls it off", async () => {
      const { requests } = renderKids(
        (config) => (config.url === "/Family/keep" ? { status: 200, data: [family()] } : undefined),
        { status: 200, data: [{ ...family(), deleteAt: DAY }] }
      );
      fireEvent.click(await screen.findByRole("button", { name: "Keep my account" }));

      const deleteButton = await screen.findByRole("button", { name: "Delete my account" });
      await waitFor(() => expect(deleteButton).toHaveFocus());
      expect(screen.queryByText(/will be deleted on/)).not.toBeInTheDocument();
      expect(said()).toContain("Your account will not be deleted.");
      expect(requests.filter((r) => r.method === "post").map((r) => [r.url, r.data])).toEqual([["/Family/keep", "{}"]]);
    });

    // Two tabs of one browser share one login
    it.each(["delete", "keep"])("%s says whose page it is from, and a refusal is said and signs nobody out", async (press) => {
      const { requests, store } = renderKids(
        (config) =>
          config.url === `/Family/${press}`
            ? { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } }
            : undefined,
        { status: 200, data: [press === "delete" ? family() : { ...family(), deleteAt: DAY }] }
      );
      const rule = setupInterceptors(store);
      await card("Brave Otter");
      if (press === "delete") fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
      const button = screen.getByRole("button", { name: press === "delete" ? "Yes, delete it" : "Keep my account" });
      button.focus();
      fireEvent.click(button);

      expect(await screen.findByRole("alert")).toHaveTextContent("Someone else is signed in here now.");
      expect(screen.getByRole("button", { name: press === "delete" ? "Delete my account" : "Keep my account" })).toHaveFocus();
      const presses = requests.filter((r) => r.method === "post");
      expect(presses.map((r) => [r.url, r.headers.get("X-Page-Of")])).toEqual([[`/Family/${press}`, "g-parent"]]);
      expect(store.getState().user).toEqual(parent);
      API.interceptors.response.eject(rule);
    });

    it("isn't offered while the page doesn't know who is signed in", async () => {
      renderKids(undefined, undefined, { state: { user: {} } });
      await card("Brave Otter");

      expect(screen.queryByRole("region", { name: "Leaving Show ME" })).not.toBeInTheDocument();
    });

    it("but Keep still works then, so nobody loses an account they want", async () => {
      const { requests } = renderKids(
        (config) => (config.url === "/Family/keep" ? { status: 200, data: [family()] } : undefined),
        { status: 200, data: [{ ...family(), deleteAt: DAY }] },
        { state: { user: {} } }
      );
      fireEvent.click(await screen.findByRole("button", { name: "Keep my account" }));

      await waitFor(() => expect(screen.queryByText(/will be deleted on/)).not.toBeInTheDocument());
      const press = requests.find((r) => r.method === "post")!;
      expect([press.url, press.headers.get("X-Page-Of") ?? null]).toEqual(["/Family/keep", null]);
    });

    it("says so when a press fails, where the button is", async () => {
      renderKids((config) => (config.url === "/Family/delete" ? { status: 403, data: { message: "This account can't be deleted here." } } : undefined));
      await card("Brave Otter");
      fireEvent.click(within(leaving()).getByRole("button", { name: "Delete my account" }));
      fireEvent.click(within(leaving()).getByRole("button", { name: "Yes, delete it" }));

      // The server's own words, not "check your internet"
      expect(await within(leaving()).findByRole("alert")).toHaveTextContent(/^This account can't be deleted here\.$/);
      expect(screen.queryByText(/will be deleted on/)).not.toBeInTheDocument();
    });

    it("says so when Keep comes too late, beside the button, and when the internet is down", async () => {
      let answer: Outcome = { status: 403, data: { message: "This account is being deleted." } };
      renderKids((config) => (config.url === "/Family/keep" ? answer : undefined), { status: 200, data: [{ ...family(), deleteAt: DAY }] });
      const keep = await screen.findByRole("button", { name: "Keep my account" });
      const notice = keep.closest("div")!;

      keep.focus();
      fireEvent.click(keep);
      expect(await within(notice).findByRole("alert")).toHaveTextContent(/^This account is being deleted\.$/);
      expect(keep).toHaveFocus();
      expect(screen.getByText("Your account will be deleted on Wednesday, December 16.")).toBeInTheDocument();

      answer = "offline";
      fireEvent.click(keep);
      await waitFor(() => expect(within(notice).getByRole("alert")).toHaveTextContent("That didn't work."));
    });

    it("keeps the account's date when an answer about one family comes after it", async () => {
      renderKids(
        (config) =>
          config.url === "/Family/delete"
            ? { status: 200, data: [{ ...family(), deleteAt: DAY }] }
            : config.url === "/Family/kids/kid-1/name"
              ? { status: 200, data: family([{ ...otter, name: "Calm Owl" }]) }
              : undefined
      );
      const otter1 = await card("Brave Otter");
      fireEvent.click(within(leaving()).getByRole("button", { name: "Delete my account" }));
      fireEvent.click(within(leaving()).getByRole("button", { name: "Yes, delete it" }));
      await screen.findByRole("button", { name: "Keep my account" });

      // (An answer made before the press, without the date)
      fireEvent.click(within(otter1).getByRole("button", { name: "Pick another name for Brave Otter" }));

      expect(await screen.findByRole("heading", { name: "Calm Owl" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Keep my account" })).toBeInTheDocument();
    });

    it("a first load never moves focus, even with a wait showing", async () => {
      renderKids(undefined, { status: 200, data: [{ ...family([{ ...fox, removeAt: DAY }]), deleteAt: DAY }] });
      await card("Quiet Fox");

      expect(screen.getByRole("button", { name: "Keep my account" })).toBeInTheDocument();
      expect(document.body).toHaveFocus();
    });

    it("isn't offered to a teacher", async () => {
      renderKids(undefined, undefined, { state: { user: { id: "g-1", firstName: "Ada", isAdmin: true } } as never });
      await card("Brave Otter");

      expect(screen.queryByRole("region", { name: "Leaving Show ME" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete my account" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove Brave Otter" })).toBeInTheDocument();
    });
  });
});
