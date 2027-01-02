import { describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Link, Route, Routes, useLocation } from "react-router";
import Admin from "./Admin";
import useReviewCount from "../components/useReviewCount";
import { checkSession } from "../actions/user";
import type { InternalAxiosRequestConfig } from "axios";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";
import type { PausedFamily, QueueSentence, ReviewTip } from "../api/types";
import type { UserState } from "../reducers/user";

// The Teacher page: the sentences waiting for a teacher, longest wait
// first, each on a card with the way to approve it or send it back.

// What every waiting sentence shares
const pending = { approved: false, toRedo: false, createdAt: "2026-10-01T00:00:00.000Z" };

const waiting: QueueSentence[] = [
  { _id: "a", title: "day1", tell: "It is cold outside.", show: "Frost bit my fingers.", author: { firstName: "Mia", lastName: "Torres" }, ...pending },
  { _id: "b", title: "day2", tell: "It is hot outside.", show: "The road shimmered.", author: { firstName: "Leo", lastName: "Chen" }, ...pending },
];

// The tips a teacher can send back (GET /Admin/tips)
const TIPS: ReviewTip[] = [
  { id: "see", text: "Add something you would see. What colors or shapes are there?" },
  { id: "hear", text: "Add a sound you would hear." },
  { id: "feel", text: "Add how something feels. Is it warm, cold, rough or soft?" },
  { id: "smell", text: "Add a smell. What's in the air?" },
  { id: "spelling", text: "Check your spelling. Read each word slowly, letter by letter." },
];

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

// `user` is who the browser remembers; `sessionChecked` says whether the server
// has already confirmed who is logged in; `login` is the server's answer to
// GET /Login (a promise holds it back until the test releases it).
const renderAdmin = ({
  user = { firstName: "Grace", isAdmin: true },
  sessionChecked = true,
  login = { status: 200, data: user },
  afterUpdate = [waiting[1]],
  queue = waiting,
  list,
  update,
  tips = TIPS,
  decisions,
  undo,
  reviewer = 404,
  paused,
  pause,
  unpause,
  looks = [],
  count,
}: {
  user?: UserState;
  sessionChecked?: boolean;
  login?: Outcome | Promise<Outcome>;
  afterUpdate?: QueueSentence[];
  queue?: QueueSentence[];
  list?: () => Outcome | Promise<Outcome>;
  update?: () => Outcome | Promise<Outcome>;
  tips?: ReviewTip[];
  decisions?: () => Outcome | Promise<Outcome>;
  undo?: () => Outcome | Promise<Outcome>;
  // GET /Admin/reviewer, Scribbles' off switch (components/ReviewerSwitch.tsx)
  reviewer?: Outcome;
  // GET /Admin/family/paused, POST /Admin/family/pause and /unpause
  paused?: PausedFamily[];
  pause?: () => Outcome | Promise<Outcome>;
  unpause?: () => Outcome | Promise<Outcome>;
  // GET /Admin/looks, "Have a look" (components/HaveALook.tsx)
  looks?: unknown[];
  // GET /Admin/count, the Teacher link's badge (components/useReviewCount.ts)
  count?: () => Outcome | Promise<Outcome>;
} = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="*" element={<><Page /><Where /></>} />
    </Routes>,
    {
      state: { user, session: { checked: sessionChecked, featuresAnswered: true }, approvalsentences: [] },
      route: "/admin",
      respond: (config) => {
        requests.push(config);
        if (config.url === "/Login") return login;
        if (config.url === "/Admin/count") return count ? count() : 404;
        if (config.url === "/Admin/tips") return { status: 200, data: tips };
        if (config.url === "/Admin/decisions") return decisions ? decisions() : { status: 200, data: [] };
        if (config.url === "/Admin/looks") return { status: 200, data: looks };
        if (config.url === "/Admin/undo") return undo ? undo() : 500;
        if (config.url === "/Admin/reviewer") return reviewer;
        if (config.url === "/Admin/family/paused") return paused ? { status: 200, data: paused } : 404;
        if (config.url === "/Admin/family/pause") return pause ? pause() : 500;
        if (config.url === "/Admin/family/unpause") return unpause ? unpause() : 500;
        if (config.method === "get" && config.url === "/Admin") {
          return list ? list() : { status: 200, data: queue };
        }
        if (config.method === "patch" && config.url === "/Admin") {
          return update ? update() : { status: 201, data: afterUpdate };
        }
        return 200;
      },
    }
  );
  return { ...view, requests };
};

// The page with the badge's counts, as the site draws it (NavbarComp.tsx),
// and the Teacher link
function Page() {
  return (
    <>
      <Link to="/admin">Teacher</Link>
      <Admin known={useReviewCount(true)} />
    </>
  );
}

const student = { firstName: "Test", isAdmin: false };
const admin = { firstName: "Test", isAdmin: true };

// The cards, in the order shown
const cards = () => screen.queryAllByRole("listitem");
// (The queue's cards only: other parts of the page have level-2 headings too)
const names = () =>
  screen
    .queryAllByRole("heading", { level: 2 })
    .filter((h) => h.closest("li[data-sentence]"))
    .map((h) => h.textContent);
const approve = (name: string) => screen.getByRole("button", { name: `Approve: ${name}'s sentence` });
// The name on a card, where the keyboard goes when that card takes the place
// of one just decided
const cardName = (name: string) => screen.getAllByRole("heading", { level: 2, name }).find((h) => h.closest("li[data-sentence]"))!;
// The buttons stay off for a moment after the cards move
const settled = { timeout: 3000 };
const tryAgain = (name: string) => screen.getByRole("button", { name: `Try again: ${name}'s sentence` });

