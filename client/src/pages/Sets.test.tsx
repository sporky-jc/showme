import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import { Route, Routes, useNavigate, type NavigateFunction } from "react-router";
import type { Sentence, TellSentence, TellSet } from "../api/types";
import { renderWithApp, type Outcome } from "../test/testUtils";
import Sets from "./Sets";
import Today from "./Today";

const LEVELS: TellSet[] = ["beginner", "intermediate", "advanced"];
// Two Tells in each set: "beginner 1", "beginner 2", "intermediate 1", ...
const tells: TellSentence[] = LEVELS.flatMap((level, l) =>
  [1, 2].map((n) => ({
    key: l * 2 + n,
    id: `${level}-${n}`,
    technique: "senses" as const,
    level,
    title: "",
    tell: `${level} ${n}`,
    image: `/${level}-${n}.jpg`,
  }))
);
const wrote = (...ids: string[]): Sentence[] =>
  ids.map((id) => ({ _id: id, title: id, tell: id.replace("-", " "), show: `Show ${id}`, approved: false, toRedo: false, createdAt: "2026-12-01T00:00:00.000Z" }));
const ada = { id: "g-ada", firstName: "Ada", isAdmin: false, startSet: null as TellSet | null };

// The browser's Back button, and an address typed in
let go: NavigateFunction;
const Browser = () => {
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  }, [navigate]);
  return null;
};

const open = ({
  startSet = null as TellSet | null,
  mine = [] as Sentence[],
  save = undefined as (() => Outcome | Promise<Outcome>) | undefined,
  route = "/Sets",
} = {}) => {
  const asked: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <>
      <Browser />
      <Routes>
        <Route path="/Sets" element={<Sets />} />
        <Route path="/" element={<Today />} />
      </Routes>
    </>,
    {
      route,
      state: { user: { ...ada, startSet }, tellsentences: tells },
      respond: (config) => {
        asked.push(config);
        if (config.url === "/MyPage") return { status: 200, data: mine };
        if (config.url === "/Login/set") return save ? save() : { status: 200, data: { ...ada, startSet: JSON.parse(config.data).set } };
        return 200;
      },
    }
  );
  return { ...view, choices: () => asked.filter((config) => config.url === "/Login/set").map((config) => JSON.parse(config.data)) };
};
const card = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")!;
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => button.click());
};

