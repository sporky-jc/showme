import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "./reducers";
import { API } from "./api";
import { setupInterceptors } from "./api/interceptors";
import type { InternalAxiosRequestConfig } from "axios";
import { fakeNetwork } from "./test/testUtils";
import type { Outcome, Respond } from "./test/testUtils";
import type { Sentence, SentenceWithAuthor, TellSentence } from "./api/types";
import type { RootState } from "./reducers/types";
import App from "./components/App";

// Whole-app journeys: the real App (menu, pages, and the login check it starts
// with) and the real 401 rule, with only the network pretend. Page tests draw
// one page on its own; the bugs these guard against lived between the pieces:
// the login check, what the browser remembered, and a page reacting to both.
// Each server answer can be held back and released when the test chooses, so
// the timing that made QA Wolf's runs flaky happens on every run here.

// Draw the app as a visitor opening `url` sees it, starting from what this
// browser remembered (`state`). `respond(config)` answers each request.
const openApp = ({
  url,
  state = {},
  respond,
}: {
  url: string;
  state?: Partial<RootState>;
  respond: Respond;
}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const store = configureStore({ reducer: reducers, preloadedState: state });
  API.defaults.adapter = fakeNetwork(async (config) => {
    requests.push(config);
    const outcome = await respond(config);
    // Every answer arrives as a fresh copy, as it does over a real network
    // (JSON), never as the very object the test or the store already holds
    return typeof outcome === "object" && outcome.data !== undefined
      ? { ...outcome, data: JSON.parse(JSON.stringify(outcome.data)) }
      : outcome;
  });
  const interceptorId = setupInterceptors(store);
  onTestFinished(() => API.interceptors.response.eject(interceptorId));
  window.history.replaceState(null, "", url);
  render(
    <Provider store={store}>
      <App />
    </Provider>
  );
  const sent = (method: string, url: string) => requests.filter((r) => r.method === method && r.url === url);
  return { store, requests, sent };
};

// A server answer the test releases when it chooses
const heldAnswer = () => {
  let release!: (outcome: Outcome) => void;
  const answer = new Promise<Outcome>((resolve) => (release = resolve));
  return { answer, release };
};

// Let everything already set in motion finish (redraws, and the effects and
// requests they start), so counting requests afterwards is final
const settle = () => act(async () => {});

const where = () => window.location.pathname;

const tells: TellSentence[] = Array.from({ length: 12 }, (_, i) => ({
  key: i + 1,
  id: `day${i + 1}`,
  technique: "senses",
  title: `Day ${i + 1}`,
  tell: `Tell ${i + 1}`,
  image: `/day${i + 1}.jpg`,
}));
const student = { id: "test-student", firstName: "Test", lastName: "Student", isAdmin: false };
const admin = { id: "test-admin", firstName: "Test", lastName: "Admin", isAdmin: true };
const pending = (id: string, show: string, firstName: string): SentenceWithAuthor => ({
  _id: id,
  title: "day1",
  tell: "Tell 1",
  show,
  approved: false,
  toRedo: false,
  createdAt: "2026-10-01T00:00:00.000Z",
  author: { firstName, lastName: "Student" },
});
const mia = pending("a", "Frost bit my fingers.", "Mia");
const leo = pending("b", "The road shimmered.", "Leo");

// Pages download their code on first use; load them once up front so the
// first test doesn't spend its time waiting for that
beforeAll(async () => {
  await Promise.all([import("./pages/Admin"), import("./pages/Write")]);
});

