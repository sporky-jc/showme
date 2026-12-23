import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import RecentDecisions from "./RecentDecisions";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Decide mode, PR 5 (tasks/decide-mode-plan.md): Recent decisions shows
// which ones Scribbles made, can list his alone, and goes back further with
// "Show older", so a teacher can check and undo every one. The "Recent
// decisions" opener keeps its name (QA Wolf).

type Row = { _id: string; decidedBy?: "teacher" | "scribbles"; decidedAt?: string };
const row = (i: number, decidedBy?: Row["decidedBy"]) => ({
  _id: i.toString(16).padStart(24, "0"),
  title: "day1",
  tell: "The room was messy.",
  show: `Sentence ${i} sparkled.`,
  approved: true,
  toRedo: false,
  createdAt: "2026-12-18T09:00:00.000Z",
  author: { firstName: "Maya", lastName: "R" },
  ...(decidedBy ? { decidedBy } : {}),
  decidedAt: new Date(Date.parse("2026-12-18T10:00:00.000Z") - i * 1000).toISOString(),
});

const renderList = (respond: (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome>) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const onSaid = vi.fn();
  renderWithApp(<RecentDecisions refresh={0} onQueue={() => {}} onSaid={onSaid} saving={null} onSaving={() => {}} />, {
    respond: (config) => {
      requests.push(config);
      return respond(config);
    },
  });
  const gets = () => requests.filter((r) => r.method === "get").map((r) => r.params ?? {});
  return { onSaid, gets };
};

const open = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Recent decisions" }));
  return screen.findByRole("list", { name: /decisions/ });
};

// A screen reader user can jump to it by heading, as to "Have a look"
it("is a level-2 heading with its button in it, shut or open", async () => {
  renderList(() => ({ status: 200, data: [row(1)] }));
  const heading = screen.getByRole("heading", { level: 2, name: "Recent decisions" });
  const button = within(heading).getByRole("button", { name: "Recent decisions" });
  expect(button).toHaveAttribute("aria-expanded", "false");

  await open();
  expect(screen.getByRole("heading", { level: 2, name: "Recent decisions" })).toBe(heading);
  expect(button).toHaveAttribute("aria-expanded", "true");
});

