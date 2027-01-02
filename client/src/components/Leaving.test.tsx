import { describe, expect, it, vi } from "vitest";
import { LONGEST_DELETE_WAIT_DAYS } from "../../../backend/contract/api";
import { LONGEST_WAIT_DAYS } from "./useLeaving";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InternalAxiosRequestConfig } from "axios";
import MyPage from "../pages/MyPage";
import Today from "../pages/Today";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { markRefresherSeen } from "../actions/user";
import type { OwnSentence, TellSentence, User } from "../api/types";
import { renderWithApp, type Outcome } from "../test/testUtils";

// jsdom can't draw 3D: a stand-in for Scribbles' model
vi.mock("../scribbles/model/model", () => ({ Scribbles3D: class { dispose() {} } }));

// "Delete my account" for a student who signs in with Google
// (components/Leaving.tsx): the button on My sentences, and the note with
// "Keep my account" on Today and My sentences.

const DAY = 24 * 60 * 60 * 1000;
const said = (iso: string, more = 0) =>
  new Date(new Date(iso).getTime() + more * DAY).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const SOON = new Date(Date.now() + 6 * DAY).toISOString();
const PAST = new Date(Date.now() - 2 * DAY).toISOString();

const mia = { id: "g-mia", firstName: "Mia", lastName: "R", isAdmin: false, role: "googleStudent", seenRefreshers: [], canDelete: true } as unknown as User;
const leaving = { ...mia, deleteAt: SOON };
const tells: TellSentence[] = Array.from({ length: 12 }, (_, i) => ({
  key: i + 1, id: `day${i + 1}`, technique: "senses", title: `Day ${i + 1}`, tell: `Tell ${i + 1}`, image: `/day${i + 1}.jpg`,
}));
const shows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    _id: `s${i + 1}`, title: `day${i + 1}`, tell: `Tell ${i + 1}`, show: `Show ${i + 1}`,
    approved: false, toRedo: false, createdAt: "2026-10-01T00:00:00.000Z",
  })) as OwnSentence[];

type Answers = { mine?: Outcome; login?: Outcome; delete?: () => Outcome | Promise<Outcome>; keep?: () => Outcome | Promise<Outcome> };
const draw = async (page: "MyPage" | "Today", user: User, answers: Answers = {}) => {
  const asked: string[] = [];
  // Whose page each press said it was from
  const pageOf: unknown[] = [];
  const view = renderWithApp(page === "MyPage" ? <MyPage /> : <Today />, {
    state: { user, tellsentences: tells, usersentences: [], features: { senseHighlights: false, senseCoach: false, classCodes: false } },
    route: page === "MyPage" ? "/MySentences" : "/",
    respond: (config: InternalAxiosRequestConfig) => {
      asked.push(`${config.method} ${config.url}`);
      if (config.url?.startsWith("/MyAccount")) pageOf.push(config.headers.get("X-Page-Of"));
      if (config.url === "/MyPage") return answers.mine ?? { status: 200, data: shows(2) };
      if (config.url === "/") return { status: 200, data: tells };
      if (config.url === "/Login") return answers.login ?? { status: 200, data: user };
      if (config.url === "/MyAccount/delete") return answers.delete?.() ?? { status: 200, data: leaving };
      if (config.url === "/MyAccount/keep") return answers.keep?.() ?? { status: 200, data: mia };
      if (config.url?.startsWith("/Login/refreshers")) return { status: 200, data: { ...user, seenRefreshers: ["senses"] } };
      return 200;
    },
  });
  await screen.findByText(answers.mine ? /couldn.t load|haven.t written/ : "Show 2");
  return { asked, pageOf, ...view };
};
const button = (name: string) => screen.getByRole("button", { name });
const noButton = (name: string) => expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
const refused = (message: string) => () => ({ status: 403, data: { message } });

