import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import ReviewerSwitch from "./ReviewerSwitch";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Decide mode, PR 4 (tasks/decide-mode-plan.md): the teachers' Scribbles
// panel in "decide". It says he's deciding only while he is (the owner's
// switch is on), says what pausing stops, keeps its QA Wolf names, and hides
// the choice of notes (the cards always show the line's). It shows in every
// mode but "off", one it doesn't know too.

const renderPanel = (status: object) => {
  const onSaid = vi.fn();
  let now = status;
  renderWithApp(<ReviewerSwitch onSaid={onSaid} />, {
    respond: (config: InternalAxiosRequestConfig): Outcome => {
      if (config.url !== "/Admin/reviewer") return 404;
      if (config.method === "patch") {
        const { paused } = JSON.parse(config.data) as { paused: boolean };
        now = { ...now, paused, ...(paused ? { pausedAt: "2026-12-18T17:00:00.000Z" } : {}) };
      }
      return { status: 200, data: now };
    },
  });
  return { onSaid };
};

const DECIDING = { mode: "decide", paused: false, deciding: true, suggestionsFrom: "line", suggestionsDefault: "old" };

describe("the Scribbles panel in decide", () => {
  it("says he's deciding, and what pausing stops; no choice of notes", async () => {
    renderPanel(DECIDING);
    const panel = await screen.findByRole("region", { name: "Scribbles" });
    expect(within(panel).getByText("Scribbles: on, and deciding.")).toBeInTheDocument();
    expect(within(panel).getByText(/He approves and sends back the easy ones\. You see the rest here\./)).toBeInTheDocument();
    expect(within(panel).getByText(/Pausing stops him approving and sending back\. He keeps reading, and only suggests\./)).toBeInTheDocument();
    expect(within(panel).queryByText("Notes on the cards")).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Pause Scribbles" })).toBeInTheDocument();
  });

  it("asks before pausing, with what it stops, and says when he's paused", async () => {
    const { onSaid } = renderPanel(DECIDING);
    const panel = await screen.findByRole("region", { name: "Scribbles" });
    fireEvent.click(within(panel).getByRole("button", { name: "Pause Scribbles" }));
    const sure = screen.getByRole("group", { name: "Pause Scribbles?" });
    expect(within(sure).getByText(/He stops approving and sending back until you turn him back on, for every teacher\./)).toBeInTheDocument();
    fireEvent.click(within(sure).getByRole("button", { name: "Yes, pause Scribbles" }));
    expect(await within(panel).findByText("Scribbles: paused.")).toBeInTheDocument();
    expect(within(panel).getByText(/He isn't approving or sending back.*Teachers make every choice\./)).toBeInTheDocument();
    expect(onSaid).toHaveBeenLastCalledWith("Scribbles is paused.");
    expect(within(panel).getByRole("button", { name: "Turn Scribbles back on" })).toBeInTheDocument();
  });

  it("in decide with the owner's switch off, says only that he's on, not deciding", async () => {
    renderPanel({ ...DECIDING, deciding: false });
    const panel = await screen.findByRole("region", { name: "Scribbles" });
    expect(within(panel).getByText("Scribbles: on.")).toBeInTheDocument();
    expect(within(panel).queryByText(/deciding/)).not.toBeInTheDocument();
    expect(within(panel).queryByText("Notes on the cards")).not.toBeInTheDocument();
  });

  it("shows for a mode it doesn't know yet, with the plain words", async () => {
    renderPanel({ mode: "something-new", paused: false });
    const panel = await screen.findByRole("region", { name: "Scribbles" });
    expect(within(panel).getByText("Scribbles: on.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Pause Scribbles" })).toBeInTheDocument();
  });

  it("stays hidden in off", async () => {
    renderPanel({ mode: "off", paused: false });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("region", { name: "Scribbles" })).not.toBeInTheDocument();
  });
});
