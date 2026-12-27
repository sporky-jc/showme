import { act, screen, waitFor } from "@testing-library/react";
import { useSelector } from "react-redux";
import { describe, expect, it } from "vitest";
import type { OwnSentence } from "../api/types";
import type { RootState } from "../reducers/types";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";
import { useStudentData } from "./useStudentData";

// What Today, Write, My sentences and the frame page wait for before they
// draw. A page that stays open while its student signs out and back in (My
// sentences) would say they have written nothing if this said "ready" while
// the list is still empty.

const ada = { id: "g-ada", firstName: "Ada", lastName: "Lovelace" };
const sentence: OwnSentence = {
  _id: "s1",
  title: "day1",
  tell: "Tell 1",
  show: "Show 1",
  hideedit: true,
  approved: false,
  toRedo: false,
  createdAt: "2026-10-01T00:00:00.000Z",
};
const tell = { key: 1, id: "day1", technique: "senses" as const, title: "Day 1", tell: "Tell 1", image: "/day1.jpg" };

// Every state the page drew, in order
const drawn: string[] = [];
function Page() {
  const { loaded } = useStudentData();
  const count = useSelector((state: RootState) => state.usersentences.length);
  const words = `${loaded} ${count}`;
  if (drawn.at(-1) !== words) drawn.push(words);
  return <p>{words}</p>;
}

describe("a student who signs out and back in on the same page", () => {
  // Signs Ada out and in again; `first` and `second` are what the server
  // answers each time
  const signOutAndIn = async (first: Outcome, second: Outcome | Promise<Outcome>) => {
    drawn.length = 0;
    let asked = 0;
    const { store } = renderWithApp(<Page />, {
      state: { user: ada, tellsentences: [tell], usersentences: [] },
      respond: (config) => (config.url === "/MyPage" ? (asked++ === 0 ? first : second) : 200),
    });
    await waitFor(() => expect(drawn.at(-1)).toMatch(/^(ready|failed)/));
    act(() => void store.dispatch({ type: "LOGOUT" }));
    drawn.length = 0;
    act(() => void store.dispatch({ type: "FIND_USER", payload: ada }));
  };

  it("waits for the new list, never drawing from the emptied one", async () => {
    await signOutAndIn({ status: 200, data: [sentence] }, { status: 200, data: [sentence] });

    expect(await screen.findByText("ready 1")).toBeInTheDocument();
    expect(drawn).not.toContain("ready 0");
    expect(drawn[0]).toBe("loading 0");
  });

  it("waits again after a list that couldn't load, instead of showing the old failure", async () => {
    await signOutAndIn("offline", { status: 200, data: [sentence] });

    expect(await screen.findByText("ready 1")).toBeInTheDocument();
    expect(drawn.join()).not.toContain("failed");
  });
});
