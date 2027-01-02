import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InternalAxiosRequestConfig } from "axios";
import OwnerSettings from "./OwnerSettings";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// The Owner settings' third row (task 10a): today's new sign-ups against the
// daily ceiling, which the owner changes here. 0 closes sign-up.

const answer = (signUps: { today: number; ceiling: number } | null) => ({
  senseTagger: { on: false, ready: true, today: 12, perDay: 150 },
  showAiHighlights: { on: false },
  ...(signUps ? { signUps } : {}),
});

const renderSettings = ({
  signUps = { today: 3, ceiling: 50 },
  classCodes = true,
  change,
}: {
  // null: a server that doesn't know the setting yet
  signUps?: { today: number; ceiling: number } | null;
  classCodes?: boolean;
  change?: (config: InternalAxiosRequestConfig) => Outcome;
} = {}) => {
  const onSaid = vi.fn();
  const patches: unknown[] = [];
  let now = signUps;
  renderWithApp(<OwnerSettings onSaid={onSaid} />, {
    state: { features: { senseHighlights: true, senseCoach: false, classCodes, secondLook: false } },
    respond: (config) => {
      if (config.url !== "/Admin/owner") return 404;
      if (config.method !== "patch") return { status: 200, data: answer(now) };
      patches.push(JSON.parse(config.data));
      if (change) return change(config);
      now = { today: now?.today ?? 0, ceiling: JSON.parse(config.data).signUpCeiling };
      return { status: 200, data: answer(now) };
    },
  });
  return { onSaid, patches };
};

const row = () => screen.findByRole("group", { name: "New sign-ups" });
const box = () => screen.getByRole("textbox", { name: "Most new sign-ups a day" });
const save = () => screen.getByRole("button", { name: "Save" });

