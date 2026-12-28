import { describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import { Route, Routes } from "react-router";
import type { Sentence, TellSentence, TellSet } from "../api/types";
import { renderWithApp } from "../test/testUtils";
import { QUESTIONS } from "../startQuiz";
import Quiz from "./Quiz";
import Sets from "./Sets";
import Today from "./Today";

const tells: TellSentence[] = (["beginner", "intermediate", "advanced"] as const).map((level, i) => ({
  key: i + 1, id: level, technique: "senses", level, title: "", tell: `Tell of ${level}`, image: `/${i}.jpg`,
}));
const ada = { id: "g-ada", firstName: "Ada", isAdmin: false };
const wrote: Sentence[] = [
  { _id: "s1", title: "beginner", tell: "Tell of beginner", show: "Show", approved: false, toRedo: false, createdAt: "2026-12-01T00:00:00.000Z" },
];

const open = ({ route = "/Quiz", startSet = null as TellSet | null | undefined, mine = [] as Sentence[] } = {}) => {
  const asked: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="/Quiz" element={<Quiz />} />
      <Route path="/Sets" element={<Sets />} />
      <Route path="/" element={<Today />} />
    </Routes>,
    {
      route,
      state: { user: { ...ada, startSet }, tellsentences: tells },
      respond: (config) => {
        asked.push(config);
        if (config.url === "/MyPage") return { status: 200, data: mine };
        if (config.url === "/Login/set") return { status: 200, data: { ...ada, startSet: JSON.parse(config.data).set } };
        return 200;
      },
    }
  );
  return { ...view, asked };
};
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => button.click());
};
const right = (at: number) => press(QUESTIONS[at].choices[QUESTIONS[at].answer]);
const unsure = () => press("I'm not sure");

describe("the starting quiz", () => {
  it("stops after three questions when Starter fits, without saying anything was wrong", async () => {
    open();
    await unsure();
    await right(1);
    await right(2);
    const heading = await screen.findByRole("heading", { name: "Try Starter first" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(document.body).not.toHaveTextContent(/wrong|missed|score|right|of 6/i);
  });

  it("suggests Leap for all six, and saves only the set they then pick", async () => {
    const { asked } = open();
    for (let at = 0; at < 6; at++) await right(at);
    await screen.findByRole("heading", { name: "Try Leap first" });
    expect(asked.filter((config) => config.method !== "get")).toEqual([]);

    // They can still choose another
    await press("Start with Stretch");
    expect(await screen.findByText("You picked Stretch. Here is your next Tell.")).toBeInTheDocument();
    const sent = asked.filter((config) => config.method !== "get");
    expect(sent.map((config) => JSON.parse(config.data))).toEqual([{ set: "intermediate", from: "g-ada" }]);
  });

  it("moves the keyboard to each new question", async () => {
    open();
    await right(0);
    await waitFor(() => expect(screen.getByRole("heading", { name: QUESTIONS[1].q })).toHaveFocus());
    expect(screen.getByText("A few quick questions")).toBeInTheDocument();
    await right(1);
    await unsure();
    expect(screen.getByText("Just three more")).toBeInTheDocument();
  });

  it("doesn't suggest a set with nothing left to write", async () => {
    open({ mine: wrote, startSet: "beginner" });
    await unsure();
    await unsure();
    await unsure();
    expect(await screen.findByRole("heading", { name: "Try Stretch first" })).toBeInTheDocument();
  });
});

describe("the quiz card on Today", () => {
  it("is offered to someone new, with their first Tell still there", async () => {
    open({ route: "/" });
    expect(await screen.findByRole("heading", { name: "Find your starting place" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Take the quiz" })).toHaveAttribute("href", "/Quiz");
    expect(screen.getByRole("link", { name: "Pick for myself" })).toHaveAttribute("href", "/Sets");
    expect(screen.getByText("Your next Tell")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start showing" })).toBeInTheDocument();
  });

  it.each([
    ["someone who has written already", { mine: wrote }],
    ["someone who has a set (a parent may have picked it)", { startSet: "beginner" as const }],
    ["a server from before sets", { startSet: undefined }],
  ])("isn't shown to %s", async (_who, how) => {
    // (`startSet: undefined` is a missing one, not the default)
    const view = open({ route: "/", ...how });
    if ("startSet" in how && how.startSet === undefined) act(() => void view.store.dispatch({ type: "FIND_USER", payload: ada }));
    await screen.findByText("Your next Tell");
    expect(screen.queryByText("Find your starting place")).not.toBeInTheDocument();
  });
});