describe("Delete my account, on My sentences", () => {
  it("shows no button to anyone the server doesn't say can delete", async () => {
    const { canDelete: _no, ...other } = mia;
    await draw("MyPage", other as User);
    noButton("Delete my account");
    expect(screen.queryByText("Leaving Show ME")).not.toBeInTheDocument();
  });

  it("asks first, with the keyboard on Keep, and asks the server nothing until Yes", async () => {
    const { asked } = await draw("MyPage", mia);
    expect(screen.getByRole("heading", { level: 2, name: "Leaving Show ME" })).toBeInTheDocument();
    await userEvent.click(button("Delete my account"));
    const group = screen.getByRole("group", { name: "Delete my account?" });
    expect(group).toHaveAccessibleDescription(/In 7 days.*are deleted\. You can.*still waiting to be checked or looked at\?.*up to 30 more days.*without your name/);
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Keep my account", "Yes, delete it"]);
    expect(button("Keep my account")).toHaveFocus();
    await userEvent.click(button("Keep my account"));
    expect(button("Delete my account")).toHaveFocus();
    expect(asked.filter((a) => a.includes("MyAccount"))).toEqual([]);
  });

  it("Yes sets the date: the note comes, said once, with the keyboard on its Keep", async () => {
    const { asked, store } = await draw("MyPage", mia);
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    expect(await screen.findByText(`Your account will be deleted on ${said(SOON)}. You can still write until then.`)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(`Your account will be deleted on ${said(SOON)}.`);
    expect(button("Keep my account")).toHaveFocus();
    noButton("Delete my account");
    expect(asked.filter((a) => a.includes("MyAccount"))).toEqual(["post /MyAccount/delete"]);
    expect(store.getState().user.deleteAt).toBe(SOON);
  });

  it("Keep takes the date off, and the keyboard goes to Delete my account", async () => {
    await draw("MyPage", leaving);
    await userEvent.click(button("Keep my account"));
    expect(await screen.findByRole("button", { name: "Delete my account" })).toHaveFocus();
    expect(screen.queryByText(/will be deleted on/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Your account will not be deleted.");
  });

  it("says the server's own words when it says no, and leaves the question open", async () => {
    await draw("MyPage", mia, { delete: refused("This account can't be deleted here.") });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account can't be deleted here.");
    expect(button("Yes, delete it")).toHaveFocus();
    // A new try clears it
    await userEvent.click(button("Keep my account"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks to check the internet when no answer came, and can be pressed again", async () => {
    let tries = 0;
    await draw("MyPage", mia, { delete: () => (tries++ === 0 ? "offline" : { status: 200, data: leaving }) });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");
    await userEvent.click(button("Yes, delete it"));
    expect(await screen.findByText(/will be deleted on/, { selector: ".paper-leaving__bar p" })).toBeInTheDocument();
  });

  it("sends one press only, however often it's pressed while it waits", async () => {
    let answer!: (o: Outcome) => void;
    const { asked } = await draw("MyPage", mia, { delete: () => new Promise((r) => (answer = r)) });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    await waitFor(() => expect(asked).toContain("post /MyAccount/delete"));
    const waiting = button("Saving…");
    expect(waiting).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(waiting);
    await userEvent.click(button("Keep my account"));
    await act(async () => answer({ status: 200, data: leaving }));
    expect(asked.filter((a) => a.includes("MyAccount"))).toHaveLength(1);
    expect(screen.getByText(/You can still write until then/)).toBeInTheDocument();
  });

  // Another tab may have signed someone else in since this page was drawn
  it("never deletes the account of someone else who signed in meanwhile", async () => {
    const sam = { ...mia, id: "g-sam", firstName: "Sam" };
    const { asked, store } = await draw("MyPage", mia, { login: { status: 200, data: sam } });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    await waitFor(() => expect(store.getState().user.id).toBe("g-sam"));
    expect(asked).not.toContain("post /MyAccount/delete");
  });

  // A teacher is never asked "Are you ...?": the student's unsent words go now
  it("lets go of the student's unsent words when it's a teacher who signed in meanwhile", async () => {
    sessionStorage.setItem("showme.tab-draft:g-mia:day3", "Half a thought");
    const teacher = { ...mia, id: "g-tess", firstName: "Tess", isAdmin: true };
    const { store } = await draw("MyPage", mia, { login: { status: 200, data: teacher } });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    await waitFor(() => expect(store.getState().user.id).toBe("g-tess"));
    expect(sessionStorage.getItem("showme.tab-draft:g-mia:day3")).toBeNull();
  });

  it("never keeps the account of someone else who signed in meanwhile", async () => {
    const sam = { ...leaving, id: "g-sam", firstName: "Sam" };
    const { asked, store } = await draw("MyPage", leaving, { login: { status: 200, data: sam } });
    await userEvent.click(button("Keep my account"));
    await waitFor(() => expect(store.getState().user.id).toBe("g-sam"));
    expect(asked).not.toContain("post /MyAccount/keep");
    expect(store.getState().user.deleteAt).toBe(SOON);
  });

  // ...even in the moment between the page asking and the press arriving:
  // each press says whose page it is from, and the server refuses it
  it.each([
    ["delete", mia, "Yes, delete it"],
    ["keep", leaving, "Keep my account"],
  ] as const)("%s says whose page it is from, and a refusal is said and signs nobody out", async (press, user, name) => {
    const view = await draw("MyPage", user as User, {
      [press]: () => ({ status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } }),
    });
    const rule = setupInterceptors(view.store);
    if (press === "delete") await userEvent.click(button("Delete my account"));
    await userEvent.click(button(name));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone else is signed in here now.");
    expect(button(name)).toHaveFocus();
    expect(view.pageOf).toEqual(["g-mia"]);
    expect(view.store.getState().user).toEqual(user);
    API.interceptors.response.eject(rule);
  });

  it("tells the next student who signs in on this page nothing about the last one", async () => {
    let answer: Outcome = 500;
    const { store } = await draw("MyPage", mia, { delete: () => answer });
    const sam = { ...mia, id: "g-sam", firstName: "Sam" };
    const signIn = (payload: User) => act(async () => {
      store.dispatch({ type: "LOGOUT" });
      store.dispatch({ type: "FIND_USER", payload });
    });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    await screen.findByRole("alert");
    await signIn(sam);
    await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await signIn(mia);
    answer = { status: 200, data: leaving };
    await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
    await userEvent.click(button("Yes, delete it"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("will be deleted on"));
    await signIn(sam);
    expect(await screen.findByRole("status")).toBeEmptyDOMElement();
  });

  it("doesn't bring a student back who logged out while the answer was on its way", async () => {
    let answer!: (o: Outcome) => void;
    const { asked, store } = await draw("MyPage", mia, { delete: () => new Promise((r) => (answer = r)) });
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    await waitFor(() => expect(asked).toContain("post /MyAccount/delete"));
    act(() => void store.dispatch({ type: "LOGOUT" }));
    await act(async () => answer({ status: 200, data: leaving }));
    expect(store.getState().user).toEqual({});
  });

  it("signs out when the login has ended", async () => {
    const { store } = await draw("MyPage", mia, { login: 401 });
    const rule = setupInterceptors(store);
    await userEvent.click(button("Delete my account"));
    await userEvent.click(button("Yes, delete it"));
    expect(await screen.findByText(/sign in to write your own sentences/i)).toBeInTheDocument();
    API.interceptors.response.eject(rule);
  });

  it("is there with no sentences, and after the page numbers", async () => {
    const { unmount } = await draw("MyPage", mia, { mine: { status: 200, data: [] } });
    expect(button("Delete my account")).toBeInTheDocument();
    unmount();
    renderWithApp(<MyPage />, {
      state: { user: mia, tellsentences: tells, usersentences: [] },
      respond: (config) => (config.url === "/MyPage" ? { status: 200, data: shows(30) } : 200),
    });
    const pages = await screen.findByRole("navigation", { name: "Pages" });
    expect(pages.compareDocumentPosition(button("Delete my account")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("The note with the date", () => {
  it.each(["MyPage", "Today"] as const)("%s: shows even when the sentences didn't load, and Keep works", async (page) => {
    await draw(page, leaving, { mine: 500 });
    await userEvent.click(button("Keep my account"));
    await waitFor(() => expect(screen.queryByText(/will be deleted on/)).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("Your account will not be deleted.");
    // Today has no heading then: its message takes the keyboard
    const place = page === "Today" ? screen.getByText(/We couldn't load/) : screen.getByRole("heading", { level: 1 });
    expect(place).toHaveFocus();
  });

  it("Today: no new heading when the sentences didn't load", async () => {
    await draw("Today", mia, { mine: 500 });
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Hi Mia!" })).not.toBeInTheDocument();
  });

  it.each(["MyPage", "Today"] as const)("%s: after the date, gives the last day it can be", async (page) => {
    await draw(page, { ...leaving, deleteAt: PAST });
    expect(
      screen.getByText(`Your account will be deleted once we finish checking your sentences, by ${said(PAST, 30)} at the latest.`)
    ).toBeInTheDocument();
    expect(button("Keep my account")).toBeInTheDocument();
  });

  it("Today: Keep takes it off, and the keyboard goes to the page's name", async () => {
    await draw("Today", leaving);
    noButton("Delete my account");
    await userEvent.click(button("Keep my account"));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Hi Mia!" })).toHaveFocus());
    noButton("Keep my account");
  });

  it("Today: says the server's words when Keep comes too late", async () => {
    await draw("Today", leaving, { keep: refused("This account is being deleted.") });
    await userEvent.click(button("Keep my account"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account is being deleted.");
    expect(button("Keep my account")).toHaveFocus();
  });

  it("isn't there for a student who pressed nothing, nor is anything new said", async () => {
    await draw("Today", mia);
    noButton("Keep my account");
    expect(screen.queryByText(/will be deleted/)).not.toBeInTheDocument();
  });

  it("stays after a refresher is seen", async () => {
    const { store } = await draw("Today", leaving);
    await act(async () => store.dispatch(markRefresherSeen("senses") as never));
    expect(store.getState().user.seenRefreshers).toEqual(["senses"]);
    expect(button("Keep my account")).toBeInTheDocument();
  });
});

it("waits as long as the server does", () => {
  expect(LONGEST_WAIT_DAYS).toBe(LONGEST_DELETE_WAIT_DAYS);
});