describe("Admin", () => {
  it("sends a non-admin back to the home page", async () => {
    renderAdmin({ user: { firstName: "Ada", isAdmin: false } });

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
    expect(screen.queryByText("Needs your eyes")).not.toBeInTheDocument();
  });

  // What QA Wolf runs recorded: the browser still remembered the student who
  // used it a moment earlier when an admin logged in and opened /admin. The page
  // judged by that memory and sent the admin home before the server's "this is
  // the admin" arrived (641 ms later).
  it("waits for the server before judging, so a remembered student can't send an admin away", async () => {
    let release!: (outcome: Outcome) => void;
    const login = new Promise<Outcome>((resolve) => (release = resolve));
    const { store } = renderAdmin({ user: student, sessionChecked: false, login });

    // The app asks the server who is logged in (App.tsx does this on startup)
    const checking = store.dispatch(checkSession());
    expect(screen.getByTestId("where")).toHaveTextContent("/admin");
    expect(screen.getByText("Loading...")).toBeInTheDocument();

    release({ status: 200, data: admin });
    await checking;

    expect(await screen.findByText("Needs your eyes")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/admin");
  });

  it("sends a student home once the server confirms they aren't an admin", async () => {
    const { store } = renderAdmin({ user: student, sessionChecked: false });

    await store.dispatch(checkSession());

    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/));
  });

  it("lists each waiting sentence with its student, show and tell sentence, and how many are waiting", async () => {
    renderAdmin();

    expect(await screen.findByRole("heading", { level: 1, name: "Needs your eyes" })).toBeInTheDocument();
    expect(screen.getByText("Mia Torres")).toBeInTheDocument();
    expect(screen.getByText("Frost bit my fingers.")).toBeInTheDocument();
    expect(screen.getByText("It is cold outside.")).toBeInTheDocument();
    expect(screen.getByText("Leo Chen")).toBeInTheDocument();
    expect(cards()).toHaveLength(2);
    expect(screen.getByText("2 waiting")).toBeInTheDocument();
  });

  // The server sends the newest first; nobody should be left at the bottom
  it("puts the longest wait first, and says how long each has waited", async () => {
    const day = 86_400_000;
    const sent = (daysAgo: number) => new Date(Date.now() - daysAgo * day).toISOString();
    renderAdmin({
      queue: [
        { ...waiting[0], _id: "new", author: { firstName: "Newest" }, createdAt: sent(0) },
        { ...waiting[0], _id: "mid", author: { firstName: "Middle" }, createdAt: sent(1) },
        { ...waiting[0], _id: "old", author: { firstName: "Oldest" }, createdAt: sent(5) },
      ],
    });

    await screen.findByText("Oldest");
    expect(names()).toEqual(["Oldest", "Middle", "Newest"]);
    expect(cards()[0]).toHaveTextContent("Sent 5 days ago");
    expect(cards()[1]).toHaveTextContent("Sent yesterday");
    expect(cards()[2]).toHaveTextContent("Sent today");
  });

  // By the calendar, not by 24-hour blocks: the usual morning review of
  // what was written the afternoon before
  it("calls a sentence sent late yesterday 'yesterday', even if that was only minutes ago", async () => {
    const lastNight = new Date();
    lastNight.setHours(0, 0, 0, 0);
    lastNight.setMinutes(-1); // 23:59 yesterday
    renderAdmin({ queue: [{ ...waiting[0], createdAt: lastNight.toISOString() }] });

    await screen.findByText("Mia Torres");
    expect(cards()[0]).toHaveTextContent("Sent yesterday");
  });

  it("the last decision leaves the keyboard on the heading and says all caught up", async () => {
    renderAdmin({ queue: [waiting[0]], afterUpdate: [] });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByText("All caught up!")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Approved Mia Torres's sentence. All caught up!");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("approving a card sends that card's sentence, then shows the updated queue and says so", async () => {
    const { requests } = renderAdmin({ afterUpdate: [waiting[1]] });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    const patch = await waitFor(() => {
      const found = requests.find((r) => r.method === "patch");
      expect(found).toBeDefined();
      return found!; // defined: checked just above
    });
    expect(JSON.parse(patch.data)).toEqual({ status: "approve", sentence: waiting[0], tip: null });
    await waitFor(() => expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument());
    expect(cards()).toHaveLength(1);
    expect(screen.getByText("1 waiting")).toBeInTheDocument();
    // For screen readers; the keyboard goes to the name on the card that took
    // its place, not to its Approve
    expect(screen.getByRole("status")).toHaveTextContent("Approved Mia Torres's sentence. 1 waiting.");
    await waitFor(() => expect(cardName("Leo Chen")).toHaveFocus());
  });

  it("Try again, then Send back, sends 'redo' with that card's sentence and no tip", async () => {
    const { requests } = renderAdmin({ afterUpdate: [waiting[0]] });
    await screen.findByText("Leo Chen");

    fireEvent.click(tryAgain("Leo Chen"));
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Send back: Leo Chen's sentence" }));

    const patch = await waitFor(() => {
      const found = requests.find((r) => r.method === "patch");
      expect(found).toBeDefined();
      return found!; // defined: checked just above
    });
    expect(JSON.parse(patch.data)).toEqual({ status: "redo", sentence: waiting[1], tip: null });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sent Leo Chen's sentence back to try again. 1 waiting.")
    );
  });

  it("turns every button off while a decision is being saved, so a second press can't send another", async () => {
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    const { requests } = renderAdmin({ update: () => held });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByRole("button", { name: "Saving: Mia Torres's sentence" })).toHaveTextContent("Saving…");
    screen.getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
    fireEvent.click(tryAgain("Leo Chen"));
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(1);

    release({ status: 201, data: [waiting[1]] });
    await waitFor(() => expect(approve("Leo Chen")).toBeEnabled(), settled);
  });

  // Before, a decision the server didn't take failed without a word
  it("when a decision can't be saved, says so and keeps the card and the keyboard on it for another try", async () => {
    let online = false;
    renderAdmin({ update: () => (online ? { status: 201, data: [waiting[1]] } : "offline") });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    expect(screen.getByText("Mia Torres")).toBeInTheDocument();
    await waitFor(() => expect(approve("Mia Torres")).toHaveFocus());

    online = true;
    fireEvent.click(approve("Mia Torres"));

    await waitFor(() => expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // The student edited it after the page loaded, or someone already reviewed
  // it: the server refuses (409), and the page says so and shows the latest,
  // so the new words get read before anyone approves them
  it("when the sentence changed or was already reviewed, says so and shows the latest words", async () => {
    let lists = 0;
    const edited = { ...waiting[0], show: "Words the reviewer hasn't read yet." };
    renderAdmin({
      list: () => {
        lists += 1;
        return { status: 200, data: lists === 1 ? waiting : [edited, waiting[1]] };
      },
      update: () => 409,
    });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This sentence changed or someone already reviewed it. Here's the latest."
    );
    expect(await screen.findByText("Words the reviewer hasn't read yet.")).toBeInTheDocument();
    expect(lists).toBe(2);
  });

  it("says so even when the sentence that didn't count was the last one", async () => {
    let lists = 0;
    renderAdmin({
      list: () => {
        lists += 1;
        return { status: 200, data: lists === 1 ? [waiting[0]] : [] };
      },
      update: () => 409,
    });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This sentence changed or someone already reviewed it. Here's the latest."
    );
    expect(screen.getByText("All caught up!")).toBeInTheDocument();
  });

  // The sentence is gone on the server (say, someone else handled it): its
  // card mustn't stay behind to fail again and again
  it("when the server no longer has the sentence, asks for the queue again so its card goes", async () => {
    let lists = 0;
    renderAdmin({
      list: () => {
        lists += 1;
        return { status: 200, data: lists === 1 ? waiting : [waiting[1]] };
      },
      update: () => 404,
    });
    await screen.findByText("Mia Torres");

    fireEvent.click(approve("Mia Torres"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    await waitFor(() => expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument());
    expect(screen.getByText("Leo Chen")).toBeInTheDocument();
    expect(lists).toBe(2);
  });

  it("with nothing waiting, says all caught up and points to the gallery", async () => {
    renderAdmin({ queue: [] });

    expect(await screen.findByText("All caught up!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the gallery" })).toHaveAttribute("href", "/Gallery");
    expect(cards()).toHaveLength(0);
    expect(screen.queryByText(/waiting$/)).not.toBeInTheDocument();
  });

  // Before, a queue that couldn't be loaded looked the same as an empty one
  it("when the queue can't be loaded, says so and loads it on Try again", async () => {
    let online = false;
    renderAdmin({ list: () => (online ? { status: 200, data: waiting } : "offline") });

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't load the sentences/i);
    expect(screen.queryByText("All caught up!")).not.toBeInTheDocument();

    online = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Mia Torres")).toBeInTheDocument();
  });

  // A second, later answer can land right after an approval and bring back a
  // queue from before it (a QA Wolf run recorded two requests sent together)
  it("asks for the queue once when the login check confirms an admin", async () => {
    const { store, requests } = renderAdmin({ user: student, sessionChecked: false, login: { status: 200, data: admin } });

    await store.dispatch(checkSession());
    await screen.findByText("Mia Torres"); // the queue has arrived

    expect(requests.filter((r) => r.method === "get" && r.url === "/Admin")).toHaveLength(1);
  });

  // What a QA Wolf run recorded: the queue grew (other students' sentences
  // arrived) just as the admin clicked approve on a row, and the sentence that
  // had moved into that row's place was approved instead. (It was a table then.)
  it("approves the sentence on the card that was pressed, even if the queue changed just before", async () => {
    const { store, requests } = renderAdmin();
    await screen.findByText("Leo Chen");
    const leosApprove = approve("Leo Chen"); // the teacher aims at Leo's card

    const newer = { _id: "c", title: "day1", tell: "It is cold outside.", show: "Ice cracked underfoot.", author: { firstName: "Ana", lastName: "Ruiz" }, ...pending };
    store.dispatch({ type: "FETCH_APPROVAL", payload: [newer, ...waiting] }); // Ana's arrives
    await waitFor(() => expect(cards()).toHaveLength(3)); // the queue has redrawn
    // At once, with the cards just moved: nothing is decided
    fireEvent.click(leosApprove);
    expect(requests.some((r) => r.method === "patch")).toBe(false);
    await waitFor(() => expect(leosApprove).toBeEnabled(), settled);
    fireEvent.click(leosApprove);

    const patch = await waitFor(() => {
      const found = requests.find((r) => r.method === "patch");
      expect(found).toBeDefined();
      return found!; // defined: checked just above
    });
    expect(JSON.parse(patch.data).sentence.show).toBe("The road shimmered.");
  });

  // The database doesn't require a last name (older accounts, and Google
  // accounts without one)
  it("shows just the first name of a student who has no last name", async () => {
    const { store } = renderAdmin();
    await screen.findByText("Mia Torres"); // the queue has arrived

    store.dispatch({
      type: "FETCH_APPROVAL",
      payload: [{ ...waiting[0], author: { firstName: "Bo" } }],
    });

    expect(await screen.findByText("Bo")).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });
});