describe("an admin opening the review page", () => {
  // QA Wolf, Oct 7 and 9: a student used the browser, then an admin logged in.
  // The page judged by the remembered student and sent the admin home.
  // QA Wolf, Oct 12: the queue was then asked for twice at once.
  it("in a browser a student just used: stays, shows the queue, and asks for it once", async () => {
    const login = heldAnswer();
    const { store, sent } = openApp({
      url: "/admin",
      state: { user: student },
      respond: (config) => {
        if (config.url === "/Login") return login.answer;
        if (config.url === "/Admin") return { status: 200, data: [mia, leo] };
        return { status: 200, data: tells };
      },
    });

    // Waiting for the server's answer: no redirect, no queue yet
    await settle();
    expect(where()).toBe("/admin");
    expect(screen.queryByText("Needs your eyes")).not.toBeInTheDocument();

    login.release({ status: 200, data: admin });

    expect(await screen.findByText("Mia Student")).toBeInTheDocument();
    await waitFor(() => expect(store.getState().session.checked).toBe(true));
    await settle();
    expect(where()).toBe("/admin");
    expect(sent("get", "/Admin")).toHaveLength(1);
  });

  it("when the browser remembers the admin: asks for the queue once, also after the login check", async () => {
    const { store, sent } = openApp({
      url: "/admin",
      state: { user: admin },
      respond: (config) => {
        if (config.url === "/Login") return { status: 200, data: admin };
        if (config.url === "/Admin/looks") return { status: 200, data: [] };
        if (config.url === "/Admin") return { status: 200, data: [mia, leo] };
        return { status: 200, data: tells };
      },
    });

    expect(await screen.findByText("Leo Student")).toBeInTheDocument();
    await waitFor(() => expect(store.getState().session.checked).toBe(true));
    await settle();
    expect(sent("get", "/Admin")).toHaveLength(1);
  });

  // QA Wolf, Oct 12: the queue changed just as a click was aimed at a row, and
  // the sentence that moved into that row's place was approved instead
  it("approving acts on the clicked row's sentence, even when the queue changed in between", async () => {
    const ana = pending("c", "Ice cracked underfoot.", "Ana");
    const sam = pending("d", "Steam curled off the road.", "Sam");
    const { sent } = openApp({
      url: "/admin",
      state: { user: admin },
      respond: (config) => {
        if (config.url === "/Login") return { status: 200, data: admin };
        if (config.url === "/Admin/looks") return { status: 200, data: [] };
        if (config.method === "get" && config.url === "/Admin") return { status: 200, data: [mia, leo] };
        // Approving Mia's comes back with two newer sentences on top
        if (config.method === "patch") return { status: 201, data: [ana, sam, leo] };
        return { status: 200, data: tells };
      },
    });
    await screen.findByText("Leo Student");
    const approve = (name: string) => screen.getByRole("button", { name: `Approve: ${name}'s sentence` });
    const leosApprove = approve("Leo Student"); // aimed at Leo's card

    fireEvent.click(approve("Mia Student"));
    await screen.findByText("Sam Student"); // the queue has changed
    // (the buttons wait a moment while the cards move)
    await waitFor(() => expect(leosApprove).toBeEnabled(), { timeout: 3000 });
    fireEvent.click(leosApprove);

    await waitFor(() => expect(sent("patch", "/Admin")).toHaveLength(2));
    const [first, second] = sent("patch", "/Admin").map((r) => JSON.parse(r.data).sentence.show);
    expect(first).toBe(mia.show);
    expect(second).toBe(leo.show);
  });
});

describe("pages that need a login", () => {
  it("a student opening /admin is sent home once the server confirms who they are", async () => {
    openApp({
      url: "/admin",
      state: { user: student },
      respond: (config) => {
        if (config.url === "/Login") return { status: 200, data: student };
        return { status: 200, data: tells };
      },
    });

    // A student this tab didn't just sign in is asked who they are first
    await userEvent.click(await screen.findByRole("button", { name: "I'm Test" }));

    await waitFor(() => expect(where()).toBe("/"));
    expect(screen.queryByText("Needs your eyes")).not.toBeInTheDocument();
  });

  it("a logged-out visitor opening /admin is sent home once the server says nobody is logged in", async () => {
    openApp({
      url: "/admin",
      respond: (config) => (config.url === "/Login" ? 401 : { status: 200, data: tells }),
    });

    await waitFor(() => expect(where()).toBe("/"));
    expect(screen.queryByText("Needs your eyes")).not.toBeInTheDocument();
  });
});

describe("a student writing a sentence", () => {
  // QA Wolf, Oct 7: a save sent while the list was still on its way crossed
  // with it, and the sentence showed twice (the next save would be "day3").
  // The browser's remembered list can also be out of date (here it knows only
  // day 1; the server has two days), so the day number must wait for the server.
  it("can write only once the list has arrived, then saves the right day and lists it once", async () => {
    const user = userEvent.setup();
    const list = heldAnswer();
    const saved = { approved: false, toRedo: false, createdAt: "2026-10-01T00:00:00.000Z" };
    const day1: Sentence = { _id: "s1", title: "day1", tell: "Tell 1", show: "Show 1", ...saved };
    const day2: Sentence = { _id: "s2", title: "day2", tell: "Tell 2", show: "Show 2", ...saved };
    let posted: Sentence | undefined;
    const { sent } = openApp({
      url: "/Write",
      state: { user: student, tellsentences: tells, usersentences: [day1] },
      respond: (config) => {
        if (config.url === "/Login") return { status: 200, data: student };
        if (config.method === "get" && config.url === "/MyPage") {
          return posted ? { status: 200, data: [day1, day2, posted] } : list.answer;
        }
        if (config.method === "post" && config.url === "/MyPage") {
          // Like the real server, it stores the day's Tell itself
          posted = { _id: "s3", tell: "Tell 3", ...JSON.parse(config.data), ...saved };
          return { status: 201, data: posted };
        }
        return { status: 200, data: tells };
      },
    });
    // A student this tab didn't just sign in is asked who they are first
    await user.click(await screen.findByRole("button", { name: "I'm Test" }));
    // Nothing to write in until the list is here: no box, no button
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    list.release({ status: 200, data: [day1, day2] });

    await user.type(await screen.findByLabelText("Now show it"), "Show 3");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tell 3");
    await user.click(screen.getByRole("button", { name: "Ask Scribbles" }));

    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(JSON.parse(sent("post", "/MyPage")[0].data).title).toBe("day3");

    // The page's own button (the nav bar has a My sentences link too)
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "My sentences" }));
    await screen.findByRole("heading", { name: "My sentences" });
    expect(screen.getAllByText("Show 3")).toHaveLength(1);
  });
});