describe("Pick your set", () => {
  it("shows the three sets, each with the Tell they would get, and no grades", async () => {
    open({ mine: wrote("intermediate-1") });
    expect(within(await card("Starter")).getByText("“beginner 1”")).toBeInTheDocument();
    expect(within(await card("Stretch")).getByText("“intermediate 2”")).toBeInTheDocument();
    expect(within(await card("Leap")).getByText("“advanced 1”")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/grade|beginner set|advanced set/i);
  });

  it("saves the choice for this student, then shows its Tell, and says so", async () => {
    const { choices } = open();
    await press("Start with Leap");
    const line = await screen.findByText("You picked Leap. Here is your next Tell.");
    await waitFor(() => expect(line).toHaveFocus());
    expect(screen.getByText("“advanced 1”")).toBeInTheDocument();
    expect(choices()).toEqual([{ set: "advanced", from: "g-ada" }]);
  });

  it("lets a new student pick Starter, and says where the others are", async () => {
    const { unmount } = open();
    expect(await screen.findByRole("button", { name: "Start with Starter" })).toBeInTheDocument();
    unmount();
    // Started at Starter, and has moved on: they are in Stretch
    open({ startSet: "beginner", mine: wrote("beginner-1", "beginner-2") });
    expect(within(await card("Stretch")).getByText("You are here")).toBeInTheDocument();
  });

  it("has no button for a set with nothing left to write", async () => {
    open({ startSet: "advanced", mine: wrote("beginner-1", "beginner-2") });
    const starter = await card("Starter");
    expect(within(starter).getByText("All done")).toBeInTheDocument();
    expect(within(starter).queryByRole("button")).not.toBeInTheDocument();
  });

  it("says when the choice couldn't be saved, stays, and tries the same one again", async () => {
    let fail = true;
    const { choices } = open({ save: () => (fail ? 500 : { status: 200, data: { ...ada, startSet: "intermediate" } }) });
    await press("Start with Stretch");
    const problem = await screen.findByText(/We couldn't save your set/);
    await waitFor(() => expect(problem).toHaveFocus());
    fail = false;
    await press("Try again");
    expect(await screen.findByText("You picked Stretch. Here is your next Tell.")).toBeInTheDocument();
    expect(choices().map(({ set }) => set)).toEqual(["intermediate", "intermediate"]);
  });

  it("says a paused family's own words, with nothing to try again", async () => {
    open({ save: () => ({ status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } }) });
    await press("Start with Leap");
    expect(await screen.findByText("Writing is paused for now. Ask your grown-up.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("says what was picked once: not after leaving and coming back, nor to a brother or sister", async () => {
    const { store } = open();
    await press("Start with Leap");
    await screen.findByText(/You picked Leap/);
    await act(async () => void store.dispatch({ type: "FIND_USER", payload: { ...ada, id: "g-bob", firstName: "Bob", startSet: "beginner" } }));
    expect(await screen.findByRole("heading", { name: "Hi Bob!" })).toBeInTheDocument();
    expect(screen.queryByText(/You picked/)).not.toBeInTheDocument();
  });

  it("doesn't say it again after Back", async () => {
    open();
    await press("Start with Leap");
    await screen.findByText(/You picked Leap/);
    await act(async () => void go("/Sets"));
    await screen.findByRole("heading", { name: "Pick your set" });
    await act(async () => void go(-1));
    await screen.findByText("Your next Tell");
    expect(screen.queryByText(/You picked/)).not.toBeInTheDocument();
  });

  it("doesn't pull them back from another page when the answer comes late", async () => {
    let done: (outcome: Outcome) => void = () => {};
    open({ save: () => new Promise<Outcome>((answer) => (done = answer)) });
    await press("Start with Leap");
    await act(async () => void go("/elsewhere"));
    await act(async () => done({ status: 200, data: { ...ada, startSet: "advanced" } }));
    expect(screen.queryByText(/You picked/)).not.toBeInTheDocument();
  });

  it("sends one choice, however often it is pressed", async () => {
    let done: (outcome: Outcome) => void = () => {};
    const { choices } = open({ save: () => new Promise<Outcome>((answer) => (done = answer)) });
    await press("Start with Leap");
    await press("Saving...");
    await press("Start with Stretch");
    expect(choices()).toHaveLength(1);
    await act(async () => done({ status: 200, data: { ...ada, startSet: "advanced" } }));
  });
});

describe("Today, with sets", () => {
  it("names the set of the next Tell, not the one they started at", async () => {
    open({ route: "/", startSet: "beginner", mine: wrote("beginner-1", "beginner-2") });
    expect(await screen.findByText("“intermediate 1”")).toBeInTheDocument();
    expect(screen.getByText("Stretch")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change my set" })).toHaveAttribute("href", "/Sets");
  });

  it("waits for the server to say which set, and never guesses when it can't be asked", async () => {
    let loginWorks = false;
    const { store } = renderWithApp(<Today />, {
      state: {
        user: { id: "g-ada", firstName: "Ada", isAdmin: false },
        tellsentences: tells,
        session: { checked: false, featuresAnswered: true, letIn: "g-ada" },
      },
      respond: (config) => {
        if (config.url === "/MyPage") return { status: 200, data: [] };
        if (config.url === "/Login") return loginWorks ? { status: 200, data: { ...ada, startSet: "advanced" } } : 500;
        return 200;
      },
    });
    await act(async () => {});
    expect(screen.queryByText(/beginner 1/)).not.toBeInTheDocument();
    await act(async () => void store.dispatch({ type: "SESSION_CHECKED", payload: "failed" }));
    expect(await screen.findByText(/We couldn't load your next sentence/)).toBeInTheDocument();
    loginWorks = true;
    await press("Try again");
    expect(await screen.findByText("“advanced 1”")).toBeInTheDocument();
  });

  it("stays ready when a late check fails but the set is already known", async () => {
    const { store } = open({ route: "/", startSet: "advanced" });
    await screen.findByText("“advanced 1”");
    await act(async () => void store.dispatch({ type: "SESSION_CHECKED", payload: "failed" }));
    expect(screen.getByText("“advanced 1”")).toBeInTheDocument();
  });

  it("carries on as before with a server from before sets", async () => {
    const old = tells.map((tell) => ({ ...tell, level: undefined }));
    renderWithApp(<Today />, {
      state: { user: { id: "g-ada", firstName: "Ada", isAdmin: false }, tellsentences: old },
      respond: (config) => (config.url === "/MyPage" ? { status: 200, data: [] } : 200),
    });
    expect(await screen.findByText("“beginner 1”")).toBeInTheDocument();
    expect(screen.queryByText("Change my set")).not.toBeInTheDocument();
  });
});
