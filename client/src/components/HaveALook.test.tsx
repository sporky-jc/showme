import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import HaveALook from "./HaveALook";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Decide gaps, PR 4 (tasks/claude-decide-gaps-plan.md): under the queue,
// the sentences Scribbles decided after a helper was worried and the big
// helper said it's OK, each with "Seen" and the way to take it back.

const row = (i: number, approved = true) => ({
  _id: i.toString(16).padStart(24, "0"),
  title: "day1",
  tell: "The room was messy.",
  show: `Sentence ${i} sparkled.`,
  approved,
  toRedo: !approved,
  createdAt: "2026-12-18T09:00:00.000Z",
  author: { firstName: "Maya", lastName: "R" },
  decidedBy: "scribbles",
  decidedAt: "2026-12-18T10:00:00.000Z",
});

// The page keeps "saving" for every list on it, and asks the list again
// after a decision; this stands in for it
function Page(props: { onCount: (n: number) => void; onQueue: () => void; onSaid: (s: string) => void }) {
  const [saving, setSaving] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setRefresh((n) => n + 1)}>
        A decision above
      </button>
      <HaveALook refresh={refresh} saving={saving} onSaving={setSaving} {...props} />
    </>
  );
}

const renderLooks = (respond: (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome>) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const onSaid = vi.fn();
  const onCount = vi.fn();
  const onQueue = vi.fn();
  renderWithApp(<Page onCount={onCount} onQueue={onQueue} onSaid={onSaid} />, {
    respond: (config) => {
      requests.push(config);
      return respond(config);
    },
  });
  return { onSaid, onCount, onQueue, requests };
};

const findList = () => screen.findByRole("list", { name: "Sentences to look at" });

describe("Have a look", () => {
  it("lists each one with a note that keeps Scribbles' name for screen readers", async () => {
    const { onCount } = renderLooks(() => ({ status: 200, data: [row(1), row(2, false)] }));
    const list = await findList();
    expect(screen.getByRole("heading", { level: 2, name: "Have a look" })).toBeInTheDocument();
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("In the gallery")).toBeInTheDocument();
    expect(within(items[1]).getByText("Sent back")).toBeInTheDocument();
    expect(within(items[0]).getByRole("note")).toHaveTextContent("Scribbles: It looked like a worry at first.");
    expect(within(items[0]).getByRole("note")).toHaveTextContent("My helpers read it and said it's OK, so I decided it.");
    expect(within(items[0]).getByRole("button", { name: "Seen: Maya R's sentence" })).toHaveAccessibleDescription(
      "Scribbles decided"
    );
    expect(within(items[1]).getByRole("button", { name: "Undo send back: Maya R's sentence" })).toBeInTheDocument();
    expect(onCount).toHaveBeenLastCalledWith(2);
  });

  it("says how many more worries there are when the list is full", async () => {
    renderLooks(() => ({ status: 200, data: [row(1), { ...row(2), more: 12 }, { ...row(3, false), stuck: true }] }));
    await findList();
    expect(screen.getByText("And 12 more.")).toBeInTheDocument();
  });

  it("says nothing of more when that's all of them", async () => {
    renderLooks(() => ({ status: 200, data: [row(1)] }));
    await findList();
    expect(screen.queryByText(/more\.$/)).not.toBeInTheDocument();
  });

  it("says a stuck one was sent back with more help, and never that a helper was worried", async () => {
    renderLooks(() => ({ status: 200, data: [row(1), { ...row(2, false), stuck: true }] }));
    const items = within(await findList()).getAllByRole("listitem");
    const note = within(items[1]).getByRole("note");
    expect(note).toHaveTextContent("Scribbles: Maya may be stuck on this one.");
    expect(note).toHaveTextContent("Nothing is waiting for you, but read it when you can. If it worries you, press Undo send back.");
    expect(note).not.toHaveTextContent(/helper/);
    expect(within(items[1]).getByRole("button", { name: "Undo send back: Maya R's sentence" })).toBeInTheDocument();
    expect(screen.getByText("Scribbles decided these. Each card says why it's here. Read them when you can.")).toBeInTheDocument();
  });

  it("shows nothing when there's nothing to look at", async () => {
    const { onCount } = renderLooks(() => ({ status: 200, data: [] }));
    await waitFor(() => expect(onCount).toHaveBeenCalledWith(0));
    expect(screen.queryByRole("heading", { name: "Have a look" })).not.toBeInTheDocument();
  });

  it("a sentence that changed puts the keyboard on its name, never back on Seen over new words", async () => {
    let asked = 0;
    renderLooks((config) =>
      config.method === "patch" ? 409 : { status: 200, data: [asked++ === 0 ? row(1) : { ...row(1), show: "New words." }] }
    );
    const list = await findList();
    fireEvent.click(within(list).getByRole("button", { name: /^Seen/ }));
    await screen.findByText("New words.");
    await waitFor(() => expect(within(list).getByRole("heading", { level: 3 })).toHaveFocus());
  });

  it("Seen takes it off, says so, and puts the keyboard on the next name, with its buttons off a moment", async () => {
    const { onSaid, onCount, requests } = renderLooks((config) =>
      config.method === "patch" ? { status: 201, data: [row(2)] } : { status: 200, data: [row(1), row(2)] }
    );
    const list = await findList();
    fireEvent.click(within(list).getAllByRole("button", { name: /^Seen/ })[0]);
    await waitFor(() => expect(within(list).queryByText("Sentence 1 sparkled.")).not.toBeInTheDocument());
    expect(onSaid).toHaveBeenLastCalledWith("Seen Maya R's sentence. 1 left to look at.");
    expect(onCount).toHaveBeenLastCalledWith(1);
    await waitFor(() => expect(within(list).getByRole("heading", { level: 3 })).toHaveFocus());
    const next = within(list).getByRole("button", { name: /^Seen/ });
    expect(next).toBeDisabled();
    fireEvent.click(next);
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(1);
    await waitFor(() => expect(next).toBeEnabled(), { timeout: 3000 });
    const patch = requests.find((r) => r.method === "patch");
    expect(patch?.url).toBe("/Admin/seen");
    expect(JSON.parse(patch?.data)).toEqual({ sentence: { _id: row(1)._id, createdAt: row(1).createdAt } });
  });

  it("the last Seen says all looked at and puts the keyboard on the heading", async () => {
    const { onSaid } = renderLooks((config) =>
      config.method === "patch" ? { status: 201, data: [] } : { status: 200, data: [row(1)] }
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Seen/ }));
    expect(await screen.findByText("All looked at.")).toBeInTheDocument();
    expect(onSaid).toHaveBeenLastCalledWith("Seen Maya R's sentence. All looked at.");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Have a look" })).toHaveFocus());
  });

  it("an out-of-date Seen says so and shows the latest", async () => {
    let gets = 0;
    renderLooks((config) => {
      if (config.method === "patch") return { status: 409, data: { message: "changed" } };
      gets += 1;
      return { status: 200, data: gets === 1 ? [row(1), row(2)] : [row(2)] };
    });
    const list = await findList();
    fireEvent.click(within(list).getAllByRole("button", { name: /^Seen/ })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("someone already looked at it");
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(1));
  });

  it("taking one back sends it to the queue and off this list", async () => {
    const queue = [{ ...row(1), approved: false }];
    const { onSaid, onQueue } = renderLooks((config) =>
      config.method === "patch" ? { status: 200, data: { queue, decisions: [] } } : { status: 200, data: [row(1), row(2)] }
    );
    const list = await findList();
    fireEvent.click(within(list).getAllByRole("button", { name: /Take out of gallery/ })[0]);
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(1));
    expect(onQueue).toHaveBeenCalledWith(queue);
    expect(onSaid).toHaveBeenLastCalledWith(
      "Took Maya R's sentence out of the gallery. It's waiting for you again. 1 left to look at."
    );
  });
});

