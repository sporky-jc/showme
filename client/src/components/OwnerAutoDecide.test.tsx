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

const renderPanel = (start: AutoDecide | undefined, { fail = false } = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const onSaid = vi.fn();
  let now = start;
  renderWithApp(<OwnerSettings onSaid={onSaid} />, {
    state: { features: { senseHighlights: true, senseCoach: false, classCodes: false } },
    respond: (config): Outcome => {
      requests.push(config);
      if (config.url !== "/Admin/owner") return 404;
      if (config.method === "patch") {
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

    fireEvent.click(button);
    expect(await within(box).findByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "on" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: on.");
    // The same button, its words changed, so the keyboard stays on it
    expect(within(box).getByRole("button", { name: "Stop Scribbles deciding" })).toBe(button);
  });

  it("is on: says how many this hour and where he stops, and a plain button stops him", async () => {
    const { onSaid, patches } = renderPanel({ state: "on", changedAt: "2026-12-18T17:41:00.000Z", ...BASE });
    const box = await group();
    expect(within(box).getByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(within(box).getByText(/Worries always wait for a teacher\./)).toBeInTheDocument();
    expect(within(box).getByText("12 decisions in the last hour. He stops at 60.")).toBeInTheDocument();
    const stop = within(box).getByRole("button", { name: "Stop Scribbles deciding" });
    expect(stop).not.toHaveClass("paper-btn--action");

    fireEvent.click(stop);
    expect(await within(box).findByText("Scribbles decides: off.")).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "off" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: off.");
  });

  it("is on where the deploy doesn't say decide: waiting, and the stop button stays", async () => {
    renderPanel({ state: "on", changedAt: "2026-12-18T17:41:00.000Z", ...BASE, deployDecides: false });
    const box = await group();
    expect(within(box).getByText("Scribbles decides: waiting.")).toBeInTheDocument();
    expect(within(box).getByText(/Scribbles only suggests here\./)).toBeInTheDocument();
    expect(within(box).queryByText(/decisions in the last hour/)).not.toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Stop Scribbles deciding" })).toBeInTheDocument();
  });

  it("stopped at the limit: a plain button that asks first", async () => {
    const { onSaid, patches } = renderPanel({ state: "limit", changedAt: "2026-12-18T17:41:00.000Z", ...BASE, lastHour: 61 });
    const box = await group();
    expect(within(box).getByText("Scribbles decides: stopped.")).toBeInTheDocument();
    expect(within(box).getByText(/more than 60 decisions in an hour/)).toBeInTheDocument();
    const again = within(box).getByRole("button", { name: "Let Scribbles decide again" });
    expect(again).not.toHaveClass("paper-btn--action");

    fireEvent.click(again);
    const sure = screen.getByRole("group", { name: "Let Scribbles decide again?" });
    expect(patches()).toEqual([]);
    expect(within(sure).getByRole("button", { name: "Yes, let him decide" })).toHaveFocus();
    fireEvent.click(within(sure).getByRole("button", { name: "Keep him stopped" }));
    expect(screen.queryByRole("group", { name: "Let Scribbles decide again?" })).not.toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Let Scribbles decide again" })).toHaveFocus();
    expect(patches()).toEqual([]);

    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide again" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Let Scribbles decide again?" })).getByRole("button", { name: "Yes, let him decide" }));
    expect(await within(box).findByText(/Scribbles decides: on, since/)).toBeInTheDocument();
    expect(patches()).toEqual([{ autoDecide: "on" }]);
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles decides: on.");
  });

  it("says so when a change didn't save, and stays as it was", async () => {
    renderPanel({ state: "off", ...BASE }, { fail: true });
    const box = await group();
    fireEvent.click(within(box).getByRole("button", { name: "Let Scribbles decide" }));
    expect(await within(box).findByRole("alert")).toHaveTextContent("That didn't change.");
    expect(within(box).getByText("Scribbles decides: off.")).toBeInTheDocument();
  });

  it("isn't shown by a server that doesn't know it yet; the rest of the panel is", async () => {
    renderPanel(undefined);
    expect(await screen.findByRole("group", { name: "AI reading" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Scribbles decides" })).not.toBeInTheDocument();
  });
});
