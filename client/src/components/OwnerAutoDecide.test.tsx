import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import OwnerSettings from "./OwnerSettings";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Decide mode, PR 3 (tasks/decide-mode-plan.md): "Scribbles decides" in the
// Owner settings. One group, whose name never changes, and one button whose
// words change. After a stop at the hourly limit, turning it back on asks
// first.

type AutoDecide = { state: "off" | "on" | "limit"; changedAt?: string; deployDecides: boolean; lastHour: number; perHour: number };

const answer = (autoDecide: AutoDecide | undefined) => ({
  senseTagger: { on: false, ready: true, today: 0, perDay: 150 },
  showAiHighlights: { on: false },
  ...(autoDecide ? { autoDecide } : {}),
});

const renderPanel = (start: AutoDecide | undefined, { fail = false, hold }: { fail?: boolean; hold?: Promise<void> } = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const onSaid = vi.fn();
  let now = start;
  renderWithApp(<OwnerSettings onSaid={onSaid} />, {
    state: { features: { senseHighlights: true, senseCoach: false, classCodes: false, secondLook: false } },
    respond: async (config): Promise<Outcome> => {
      requests.push(config);
      if (config.url !== "/Admin/owner") return 404;
      if (config.method === "patch") {
        if (hold) await hold;
        if (fail) return 500;
        const { autoDecide } = JSON.parse(config.data) as { autoDecide: "on" | "off" };
        now = { ...now!, state: autoDecide, changedAt: "2026-12-18T17:41:00.000Z" };
      }
      return { status: 200, data: answer(now) };
    },
  });
  const patches = () => requests.filter((r) => r.method === "patch").map((r) => JSON.parse(r.data));
  return { onSaid, patches };
};

const group = () => screen.findByRole("group", { name: "Scribbles decides" });
const BASE = { deployDecides: true, lastHour: 12, perHour: 60 };