describe("Recent decisions, with Scribbles' own", () => {
  it("tags each of his decisions, not a teacher's", async () => {
    renderList(() => ({ status: 200, data: [row(1, "scribbles"), row(2, "teacher"), row(3)] }));
    const list = await open();
    const items = within(list).getAllByRole("listitem");
    expect(within(items[0]).getByText("Scribbles decided")).toBeInTheDocument();
    expect(within(items[1]).queryByText("Scribbles decided")).not.toBeInTheDocument();
    expect(within(items[2]).queryByText("Scribbles decided")).not.toBeInTheDocument();
  });

  it("lists only his when asked, says so, and keeps the keyboard on the button", async () => {
    const { onSaid, gets } = renderList((config) => ({
      status: 200,
      data: config.params?.by === "scribbles" ? [row(1, "scribbles"), row(3, "scribbles")] : [row(1, "scribbles"), row(2, "teacher")],
    }));
    await open();
    const show = screen.getByRole("group", { name: "Show" });
    expect(within(show).getByRole("button", { name: "All decisions" })).toHaveAttribute("aria-pressed", "true");
    const only = within(show).getByRole("button", { name: "Only Scribbles' decisions" });
    expect(only).toHaveAttribute("aria-pressed", "false");
    only.focus();
    fireEvent.click(only);
    const list = await screen.findByRole("list", { name: "Scribbles' decisions" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(only).toHaveAttribute("aria-pressed", "true");
    expect(only).toHaveFocus();
    expect(onSaid).toHaveBeenLastCalledWith("Showing Scribbles' decisions: 2.");
    expect(gets().at(-1)).toEqual({ by: "scribbles" });

    fireEvent.click(within(show).getByRole("button", { name: "All decisions" }));
    expect(await screen.findByRole("list", { name: "Recent decisions" })).toBeInTheDocument();
    expect(onSaid).toHaveBeenLastCalledWith("Showing all recent decisions: 2.");
  });

  it("Show older brings the next ones, after the last shown, until there are no more", async () => {
    const page = Array.from({ length: 50 }, (_, i) => row(i, "scribbles"));
    const { onSaid, gets } = renderList((config) => ({
      status: 200,
      data: config.params?.before ? [row(50, "scribbles"), row(51, "scribbles")] : config.params?.by === "scribbles" ? page : [],
    }));
    fireEvent.click(screen.getByRole("button", { name: "Recent decisions" }));
    expect(await screen.findByText("No decisions yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    await screen.findByRole("list", { name: "Scribbles' decisions" });
    const older = await screen.findByRole("button", { name: "Show older" });
    older.focus();
    fireEvent.click(older);
    const list = screen.getByRole("list", { name: "Scribbles' decisions" });
    expect(await within(list).findByText("Sentence 51 sparkled.")).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(52);
    const last = page.at(-1)!;
    expect(gets().at(-1)).toEqual({ by: "scribbles", before: `${last.decidedAt}_${last._id}` });
    expect(onSaid).toHaveBeenLastCalledWith("Showing 2 more.");
    // No more after a short page: the button goes, and the keyboard moves to
    // the first of the new ones
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
    // (an effect after the redraw moves it, so wait for it)
    await waitFor(() => expect(within(within(list).getAllByRole("listitem")[50]).getByRole("button")).toHaveFocus());
  });

  it("says when he hasn't decided any yet", async () => {
    renderList((config) => ({ status: 200, data: config.params?.by === "scribbles" ? [] : [row(2, "teacher")] }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    expect(await screen.findByText("Scribbles hasn't decided any yet.")).toBeInTheDocument();
  });

  it("links his tag to the undo button", async () => {
    renderList(() => ({ status: 200, data: [row(1, "scribbles"), row(2, "teacher")] }));
    const list = await open();
    const [his, theirs] = within(list).getAllByRole("button");
    expect(his).toHaveAccessibleDescription("Scribbles decided");
    expect(theirs).not.toHaveAccessibleDescription("Scribbles decided");
  });

  it("an undo in his list takes that one out and keeps the older ones shown", async () => {
    const page = Array.from({ length: 50 }, (_, i) => row(i, "scribbles"));
    const { gets } = renderList((config) =>
      config.method === "patch"
        ? { status: 200, data: { queue: [], decisions: [] } }
        : { status: 200, data: config.params?.before ? [row(50, "scribbles")] : page }
    );
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    await screen.findByRole("list", { name: "Scribbles' decisions" });
    fireEvent.click(await screen.findByRole("button", { name: "Show older" }));
    const list = screen.getByRole("list", { name: "Scribbles' decisions" });
    await within(list).findByText("Sentence 50 sparkled.");
    const asked = gets().length;
    fireEvent.click(within(list).getAllByRole("button", { name: /Take out of gallery/ })[3]);
    await waitFor(() => expect(within(list).queryByText("Sentence 3 sparkled.")).not.toBeInTheDocument());
    expect(within(list).getAllByRole("listitem")).toHaveLength(50);
    expect(within(list).getByText("Sentence 50 sparkled.")).toBeInTheDocument();
    // (taken out where it was, not asked for again)
    expect(gets()).toHaveLength(asked);
  });

  it("Show older with none older keeps the keyboard in the list", async () => {
    const page = Array.from({ length: 50 }, (_, i) => row(i, "scribbles"));
    const { onSaid } = renderList((config) => ({ status: 200, data: config.params?.before ? [] : page }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    const list = await screen.findByRole("list", { name: "Scribbles' decisions" });
    const older = await screen.findByRole("button", { name: "Show older" });
    older.focus();
    fireEvent.click(older);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument());
    expect(onSaid).toHaveBeenLastCalledWith("There are no older ones.");
    expect(within(within(list).getAllByRole("listitem")[49]).getByRole("button")).toHaveFocus();
  });

  it("a failed Show older says so and can be pressed again", async () => {
    const page = Array.from({ length: 50 }, (_, i) => row(i, "scribbles"));
    let fail = true;
    renderList((config) => (config.params?.before ? (fail ? 500 : { status: 200, data: [row(50, "scribbles")] }) : { status: 200, data: page }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    await screen.findByRole("list", { name: "Scribbles' decisions" });
    fireEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText("We couldn't load the older ones. Press Show older to try again.")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Sentence 50 sparkled.")).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load the older ones/)).not.toBeInTheDocument();
  });

  it("while older ones load, the other buttons wait, so the list can't be mixed up", async () => {
    const page = Array.from({ length: 50 }, (_, i) => row(i, "scribbles"));
    let release: (outcome: Outcome) => void = () => {};
    renderList((config) =>
      config.params?.before ? new Promise<Outcome>((resolve) => (release = resolve)) : { status: 200, data: page }
    );
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Only Scribbles' decisions" }));
    const list = await screen.findByRole("list", { name: "Scribbles' decisions" });
    const older = await screen.findByRole("button", { name: "Show older" });
    fireEvent.click(older);
    await screen.findByText("Loading older ones…");
    expect(older).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "All decisions" })).toBeDisabled();
    for (const button of within(list).getAllByRole("button")) expect(button).toBeDisabled();
    release({ status: 200, data: [row(50, "scribbles")] });
    expect(await within(list).findByText("Sentence 50 sparkled.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All decisions" })).toBeEnabled();
  });

  it("no Show older in the whole list", async () => {
    renderList(() => ({ status: 200, data: Array.from({ length: 50 }, (_, i) => row(i, "teacher")) }));
    await open();
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });
});