describe("OwnerSettings: new sign-ups", () => {
  it("shows today's count against the ceiling, with the number in a labeled box", async () => {
    renderSettings();
    const group = await row();
    expect(within(group).getByText("New sign-ups today: 3 of 50.")).toBeInTheDocument();
    expect(within(group).getByText("When the day is full, sign-up stops until tomorrow.")).toBeInTheDocument();
    expect(box()).toHaveValue("50");
    expect(box()).toHaveAccessibleDescription("From 0 to 500. 0 closes sign-up.");
    expect(screen.queryByText(/Sign-up is full|Sign-up is closed/)).not.toBeInTheDocument();
  });

  it("says when the day is full, as plain words and not an alert", async () => {
    renderSettings({ signUps: { today: 50, ceiling: 50 } });
    const group = await row();
    const notice = within(group).getByText("Sign-up is full for today.").closest("p")!;
    expect(notice).toHaveTextContent("Sign-up is full for today. It opens again tomorrow. To open it now, make the number bigger.");
    expect(notice).not.toHaveAttribute("role");
    expect(within(group).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says sign-up is closed at 0, and never that it opens tomorrow", async () => {
    renderSettings({ signUps: { today: 0, ceiling: 0 } });
    const group = await row();
    expect(within(group).getByText("Sign-up is closed.").closest("p")).toHaveTextContent(
      "Sign-up is closed. To open it, make the number bigger than 0."
    );
    expect(within(group).queryByText(/tomorrow/)).not.toBeInTheDocument();
  });

  it("saves a new number, shows it, and says so politely", async () => {
    const user = userEvent.setup();
    const { onSaid, patches } = renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "80");
    await user.click(save());

    expect(await screen.findByText("New sign-ups today: 3 of 80.")).toBeInTheDocument();
    expect(patches).toEqual([{ signUpCeiling: 80 }]);
    expect(onSaid).toHaveBeenCalledWith("Saved. Up to 80 new sign-ups a day.");
    expect(box()).toHaveValue("80");
  });

  it("keeps the keyboard on Save after a press, and sends one request for two quick presses", async () => {
    const user = userEvent.setup();
    let release!: (outcome: Outcome) => void;
    const { patches } = renderSettings({ change: () => new Promise<Outcome>((resolve) => (release = resolve)) as never });
    await row();
    await user.clear(box());
    await user.type(box(), "80");
    await user.click(save());
    await user.click(screen.getByRole("button", { name: "Saving…" }));
    expect(patches).toHaveLength(1);
    release({ status: 200, data: answer({ today: 3, ceiling: 80 }) });
    await screen.findByText("New sign-ups today: 3 of 80.");
    expect(save()).toHaveFocus();
  });

  it("saves with the Enter key, and says closed for 0", async () => {
    const user = userEvent.setup();
    const { onSaid, patches } = renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "0{Enter}");

    await waitFor(() => expect(onSaid).toHaveBeenCalledWith("Saved. Sign-up is closed."));
    expect(patches).toEqual([{ signUpCeiling: 0 }]);
  });

  it("makes Save the coral button only while the box holds a new number", async () => {
    const user = userEvent.setup();
    renderSettings();
    await row();
    expect(save()).not.toHaveClass("paper-btn--action");
    await user.clear(box());
    await user.type(box(), "60");
    expect(save()).toHaveClass("paper-btn--action");
  });

  it.each(["", "abc", "12.5", "-1", "501", "1e2"])("refuses %j with words by the box, and asks the server nothing", async (typed) => {
    const user = userEvent.setup();
    const { patches, onSaid } = renderSettings();
    await row();
    await user.clear(box());
    if (typed) await user.type(box(), typed);
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Type a whole number from 0 to 500.");
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box()).toHaveAccessibleDescription(/Type a whole number from 0 to 500\./);
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue(typed);
    expect(patches).toEqual([]);
    expect(onSaid).not.toHaveBeenCalled();
  });

  it("clears the bad-number words once a good number is saved", async () => {
    const user = userEvent.setup();
    renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "999{Enter}");
    await screen.findByRole("alert");
    await user.clear(box());
    await user.type(box(), "99{Enter}");
    await screen.findByText("New sign-ups today: 3 of 99.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(box()).not.toHaveAttribute("aria-invalid", "true");
  });

  it("saves a pasted number that came with spaces", async () => {
    const user = userEvent.setup();
    const { patches } = renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), " 60 {Enter}");
    await screen.findByText("New sign-ups today: 3 of 60.");
    expect(patches).toEqual([{ signUpCeiling: 60 }]);
    expect(box()).toHaveValue("60");
  });

  it("drops the bad-number words as soon as the box changes", async () => {
    const user = userEvent.setup();
    renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "501{Enter}");
    await screen.findByRole("alert");
    await user.type(box(), "{Backspace}");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(box()).not.toHaveAttribute("aria-invalid", "true");
    expect(box()).toHaveAccessibleDescription("From 0 to 500. 0 closes sign-up.");
  });

  it("says the bad-number words afresh on each bad Save", async () => {
    const user = userEvent.setup();
    renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "999{Enter}");
    const first = await screen.findByRole("alert");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("alert")).not.toBe(first));
  });

  it("says so when the new number makes today full", async () => {
    const user = userEvent.setup();
    const { onSaid } = renderSettings();
    await row();
    await user.clear(box());
    await user.type(box(), "3{Enter}");
    await waitFor(() => expect(onSaid).toHaveBeenCalledWith("Saved. Up to 3 new sign-ups a day. Sign-up is full for today."));
  });

  // New words above the box push it down, on a phone under the bottom menu
  it.each([
    ["a save that works", undefined, "80"],
    ["a save that fails", () => "offline" as const, "80"],
  ])("brings the keyboard's place back into view after %s", async (_name, change, typed) => {
    const user = userEvent.setup();
    const seen = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      seen(this);
    };
    try {
      const { onSaid } = renderSettings({ change });
      await row();
      await user.clear(box());
      await user.type(box(), `${typed}{Enter}`);
      if (change) await screen.findByRole("alert");
      else await waitFor(() => expect(onSaid).toHaveBeenCalled());
      await waitFor(() => expect(seen).toHaveBeenCalledWith(box()));
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("says so when the save fails, and keeps what was typed and the old ceiling", async () => {
    const user = userEvent.setup();
    renderSettings({ change: () => "offline" });
    await row();
    await user.clear(box());
    await user.type(box(), "70");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't change. Check your internet connection, then press the button again.");
    expect(screen.getByText("New sign-ups today: 3 of 50.")).toBeInTheDocument();
    expect(box()).toHaveValue("70");
    expect(save()).not.toHaveAttribute("aria-disabled");
  });

  it("leaves the row out against a server that doesn't know it yet, and keeps the rest of the panel", async () => {
    renderSettings({ signUps: null });
    expect(await screen.findByRole("group", { name: "AI reading" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "New sign-ups" })).not.toBeInTheDocument();
  });

  it("leaves the row out while family sign-up is off", async () => {
    renderSettings({ classCodes: false });
    expect(await screen.findByRole("group", { name: "AI reading" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "New sign-ups" })).not.toBeInTheDocument();
  });
});