describe("Scribbles' notes", () => {
  const sentence = (id: string, firstName: string, show: string, suggestion?: QueueSentence["suggestion"]): QueueSentence => ({
    _id: id,
    title: "day1",
    tell: "The cafeteria was loud.",
    show,
    author: { firstName, lastName: "K" },
    ...pending,
    suggestion,
  });
  const ready = sentence("r", "Leo", "Trays clattered and chairs scraped.", {
    verdict: "approve",
    tip: { id: "great", text: "Great picture! Keep painting with words." },
    reasons: ["ai"],
  });
  const again = sentence("g", "Maya", "The cafateria was lound with trays banging.", {
    verdict: "redo",
    tip: { id: "spelling", text: "Check your spelling. Read each word slowly, letter by letter." },
    reasons: ["ai", "spelling"],
    misspelled: ["cafateria", "lound"],
  });
  const worrying = { ...sentence("w", "Ava", "Nobody at home talks to me anymore.", {
    verdict: "unsure",
    tip: null,
    reasons: ["worrying"],
  }), createdAt: "2026-10-05T00:00:00.000Z" };
  const plain = sentence("p", "Sam", "She danced like a noodle.");

  it("puts a sentence that may mean a student needs help first, with a note to check in", async () => {
    renderAdmin({ queue: [ready, again, worrying, plain] });
    await screen.findByText("Ava K");

    // Needs you now, then your call (one Scribbles hasn't read), then routine
    expect(names()).toEqual(["Ava K", "Sam K", "Leo K", "Maya K"]);
    const notes = screen.getAllByRole("note");
    expect(notes[0]).toHaveTextContent("Ava may need help.");
    expect(notes[0]).toHaveTextContent("No AI saw it.");
    expect(notes[1]).toHaveTextContent("Ready for the gallery.");
    expect(notes[1]).toHaveTextContent("Leo will see: \u201cGreat picture! Keep painting with words.\u201d");
    expect(notes[2]).toHaveTextContent("Words to fix: cafateria, lound.");
    // No suggestion, no note
    expect(notes).toHaveLength(3);
    // At a glance: a count for each group, each one a filter
    expect(screen.getByRole("group", { name: "Scribbles' notes" })).toHaveTextContent(/All 4.*Needs you now 1.*Your call 1.*Routine 2/);
  });

  // The whole-app review of Jan 1, 2027: two quick clicks on one spot
  // published two children's sentences, the second unread
  it("a second quick press decides nothing: the next card's buttons wait a moment", async () => {
    const { requests } = renderAdmin({ afterUpdate: [waiting[1]] });
    await screen.findByText("Mia Torres");
    fireEvent.click(approve("Mia Torres"));
    await waitFor(() => expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument());

    expect(approve("Leo Chen")).toBeDisabled();
    fireEvent.click(approve("Leo Chen"));
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(1);

    await waitFor(() => expect(approve("Leo Chen")).toBeEnabled(), settled);
    fireEvent.click(approve("Leo Chen"));
    await waitFor(() => expect(requests.filter((r) => r.method === "patch")).toHaveLength(2));
  });

  it("leaves the keyboard alone if the teacher moved it while the buttons were off", async () => {
    renderAdmin({ list: () => ({ status: 200, data: [waiting[0]] }), update: () => 500 });
    await screen.findByText("Mia Torres");
    fireEvent.click(approve("Mia Torres"));
    await screen.findByRole("alert");
    expect(approve("Mia Torres")).toBeDisabled();
    const heading = screen.getByRole("heading", { level: 1 });
    heading.focus();
    await waitFor(() => expect(approve("Mia Torres")).toBeEnabled(), settled);
    expect(heading).toHaveFocus();
  });

  it("switching where the notes come from holds the buttons too, since the cards can change places", async () => {
    let list = [waiting[0], waiting[1]];
    renderAdmin({
      list: () => ({ status: 200, data: list }),
      reviewer: { status: 200, data: { mode: "suggest", paused: false, suggestionsFrom: "old", suggestionsDefault: "old" } },
    });
    await screen.findByText("Mia Torres");
    list = [waiting[1], waiting[0]];
    fireEvent.click(await screen.findByRole("button", { name: /New review line/ }));
    await waitFor(() => expect(approve("Mia Torres")).toBeDisabled());
    await waitFor(() => expect(approve("Mia Torres")).toBeEnabled(), settled);
  });

  describe("approving a card that may mean a kid needs help", () => {
    const yes = () => screen.getByRole("button", { name: "Yes, approve it" });
    const question = () => screen.queryByRole("group", { name: "Put this in the gallery?" });
    const sent = (requests: InternalAxiosRequestConfig[]) => requests.filter((r) => r.method === "patch");

    it("asks first, with the keyboard on Not now, and Yes waits a moment", async () => {
      const { requests } = renderAdmin({ queue: [worrying, plain], afterUpdate: [plain] });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));

      expect(question()).toHaveTextContent("Someone may need help. If you approve it, anyone can read it in the gallery.");
      expect(screen.getByRole("button", { name: "Not now" })).toHaveFocus();
      expect(yes()).toBeDisabled();
      fireEvent.click(yes());
      expect(sent(requests)).toHaveLength(0);

      await waitFor(() => expect(yes()).toBeEnabled(), settled);
      fireEvent.click(yes());
      await waitFor(() => expect(sent(requests)).toHaveLength(1));
      expect(JSON.parse(sent(requests)[0].data)).toMatchObject({ status: "approve", sentence: { _id: "w" } });
    });

    it("Not now and Escape close it, sending nothing, and the keyboard goes back to Approve", async () => {
      const { requests } = renderAdmin({ queue: [worrying] });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));
      fireEvent.click(screen.getByRole("button", { name: "Not now" }));
      expect(question()).not.toBeInTheDocument();
      await waitFor(() => expect(approve("Ava K")).toHaveFocus());

      fireEvent.click(approve("Ava K"));
      fireEvent.keyDown(screen.getByRole("button", { name: "Not now" }), { key: "Escape" });
      expect(question()).not.toBeInTheDocument();
      await waitFor(() => expect(approve("Ava K")).toHaveFocus());
      expect(sent(requests)).toHaveLength(0);
    });

    it("a save that failed keeps the question, with the keyboard back on Yes", async () => {
      renderAdmin({ queue: [worrying], update: () => 500 });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));
      await waitFor(() => expect(yes()).toBeEnabled(), settled);
      fireEvent.click(yes());

      expect(await screen.findByRole("alert")).toHaveTextContent("That didn't save.");
      expect(question()).toBeInTheDocument();
      await waitFor(() => expect(yes()).toHaveFocus(), settled);
    });

    it("words that changed meanwhile close it, with the keyboard on the card's name", async () => {
      renderAdmin({ queue: [worrying], update: () => 409 });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));
      await waitFor(() => expect(yes()).toBeEnabled(), settled);
      fireEvent.click(yes());

      expect(await screen.findByRole("alert")).toHaveTextContent(/Here's the latest/);
      expect(question()).not.toBeInTheDocument();
      await waitFor(() => expect(cardName("Ava K")).toHaveFocus());
    });

    // The kid's new words came with the reload after a save that failed
    it("a failed save that brings new words closes it, with the keyboard on the name", async () => {
      let words = worrying;
      renderAdmin({
        list: () => ({ status: 200, data: [words] }),
        update: () => {
          words = { ...worrying, show: "New words.", createdAt: "2026-10-06T00:00:00.000Z" };
          return 500;
        },
      });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));
      await waitFor(() => expect(yes()).toBeEnabled(), settled);
      fireEvent.click(yes());

      expect(await screen.findByText("New words.")).toBeInTheDocument();
      expect(question()).not.toBeInTheDocument();
      await waitFor(() => expect(cardName("Ava K")).toHaveFocus());
    });

    it("picking a group closes it, so it can't take the keyboard later", async () => {
      renderAdmin({ queue: [worrying, plain] });
      await screen.findByText("Ava K");
      fireEvent.click(approve("Ava K"));
      fireEvent.click(screen.getByRole("button", { name: /^Your call/ }));
      fireEvent.click(screen.getByRole("button", { name: /^All/ }));
      expect(screen.getByText("Ava K")).toBeInTheDocument();
      expect(question()).not.toBeInTheDocument();
    });

    // Kept after the kid was removed (backend/models/removedKid.ts): either
    // decision deletes it, so the gallery isn't where it goes
    it("says a removed kid's sentence is deleted, not put in the gallery", async () => {
      renderAdmin({ queue: [{ ...worrying, author: { firstName: "Removed kid" } }] });
      await screen.findByText("Removed kid");
      fireEvent.click(approve("Removed kid"));
      expect(screen.getByRole("group", { name: "Done with this sentence?" })).toHaveTextContent(
        "This kid was removed, so this deletes the sentence. It won't go in the gallery."
      );
      expect(screen.getByRole("button", { name: "Yes, delete it" })).toBeInTheDocument();
    });
  });

  // The kid changed words that worried (a worry mark): the card shows what
  // it said before, under the words it says now, and the note says why
  it("shows the earlier words of a sentence whose earlier words worried", async () => {
    const changed = {
      ...worrying,
      show: "She danced like a noodle.",
      earlierShows: ["Nobody at home talks to me anymore.", "My dad hits me when he is angry."],
      suggestion: { ...worrying.suggestion!, reasons: ["worrying" as const, "words-changed" as const] },
    };
    renderAdmin({ queue: [ready, changed] });
    await screen.findByText("Ava K");

    expect(names()).toEqual(["Ava K", "Leo K"]);
    const earlier = screen.getByText("Before Ava changed it, it said:");
    // Each one a quote, in order
    const quotes = [...earlier.parentElement!.querySelectorAll("blockquote")].map((quote) => quote.textContent);
    expect(quotes).toEqual(["Nobody at home talks to me anymore.", "My dad hits me when he is angry."]);
    // Under the words it says now
    const now = screen.getByText("She danced like a noodle.");
    expect(now.compareDocumentPosition(earlier) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const [note] = screen.getAllByRole("note");
    expect(note).toHaveTextContent("Ava may need help.");
    expect(note).toHaveTextContent(
      "Ava changed this sentence, but what it said before sounds worrying. Please read both and check in with Ava."
    );
    expect(note).toHaveTextContent("Check in");
    // Only on that card
    expect(screen.getAllByText(/changed it, it said:/)).toHaveLength(1);
  });

  // The safety or welfare check read it (an AI), so the note says so, and it
  // still comes first as a check-in
  it.each([
    [["worrying", "safety-check"], "Our safety check says it may not be safe, so I held it just for you. Please read it and check in with Ava."],
    [["worrying", "welfare-check"], "Our welfare check thinks it may be worrying, so I held it just for you. Please read it and check in with Ava."],
    [
      ["worrying", "no-welfare-check"],
      "Our welfare check couldn't answer for this one, and it may be worrying, so I held it just for you. Please read it and check in with Ava.",
    ],
  ] as const)("puts a sentence an AI check held first, with a note to check in: %o", async (reasons, said) => {
    const held = { ...worrying, suggestion: { ...worrying.suggestion!, reasons: [...reasons] } };
    renderAdmin({ queue: [ready, held] });
    await screen.findByText("Ava K");

    expect(names()).toEqual(["Ava K", "Leo K"]);
    const [note] = screen.getAllByRole("note");
    expect(note).toHaveTextContent("Ava may need help.");
    expect(note).toHaveTextContent(said);
    expect(note).not.toHaveTextContent("No AI saw it.");
    expect(note).toHaveTextContent("Check in");
  });

  // Words a grown-up should read first are a check-in too, and no AI saw them
  it("puts a sentence held for sensitive words first, with a note to check in", async () => {
    const held = { ...worrying, suggestion: { ...worrying.suggestion!, reasons: ["worrying" as const, "sensitive-words" as const] } };
    renderAdmin({ queue: [ready, held] });
    await screen.findByText("Ava K");

    expect(names()).toEqual(["Ava K", "Leo K"]);
    const [note] = screen.getAllByRole("note");
    expect(note).toHaveTextContent("Ava may need help.");
    expect(note).toHaveTextContent("This sounds worrying, so I held it just for you. Please read it and check in with Ava. No AI saw it.");
  });

  it.each([
    [["unkind", "names-someone"], "It may be unkind about someone, so I held it for you. No AI saw it."],
    [["names-someone"], "It may name someone in an unkind or hurtful way, so I held it for you. No AI saw it."],
    [["not-english"], "It's mostly not in English, so I held it for you. No AI saw it."],
  ] as const)("says why the rules held a sentence: %o", async (reasons, said) => {
    renderAdmin({ queue: [sentence("h", "Noa", "Held words.", { verdict: "unsure", tip: null, reasons: [...reasons] })] });
    await screen.findByText("Noa K");

    const [note] = screen.getAllByRole("note");
    expect(note).toHaveTextContent("Please read this one.");
    expect(note).toHaveTextContent(said);
  });

  // Scribbles never suggests a third "Try again" (MAX_SEND_BACKS,
  // backend/reviewer/sendBacks.ts): the note says why it's the teacher's call
  it("says when a sentence was sent back twice already, and leaves it to the teacher", async () => {
    const twice = sentence("t", "Kai", "The cafateria was lound.", {
      verdict: "unsure",
      tip: null,
      reasons: ["ai", "spelling", "redo-limit"],
      misspelled: ["cafateria", "lound"],
    });
    renderAdmin({ queue: [twice, sentence("u", "Noa", "Words.", { verdict: "unsure", tip: null, reasons: ["no-provider"] })] });
    await screen.findByText("Kai K");

    const [first, second] = screen.getAllByRole("note");
    expect(first).toHaveTextContent("Your call");
    expect(first).toHaveTextContent("Sent back twice already.");
    expect(first).toHaveTextContent("So I'll leave this one to you. You know Kai best.");
    // Any other "unsure" keeps its note
    expect(second).toHaveTextContent("Hmm, I'm not sure about this one.");
    expect(second).not.toHaveTextContent("Sent back twice");
  });

  it("marks the misspelled words in the sentence", async () => {
    renderAdmin({ queue: [again] });
    await screen.findByText("Maya K");

    const marked = document.querySelectorAll("mark.paper-review__misspelled");
    expect([...marked].map((mark) => mark.firstChild?.textContent)).toEqual(["cafateria", "lound"]);
    expect(screen.getByText(/The/, { selector: "p.paper-review__show" })).toHaveTextContent(
      "The cafateria (misspelled) was lound (misspelled) with trays banging."
    );
  });

  it("Try again starts on Scribbles' tip, and Send back sends its id", async () => {
    const { requests } = renderAdmin({ queue: [again], afterUpdate: [] });
    await screen.findByText("Maya K");

    fireEvent.click(tryAgain("Maya K"));

    const group = screen.getByRole("radiogroup", { name: "Which tip should Maya see?" });
    const pick = screen.getByRole("radio", { name: /Check your spelling/ });
    expect(pick).toBeChecked();
    expect(group).toHaveTextContent("Scribbles' pick");
    await waitFor(() => expect(pick).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Send back: Maya K's sentence" }));

    await waitFor(() => expect(requests.some((r) => r.method === "patch")).toBe(true));
    const sent = JSON.parse(requests.find((r) => r.method === "patch")!.data);
    expect(sent).toMatchObject({ status: "redo", tip: "spelling", sentence: { _id: "g" } });
    // Scribbles' suggestion stays on the page
    expect(sent.sentence.suggestion).toBeUndefined();
  });

  it("can send another tip, or none, and shows every tip on request", async () => {
    const { requests } = renderAdmin({ queue: [plain], afterUpdate: [] });
    await screen.findByText("Sam K");

    fireEvent.click(tryAgain("Sam K"));
    // No suggestion: no tip to start with, and the first few tips offered
    expect(screen.getByRole("radio", { name: /No tip/ })).toBeChecked();
    expect(screen.queryByRole("radio", { name: /Check your spelling/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See all tips" }));
    fireEvent.click(screen.getByRole("radio", { name: /Add a sound/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send back: Sam K's sentence" }));

    await waitFor(() => expect(requests.some((r) => r.method === "patch")).toBe(true));
    expect(JSON.parse(requests.find((r) => r.method === "patch")!.data)).toMatchObject({ status: "redo", tip: "hear" });
  });

  it("Cancel closes the tips without sending, and puts the keyboard back on the card", async () => {
    const { requests } = renderAdmin({ queue: [plain] });
    await screen.findByText("Sam K");

    fireEvent.click(tryAgain("Sam K"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    await waitFor(() => expect(approve("Sam K")).toHaveFocus());
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(0);
  });
});

// Under the queue: the sentences approved or sent back most recently, each
// with the way to take that decision back, so it waits in the queue again
describe("Admin: recent decisions", () => {
  const decided: QueueSentence[] = [
    { ...waiting[0], approved: true },
    { ...waiting[1], toRedo: true },
  ];
  const openDecisions = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Recent decisions" }));
    return screen.findByRole("list", { name: "Recent decisions" });
  };

  it("stays closed, asking the server nothing, until the teacher opens it", async () => {
    const { requests } = renderAdmin();
    const toggle = await screen.findByRole("button", { name: "Recent decisions" });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /Take out of gallery/ })).not.toBeInTheDocument();
    expect(requests.some((r) => r.url === "/Admin/decisions")).toBe(false);
  });

  it("offers to take an approved sentence out of the gallery, and to undo a send-back", async () => {
    renderAdmin({ decisions: () => ({ status: 200, data: decided }) });

    await openDecisions();

    expect(screen.getByRole("button", { name: "Recent decisions" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" })).toHaveTextContent(
      "Take out of gallery"
    );
    expect(screen.getByRole("button", { name: "Undo send back: Leo Chen's sentence" })).toHaveTextContent(
      "Undo send back"
    );
    expect(screen.getByText("In the gallery")).toBeInTheDocument();
    expect(screen.getByText("Sent back")).toBeInTheDocument();
  });

  it("takes a sentence out of the gallery and puts it back in the queue", async () => {
    const { requests, store } = renderAdmin({
      queue: [],
      decisions: () => ({ status: 200, data: decided }),
      undo: () => ({ status: 201, data: { queue: [waiting[0]], decisions: [decided[1]] } }),
    });
    expect(await screen.findByText("All caught up!")).toBeInTheDocument();
    await openDecisions();
    const looksAsked = requests.filter((r) => r.url === "/Admin/looks").length;
    const decisionsAsked = requests.filter((r) => r.url === "/Admin/decisions").length;

    fireEvent.click(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" }));

    // Back in the queue, to be decided again
    expect(await screen.findByRole("button", { name: "Approve: Mia Torres's sentence" })).toBeInTheDocument();
    // "Have a look" asks again (it may have been there), Recent decisions doesn't
    await waitFor(() => expect(requests.filter((r) => r.url === "/Admin/looks")).toHaveLength(looksAsked + 1));
    expect(requests.filter((r) => r.url === "/Admin/decisions")).toHaveLength(decisionsAsked);
    expect(store.getState().approvalsentences).toEqual([waiting[0]]);
    expect(screen.queryByRole("button", { name: /Take out of gallery/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Took Mia Torres's sentence out of the gallery. It's waiting for you again."
    );
    // What was sent: the decision taken back, and only the sentence's id and date
    const sent = requests.find((r) => r.url === "/Admin/undo");
    expect(sent?.method).toBe("patch");
    expect(JSON.parse(sent?.data)).toEqual({
      status: "approve",
      sentence: { _id: "a", createdAt: pending.createdAt },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Recent decisions" })).toHaveFocus());
  });

  it("takes back a send-back", async () => {
    const { requests } = renderAdmin({
      queue: [],
      decisions: () => ({ status: 200, data: decided }),
      undo: () => ({ status: 201, data: { queue: [waiting[1]], decisions: [decided[0]] } }),
    });
    await openDecisions();

    fireEvent.click(screen.getByRole("button", { name: "Undo send back: Leo Chen's sentence" }));

    expect(await screen.findByRole("button", { name: "Approve: Leo Chen's sentence" })).toBeInTheDocument();
    expect(JSON.parse(requests.find((r) => r.url === "/Admin/undo")?.data).status).toBe("redo");
  });

  it("turns every button off while an undo is being saved", async () => {
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    // Mia's sentence is approved, so only Leo's is waiting
    const { requests } = renderAdmin({
      queue: [waiting[1]],
      decisions: () => ({ status: 200, data: [decided[0]] }),
      undo: () => held,
    });
    await openDecisions();

    fireEvent.click(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" }));

    expect(await screen.findByRole("button", { name: "Saving: Mia Torres's sentence" })).toHaveTextContent("Saving…");
    screen.getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
    fireEvent.click(approve("Leo Chen"));
    expect(requests.filter((r) => r.method === "patch")).toHaveLength(1);

    release({ status: 201, data: { queue: waiting, decisions: [] } });
    await waitFor(() => expect(approve("Leo Chen")).toBeEnabled(), settled);
    expect(approve("Mia Torres")).toBeEnabled();
  });

  it("says so, and shows the latest, when the decision was already taken back", async () => {
    let calls = 0;
    renderAdmin({
      decisions: () => ({ status: 200, data: calls++ === 0 ? decided : [decided[1]] }),
      undo: () => 409,
    });
    await openDecisions();

    fireEvent.click(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/already taken back/);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Take out of gallery/ })).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "Undo send back: Leo Chen's sentence" })).toBeEnabled();
  });

  it("says so when an undo didn't save, and keeps the sentence where it was", async () => {
    const { store } = renderAdmin({ decisions: () => ({ status: 200, data: decided }), undo: () => 500 });
    await openDecisions();

    fireEvent.click(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    expect(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" })).toBeEnabled();
    expect(store.getState().approvalsentences).toEqual(waiting);
  });

  it("asks again after a decision in the queue, so the one just made can be taken back", async () => {
    const { requests } = renderAdmin({ decisions: () => ({ status: 200, data: [] }) });
    await screen.findByText("Mia Torres");
    fireEvent.click(screen.getByRole("button", { name: "Recent decisions" }));
    expect(await screen.findByText("No decisions yet.")).toBeInTheDocument();

    fireEvent.click(approve("Mia Torres"));

    await waitFor(() => expect(requests.filter((r) => r.url === "/Admin/decisions")).toHaveLength(2));
  });

  it("says so when the recent decisions couldn't be loaded", async () => {
    renderAdmin({ decisions: () => "offline" });

    fireEvent.click(await screen.findByRole("button", { name: "Recent decisions" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't load the recent decisions/);
  });
});

// Scribbles' off switch on the page (more in components/ReviewerSwitch.test.tsx)
// Task 17: the site's owner pauses a family from a card, and unpauses it
// from the list under the queue
describe("Admin: pause a family", () => {
  const kid = (id: string, firstName: string, show: string, more: Partial<QueueSentence> = {}): QueueSentence => ({
    _id: id,
    title: "day1",
    tell: "It is cold outside.",
    show,
    author: { firstName },
    ...pending,
    familyTag: "Family QX7M",
    mayPause: true,
    familyKids: ["Brave Otter", "Sunny Fox"],
    ...more,
  });
  const otter = kid("o", "Brave Otter", "The wind bit my nose.");
  const fox = kid("f", "Sunny Fox", "Nobody talks to me.", {
    suggestion: { verdict: "unsure", tip: null, reasons: ["worrying"] },
  });
  // Another family with the same tag by chance, and a Google student
  const twin = kid("t", "Quiet Owl", "Snow hid the path.", { familyKids: ["Quiet Owl"] });
  const family: PausedFamily = { _id: "a".repeat(24), tag: "Family QX7M", kids: ["Brave Otter", "Sunny Fox"], hidden: 2, checkIn: 1 };
  const other: PausedFamily = { _id: "b".repeat(24), tag: "Family 8KD2", kids: ["Quiet Owl"], hidden: 0, checkIn: 0 };
  const opener = (name: string) => screen.getByRole("button", { name: `Pause Family QX7M: ${name}'s sentence` });

  it("shows the family's tag on a kid's card, and the pause button only to a teacher who may pause", async () => {
    renderAdmin({ queue: [otter, { ...twin, mayPause: undefined, familyKids: undefined }, waiting[0]] });
    await screen.findByText("Brave Otter");

    expect(cards()[0]).toHaveTextContent("Family QX7M");
    expect(opener("Brave Otter")).toHaveTextContent("Pause Family QX7M");
    expect(cards()[1]).toHaveTextContent("Family QX7M");
    expect(cards()[2]).not.toHaveTextContent("Family");
    expect(screen.getAllByRole("button", { name: /^Pause Family/ })).toHaveLength(1);
    // The names QA Wolf uses stay as they were
    expect(approve("Brave Otter")).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Paused families/ })).not.toBeInTheDocument();
  });

  it("asks first: the kids, what pausing does, and how many sentences go, counting only that family's", async () => {
    const { requests } = renderAdmin({ queue: [otter, fox, twin, waiting[0]] });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));

    const ask = screen.getByRole("group", { name: "Pause Family QX7M?" });
    expect(ask).toHaveTextContent("Kids: Brave Otter and Sunny Fox.");
    expect(ask).toHaveTextContent("They can't sign in or write until you unpause.");
    expect(ask).toHaveTextContent("2 of their sentences will leave this page until you unpause. 1 of them is a \u201cCheck in\u201d. Nothing is deleted.");
    const keep = screen.getByRole("button", { name: "Keep it as it is" });
    await waitFor(() => expect(keep).toHaveFocus());
    expect(keep).toHaveAccessibleDescription(/Kids: Brave Otter and Sunny Fox/);
    expect(screen.getByRole("button", { name: "Yes, pause Family QX7M" })).toHaveAccessibleDescription(/Nothing is deleted/);
    // Only one question open at a time
    fireEvent.click(opener("Quiet Owl"));
    const asks = screen.getAllByRole("group", { name: /^Pause Family/ });
    expect(asks).toHaveLength(1);
    expect(asks[0]).toHaveTextContent("Kid: Quiet Owl. They can't");
    expect(asks[0]).toHaveTextContent("This sentence will leave this page until you unpause. Nothing is deleted.");

    fireEvent.click(screen.getByRole("button", { name: "Keep it as it is" }));

    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();
    await waitFor(() => expect(opener("Quiet Owl")).toHaveFocus());
    expect(requests.some((r) => r.method === "post")).toBe(false);
  });

  it("closes the question when Try again opens, and the other way around", async () => {
    renderAdmin({ queue: [otter, twin] });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(tryAgain("Quiet Owl"));
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();

    fireEvent.click(opener("Brave Otter"));
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Pause Family QX7M?" })).toBeInTheDocument();
    // Escape keeps things as they are, and Approve is still the card's first stop
    fireEvent.keyDown(screen.getByRole("button", { name: "Keep it as it is" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();
    await waitFor(() => expect(opener("Brave Otter")).toHaveFocus());
  });

  it("closes a question open on another card when a decision is saved, so the keyboard never lands on 'Yes, pause'", async () => {
    renderAdmin({ queue: [waiting[0], { ...otter, createdAt: "2026-10-02T00:00:00.000Z" }], afterUpdate: [{ ...otter, createdAt: "2026-10-02T00:00:00.000Z" }] });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(approve("Mia Torres"));

    await waitFor(() => expect(cardName("Brave Otter")).toHaveFocus());
    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();
  });

  it("pauses the family of that card's sentence, then shows the queue and the list the server answers", async () => {
    const { requests, store } = renderAdmin({
      queue: [otter, fox, waiting[0]],
      pause: () => ({ status: 200, data: { queue: [waiting[0]], paused: [family] } }),
    });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, pause Family QX7M" }));

    expect(await screen.findByRole("button", { name: "Paused families (1)" })).toHaveAttribute("aria-expanded", "false");
    const sent = requests.find((r) => r.url === "/Admin/family/pause")!;
    expect(JSON.parse(sent.data)).toEqual({ sentence: "o" });
    expect(store.getState().approvalsentences).toEqual([waiting[0]]);
    expect(names()).toEqual(["Mia Torres"]);
    expect(screen.getByRole("status")).toHaveTextContent("Paused Family QX7M. 2 sentences are hidden.");
    // The keyboard goes to the card now in that place
    await waitFor(() => expect(cardName("Mia Torres")).toHaveFocus());
    // Closed, a line still says a hidden sentence is a "Check in"
    expect(screen.getByText("1 hidden sentence is a \u201cCheck in\u201d.")).toBeInTheDocument();
  });

  it("turns every button off while a pause is being saved", async () => {
    let release!: (outcome: Outcome) => void;
    renderAdmin({ queue: [otter, waiting[0]], pause: () => new Promise<Outcome>((resolve) => (release = resolve)) });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, pause Family QX7M" }));

    expect(await screen.findByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(approve("Mia Torres")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Keep it as it is" })).toBeDisabled();
    release({ status: 200, data: { queue: [waiting[0]], paused: [family] } });
    await waitFor(() => expect(approve("Mia Torres")).toBeEnabled());
  });

  it("when the sentence was decided or its family paused somewhere else, says so and shows the latest", async () => {
    let calls = 0;
    const { store } = renderAdmin({ list: () => ({ status: 200, data: calls++ === 0 ? [otter, waiting[0]] : [waiting[0]] }), pause: () => 404 });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, pause Family QX7M" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/changed or someone already reviewed it/);
    expect(names()).toEqual(["Mia Torres"]);
    // Its question doesn't open again by itself if the sentence comes back
    act(() => store.dispatch({ type: "UPDATE_APPROVAL_SENTENCES", payload: [otter, waiting[0]] }));
    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();
  });

  it("when the teacher may no longer pause, says so and closes the question", async () => {
    renderAdmin({ queue: [otter], pause: () => 403, paused: [other] });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, pause Family QX7M" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Here's the latest/);
    expect(screen.queryByRole("group", { name: /^Pause Family/ })).not.toBeInTheDocument();
    await waitFor(() => expect(cardName("Brave Otter")).toHaveFocus());
  });

  it("when a pause can't be saved, says so and keeps the question open for another try", async () => {
    renderAdmin({ queue: [otter], pause: () => 500 });
    await screen.findByText("Brave Otter");

    fireEvent.click(opener("Brave Otter"));
    fireEvent.click(screen.getByRole("button", { name: "Yes, pause Family QX7M" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    await waitFor(() => expect(screen.getByRole("button", { name: "Yes, pause Family QX7M" })).toHaveFocus());
  });

  it("lists the paused families behind a button that says how many, with counts written for none and one", async () => {
    renderAdmin({ paused: [family, other] });
    const toggle = await screen.findByRole("button", { name: "Paused families (2)" });
    expect(screen.queryByRole("list", { name: "Paused families" })).not.toBeInTheDocument();
    // A screen reader user can jump to it by heading, shut or open
    const heading = screen.getByRole("heading", { level: 2, name: "Paused families (2)" });
    expect(within(heading).getByRole("button")).toBe(toggle);

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(heading).getByRole("button")).toBe(toggle);
    const rows = within(screen.getByRole("list", { name: "Paused families" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Family QX7M");
    expect(rows[0]).toHaveTextContent("Brave Otter and Sunny Fox");
    expect(rows[0]).toHaveTextContent("2 sentences hidden. 1 is a \u201cCheck in\u201d.");
    expect(rows[1]).toHaveTextContent("No sentences hidden.");
    expect(screen.getByRole("button", { name: "Unpause Family QX7M: Brave Otter and Sunny Fox" })).toHaveTextContent("Unpause Family QX7M");
    expect(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" })).toBeEnabled();
  });

  it("unpauses a family: its sentences come back, and the keyboard goes to the next row", async () => {
    const { requests, store } = renderAdmin({
      queue: [waiting[0]],
      paused: [family, other],
      unpause: () => ({ status: 200, data: { queue: [otter, fox, waiting[0]], paused: [other] } }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Paused families (2)" }));

    fireEvent.click(screen.getByRole("button", { name: "Unpause Family QX7M: Brave Otter and Sunny Fox" }));

    expect(await screen.findByRole("button", { name: "Paused families (1)" })).toBeInTheDocument();
    expect(JSON.parse(requests.find((r) => r.url === "/Admin/family/unpause")!.data)).toEqual({ family: family._id });
    expect(store.getState().approvalsentences).toHaveLength(3);
    expect(screen.getByRole("status")).toHaveTextContent("Unpaused Family QX7M. 2 sentences are back.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" })).toHaveFocus());
  });

  it("after the last unpause the list is gone, and the keyboard goes to the heading", async () => {
    renderAdmin({ paused: [other], unpause: () => ({ status: 200, data: { queue: waiting, paused: [] } }) });
    fireEvent.click(await screen.findByRole("button", { name: "Paused families (1)" }));
    expect(screen.getByRole("heading", { level: 2, name: "Paused families (1)" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: /Paused families/ })).not.toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: /Paused families/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Unpaused Family 8KD2.");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("says so when an unpause didn't save, and keeps the family listed", async () => {
    renderAdmin({ paused: [other], unpause: () => 500 });
    fireEvent.click(await screen.findByRole("button", { name: "Paused families (1)" }));

    fireEvent.click(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    await waitFor(() => expect(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" })).toHaveFocus());
  });

  it("turns every button off while an unpause is being saved", async () => {
    let release!: (outcome: Outcome) => void;
    renderAdmin({ queue: [otter], paused: [family, other], unpause: () => new Promise<Outcome>((resolve) => (release = resolve)) });
    fireEvent.click(await screen.findByRole("button", { name: "Paused families (2)" }));

    fireEvent.click(screen.getByRole("button", { name: "Unpause Family 8KD2: Quiet Owl" }));

    expect(await screen.findByRole("button", { name: "Saving: Family 8KD2" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Unpause Family QX7M: Brave Otter and Sunny Fox" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Paused families (2)" })).toBeDisabled();
    expect(opener("Brave Otter")).toBeDisabled();
    release({ status: 200, data: { queue: [otter], paused: [family] } });
    await waitFor(() => expect(opener("Brave Otter")).toBeEnabled());
  });

  it("shows the server's line when an undo is refused because the family is paused", async () => {
    const decided: QueueSentence[] = [{ ...waiting[0], approved: true }];
    renderAdmin({
      decisions: () => ({ status: 200, data: decided }),
      undo: () => ({ status: 409, data: { message: "This family is paused. Unpause it to take this back", paused: true } }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Recent decisions" }));
    await screen.findByRole("list", { name: "Recent decisions" });

    fireEvent.click(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This family is paused. Unpause it to take this back.");
    expect(screen.getByRole("button", { name: "Take out of gallery: Mia Torres's sentence" })).toBeEnabled();
  });
});

describe("Admin: Scribbles' switch", () => {
  it("shows near the top, under the heading and above the queue", async () => {
    renderAdmin({ reviewer: { status: 200, data: { mode: "suggest", paused: false } } });

    const pause = await screen.findByRole("button", { name: "Pause Scribbles" });
    const heading = screen.getByRole("heading", { level: 1, name: "Needs your eyes" });
    expect(heading.compareDocumentPosition(pause) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pause.compareDocumentPosition(approve("Mia Torres")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(names()).toEqual(["Mia Torres", "Leo Chen"]);
    // The switch adds no level-2 heading of its own
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Mia Torres", "Leo Chen", "Recent decisions"]);
  });

  it("leaves the page as it was when the server has no switch (a preview on the staging backend)", async () => {
    const { requests } = renderAdmin();

    expect(await screen.findByText("Mia Torres")).toBeInTheDocument();
    await waitFor(() => expect(requests.some((r) => r.url === "/Admin/reviewer")).toBe(true));
    expect(screen.queryByRole("region", { name: "Scribbles" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Scribbles: /)).not.toBeInTheDocument();
  });
});

describe("Admin: Have a look", () => {
  const look = { ...waiting[0], approved: true, decidedBy: "scribbles", decidedAt: "2026-12-18T10:00:00.000Z" };

  it("links down to the list, also with nothing waiting, and the link takes the keyboard there", async () => {
    renderAdmin({ queue: [], looks: [look] });
    expect(await screen.findByText("All caught up!")).toBeInTheDocument();
    const link = await screen.findByRole("link", { name: "Have a look 1" });
    expect(link).toHaveAttribute("href", "#have-a-look");
    fireEvent.click(link);
    expect(screen.getByRole("heading", { level: 2, name: "Have a look" })).toHaveFocus();
  });

  it("has no link and no list with nothing to look at", async () => {
    renderAdmin();
    await screen.findAllByRole("button", { name: /^Approve/ });
    expect(screen.queryByRole("link", { name: /Have a look/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Have a look" })).not.toBeInTheDocument();
  });
});

// The whole-app review of Jan 1, 2027: an open page said "All caught up!"
// while a new sentence waited, and pressing Teacher changed nothing
// A worry the word check caught is in "Needs you now" while the helpers still
// read it, but its card has no note yet
it("doesn't count a card that's still being read as one with a note", async () => {
  const note = { verdict: "approve", tip: null, reasons: ["ai"] } as const;
  const early = { verdict: "unsure", tip: null, reasons: ["worrying"], waiting: true, trail: [] } as const;
  renderAdmin({
    queue: [
      { ...waiting[0], suggestion: { ...note, reasons: [...note.reasons] } },
      { ...waiting[1], suggestion: { ...early, reasons: [...early.reasons], trail: [] } },
    ],
  });
  expect(await screen.findByText("Scribbles left notes on some of these. You decide.")).toBeInTheDocument();
});

describe("when the server counts more than the page shows", () => {
  const counts = (waitingNow: number, checkIn = 0) => () => ({ status: 200, data: { waiting: waitingNow, checkIn } });
  const latest = () => screen.findByRole("button", { name: "Show the latest" }, { timeout: 3000 });

  it("says so instead of 'All caught up!', and Show the latest brings it, with the keyboard on the heading", async () => {
    let list: typeof waiting = [];
    renderAdmin({ list: () => ({ status: 200, data: [...list] }), count: counts(1) });
    expect(await screen.findByText("1 more sentence is waiting.")).toBeInTheDocument();
    expect(screen.queryByText("All caught up!")).not.toBeInTheDocument();
    list = [waiting[0]];
    const button = await latest();
    await waitFor(() => expect(button).toBeEnabled(), settled);
    fireEvent.click(button);

    expect(await screen.findByText("Mia Torres")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/more sentence/)).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Here's the latest. 1 waiting.");
  });

  it("holds the cards' buttons when the line comes, since it moves the cards", async () => {
    let answer!: (outcome: Outcome) => void;
    renderAdmin({ count: () => new Promise<Outcome>((resolve) => (answer = resolve)) });
    await screen.findByText("Mia Torres");
    expect(approve("Mia Torres")).toBeEnabled();
    answer(counts(3)());
    await screen.findByText("1 more sentence is waiting.");
    expect(approve("Mia Torres")).toBeDisabled();
    await waitFor(() => expect(approve("Mia Torres")).toBeEnabled(), settled);
  });

  it("says when there's one more to check in on", async () => {
    renderAdmin({ count: counts(2, 1) });
    expect(await screen.findByText("1 more to check in on.")).toBeInTheDocument();
  });

  it("says nothing when the counts agree", async () => {
    const { requests } = renderAdmin({ count: counts(2) });
    await screen.findByText("Mia Torres");
    await waitFor(() => expect(requests.filter((r) => r.url === "/Admin/count").length).toBeGreaterThan(1));
    expect(screen.queryByText(/more/)).not.toBeInTheDocument();
  });

  it("one that still doesn't come can't be shown: it says so, with no button to press forever", async () => {
    renderAdmin({ list: () => ({ status: 200, data: [...waiting] }), count: counts(3) });
    const button = await latest();
    await waitFor(() => expect(button).toBeEnabled(), settled);
    fireEvent.click(button);
    expect(await screen.findByText("Something here can't be shown. Tell the site's owner.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show the latest" })).not.toBeInTheDocument();
  });

  it("when the latest can't be loaded, keeps the cards and says so", async () => {
    let broken = false;
    renderAdmin({ list: () => (broken ? 500 : { status: 200, data: waiting }), count: counts(3) });
    const button = await latest();
    await waitFor(() => expect(button).toBeEnabled(), settled);
    broken = true;
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't get the latest.");
    expect(screen.getByText("Mia Torres")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    await waitFor(() => expect(approve("Mia Torres")).toBeEnabled(), settled);
  });

  it("a Teacher press that fails leaves a button to try again, even with no more to read", async () => {
    let broken = false;
    renderAdmin({ list: () => (broken ? 500 : { status: 200, data: [...waiting] }) });
    await screen.findByText("Mia Torres");
    broken = true;
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    await screen.findByRole("alert");
    broken = false;
    await waitFor(() => expect(screen.getByRole("button", { name: "Show the latest" })).toBeEnabled(), settled);
    fireEvent.click(screen.getByRole("button", { name: "Show the latest" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Show the latest" })).not.toBeInTheDocument();
  });

  // The counts fell with the refresh; one that came after it is new
  it("a sentence that comes after a refresh is more to read, not one that can't be shown", async () => {
    let now = 4;
    renderAdmin({ list: () => ({ status: 200, data: [...waiting] }), count: () => counts(now)() });
    const button = await latest();
    await waitFor(() => expect(button).toBeEnabled(), settled);
    now = 2;
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByText(/more sentences/)).not.toBeInTheDocument());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    now = 3;
    act(() => void document.dispatchEvent(new Event("visibilitychange"))); // the tab shows again: it asks
    expect(await screen.findByText("1 more sentence is waiting.")).toBeInTheDocument();
  });

  it("pressing Teacher twice: the older answer never lands", async () => {
    const answers: ((outcome: Outcome) => void)[] = [];
    let first = true;
    renderAdmin({
      list: () => {
        if (first) {
          first = false;
          return { status: 200, data: [...waiting] };
        }
        return new Promise<Outcome>((resolve) => answers.push(resolve));
      },
    });
    await screen.findByText("Mia Torres");
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1]({ status: 200, data: [waiting[1]] });
    await waitFor(() => expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument());
    answers[0]({ status: 200, data: [...waiting] });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText("Mia Torres")).not.toBeInTheDocument();
  });

  it("a decision that didn't save still says so after a Teacher press", async () => {
    let release!: (outcome: Outcome) => void;
    renderAdmin({ list: () => ({ status: 200, data: [...waiting] }), update: () => new Promise<Outcome>((resolve) => (release = resolve)) });
    await screen.findByText("Mia Torres");
    fireEvent.click(approve("Mia Torres"));
    await screen.findByRole("button", { name: "Saving: Mia Torres's sentence" });
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    release(500);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Here's the latest."));
    expect(screen.getByRole("alert")).toHaveTextContent("That didn't save.");
  });

  it("gives the keyboard back to the button it was on when the line came by itself", async () => {
    let answer!: (outcome: Outcome) => void;
    renderAdmin({ count: () => new Promise<Outcome>((resolve) => (answer = resolve)) });
    await screen.findByText("Mia Torres");
    const button = tryAgain("Leo Chen");
    button.focus();
    answer(counts(3)());
    await waitFor(() => expect(button).toBeDisabled());
    button.blur(); // as a browser does with a button that's turned off
    await waitFor(() => expect(button).toHaveFocus(), settled);
  });

  it("gives the keyboard back to the tip it was on, too", async () => {
    let answer!: (outcome: Outcome) => void;
    renderAdmin({ count: () => new Promise<Outcome>((resolve) => (answer = resolve)) });
    await screen.findByText("Mia Torres");
    fireEvent.click(tryAgain("Leo Chen"));
    const tip = (await screen.findAllByRole("radio"))[0];
    tip.focus();
    answer(counts(3)());
    await waitFor(() => expect(tip).toBeDisabled());
    tip.blur(); // as a browser does with a choice that's turned off
    await waitFor(() => expect(tip).toHaveFocus(), settled);
  });

  // Broken record: the count stays one above the cards
  it("a new sentence isn't called one that can't be shown, after the count fell", async () => {
    let now = 4;
    renderAdmin({ list: () => ({ status: 200, data: [...waiting] }), count: () => counts(now)() });
    const button = await latest();
    await waitFor(() => expect(button).toBeEnabled(), settled);
    now = 3;
    fireEvent.click(button);
    expect(await screen.findByText("Something here can't be shown. Tell the site's owner.")).toBeInTheDocument();
    now = 4;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(await screen.findByText("2 more sentences are waiting.")).toBeInTheDocument();
  });

  it("a slow answer to Teacher doesn't take the keyboard from where it went", async () => {
    let answer: ((outcome: Outcome) => void) | null = null;
    let first = true;
    renderAdmin({
      list: () => {
        if (!first) return new Promise<Outcome>((resolve) => (answer = resolve));
        first = false;
        return { status: 200, data: [...waiting] };
      },
    });
    await screen.findByText("Mia Torres");
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    await waitFor(() => expect(answer).not.toBeNull());
    const elsewhere = document.body.appendChild(document.createElement("button"));
    elsewhere.focus();
    answer!({ status: 200, data: [waiting[1]] });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Here's the latest. 1 waiting."));
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });

  it("pressing Teacher on the page loads the latest", async () => {
    let list = [waiting[0]];
    renderAdmin({ list: () => ({ status: 200, data: [...list] }) });
    await screen.findByText("Mia Torres");
    list = waiting;
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    expect(await screen.findByText("Leo Chen")).toBeInTheDocument();
  });

  it("pressing Teacher while a decision saves waits for it, so an old answer can't land last", async () => {
    let release!: (outcome: Outcome) => void;
    const { requests } = renderAdmin({ update: () => new Promise<Outcome>((resolve) => (release = resolve)) });
    await screen.findByText("Mia Torres");
    const asked = () => requests.filter((r) => r.method === "get" && r.url === "/Admin").length;
    fireEvent.click(approve("Mia Torres"));
    await screen.findByRole("button", { name: "Saving: Mia Torres's sentence" });
    fireEvent.click(screen.getByRole("link", { name: "Teacher" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked()).toBe(1);
    release({ status: 201, data: [waiting[1]] });
    await waitFor(() => expect(asked()).toBe(2));
  });
});