describe("Have a look, after the audits", () => {
  it("shows the words that worried when the kid changed them since", async () => {
    renderLooks(() => ({ status: 200, data: [{ ...row(1), earlierShows: ["The first words."] }] }));
    const [item] = within(await findList()).getAllByRole("listitem");
    expect(within(item).getByText("Before Maya changed it, it said:")).toBeInTheDocument();
    expect(within(item).getByText("The first words.")).toBeInTheDocument();
    expect(within(item).getByRole("note")).toHaveTextContent("Scribbles: What it said before looked like a worry at first.");
  });

  it("says so when a helper also worried about the words shown now", async () => {
    renderLooks(() => ({ status: 200, data: [{ ...row(1), earlierShows: ["The first words."], worriedNow: true }] }));
    const [item] = within(await findList()).getAllByRole("listitem");
    expect(within(item).getByRole("note")).toHaveTextContent("Scribbles: It looked like a worry at first, and so did what it said before.");
  });

  it("puts Saving on the button pressed, and after a failed undo the keyboard stays on it", async () => {
    let answer: (outcome: Outcome) => void = () => {};
    renderLooks((config) =>
      config.method === "patch" ? new Promise<Outcome>((resolve) => (answer = resolve)) : { status: 200, data: [row(1), row(2)] }
    );
    const list = await findList();
    const [first] = within(list).getAllByRole("listitem");
    fireEvent.click(within(first).getByRole("button", { name: /Take out of gallery/ }));
    expect(await within(first).findByRole("button", { name: "Saving: Maya R's sentence" })).toHaveTextContent("Saving…");
    expect(within(first).getByRole("button", { name: /^Seen/ })).toHaveTextContent("Seen");
    answer(500);
    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't save.");
    await waitFor(() => expect(within(first).getByRole("button", { name: /Take out of gallery/ })).toHaveFocus());
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("keeps the list shown when asking again fails", async () => {
    let gets = 0;
    const { onCount } = renderLooks(() => {
      gets += 1;
      return gets === 1 ? { status: 200, data: [row(1)] } : 500;
    });
    const list = await findList();
    fireEvent.click(screen.getByRole("button", { name: "A decision above" }));
    await waitFor(() => expect(gets).toBe(2));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onCount).toHaveBeenLastCalledWith(1);
  });

  it("says so, with no count for the link, when the list can't be loaded", async () => {
    const { onCount } = renderLooks(() => 500);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load the sentences to look at.");
    expect(onCount).toHaveBeenLastCalledWith(0);
  });

  it("shows nothing, and no alert, when the server doesn't have the list yet", async () => {
    const { onCount } = renderLooks(() => 404);
    await waitFor(() => expect(onCount).toHaveBeenCalledWith(0));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Have a look" })).not.toBeInTheDocument();
  });
});
