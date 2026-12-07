import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import MyKids from "./MyKids";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// My kids: a grown-up's own family. They add a kid (the app picks the name
// and secret words), show or renew the secret, print a slip, pick another
// name until the kid's first sign-in, see and end the kid's devices, keep a
// notebook private, and make a new code.

type Kid = { id: string; name: string; devices: number; private: boolean; canRename: boolean };
const otter: Kid = { id: "kid-1", name: "Brave Otter", devices: 0, private: false, canRename: true };
const fox: Kid = { id: "kid-2", name: "Quiet Fox", devices: 2, private: false, canRename: false };
const family = (kids: Kid[] = [otter], code = "BCDF2345") => ({ _id: "f1", code, kids });

const renderKids = (
  respond: (config: InternalAxiosRequestConfig) => Outcome | undefined = () => undefined,
  families: Outcome = { status: 200, data: [family()] }
) => {
  const requests: InternalAxiosRequestConfig[] = [];
  renderWithApp(<MyKids />, {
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
  return { sent, requests };
};
const card = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
const said = () => screen.getAllByRole("status").map((el) => el.textContent).join(" ");

afterEach(() => vi.restoreAllMocks());

describe("My kids", () => {
  it("has one button with no kids yet: Add a kid", async () => {
    renderKids(undefined, { status: 200, data: [family([])] });

    expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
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
    expect(print).toHaveBeenCalledTimes(1);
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

  it("shows no family when the answer isn't one", async () => {
    renderKids(undefined, { status: 200, data: [{ _id: "f1", code: "BCDF2345", kids: [{ id: "kid-1" }] }] });

    expect(await screen.findByText(/My kids is for grown-ups who have signed up/)).toBeInTheDocument();
  });

  it("says so when a press fails, and keeps what was there", async () => {
    renderKids((config) => (config.method === "post" ? 500 : undefined));

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work.");
    expect(screen.getByRole("heading", { name: "Brave Otter" })).toBeInTheDocument();
  });
});