describe("Scribbles decides", () => {
  it("is off: Scribbles only suggests, and a coral button lets him decide", async () => {
    const { onSaid, patches } = renderPanel({ state: "off", ...BASE });
    const box = await group();
    expect(within(box).getByText("Scribbles decides: off.")).toBeInTheDocument();
    expect(within(box).getByText(/Scribbles only suggests\. Teachers make every choice\./)).toBeInTheDocument();
    const button = within(box).getByRole("button", { name: "Let Scribbles decide" });
    expect(button).toHaveClass("paper-btn--action");

    button.focus();
    fireEvent.click(button);
    expect(await within(box).findByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "on" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: on.");
    // The same button, its words changed, so the keyboard stays on it
    expect(within(box).getByRole("button", { name: "Stop Scribbles deciding" })).toBe(button);
    expect(button).toHaveFocus();
  });

  it("is on: says how many this hour and where he stops, and a plain button stops him", async () => {
    const { onSaid, patches } = renderPanel({ state: "on", changedAt: "2026-12-18T17:41:00.000Z", ...BASE });
    const box = await group();
    expect(within(box).getByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(
      within(box).getByText(
        /A worry waits for a teacher, unless the big helper says it's OK\. So does a word that can be a worry, unless all his helpers say it's OK\. Then Scribbles may decide it, and it shows there too\. A trick to fool him may just be sent back\./,
      ),
    ).toBeInTheDocument();
    expect(within(box).queryByText(/Worries always wait/)).not.toBeInTheDocument();
    expect(within(box).getByText("12 decisions in the last hour. He stops at 60.")).toBeInTheDocument();
    const stop = within(box).getByRole("button", { name: "Stop Scribbles deciding" });
    expect(stop).not.toHaveClass("paper-btn--action");

    stop.focus();
    fireEvent.click(stop);
    expect(await within(box).findByText("Scribbles decides: off.")).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "off" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: off.");
  });

  it("is on where the deploy doesn't say decide: waiting, and the stop button stays", async () => {
    renderPanel({ state: "on", changedAt: "2026-12-18T17:41:00.000Z", ...BASE, deployDecides: false });
    const box = await group();
    expect(within(box).getByText("Scribbles decides: waiting.")).toBeInTheDocument();
    expect(within(box).getByText(/This site isn't set up for Scribbles to decide yet/)).toBeInTheDocument();
    expect(within(box).queryByText(/decisions in the last hour/)).not.toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Stop Scribbles deciding" })).toBeInTheDocument();
  });

  it("stopped at the limit: a plain button that asks first, starting on the safe answer", async () => {
    const { onSaid, patches } = renderPanel({ state: "limit", changedAt: "2026-12-18T17:41:00.000Z", ...BASE, lastHour: 41 });
    const box = await group();
    expect(within(box).getByText("Scribbles decides: stopped.")).toBeInTheDocument();
    expect(within(box).getByText(/He reached 60 decisions in an hour, so he stopped\./)).toBeInTheDocument();
    expect(within(box).getByText(/fewer than 60 in the last hour \(41 now\)/)).toBeInTheDocument();
    const again = within(box).getByRole("button", { name: "Let Scribbles decide again" });
    expect(again).not.toHaveClass("paper-btn--action");

    fireEvent.click(again);
    const sure = screen.getByRole("group", { name: "Let Scribbles decide again?" });
    expect(patches()).toEqual([]);
    expect(within(sure).getByRole("button", { name: "Keep him stopped" })).toHaveFocus();
    fireEvent.click(within(sure).getByRole("button", { name: "Keep him stopped" }));
    expect(screen.queryByRole("group", { name: "Let Scribbles decide again?" })).not.toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Let Scribbles decide again" })).toHaveFocus();
    expect(patches()).toEqual([]);

    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide again" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Let Scribbles decide again?" })).getByRole("button", { name: "Yes, let him decide" }));
    expect(await within(box).findByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "on" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: on.");
    expect(within(box).getByRole("button", { name: "Stop Scribbles deciding" })).toHaveFocus();
  });

  it("says so when a change didn't save, and stays as it was, with nothing read out", async () => {
    const { onSaid } = renderPanel({ state: "off", ...BASE }, { fail: true });
    const box = await group();
    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide" }));
    expect(await within(box).findByRole("alert")).toHaveTextContent("That didn't change.");
    expect(within(box).getByText("Scribbles decides: off.")).toBeInTheDocument();
    expect(onSaid).not.toHaveBeenCalled();
  });

  it("a Sure? that didn't save stays open, on its safe answer; opening it again clears the old failure", async () => {
    renderPanel({ state: "limit", changedAt: "2026-12-18T17:41:00.000Z", ...BASE, lastHour: 10 }, { fail: true });
    const box = await group();
    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide again" }));
    const sure = screen.getByRole("group", { name: "Let Scribbles decide again?" });
    fireEvent.click(within(sure).getByRole("button", { name: "Yes, let him decide" }));
    expect(await within(box).findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Let Scribbles decide again?" })).toBeInTheDocument();
    expect(within(sure).getByRole("button", { name: "Keep him stopped" })).toHaveFocus();
    fireEvent.click(within(sure).getByRole("button", { name: "Keep him stopped" }));
    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide again" }));
    expect(within(box).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("while saving: the button stays, says Saving…, and a second press does nothing", async () => {
    let release = () => {};
    const hold = new Promise<void>((resolve) => (release = resolve));
    const { patches } = renderPanel({ state: "off", ...BASE }, { hold });
    const box = await group();
    const button = within(box).getByRole("button", { name: "Let Scribbles decide" });
    button.focus();
    fireEvent.click(button);
    expect(await within(box).findByRole("button", { name: "Saving…" })).toBe(button);
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    fireEvent.click(button);
    release();
    expect(await within(box).findByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "on" }]);
  });

  it("reads out waiting, not on, where the site isn't set up for Scribbles to decide", async () => {
    const { onSaid } = renderPanel({ state: "off", ...BASE, deployDecides: false });
    const box = await group();
    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide" }));
    expect(await within(box).findByText("Scribbles decides: waiting.")).toBeInTheDocument();
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: waiting. He starts deciding once this site is set up for it.");
  });

  it("isn't shown by a server that doesn't know it yet; the rest of the panel is", async () => {
    renderPanel(undefined);
    expect(await screen.findByRole("group", { name: "AI reading" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Scribbles decides" })).not.toBeInTheDocument();
  });
});
