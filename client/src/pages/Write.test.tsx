import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import Write from "./Write";
import { OpenLoginContext } from "../components/loginPopup";
import type { InternalAxiosRequestConfig } from "axios";
import { renderWithApp } from "../test/testUtils";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { readDraft, tabDraftKey } from "../drafts";
import type { Outcome } from "../test/testUtils";
import type { OwnSentence, Technique, TellSentence } from "../api/types";
import { REFRESHERS } from "../refreshers";

// Scribbles' 3D model can't draw in jsdom: a stand-in, used only by tests
// that let the page draw him live (WebGL2RenderingContext stubbed)
vi.mock("../scribbles/model/model", () => ({
  Scribbles3D: class {
    dispose() {}
  },
}));

// The Write page: today's Tell sentence, a box to show it in, Scribbles'
// questions for each sense, and what happens once it's sent. With a
// sentence's id in the address, that sentence is edited.

const ada = { id: "g-ada", firstName: "Ada", lastName: "Lovelace" };

const tells = (n: number): TellSentence[] =>
  Array.from({ length: n }, (_, i) => ({
    key: i + 1,
    id: `day${i + 1}`,
    technique: "senses",
    title: `Day ${i + 1}`,
    tell: `Tell ${i + 1}`,
    image: `/day${i + 1}.jpg`,
  }));

const shows = (n: number): OwnSentence[] =>
  Array.from({ length: n }, (_, i) => ({
    _id: `s${i + 1}`,
    title: `day${i + 1}`,
    tell: `Tell ${i + 1}`,
    show: `Show ${i + 1}`,
    hideedit: true,
    approved: false,
    toRedo: false,
    createdAt: "2026-10-01T00:00:00.000Z",
  }));

// Draw the Write page at `route` for a signed-in Ada. The pretend server
// answers GET /MyPage with `mine`; `save` answers a POST or PATCH.
const renderWrite = ({
  route = "/Write",
  tellCount = 12,
  tellList,
  student = ada,
  mine = shows(2),
  list,
  save,
  extra,
  coach = true,
}: {
  // The senseCoach feature (see features.ts), on unless a test turns it off
  coach?: boolean;
  route?: string;
  tellCount?: number;
  tellList?: TellSentence[];
  student?: typeof ada & { seenRefreshers?: Technique[]; role?: "kid" };
  mine?: OwnSentence[];
  list?: () => Outcome | Promise<Outcome>;
  save?: () => Outcome | Promise<Outcome>;
  // Answers any request first, when it returns something
  extra?: (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome> | undefined;
} = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="/Write/:id?" element={<Write />} />
      <Route path="*" element={<p>Another page</p>} />
    </Routes>,
    {
      state: {
        user: student,
        tellsentences: tellList ?? tells(tellCount),
        usersentences: [],
        features: { senseHighlights: false, senseCoach: coach, classCodes: false },
      },
      route,
      respond: (config) => {
        requests.push(config);
        const own = extra?.(config);
        if (own !== undefined) return own;
        if (config.url === "/MyPage" && config.method === "get") {
          return list ? list() : { status: 200, data: mine };
        }
        if (config.url === "/MyPage") {
          if (save) return save();
          return { status: 201, data: { _id: "new", ...JSON.parse(config.data) } };
        }
        if (config.url === "/Login") return { status: 200, data: student };
        if (config.url?.startsWith("/Login/refreshers/")) {
          return { status: 200, data: { ...student, seenRefreshers: [...(student.seenRefreshers ?? []), "senses"] } };
        }
        return 200;
      },
    }
  );
  const saves = () => requests.filter((r) => r.url === "/MyPage" && r.method !== "get");
  return { ...view, requests, saves };
};

const box = () => screen.findByLabelText("Now show it");
const sendButton = () => screen.getByRole("button", { name: "Ask Scribbles" });
const bubble = () => document.querySelector(".paper-bubble")!;
// Help (the refresher's button and the sense buttons) sits behind this button
const ideasButton = () => screen.getByRole("button", { name: "Need an idea?" });
const openIdeas = () => act(() => ideasButton().click());

// Words typed and not sent are kept in the tab: each test starts without any
beforeEach(() => window.sessionStorage.clear());

describe("Write", () => {
  it("asks a visitor who isn't signed in to sign in, without asking the server", async () => {
    const openLogin = vi.fn();
    const requests: InternalAxiosRequestConfig[] = [];
    renderWithApp(
      <OpenLoginContext.Provider value={openLogin}>
        <Write />
      </OpenLoginContext.Provider>,
      {
        state: { user: {}, tellsentences: tells(12), usersentences: [] },
        route: "/Write",
        respond: (config) => {
          requests.push(config);
          return 401;
        },
      }
    );

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(openLogin).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);
  });

  it("shows what the Tell asks for as a badge, and sends the Tell's own words", async () => {
    const user = userEvent.setup();
    const list = tells(3);
    list[2] = { ...list[2], technique: "metaphor", tell: "The hot soup burned my mouth. (Use a Metaphor)" };
    const { saves } = renderWrite({ mine: shows(2), tellList: list });

    await user.type(await box(), "The soup was lava on my tongue.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your next TellThe hot soup burned my mouth.");
    expect(screen.getByText("This Tell asks for a metaphor")).toBeInTheDocument();

    await user.click(sendButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(JSON.parse(saves()[0].data as string)).toMatchObject({ title: "day3" });
  });

  it("shows an allusion Tell's picks, and a screen reader hears them at the box", async () => {
    const list = tells(3);
    const picks = [
      { name: "Cinderella", why: "she did all the cleaning alone" },
      { name: "WALL-E", why: "he cleaned up a whole planet by himself" },
    ];
    list[2] = { ...list[2], technique: "allusion", picks };
    renderWrite({ mine: shows(2), tellList: list });

    const show = await box();
    expect(screen.getByRole("list", { name: "" }).textContent).toContain("Cinderella: she did all the cleaning alone");
    expect(show).toHaveAccessibleDescription(
      /^This Tell asks for an allusion Choose one name\. Write it in your sentence: Cinderella: WALL-E: 0 words/
    );
    // Words to read, not buttons
    expect(screen.queryByRole("button", { name: /Cinderella/ })).not.toBeInTheDocument();
  });

  it("shows the picks once the fresh list comes, on a Tell this browser saved without them", async () => {
    const list = tells(3);
    list[2] = { ...list[2], technique: "allusion" };
    const { store } = renderWrite({ mine: shows(2), tellList: list });
    await box();
    const picks = [{ name: "Cinderella", why: "she did all the cleaning alone" }];
    act(() => void store.dispatch({ type: "FETCH_TELL", payload: [...list.slice(0, 2), { ...list[2], picks }] }));
    expect(screen.getByText("Cinderella:")).toBeInTheDocument();
  });

  it("shows no picks on a Tell without them, as in a list this browser saved before", async () => {
    const list = tells(3);
    list[2] = { ...list[2], technique: "allusion" };
    renderWrite({ mine: shows(2), tellList: list });
    await box();
    expect(screen.queryByText(/Choose one name/)).not.toBeInTheDocument();
  });

  it("opens the Tell's refresher from its button, and puts the keyboard back on the button after", async () => {
    const user = userEvent.setup();
    const list = tells(3);
    list[2] = { ...list[2], technique: "simile", tell: "He dodged all the traps with ease. (Use a Simile)" };
    renderWrite({ mine: shows(2), tellList: list });
    await box();
    await openIdeas();

    const what = screen.getByRole("button", { name: "What’s a simile?" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(what);

    expect(screen.getByRole("dialog", { name: "What’s a simile?" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(what).toHaveFocus());
  });

  it("offers the senses refresher on a Tell that asks for the senses", async () => {
    renderWrite({ mine: shows(2) });
    await box();
    await openIdeas();

    expect(screen.getByRole("button", { name: "What’s a sense?" })).toBeInTheDocument();
    expect(screen.queryByText(/This Tell asks for/)).not.toBeInTheDocument();
  });

  it("opens the senses refresher by itself the first time, and tells the server it was seen", async () => {
    const { requests } = renderWrite({ mine: [], student: { ...ada, seenRefreshers: [] } });

    expect(await screen.findByRole("dialog", { name: "What’s a sense?" })).toBeInTheDocument();
    await waitFor(() =>
      expect(requests.some((r) => r.method === "put" && r.url === "/Login/refreshers/senses")).toBe(true)
    );
    // The help is open under it, so its button is there when it closes
    await userEvent.keyboard("{Escape}");
    expect(ideasButton()).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByRole("button", { name: "What’s a sense?" })).toHaveFocus());
  });

  it("doesn't open a refresher by itself once it's been seen", async () => {
    const { requests } = renderWrite({ mine: [], student: { ...ada, seenRefreshers: ["senses"] } });
    await box();
    // Closed until asked for
    expect(ideasButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "What’s a sense?" })).not.toBeInTheDocument();
    await openIdeas();
    expect(ideasButton()).toHaveAttribute("aria-expanded", "true");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "What’s a sense?" })).toBeInTheDocument();
    expect(requests.some((r) => r.url?.startsWith("/Login/refreshers/"))).toBe(false);
  });

  it("doesn't open a refresher by itself while editing, or before the server says what's been seen", async () => {
    renderWrite({ route: "/Write/s1", mine: shows(2), student: { ...ada, seenRefreshers: [] } });
    await box();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a new technique's refresher by itself even when the senses one was seen", async () => {
    const list = tells(3);
    list[2] = { ...list[2], technique: "simile", tell: "He dodged all the traps with ease. (Use a Simile)" };
    renderWrite({ mine: shows(2), tellList: list, student: { ...ada, seenRefreshers: ["senses"] } });

    expect(await screen.findByRole("dialog", { name: "What’s a simile?" })).toBeInTheDocument();
  });

  it("shows today's Tell sentence: the one after the student's last", async () => {
    renderWrite({ mine: shows(2) });

    await box();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your next TellTell 3");
    expect(screen.getByRole("link", { name: /Back home/ })).toHaveAttribute("href", "/");
  });

  // The day comes from the list, and a save sent while the list is still on
  // its way can cross with it (QA Wolf, Oct 7). So there is nothing to write
  // in until it has arrived.
  it("offers the box only once the student's list has arrived", async () => {
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    renderWrite({ list: () => held });

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    release({ status: 200, data: shows(2) });

    expect(await box()).toBeInTheDocument();
  });

  it("counts the words and cheers the writer on, without ever blocking a short sentence", async () => {
    const user = userEvent.setup();
    renderWrite();
    const count = () => document.getElementById("show-count")!;

    await box();
    expect(count()).toHaveTextContent("0 words · Don't just tell me. Show me!");
    expect(sendButton()).toBeDisabled();

    await user.type(await box(), "Brr");
    expect(count()).toHaveTextContent("1 word · Keep going, add a detail!");
    expect(sendButton()).toBeEnabled();

    // "My fingers" sets the harm check off, which says yes too often on
    // purpose: calm words, not praise
    await user.type(await box(), ", my fingers froze to the icy gate today");
    expect(count()).toHaveTextContent("9 words · You can send it any time.");

    await user.clear(await box());
    await user.type(await box(), "The red leaves crunched and the loud wind howled past the gate");
    expect(count()).toHaveTextContent("12 words · Nice and vivid!");
    expect(count()).not.toHaveTextContent("left");
  });

  it("moves Scribbles once a happy sentence ends, silently, and never on a hard one", async () => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
    // A device that allows motion
    vi.stubGlobal("matchMedia", (media: string) => ({
      media,
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const user = userEvent.setup();
      renderWrite();
      const canvas = () => document.querySelector<HTMLCanvasElement>(".scribbles canvas")!;
      await user.type(await box(), "The cocoa was yummy");
      await waitFor(() => expect(canvas()).toBeInTheDocument());
      // His eyes stay on the page, and he holds still while the child types
      // (no nod per word: the first key didn't finish a word)
      expect(canvas().dataset.follow).toBe("0");
      expect(canvas().dataset.state).toBe("typing");
      expect(canvas().dataset.key).toBe("0");
      const words = bubble().textContent;
      // Not before the sentence ends
      await new Promise((done) => setTimeout(done, 2100));
      expect(canvas().dataset.act).toBeUndefined();
      await user.type(await box(), ".");
      await waitFor(() => expect(canvas().dataset.act).toBe("taste:1"), { timeout: 3000 });
      // The bubble says what it said: the move is silent
      expect(bubble().textContent).toBe(words);

      // A hard word: nothing more plays
      await user.clear(await box());
      await user.type(await box(), "My dad hit me and the bees buzzed.");
      await new Promise((done) => setTimeout(done, 3200));
      expect(canvas().dataset.act).toBe("taste:1");
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15_000);

  it("drops his happy face at once when a sentence turns to harm, even mid-typing", async () => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.stubGlobal("matchMedia", (media: string) => ({
      media,
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const user = userEvent.setup();
      renderWrite();
      const canvas = () => document.querySelector<HTMLCanvasElement>(".scribbles canvas")!;
      await user.type(await box(), "The red leaves crunched and the loud wind howled past the gate");
      await waitFor(() => expect(canvas().dataset.mood).toBe("happy"), { timeout: 4000 });
      expect(document.querySelector(".paper-bubble")).toHaveTextContent("I can picture it!");
      await user.type(await box(), " and he hit me");
      expect(document.querySelector(".paper-bubble")).toHaveTextContent("Thank you for writing this.");
      expect(document.getElementById("show-count")).toHaveTextContent("You can send it any time.");
      expect(canvas().dataset.state).toBe("typing");
      expect(canvas().dataset.mood).toBe("idle");

      // Fixing a typo in the harm word, on the first key after a pause: no
      // happy flash while the word is broken
      await user.clear(await box());
      await user.type(await box(), "The red leaves crunched and the loud wind hurt");
      await waitFor(() => expect(canvas().dataset.state).toBeUndefined(), { timeout: 4000 });
      await user.type(await box(), "{Backspace}");
      expect(canvas().dataset.mood).toBe("idle");
      // And none after a pause, in his face or in the words
      await waitFor(() => expect(canvas().dataset.state).toBeUndefined(), { timeout: 4000 });
      expect(canvas().dataset.mood).toBe("idle");
      expect(document.querySelector(".paper-bubble")).not.toHaveTextContent("I can picture it!");
      expect(document.getElementById("show-count")).toHaveTextContent("You can send it any time.");
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15_000);

  // The server refuses anything longer than 600 characters
  it("stops at 600 characters, says how many are left near the end, and when a paste didn't all fit", async () => {
    const user = userEvent.setup();
    const CUT = "That was too long. Only the first part fit.";
    renderWrite();
    const count = () => document.getElementById("show-count")!;

    expect(await box()).toHaveAttribute("maxLength", "600");
    await user.click(await box());
    await user.paste("a".repeat(560));
    expect(count()).toHaveTextContent("1 word · Keep going, add a detail! · 40 characters left");
    expect(count()).not.toHaveTextContent(CUT);
    await user.paste("b".repeat(60));
    expect(await box()).toHaveValue("a".repeat(560) + "b".repeat(40));
    expect(count()).toHaveTextContent("0 characters left");
    expect(count()).toHaveTextContent(CUT);
    expect(document.getElementById("show-said")).toHaveTextContent(CUT);

    await user.keyboard("{Backspace}");
    expect(count()).not.toHaveTextContent(CUT);
  });

  it("pressing a sense makes Scribbles ask about it; pressing it again asks something else", async () => {
    const user = userEvent.setup();
    renderWrite();
    await box();
    expect(bubble()).toHaveTextContent("Stuck? Tap “Need an idea?” and I'll help you think!");
    await openIdeas();

    const hear = screen.getByRole("button", { name: "Hear" });
    expect(hear).toHaveAttribute("aria-pressed", "false");
    await user.click(hear);
    expect(hear).toHaveAttribute("aria-pressed", "true");
    const first = bubble().textContent;
    expect(first).toMatch(/sounds/);

    await user.click(hear);
    expect(bubble().textContent).not.toBe(first);

    await user.click(screen.getByRole("button", { name: "Smell" }));
    expect(hear).toHaveAttribute("aria-pressed", "false");
    expect(bubble()).toHaveTextContent(/sniff/);
    // The senses never send the sentence
    expect(screen.getByRole("button", { name: "Smell" })).toHaveAttribute("type", "button");
  });

  it("has no sense buttons or sense hints when the sense coach is off", async () => {
    const user = userEvent.setup();
    renderWrite({ coach: false });
    const field = await box();
    expect(bubble()).toHaveTextContent("Write your sentence. I'll try to picture it!");
    await user.type(field, "His tail thumped the floor like a drum and he licked my salty cheek.");

    expect(screen.queryByRole("group", { name: "Senses" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hear" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Tap a sense/)).not.toBeInTheDocument();
    // "My salty cheek" sets the harm check off: calm words, and no senses
    expect(bubble()).toHaveTextContent("Thank you for writing this. Press Ask Scribbles when you're ready.");
    // Scribbles praises a full sentence without counting senses
    await user.clear(field);
    await user.type(field, "The red leaves crunched and the loud wind howled past the gate");
    expect(bubble()).toHaveTextContent("I can picture it!");
    expect(bubble()).not.toHaveTextContent("senses");
    // Sending still works the same
    expect(screen.getByRole("button", { name: "Ask Scribbles" })).toBeEnabled();
  });

  it("still warns about the Tell word when the sense coach is off", async () => {
    const user = userEvent.setup();
    const mine = shows(2);
    mine[0].tell = "The dog was happy.";
    renderWrite({ route: "/Write/s1", mine, coach: false });
    const input = await box();

    await user.clear(input);
    await user.type(input, "His tail thumped the floor because he was happy");
    expect(bubble()).toHaveTextContent("“happy” is the Tell word. Can you show it instead?");
  });

  it("lights up the senses the sentence uses, and keeps their names", async () => {
    const user = userEvent.setup();
    renderWrite();
    await user.type(await box(), "His tail thumped the floor like a drum and he licked my salty cheek.");
    await openIdeas();

    const hear = screen.getByRole("button", { name: "Hear" });
    expect(hear).toHaveAccessibleDescription("Used: thumped");
    expect(screen.getByRole("button", { name: "Feel" })).toHaveAccessibleDescription("Used: licked");
    expect(screen.getByRole("button", { name: "Taste" })).toHaveAccessibleDescription("Used: salty");
    expect(screen.getByRole("button", { name: "See" })).not.toHaveAccessibleDescription();
    // Using a sense isn't pressing it: pressed is the one Scribbles asks about
    expect(hear).toHaveAttribute("aria-pressed", "false");

    // No stickers on the picture
    expect(document.querySelector(".paper-sticker")).toBeNull();
    // "My salty cheek" sets the harm check off, so his words are calm
    expect(bubble()).toHaveTextContent("Thank you for writing this. Press Ask Scribbles when you're ready.");

    await user.clear(await box());
    await user.type(await box(), "The red leaves crunched and the loud wind howled past the gate");
    expect(bubble()).toHaveTextContent("I can picture it! You used 2 senses.");
  });

  it("doesn't praise a sentence that only tells, even when sense words hide inside other words", async () => {
    const user = userEvent.setup();
    renderWrite();
    await user.type(await box(), "He was tired and bored and seemed furious today");
    await openIdeas();

    for (const name of ["See", "Hear", "Feel", "Smell", "Taste"]) {
      expect(screen.getByRole("button", { name })).not.toHaveAccessibleDescription();
    }
    // "Bored" and "tired" set the harm check off: calm, and still no praise
    expect(bubble()).toHaveTextContent("You can add what you see or hear, or press Ask Scribbles.");

    await user.clear(await box());
    await user.type(await box(), "The day was boring and the class was boring too");
    expect(bubble()).toHaveTextContent("I see shapes, but no details yet. What would you see or hear?");
  });

  it("asks for a second sense, and says when the Tell word is back", async () => {
    const user = userEvent.setup();
    const mine = shows(2);
    mine[0].tell = "The dog was happy.";
    renderWrite({ route: "/Write/s1", mine });
    const input = await box();

    await user.clear(input);
    await user.type(input, "The cake had seven candles and pink frosting on it");
    expect(bubble()).toHaveTextContent("Ooh, getting there! Can you add a second sense?");

    await user.type(input, " because he was happy");
    expect(bubble()).toHaveTextContent("“happy” is the Tell word. Can you show it instead?");
  });

  it("brings back Scribbles' thoughts on the sentence once the student types after asking", async () => {
    const user = userEvent.setup();
    renderWrite();
    const input = await box();
    await openIdeas();
    await user.click(screen.getByRole("button", { name: "Smell" }));
    expect(bubble()).toHaveTextContent(/sniff/);

    await user.type(input, "The red leaves");
    expect(bubble()).toHaveTextContent("It's getting clearer! Add a detail.");
    // The sense stays pressed, so pressing it again asks its next question
    expect(screen.getByRole("button", { name: "Smell" })).toHaveAttribute("aria-pressed", "true");
  });

  it("pressing Scribbles adds a general tip under his note, never in its place, and sends nothing", async () => {
    const user = userEvent.setup();
    const mine = shows(2);
    mine[0].tell = "The dog was happy.";
    const { saves } = renderWrite({ route: "/Write/s1", mine });
    const input = await box();
    await user.clear(input);
    await user.type(input, "He was so happy");
    expect(bubble()).toHaveTextContent("“happy” is the Tell word. Can you show it instead?");

    const scribbles = screen.getByRole("button", { name: "Scribbles the pencil" });
    expect(scribbles).toHaveAttribute("type", "button");
    expect(scribbles).toHaveAccessibleDescription("Press him for a tip.");
    await user.click(scribbles);
    // The note stays; the tip is one more line in the same bubble
    expect(bubble()).toHaveTextContent("“happy” is the Tell word. Can you show it instead?");
    expect(bubble()).toHaveTextContent("Pick one thing and zoom in on it.");
    await user.click(scribbles);
    expect(bubble()).not.toHaveTextContent("Pick one thing and zoom in on it.");
    expect(bubble()).toHaveTextContent("Where are you? Name one thing you can see there.");
    // Pressing him never sends or saves the sentence
    expect(saves()).toHaveLength(0);

    // Typing again takes the tip away
    await user.type(input, "!");
    expect(bubble()).not.toHaveTextContent("Where are you?");
  });

  it("leaves a sense button's question alone when Scribbles is pressed", async () => {
    const user = userEvent.setup();
    renderWrite();
    await box();
    await openIdeas();
    await user.click(screen.getByRole("button", { name: "Smell" }));
    const question = bubble().textContent!;
    await user.click(screen.getByRole("button", { name: "Scribbles the pencil" }));
    expect(bubble()).toHaveTextContent(question);
    expect(bubble()).toHaveTextContent("Pick one thing and zoom in on it.");

    // Pressing a sense button again asks its next question, without the tip
    await user.click(screen.getByRole("button", { name: "Smell" }));
    expect(bubble().textContent).not.toBe(question);
    expect(bubble()).not.toHaveTextContent("Pick one thing and zoom in on it.");
  });

  it("shows the day's photo clear from the start: small by the Tell, and in its frame", async () => {
    const user = userEvent.setup();
    renderWrite();
    await box();
    // Both are here; paper.css shows the small one on a phone, the framed one on a wide screen
    const photos = [
      document.querySelector<HTMLImageElement>(".paper-write__thumb")!,
      document.querySelector<HTMLImageElement>(".paper-write__photo")!,
    ];
    for (const photo of photos) {
      expect(photo).toHaveAttribute("src", "/day3.jpg");
      expect(photo).toHaveAttribute("alt", "");
      expect(photo.style.filter).toBe("");
    }

    await user.type(await box(), "Bright snow crunched under my boots and stung my cold cheeks");
    for (const photo of photos) expect(photo.style.filter).toBe("");
  });

  it("has no step chips, and keeps the button right after the writing box", async () => {
    renderWrite();
    const input = await box();

    expect(screen.queryByRole("list", { name: "Steps" })).not.toBeInTheDocument();
    expect(screen.queryByText("2 · Scribbles checks")).not.toBeInTheDocument();
    // In the page's order, the button comes right after the box, before the senses
    const send = screen.getByRole("button", { name: "Ask Scribbles" });
    await openIdeas();
    const senses = screen.getByRole("group", { name: "Senses" });
    expect(input.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(send.compareDocumentPosition(senses) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sending saves the sentence for the right day, then says Scribbles is checking", async () => {
    const user = userEvent.setup();
    const { saves } = renderWrite({ mine: shows(2) });

    await user.type(await box(), "Brr, my fingers froze.");
    await user.click(sendButton());

    const heading = await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(heading).toHaveFocus();
    // Scribbles catches the note it was sent on
    expect(document.querySelector(".scribbles--catch")).not.toBeNull();
    expect(saves()).toHaveLength(1);
    expect(saves()[0].method).toBe("post");
    // The day and the words, plus the Tell it shows for an older backend (the
    // server ignores it and stores the day's Tell itself)
    expect(JSON.parse(saves()[0].data)).toEqual({
      from: "g-ada",
      title: "day3",
      show: "Brr, my fingers froze.",
      tell: "Tell 3",
    });
    expect(screen.getByText("Brr, my fingers froze.")).toBeInTheDocument();
    expect(screen.getByText("Tell 3")).toBeInTheDocument();
    // No promise of the gallery, or of an answer from Scribbles: the sentence
    // may tell of being hurt. The heading reads the words out with it.
    expect(heading).toHaveAccessibleDescription(
      "Thank you for writing this. You can come back later and look in My sentences. " +
        "Need to talk about something? Find a grown-up you trust."
    );
    expect(screen.queryByText(/gallery/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "My sentences" })).toHaveAttribute("href", "/MySentences");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows the same page after a sentence about being hurt as after any other", async () => {
    const user = userEvent.setup();
    const sentPage = async (show: string) => {
      const { unmount } = renderWrite();
      await user.type(await box(), show);
      await user.click(sendButton());
      await screen.findByRole("heading", { name: "Scribbles is checking!" });
      const page = document.querySelector(".paper-write--sent")!.outerHTML.replace(show, "");
      unmount();
      // React numbers its ids anew for each page
      return page.replace(/_r_\w+_/g, "id");
    };

    expect(await sentPage("My arm still hurts where he grabbed me.")).toBe(await sentPage("Bright snow sparkled."));
  });

  it("ignores a sentence of only spaces and line breaks, so no day is used up", async () => {
    const user = userEvent.setup();
    const { saves } = renderWrite();

    await user.type(await box(), "   {Enter}  ");
    expect(sendButton()).toBeDisabled();
    await user.click(sendButton());

    expect(saves()).toHaveLength(0);
  });

  it("turns the button off while sending, so a double press can't save the same day twice", async () => {
    const user = userEvent.setup();
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    const { saves } = renderWrite({ save: () => held });

    await user.type(await box(), "First try");
    await user.dblClick(sendButton());

    const sending = screen.getByRole("button", { name: "Sending…" });
    // (Still there for the keyboard: "press Ask Scribbles again" may follow)
    expect(sending).toHaveAttribute("aria-disabled", "true");
    expect(sending).toHaveFocus();
    await user.click(sending);
    await user.keyboard("{Enter}");
    expect(saves()).toHaveLength(1);

    release({ status: 201, data: { _id: "new", title: "day3", tell: "Tell 3", show: "First try" } });
    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
  });

  // Words typed after "Ask Scribbles" aren't in what was sent, and a save
  // clears the draft: so the box waits, and nothing typed is lost
  it.each([
    ["a new sentence", "/Write", 201],
    ["an edit", "/Write/s2", 200],
  ])("takes no typing while %s is sending, so what it shows is what was sent", async (_what, route, status) => {
    const user = userEvent.setup();
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    const { saves } = renderWrite({ route, save: () => held });

    const input = await box();
    await user.clear(input);
    await user.type(input, "My shirt stuck to my back");
    await user.click(sendButton());
    await user.type(input, " and sweat dripped");

    expect(input).toHaveValue("My shirt stuck to my back");
    expect(JSON.parse(saves()[0].data).show).toBe("My shirt stuck to my back");

    release({ status, data: { _id: "s2", title: "day2", tell: "Tell 2", show: "My shirt stuck to my back" } });
    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
  });

  it("takes typing again once a send has failed", async () => {
    const user = userEvent.setup();
    renderWrite({ save: () => "offline" });

    const input = await box();
    await user.type(input, "Keep me");
    await user.click(sendButton());
    await screen.findByRole("alert");
    await user.type(input, " too");

    expect(input).toHaveValue("Keep me too");
  });

  // "Press Ask Scribbles again" works from the keyboard right away
  it("keeps the keyboard on Ask Scribbles when a send fails", async () => {
    const user = userEvent.setup();
    let release!: (outcome: Outcome) => void;
    const { saves } = renderWrite({ save: () => new Promise<Outcome>((resolve) => (release = resolve)) });

    await user.type(await box(), "Keep me");
    await user.tab();
    while (document.activeElement !== sendButton()) await user.tab();
    await user.keyboard("{Enter}");
    // (A browser takes the keyboard off a button that is disabled; jsdom
    // doesn't)
    expect(screen.getByRole("button", { name: "Sending…" })).toBeEnabled();
    release("offline");
    await screen.findByRole("alert");

    expect(sendButton()).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(saves()).toHaveLength(2));
  });

  // Before, the box was emptied as the request left, so a failure lost the
  // student's words without a word
  it("when sending fails, says so and keeps the student's words for another try", async () => {
    const user = userEvent.setup();
    let online = false;
    const { saves } = renderWrite({
      save: () => (online ? { status: 201, data: { _id: "new", title: "day3", show: "Keep me" } } : "offline"),
    });

    await user.type(await box(), "Keep me");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't send your sentence/i);
    expect(await box()).toHaveValue("Keep me");
    expect(screen.queryByRole("heading", { name: "Scribbles is checking!" })).not.toBeInTheDocument();

    online = true;
    await user.click(sendButton());

    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(saves()).toHaveLength(2);
  });

  // Flaky wifi: an earlier press was saved, but its answer never arrived.
  // The server refuses a second sentence for the day (409); the page loads
  // the list again and shows the one it has, instead of "check your internet"
  // over and over.
  it("when the day was already sent, loads the list again and shows the saved sentence", async () => {
    const user = userEvent.setup();
    const saved = { ...shows(3)[2], show: "Brr, my fingers froze." };
    let posted = false;
    const { requests } = renderWrite({
      list: () => ({ status: 200, data: posted ? [...shows(2), saved] : shows(2) }),
      save: () => {
        posted = true;
        return { status: 409, data: { message: "You already wrote a sentence for this day." } };
      },
    });

    await user.type(await box(), "Brr, my fingers froze.  ");
    await user.click(sendButton());

    expect(
      await screen.findByRole("heading", { name: "You already sent this one! Scribbles is checking it." })
    ).toHaveFocus();
    expect(screen.getByText("Brr, my fingers froze.")).toBeInTheDocument();
    expect(screen.getByText("Tell 3")).toBeInTheDocument();
    // Nothing new was sent, so Scribbles doesn't catch anything
    expect(document.querySelector(".scribbles--catch")).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requests.filter((r) => r.url === "/MyPage" && r.method === "get")).toHaveLength(2);
    // It's saved, so its draft is let go of
    expect(Object.keys(window.sessionStorage)).toEqual([]);
  });

  it("when the day was already sent but the list can't be loaded, says to look in My sentences", async () => {
    const user = userEvent.setup();
    let posted = false;
    renderWrite({
      list: () => (posted ? "offline" : { status: 200, data: shows(2) }),
      save: () => {
        posted = true;
        return 409;
      },
    });

    await user.type(await box(), "Brr");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You already sent a sentence for this Tell! Open My sentences to see it."
    );
  });

  it("when too many were sent, says what the server said", async () => {
    const user = userEvent.setup();
    renderWrite({
      save: () => ({ status: 429, data: { message: "Too many saves. Wait a minute, then try again." } }),
    });

    await user.type(await box(), "Brr");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many saves. Wait a minute, then try again.");
    expect(await box()).toHaveValue("Brr");
  });

  // The box stops at 600 characters, but an old sentence may be longer
  it("when the sentence is too long for the server, says to make it shorter", async () => {
    const user = userEvent.setup();
    const mine = shows(2);
    mine[0].show = "a".repeat(650);
    renderWrite({
      route: "/Write/s1",
      mine,
      save: () => ({ status: 400, data: { message: "The show sentence can't be longer than 600 characters" } }),
    });

    await box();
    expect(document.getElementById("show-count")).toHaveTextContent("50 too many characters");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Your sentence is too long. Make it shorter.");
  });

  // Another tab or device already sent a different sentence for this day:
  // the student's words stay, with the way to the one already there
  it("when a different sentence was already sent for the day, keeps the words and links to it", async () => {
    const user = userEvent.setup();
    const other = { ...shows(3)[2], _id: "s3", show: "Written on the tablet." };
    let posted = false;
    renderWrite({
      list: () => ({ status: 200, data: posted ? [...shows(2), other] : shows(2) }),
      save: () => {
        posted = true;
        return 409;
      },
    });

    await user.type(await box(), "Written on the laptop.");
    await user.click(sendButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "You already wrote a sentence for this Tell. Open it to change it. Your new words will be there too."
    );
    expect(within(alert).getByRole("link", { name: "Open my sentence" })).toHaveAttribute("href", "/Write/s3");
    expect(await box()).toHaveValue("Written on the laptop.");
    expect(screen.queryByRole("heading", { name: /already sent this one/ })).not.toBeInTheDocument();

    // Opened, it offers the words typed here
    await user.click(within(alert).getByRole("link", { name: "Open my sentence" }));
    expect(await screen.findByRole("group", { name: "The box has words you didn't send last time." })).toBeInTheDocument();
    expect(await box()).toHaveValue("Written on the laptop.");
  });

  // Their own unsent edit of that sentence isn't written over, and words that
  // couldn't be kept there aren't let go of here
  it.each(["an unsent edit", "a full browser"])("keeps the new words here when that sentence has %s", async (why) => {
    const user = userEvent.setup();
    const other = { ...shows(3)[2], _id: "s3", show: "Written on the tablet." };
    const there = `${tabDraftKey(ada.id, "s3")}`;
    if (why === "an unsent edit") window.sessionStorage.setItem(there, "My edit.");
    else {
      const real = Storage.prototype.setItem;
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
        if (key === there) throw new Error("full");
        real.call(this, key, value);
      });
    }
    let posted = false;
    renderWrite({
      list: () => ({ status: 200, data: posted ? [...shows(2), other] : shows(2) }),
      save: () => {
        posted = true;
        return 409;
      },
    });
    await user.type(await box(), "Written on the laptop.");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Copy your new words first.");
    expect(window.sessionStorage.getItem(there)).toBe(why === "an unsent edit" ? "My edit." : null);
    expect(Object.values({ ...window.sessionStorage })).toContain("Written on the laptop.");
    vi.restoreAllMocks();
  });

  // The page then stays on that day. (It used to move on to the next Tell
  // with the words still in the box, and a second press saved them there.)
  describe("after a different sentence was already sent for the day", () => {
    const other = { ...shows(3)[2], _id: "s3", show: "Written on the tablet." };
    // Day 4 asks for a simile, which Ada hasn't met
    const simileOnDay4 = (count: number) => {
      const list = tells(count);
      if (count > 3) list[3] = { ...list[3], technique: "simile" };
      return list;
    };
    const refused = async (tellCount = 12) => {
      const user = userEvent.setup();
      let posted = false;
      const view = renderWrite({
        tellList: simileOnDay4(tellCount),
        student: { ...ada, seenRefreshers: ["senses"] },
        list: () => ({ status: 200, data: posted ? [...shows(2), other] : shows(2) }),
        save: () => {
          posted = true;
          return 409;
        },
      });
      await user.type(await box(), "Written on the laptop.");
      await user.click(sendButton());
      await screen.findByRole("alert");
      return { ...view, user };
    };

    it("still shows that day's Tell", async () => {
      await refused();

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tell 3");
      expect(screen.queryByText("Tell 4")).not.toBeInTheDocument();
    });

    it("a second press is for that day too, never the next one", async () => {
      const { user, saves } = await refused();

      await user.click(sendButton());

      await waitFor(() => expect(saves()).toHaveLength(2));
      expect(saves().map((r) => JSON.parse(r.data).title)).toEqual(["day3", "day3"]);
      expect(await box()).toHaveValue("Written on the laptop.");
    });

    // The day stays held whatever a later press is answered with
    it("stays on that day when the next press fails another way", async () => {
      const user = userEvent.setup();
      let presses = 0;
      const { saves, requests } = renderWrite({
        tellList: simileOnDay4(12),
        student: { ...ada, seenRefreshers: ["senses"] },
        list: () => ({ status: 200, data: presses ? [...shows(2), other] : shows(2) }),
        save: () => (++presses === 2 ? 500 : 409),
      });
      await user.type(await box(), "Written on the laptop.");
      await user.click(sendButton());
      await screen.findByRole("alert");

      await user.click(sendButton());
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We couldn't send your sentence."));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tell 3");
      await user.click(sendButton());

      await waitFor(() => expect(saves()).toHaveLength(3));
      expect(saves().map((r) => JSON.parse(r.data).title)).toEqual(["day3", "day3", "day3"]);
      expect(requests.some((r) => r.url?.startsWith("/Login/refreshers/"))).toBe(false);
    });

    it("opens no refresher for the next Tell, and doesn't mark it seen", async () => {
      const { requests } = await refused();

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(ideasButton()).toHaveAttribute("aria-expanded", "false");
      expect(requests.some((r) => r.url?.startsWith("/Login/refreshers/"))).toBe(false);
    });

    it("keeps the words when that day was the last Tell", async () => {
      await refused(3);

      expect(await box()).toHaveValue("Written on the laptop.");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tell 3");
    });
  });

  // The day is held while the sent card comes up, so the page is never on
  // the next Tell in between
  it("a normal save opens no refresher for the next Tell", async () => {
    const user = userEvent.setup();
    const list = tells(12);
    list[3] = { ...list[3], technique: "simile" };
    let posted = false;
    const { requests } = renderWrite({
      tellList: list,
      student: { ...ada, seenRefreshers: ["senses"] },
      list: () => ({ status: 200, data: posted ? shows(3) : shows(2) }),
      save: () => {
        posted = true;
        return { status: 201, data: shows(3)[2] };
      },
    });

    await user.type(await box(), "Show 3");
    await user.click(sendButton());

    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(requests.some((r) => r.url?.startsWith("/Login/refreshers/"))).toBe(false);
  });

  // The earlier press's sentence may have been checked since: say where it
  // really stands, not "checking"
  it.each([
    [{ approved: true }, "You already sent this one! It's in the gallery.", "Done · in the gallery"],
    [{ toRedo: true }, "You already sent this one! Scribbles sent it back for another try.", "Try again"],
  ])("when the day was already sent and %j since, says where it stands", async (since, heading, badge) => {
    const user = userEvent.setup();
    const saved = { ...shows(3)[2], show: "Brr.", ...since };
    let posted = false;
    renderWrite({
      list: () => ({ status: 200, data: posted ? [...shows(2), saved] : shows(2) }),
      save: () => {
        posted = true;
        return 409;
      },
    });

    await user.type(await box(), "Brr.");
    await user.click(sendButton());

    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(document.querySelector(".paper-write__sent-card .paper-status")).toHaveTextContent(badge);
    expect(screen.queryByText(/come back later/i)).not.toBeInTheDocument();
  });

  it("when the sentence being edited is gone (404), says so", async () => {
    const user = userEvent.setup();
    renderWrite({ route: "/Write/s1", mine: shows(2), save: () => 404 });

    await user.type(await box(), " more");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't find that sentence anymore. Open My sentences to see your sentences."
    );
  });

  it("numbers a sentence by its place among the student's own, whatever its title", async () => {
    const [first, second] = shows(2);
    renderWrite({ route: "/Write/s2", mine: [first, { ...second, title: "The room was messy." }] });

    await box();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Sentence 2 · TellTell 2$/);
  });

  it("when the server refuses it for another reason, doesn't blame the internet", async () => {
    const user = userEvent.setup();
    renderWrite({ save: () => ({ status: 400, data: { message: "Unknown day" } }) });

    await user.type(await box(), "Brr");
    await user.click(sendButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Scribbles couldn't take that sentence.");
    expect(alert).not.toHaveTextContent(/internet/);
  });

  it("when the server breaks (5xx), says to check the internet and try again", async () => {
    const user = userEvent.setup();
    renderWrite({ save: () => 500 });

    await user.type(await box(), "Brr");
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't send your sentence.*internet/i);
  });

  it("stops cheering when the sentence can't be sent, until its words change", async () => {
    const user = userEvent.setup();
    const answers = [500, 500];
    renderWrite({ save: () => answers.shift() ?? 500 });
    const him = () => document.querySelector(".paper-write__talk .scribbles")!;
    await user.type(await box(), "The bright snow crunched loudly under my warm red boots. ");
    await waitFor(() => expect(him()).toHaveAttribute("data-mood", "happy"), { timeout: 4000 });

    await user.click(sendButton());
    await screen.findByRole("alert");
    await waitFor(() => expect(him()).toHaveAttribute("data-mood", "idle"));
    await user.type(await box(), "It glittered.");
    await waitFor(() => expect(him()).toHaveAttribute("data-mood", "happy"), { timeout: 4000 });
  });

  it("shows the sentence as the server saved it (trimmed)", async () => {
    const user = userEvent.setup();
    renderWrite({
      save: () => ({ status: 201, data: { ...shows(3)[2], show: "Brr, my fingers froze." } }),
    });

    await user.type(await box(), "  Brr, my fingers froze.  ");
    await user.click(sendButton());

    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(document.querySelector(".paper-write__sent-show")!.textContent).toBe("Brr, my fingers froze.");
  });

  // Not how many there are: with a gap, the count would offer (and send) a
  // Tell already written
  it("offers and saves the first Tell not written yet, back in a gap", async () => {
    const user = userEvent.setup();
    const [day1, , day3] = shows(3);
    const { saves } = renderWrite({ mine: [day1, day3] });

    await user.type(await box(), "Brr");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your next TellTell 2");
    await user.click(sendButton());

    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(JSON.parse(saves()[0].data).title).toBe("day2");
  });

  it("doesn't skip a day for two sentences on one day", async () => {
    const [day1, day2] = shows(2);
    renderWrite({ mine: [day1, day2, { ...day2, _id: "s2b" }] });

    await box();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your next TellTell 3");
  });

  // The site opens on the Tell list this browser saved, and a fresh one can
  // land later, with other Tells first (App.tsx)
  describe("when a new list of Tells lands while the student is here", () => {
    const newList = (): TellSentence[] => [{ ...tells(1)[0], id: "t-snow", tell: "Snow fell.", technique: "simile" }, ...tells(12)];
    const land = (view: ReturnType<typeof renderWrite>) =>
      act(() => view.store.dispatch({ type: "FETCH_TELL", payload: newList() }));
    const tellShown = () => screen.getByRole("heading", { level: 1 });

    it("keeps the Tell and the words being typed, and sends them for it", async () => {
      const user = userEvent.setup();
      const view = renderWrite();
      await user.type(await box(), "Half a ");
      land(view);
      expect(tellShown()).toHaveTextContent("Tell 3");
      await user.type(await box(), "thought");
      expect(await box()).toHaveValue("Half a thought");
      await user.click(sendButton());

      await screen.findByRole("heading", { name: "Scribbles is checking!" });
      expect(JSON.parse(view.saves()[0].data).title).toBe("day3");
    });

    it("keeps words left from before in the box, with no key pressed", async () => {
      window.sessionStorage.setItem(tabDraftKey(ada.id, "day3"), "Left from before");
      const view = renderWrite();
      expect(await box()).toHaveValue("Left from before");
      land(view);
      expect(await box()).toHaveValue("Left from before");
      expect(tellShown()).toHaveTextContent("Tell 3");
    });

    it("offers a new Tell to a student who had written them all", async () => {
      const view = renderWrite({ tellCount: 12, mine: shows(12) });
      expect(await screen.findByText(/You showed every sentence!/)).toBeInTheDocument();
      land(view);
      expect(await box()).toHaveValue("");
      expect(tellShown()).toHaveTextContent("Snow fell.");
    });

    it("keeps an open refresher as it is", async () => {
      const view = renderWrite({ student: { ...ada, seenRefreshers: [] } });
      expect(await screen.findByRole("dialog", { name: "What’s a sense?" })).toBeInTheDocument();
      land(view);
      expect(screen.getByRole("dialog", { name: "What’s a sense?" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "What’s a simile?" })).not.toBeInTheDocument();
    });
  });

  it("when every day is done, says so instead of offering a box", async () => {
    renderWrite({ tellCount: 2, mine: shows(2) });

    expect(await screen.findByText(/You showed every sentence!/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the gallery" })).toHaveAttribute("href", "/Gallery");
  });

  it("when every day is done but some came back, leads to the newest of them", async () => {
    const mine = shows(3).map((sentence, i) => ({ ...sentence, toRedo: i < 2 }));
    renderWrite({ tellCount: 3, mine });

    expect(await screen.findByText("You showed every sentence! 2 sentences came back for another try.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/Write/s2");
  });

  it("when the student's sentences can't be loaded, says so and loads them on Try again", async () => {
    const user = userEvent.setup();
    let online = false;
    renderWrite({ list: () => (online ? { status: 200, data: shows(2) } : "offline") });

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't load your sentence/i);
    // A message-only state still has the page's name as a heading
    expect(screen.getByRole("heading", { level: 1, name: "Write" })).toBeInTheDocument();
    online = true;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await box()).toBeInTheDocument();
  });

  // A shared tablet: the login runs out while Ada writes, and Ben signs in
  // from the prompt, which keeps him on this page
  it("after the login runs out and someone signs in, waits for their list and doesn't keep the last student's words", async () => {
    const user = userEvent.setup();
    let release!: (outcome: Outcome) => void;
    let lists = 0;
    const { store } = renderWrite({
      list: () => {
        lists += 1;
        if (lists === 1) return { status: 200, data: shows(2) };
        return new Promise<Outcome>((resolve) => (release = resolve)); // Ben's, held back
      },
    });
    await user.type(await box(), "Ada's unsent words");

    act(() => {
      store.dispatch({ type: "LOGOUT" });
    });
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    act(() => {
      store.dispatch({ type: "FIND_USER", payload: { id: "g-ben", firstName: "Ben", lastName: "Bit" } });
    });

    // Ben's list isn't here yet: no box that would save as "day 1"
    await waitFor(() => expect(lists).toBe(2));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    release({ status: 200, data: shows(4) });

    expect(await box()).toHaveValue("");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tell 5");
  });

  describe("editing (/Write/<id>)", () => {
    it("opens that day's Tell sentence with the sentence in the box", async () => {
      renderWrite({ route: "/Write/s1", mine: shows(3) });

      expect(await box()).toHaveValue("Show 1");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sentence 1 · TellTell 1");
    });

    // Not the Tell at its place in the list: with gaps they differ
    it("shows the sentence's own number and its stored Tell", async () => {
      const [first] = shows(1);
      renderWrite({ route: "/Write/s1", mine: [{ ...first, title: "day5", tell: "Stored Tell" }] });

      await box();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sentence 1 · TellStored Tell");
    });

    describe("a sentence sent back with a tip", () => {
      const show = "The trees wer frozn and my breath made a cloud.";
      // (The server sends words of its own for some tips, not the list's)
      const tip = { id: "spelling", text: 'Check how you spelled "wer" and "frozn".' } as unknown as NonNullable<OwnSentence["tip"]>;
      const back = (more: Partial<OwnSentence> = {}) => [{ ...shows(1)[0], show, toRedo: true, tip, ...more }];

      it("shows the tip above the box until it's sent, and a screen reader hears it there", async () => {
        const user = userEvent.setup();
        renderWrite({ route: "/Write/s1", mine: back() });
        const input = await box();
        const said = screen.getByText(tip.text);
        expect(said).toHaveTextContent(`Scribbles’ tip ${tip.text}`);
        expect(said.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(input).toHaveAccessibleDescription(new RegExp('^Scribbles’ tip Check how you spelled "wer" and "frozn"\\. 10 words'));
        await user.type(input, " It was icy.");
        expect(screen.getByText(tip.text)).toBeInTheDocument();
      });

      describe("a few times, with more help", () => {
        const stuck = (more: Partial<OwnSentence> = {}) =>
          back({ tip: { id: "more", text: "Add one more detail." } as unknown as NonNullable<OwnSentence["tip"]>, moreHelp: true, ...more });

        it("shows the skill's example after the tip, has the lesson in sight, and the box says both", async () => {
          renderWrite({ route: "/Write/s1", mine: stuck() });
          const input = await box();
          const words = REFRESHERS.senses; // (the test list's technique)
          const help = document.getElementById("show-more")!;
          expect(help).toHaveTextContent(words.tell);
          expect(within(help).getByText(words.phrase).tagName).toBe("MARK");
          expect(help.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
          expect(input).toHaveAccessibleDescription(/^Scribbles’ tip Add one more detail\. See one done/);
          expect(screen.getByRole("button", { name: "Need an idea?" })).toHaveAttribute("aria-expanded", "true");
          expect(screen.getByRole("button", { name: words.ask })).toBeVisible();
        });

        it("says who can help with a clean-up tip, with no example", async () => {
          renderWrite({ route: "/Write/s1", mine: stuck({ tip: { id: "readAloud", text: "Read it out loud." } as unknown as NonNullable<OwnSentence["tip"]> }) });
          await box();
          expect(document.getElementById("show-more")).toHaveTextContent("Stuck? That’s OK.Read it out loud to someone.");
          expect(screen.queryByText("See one done")).not.toBeInTheDocument();
        });

        it.each(["capitals", "checkWriting"])("says to look together for what can't be heard (%s)", async (id) => {
          renderWrite({ route: "/Write/s1", mine: stuck({ tip: { id, text: "Start with a capital letter." } as unknown as NonNullable<OwnSentence["tip"]> }) });
          await box();
          expect(document.getElementById("show-more")).toHaveTextContent("Stuck? That’s OK.Ask someone to look at it with you.");
        });

        it("has no example for an allusion, whose tip lists the names", async () => {
          const list = tells(12);
          list[0] = { ...list[0], technique: "allusion" };
          renderWrite({ route: "/Write/s1", mine: stuck(), tellList: list });
          await box();
          expect(document.getElementById("show-more")).toBeNull();
          expect(screen.getByRole("button", { name: "What’s an allusion?" })).toBeVisible();
        });

        it.each([
          ["sent back once or twice", stuck({ moreHelp: undefined })],
          ["being checked again", stuck({ toRedo: false })],
        ])("isn't there for one %s", async (_name, mine) => {
          renderWrite({ route: "/Write/s1", mine });
          await box();
          expect(document.getElementById("show-more")).toBeNull();
        });
      });

      it("doesn't praise the very words that came back, typed again or not", async () => {
        const user = userEvent.setup();
        renderWrite({ route: "/Write/s1", mine: back(), coach: false });
        const input = await box();
        const noPraise = () => {
          expect(screen.getByText(/Make a change, then send it again\./)).toBeInTheDocument();
          expect(bubble()).toHaveTextContent("Let's make it even better!");
          expect(document.querySelector(".paper-write__talk .scribbles")).toHaveAttribute("data-mood", "idle");
          expect(document.body).not.toHaveTextContent(/I can picture it!|Nice and vivid!/);
        };
        noPraise();
        await user.type(input, "x{Backspace}");
        noPraise();
        await user.clear(input);
        await user.type(input, "The trees were frozen and my breath made a cloud.");
        expect(bubble()).toHaveTextContent("I can picture it!");
      });

      it("keeps the calm words on one that may tell of harm, changed or not", async () => {
        const user = userEvent.setup();
        renderWrite({ route: "/Write/s1", mine: back({ show: "My dad hit me and I hid in my closet all night." }), coach: false });
        const input = await box();
        expect(document.body).toHaveTextContent("You can send it any time.");
        expect(bubble()).toHaveTextContent("Thank you for writing this.");
        await user.type(input, "x{Backspace}");
        expect(bubble()).toHaveTextContent("Thank you for writing this. Press Ask Scribbles when you're ready.");
        expect(document.body).toHaveTextContent("You can send it any time.");
      });

      it.each([
        ["with no tip", back({ tip: undefined })],
        ["in the gallery, with praise", back({ toRedo: false, approved: true, tip: { id: "great", text: "Great picture! Keep painting with words." } })],
        ["being checked", back({ toRedo: false })],
      ])("shows none on a sentence %s", async (_name, mine) => {
        renderWrite({ route: "/Write/s1", mine });
        await box();
        expect(screen.queryByText("Scribbles’ tip")).not.toBeInTheDocument();
      });

      it("stands beside the saved sentence while the box holds other words, then above the box", async () => {
        const user = userEvent.setup();
        window.sessionStorage.setItem(tabDraftKey("g-ada", "s1"), "Something else I tried.");
        renderWrite({ route: "/Write/s1", mine: back() });
        await box();
        const left = screen.getByRole("group", { name: "The box has words you didn't send last time." });
        expect(screen.getByLabelText("Now show it")).toHaveAccessibleDescription(
          new RegExp(`Your saved sentence: “${show}” Scribbles’ tip: Check`)
        );
        expect(left).toHaveTextContent(`Your saved sentence: “${show}”Scribbles’ tip: ${tip.text}`);
        expect(document.querySelector(".paper-write__tip")).toBeNull();
        await user.click(screen.getByRole("button", { name: "Start from my saved sentence" }));
        expect(document.querySelector(".paper-write__tip")).toHaveTextContent(tip.text);
      });
    });

    it("saving sends the change, then says Scribbles is checking", async () => {
      const user = userEvent.setup();
      const mine = shows(2);
      mine[1].toRedo = true;
      const { saves } = renderWrite({ route: "/Write/s2", mine });

      const input = await box();
      expect(bubble()).toHaveTextContent(/even better/);
      await user.clear(input);
      await user.type(input, "Better 2");
      await user.click(sendButton());

      await screen.findByRole("heading", { name: "Scribbles is checking!" });
      expect(saves()).toHaveLength(1);
      expect(saves()[0].method).toBe("patch");
      // The server puts it back to waiting to be checked
      expect(JSON.parse(saves()[0].data)).toEqual({ from: "g-ada", _id: "s2", title: "day2", show: "Better 2" });
      expect(screen.getByText("Better 2")).toBeInTheDocument();
    });

    it("warns that changing a sentence in the gallery sends it back to Scribbles", async () => {
      const mine = shows(2);
      mine[0].approved = true;
      renderWrite({ route: "/Write/s1", mine });

      await box();
      expect(screen.getByText(/leaves the gallery, and its likes start over/)).toBeInTheDocument();
    });

    // Sending the same words took the sentence out of the gallery and wiped
    // its likes: a press by mistake. Asked, never refused: a sentence sent
    // again can reach a teacher.
    describe("the same words as in the gallery", () => {
      const open = async () => {
        const mine = shows(2);
        mine[0].approved = true;
        const view = renderWrite({ route: "/Write/s1", mine });
        await userEvent.type(await box(), "  ");
        await userEvent.click(sendButton());
        return view;
      };
      const keep = () => screen.queryByRole("button", { name: "Keep it in the gallery" });

      it("asks first, and keeping it sends nothing", async () => {
        const { saves } = await open();
        expect(saves()).toHaveLength(0);
        expect(keep()).toHaveFocus();
        expect(keep()).toHaveAccessibleDescription(/didn't change any words/);

        await userEvent.click(keep()!);
        expect(keep()).not.toBeInTheDocument();
        expect(await box()).toHaveFocus();
        expect(saves()).toHaveLength(0);
      });

      it("sends them when the student is sure", async () => {
        const { saves } = await open();
        await userEvent.click(screen.getByRole("button", { name: "Send it again" }));
        await screen.findByRole("heading", { name: "Scribbles is checking!" });
        expect(saves()).toHaveLength(1);
      });

      it("asks again after a failed send and a key press, with no old problem beside it", async () => {
        const mine = shows(2);
        mine[0].approved = true;
        const { saves } = renderWrite({ route: "/Write/s1", mine, save: () => "offline" });
        await box();
        await userEvent.click(sendButton());
        await userEvent.click(screen.getByRole("button", { name: "Send it again" }));
        await screen.findByRole("alert");
        // (That button is gone: the keyboard is on the one to press next)
        expect(sendButton()).toHaveFocus();
        await userEvent.type(await box(), "!{Backspace}");
        await userEvent.click(sendButton());
        expect(keep()).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(saves()).toHaveLength(1);
      });

      it("stops asking once they change a word, and sends that at once", async () => {
        const { saves } = await open();
        await userEvent.type(await box(), "!");
        expect(keep()).not.toBeInTheDocument();
        await userEvent.click(sendButton());
        await screen.findByRole("heading", { name: "Scribbles is checking!" });
        expect(saves()).toHaveLength(1);
      });

      it.each([["waiting", {}], ["sent back", { toRedo: true }]])("never asks about one that is %s", async (_name, state) => {
        const mine = shows(2);
        Object.assign(mine[0], state);
        const { saves } = renderWrite({ route: "/Write/s1", mine });
        await box();
        await userEvent.click(sendButton());
        await screen.findByRole("heading", { name: "Scribbles is checking!" });
        expect(saves()).toHaveLength(1);
      });
    });

    it("doesn't warn for a sentence that isn't in the gallery", async () => {
      renderWrite({ route: "/Write/s1", mine: shows(2) });

      await box();
      expect(screen.queryByText(/leaves the gallery/)).not.toBeInTheDocument();
    });

    it("an address for a sentence that isn't the student's says so", async () => {
      renderWrite({ route: "/Write/nope", mine: shows(2) });

      expect(await screen.findByText(/couldn't find that sentence/i)).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("link", { name: "My sentences" })).toHaveAttribute("href", "/MySentences")
      );
    });
  });
});

// A kid's page (spec/SPEC-family-sign-up.md): a session that runs out never
// costs a kid their sentence
describe("Write, for a kid", () => {
  const otter = { id: "kid-1", firstName: "Brave Otter", lastName: "", role: "kid" as const };
  const DRAFT = "showme.draft:kid-1:day3";
  const bodyOf = (config: InternalAxiosRequestConfig) => JSON.parse(String(config.data));
  // The real 401 rule, on the app's own network, for these tests
  let rule: number | undefined;
  const withRule = <T extends { store: Parameters<typeof setupInterceptors>[0] }>(view: T) => {
    rule = setupInterceptors(view.store);
    return view;
  };
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  // This device knows the kid, and their notebook isn't kept private
  const ourDevice = (config: InternalAxiosRequestConfig): Outcome | undefined =>
    config.url === "/auth/device" ? { status: 200, data: { kids: [{ id: "kid-1", name: "Brave Otter", private: false }] } } : undefined;
  afterEach(() => {
    if (rule !== undefined) API.interceptors.response.eject(rule);
    rule = undefined;
  });

  // A pretend server whose session has run out until the kid gets back in
  const ranOut = (kids: { id: string; name: string; private: boolean }[], signIn: Outcome = 200) => {
    let signedIn = false;
    return (config: InternalAxiosRequestConfig): Outcome | undefined => {
      if (config.url === "/auth/device") return { status: 200, data: { kids } };
      if (config.url === "/auth/tap" || config.url === "/auth/kid") {
        if (signIn === 200) signedIn = true;
        return signIn;
      }
      if (config.url === "/MyPage" && config.method !== "get" && !signedIn) return 401;
      return undefined;
    };
  };
  const typeAndSend = async (words = "Leaves crunched under my boots.") => {
    await userEvent.type(await box(), words);
    await userEvent.click(sendButton());
  };

  it("says which kid a new sentence and an edit are from", async () => {
    const first = renderWrite({ student: otter });
    await typeAndSend();
    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(bodyOf(first.saves()[0]).from).toBe("kid-1");
    first.unmount();

    const second = renderWrite({ student: otter, route: "/Write/s1" });
    await typeAndSend(" More.");
    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(bodyOf(second.saves()[0])).toMatchObject({ from: "kid-1", title: "day1" });
  });

  it("is calm from the start when kept words may tell of harm", async () => {
    window.localStorage.setItem(DRAFT, "My dad hit me and I hid in the dark closet");
    renderWrite({ student: otter });
    expect(await box()).toHaveValue("My dad hit me and I hid in the dark closet");
    expect(document.querySelector(".paper-bubble")).toHaveTextContent("Thank you for writing this.");
    expect(document.getElementById("show-count")).toHaveTextContent("11 words · You can send it any time.");
  });

  it("says which Google student a save is from too", async () => {
    const { saves } = renderWrite();
    await typeAndSend();
    await screen.findByRole("heading", { name: "Scribbles is checking!" });

    expect(bodyOf(saves()[0]).from).toBe("g-ada");
  });

  it("keeps what the kid typed on their family's device until it is saved, through a closed page", async () => {
    const first = renderWrite({ student: otter, save: () => "offline", extra: ourDevice });
    await waitFor(() => expect(first.requests.some((config) => config.url === "/auth/device")).toBe(true));
    await userEvent.type(await box(), "Half a thought");
    expect(window.localStorage.getItem(DRAFT)).toBe("Half a thought");
    first.unmount();
    // The tab was closed: the browser empties what was kept for the tab
    window.sessionStorage.clear();

    renderWrite({ student: otter, extra: ourDevice });
    expect(await box()).toHaveValue("Half a thought");
    await userEvent.type(await box(), ", finished.");
    await userEvent.click(sendButton());
    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(window.localStorage.getItem(DRAFT)).toBeNull();
    expect(window.sessionStorage.getItem(DRAFT)).toBeNull();
  });

  // A school or library computer, a notebook kept private, or a device that
  // can't be asked: nothing a kid typed outlives the tab
  it.each<[string, Outcome]>([
    ["a device that doesn't know the kid", { status: 200, data: { kids: [] } }],
    ["a kid whose notebook is kept private", { status: 200, data: { kids: [{ id: "kid-1", name: "Brave Otter", private: true }] } }],
    ["a device that knows only another kid", { status: 200, data: { kids: [{ id: "kid-2", name: "Calm Heron", private: false }] } }],
    ["a device list that can't be loaded", "offline"],
  ])("keeps the words only for the open tab on %s", async (_name, device) => {
    const first = renderWrite({
      student: otter,
      save: () => "offline",
      extra: (config) => (config.url === "/auth/device" ? device : undefined),
    });
    await waitFor(() => expect(first.requests.some((config) => config.url === "/auth/device")).toBe(true));
    await userEvent.type(await box(), "Half a thought");

    // (Nothing but the mark that the device knows a kid: deviceMark.ts)
    expect(Object.keys(window.localStorage).filter((key) => key !== "showme.knowsAKid")).toEqual([]);
    expect(window.sessionStorage.getItem(DRAFT)).toBe("Half a thought");
    first.unmount();

    // A reload in the same tab still has them
    renderWrite({ student: otter });
    expect(await box()).toHaveValue("Half a thought");
  });

  it("keeps an edit apart from a new sentence, and each kid's words apart", async () => {
    window.localStorage.setItem("showme.draft:kid-1:s1", "My edit, not saved");
    window.localStorage.setItem("showme.draft:kid-2:day3", "Another kid's words");
    renderWrite({ student: otter });

    expect(await box()).toHaveValue("");
  });

  // An edit that opens on words left from an earlier try
  describe("an edit that opens on words not sent last time", () => {
    const EDIT = "showme.draft:kid-1:s1";
    const NAME = "The box has words you didn't send last time.";
    const notice = () => screen.queryByRole("group", { name: NAME });
    // The line a screen reader hears after a pick
    const said = () => screen.getAllByRole("status").find((line) => line.id === "show-said")!;
    const openEdit = async (left: string | null = "My edit, not sent") => {
      if (left !== null) window.sessionStorage.setItem(EDIT, left);
      renderWrite({ student: otter, route: "/Write/s1" });
      return box();
    };

    it("says so above the box, shows the saved sentence, and offers both", async () => {
      const field = await openEdit();

      expect(field).toHaveValue("My edit, not sent");
      const group = notice()!;
      expect(within(group).getByText("Your saved sentence: “Show 1”")).toBeInTheDocument();
      const buttons = within(group).getAllByRole("button");
      expect(buttons.map((button) => button.textContent)).toEqual(["Keep these words", "Start from my saved sentence"]);
      buttons.forEach((button) => expect(button).toHaveAttribute("type", "button"));
      expect(group.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(said()).toBeEmptyDOMElement();
      expect(field).not.toHaveFocus();
      // Someone who jumps straight to the box hears the line too
      expect(field).toHaveAccessibleDescription(new RegExp(`^${NAME} \\d+ words`));
    });

    it("keeps the words on Keep these words", async () => {
      const field = await openEdit();
      // The notice goes and the page slides up: the box is kept on screen
      const intoView = vi.fn();
      field.scrollIntoView = intoView;
      await userEvent.click(screen.getByRole("button", { name: "Keep these words" }));
      expect(intoView).toHaveBeenCalledTimes(1);

      expect(notice()).not.toBeInTheDocument();
      expect(field).toHaveValue("My edit, not sent");
      expect(field).toHaveFocus();
      expect(said()).toHaveTextContent("These words stay.");
      // New letters go on the end, and the line heard is then taken back
      await userEvent.keyboard("!");
      expect(field).toHaveValue("My edit, not sent!");
      expect(said()).toBeEmptyDOMElement();
      expect(window.sessionStorage.getItem(EDIT)).toBe("My edit, not sent!");
    });

    it("puts the saved sentence in the box on Start from my saved sentence", async () => {
      window.localStorage.setItem(EDIT, "My edit, not sent");
      const field = await openEdit();
      await userEvent.click(screen.getByRole("button", { name: "Start from my saved sentence" }));

      expect(notice()).not.toBeInTheDocument();
      expect(field).toHaveValue("Show 1");
      expect(field).toHaveFocus();
      expect(said()).toHaveTextContent("Your saved sentence is in the box.");
      expect(window.sessionStorage.getItem(EDIT)).toBeNull();
      expect(window.localStorage.getItem(EDIT)).toBeNull();
    });

    it("leaves Scribbles' line for a sent-back sentence as it was, on Start from my saved sentence", async () => {
      window.sessionStorage.setItem(EDIT, "My edit, not sent");
      renderWrite({ student: otter, route: "/Write/s1", mine: [{ ...shows(1)[0], toRedo: true }] });
      await box();
      const before = bubble().textContent;

      await userEvent.click(screen.getByRole("button", { name: "Start from my saved sentence" }));

      expect(await box()).toHaveValue("Show 1");
      expect(bubble().textContent).toBe(before);
    });

    it("takes the first key press as keeping the words", async () => {
      const field = await openEdit();
      await userEvent.type(field, "!");

      expect(notice()).not.toBeInTheDocument();
      expect(field).toHaveValue("My edit, not sent!");
      expect(said()).toBeEmptyDOMElement();
    });

    it.each([
      ["the words are the saved sentence", "  Show 1 "],
      ["the box was left empty", "  "],
      ["nothing was left", null],
    ])("says nothing when %s, and typing never makes it appear", async (_name, left) => {
      const field = await openEdit(left);
      expect(notice()).not.toBeInTheDocument();

      await userEvent.type(field, " and more");
      expect(window.sessionStorage.getItem(EDIT)).toContain("and more");
      expect(field).toHaveAccessibleDescription(/^\d+ words/);
      expect(notice()).not.toBeInTheDocument();
    });

    it("says nothing on a new sentence that opens on words left before", async () => {
      window.sessionStorage.setItem(DRAFT, "Half a thought");
      renderWrite({ student: otter });

      expect(await box()).toHaveValue("Half a thought");
      expect(notice()).not.toBeInTheDocument();
    });
  });

  it("saves with nothing asked when the hour ran out on a device that knows the kid", async () => {
    const { requests } = withRule(
      renderWrite({ student: otter, extra: ranOut([{ id: "kid-1", name: "Brave Otter", private: false }]) })
    );
    await typeAndSend();

    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(requests.filter((config) => config.url === "/auth/tap").map(bodyOf)).toEqual([{ kidId: "kid-1" }]);
    expect(screen.queryByLabelText("Secret words")).not.toBeInTheDocument();
  });

  it("asks a private kid for their secret words, keeps their sentence, then saves it", async () => {
    const { requests, saves } = withRule(
      renderWrite({ student: otter, extra: ranOut([{ id: "kid-1", name: "Brave Otter", private: true }]) })
    );
    await typeAndSend();

    expect(await screen.findByText("Your words are safe here. Type your secret words to keep going.")).toBeInTheDocument();
    expect(await box()).toHaveValue("Leaves crunched under my boots.");
    // Still signed in on the page: nothing was thrown away
    expect(screen.queryByText("Sign in to write your own sentences.")).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Secret words"), "red kite river");
    await userEvent.click(screen.getByRole("button", { name: "Keep going" }));

    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(requests.filter((config) => config.url === "/auth/tap").map(bodyOf)).toEqual([
      { kidId: "kid-1", secret: "red kite river" },
    ]);
    expect(saves()).toHaveLength(2);
    expect(bodyOf(saves()[1]).show).toBe("Leaves crunched under my boots.");
  });

  // The yes to "Send it again" is for those words only, and lasts while the
  // kid types their secret words
  describe("the gallery's own words, when the hour ran out", () => {
    const mine = () => shows(2).map((sentence, i) => ({ ...sentence, approved: i === 0 }));
    const openOne = async () => {
      const view = withRule(
        renderWrite({ route: "/Write/s1", mine: mine(), student: otter, extra: ranOut([{ id: "kid-1", name: "Brave Otter", private: true }]) })
      );
      await box();
      return view;
    };
    const question = () => screen.queryByRole("button", { name: "Send it again" });
    const sayWords = async () => {
      await userEvent.type(await screen.findByLabelText("Secret words"), "red kite river");
      await userEvent.click(screen.getByRole("button", { name: "Keep going" }));
    };

    it("asks once, not again after the secret words", async () => {
      const { saves } = await openOne();
      await userEvent.click(sendButton());
      await userEvent.click(question()!);
      await sayWords();
      expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
      expect(saves()).toHaveLength(2);
    });

    it("asks when the words went back to the gallery's own before the secret words", async () => {
      const { saves } = await openOne();
      await userEvent.type(await box(), "!");
      await userEvent.click(sendButton());
      await screen.findByLabelText("Secret words");
      await userEvent.type(await box(), "{Backspace}");
      await sayWords();
      await waitFor(() => expect(question()).toBeInTheDocument());
      expect(screen.queryByLabelText("Secret words")).not.toBeInTheDocument();
      expect(saves()).toHaveLength(1);

      await userEvent.click(screen.getByRole("button", { name: "Keep it in the gallery" }));
      expect(question()).not.toBeInTheDocument();
      expect(saves()).toHaveLength(1);
    });
  });

  it("takes no typing in the sentence while their secret words are checked", async () => {
    let release!: () => void;
    const checked = new Promise<void>((resolve) => (release = resolve));
    const outcome = ranOut([{ id: "kid-1", name: "Brave Otter", private: true }]);
    const { saves } = withRule(
      renderWrite({
        student: otter,
        extra: (config) =>
          config.url === "/auth/tap" ? checked.then(() => outcome(config) ?? 200) : outcome(config),
      })
    );
    await typeAndSend();
    await userEvent.type(await screen.findByLabelText("Secret words"), "red kite river");
    // Until then the sentence can still be changed
    await userEvent.type(await box(), " Crunch!");
    await userEvent.click(screen.getByRole("button", { name: "Keep going" }));
    await userEvent.type(await box(), " Too late");

    expect(await box()).toHaveValue("Leaves crunched under my boots. Crunch!");
    release();
    expect(await screen.findByRole("heading", { name: "Scribbles is checking!" })).toBeInTheDocument();
    expect(bodyOf(saves()[1]).show).toBe("Leaves crunched under my boots. Crunch!");
  });

  it("sends nothing for a kid who left while their secret words were checked, and ends that session", async () => {
    const calm = { id: "kid-2", firstName: "Calm Heron", lastName: "", role: "kid" as const };
    const page: { store?: ReturnType<typeof renderWrite>["store"] } = {};
    const outcome = ranOut([{ id: "kid-1", name: "Brave Otter", private: true }]);
    const view = withRule(
      renderWrite({
        student: otter,
        extra: (config) => {
          if (config.url === "/auth/tap") {
            page.store?.dispatch({ type: "LOGOUT" });
            page.store?.dispatch({ type: "FIND_USER", payload: calm });
          }
          return outcome(config);
        },
      })
    );
    page.store = view.store;
    await typeAndSend();
    await userEvent.type(await screen.findByLabelText("Secret words"), "red kite river");
    await userEvent.click(screen.getByRole("button", { name: "Keep going" }));

    await waitFor(() => expect(view.requests.some((config) => config.url === "/Logout")).toBe(true));
    expect(view.saves()).toHaveLength(1);
    expect(view.store.getState().user.id).toBe("kid-2");
    // The next kid's list, as the server has it
    expect(view.store.getState().usersentences.map(({ show }) => show)).not.toContain("Leaves crunched under my boots.");
  });

  it("says why wrong secret words were refused, and keeps the sentence", async () => {
    const line = "Those aren't the right words. Try again, or ask your grown-up.";
    withRule(
      renderWrite({
        student: otter,
        extra: ranOut([{ id: "kid-1", name: "Brave Otter", private: true }], { status: 401, data: { message: line, waitSeconds: 5 } }),
      })
    );
    await typeAndSend();
    await userEvent.type(await screen.findByLabelText("Secret words"), "not my words");
    await userEvent.click(screen.getByRole("button", { name: "Keep going" }));

    expect(await screen.findByText(`${line} You can try again in 5 seconds.`)).toHaveAttribute("role", "alert");
    expect(await box()).toHaveValue("Leaves crunched under my boots.");
    expect(window.sessionStorage.getItem(DRAFT)).toBe("Leaves crunched under my boots.");
  });

  it("says the family is paused, and takes the box away, when the words meet a pause", async () => {
    const line = "Writing is paused for now. Ask your grown-up.";
    withRule(
      renderWrite({
        student: otter,
        extra: ranOut([{ id: "kid-1", name: "Brave Otter", private: true }], { status: 403, data: { message: line, paused: true } }),
      })
    );
    await typeAndSend();
    await userEvent.type(await screen.findByLabelText("Secret words"), "red kite river");
    await userEvent.click(screen.getByRole("button", { name: "Keep going" }));

    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.queryByLabelText("Secret words")).not.toBeInTheDocument();
    expect(await box()).toHaveValue("Leaves crunched under my boots.");
  });

  it("asks for a slip sign-in on a device that doesn't know the kid, once the page has no code", async () => {
    const openLogin = vi.fn();
    const requests: InternalAxiosRequestConfig[] = [];
    const answer = ranOut([]);
    withRule(
      renderWithApp(
        <OpenLoginContext.Provider value={openLogin}>
          <Write />
        </OpenLoginContext.Provider>,
        {
          state: {
            user: otter,
            tellsentences: tells(12),
            usersentences: [],
            features: { senseHighlights: false, senseCoach: true, classCodes: true },
          },
          respond: (config) => {
            requests.push(config);
            const own = answer(config);
            if (own !== undefined) return own;
            if (config.url === "/MyPage") return { status: 200, data: shows(2) };
            return 200;
          },
        }
      )
    );
    await typeAndSend();

    expect(await screen.findByText("Your words are safe here. Sign in with your badge to keep going.")).toBeInTheDocument();
    expect(await box()).toHaveValue("Leaves crunched under my boots.");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(openLogin).toHaveBeenCalledWith("slip");
    expect(requests.some((config) => config.url === "/auth/kid" || config.url === "/auth/tap")).toBe(false);
  });

  it("tells a kid whose sign-in was ended on purpose to ask their grown-up, and keeps their words", async () => {
    const { requests } = withRule(
      renderWrite({
        student: otter,
        extra: (config) =>
          config.url === "/MyPage" && config.method !== "get"
            ? { status: 401, data: { message: "Unauthorized", ended: true } }
            : undefined,
      })
    );
    await typeAndSend();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ask your grown-up to get you back in. Your words are safe here."
    );
    expect(await box()).toHaveValue("Leaves crunched under my boots.");
    expect(window.sessionStorage.getItem(DRAFT)).toBe("Leaves crunched under my boots.");
    expect(screen.queryByLabelText("Secret words")).not.toBeInTheDocument();
    expect(requests.some((config) => config.url === "/auth/tap")).toBe(false);
  });
});

// A student who signs in with Google (or a teacher): their unsent words stay
// in the tab, never for good (drafts.ts)
describe("Write, for a Google student", () => {
  beforeEach(() => window.localStorage.clear());

  it.each([
    ["a new sentence", "/Write", "Half a thought"],
    ["an edit", "/Write/s1", "Show 1, and more"],
  ])("brings back the words of %s, kept only in this tab", async (_name, route, words) => {
    const first = renderWrite({ route });
    await userEvent.clear(await box());
    await userEvent.type(await box(), words);
    expect(Object.keys(window.localStorage)).toEqual([]);
    expect(first.requests.some((config) => config.url === "/auth/device")).toBe(false);
    first.unmount();

    renderWrite({ route });
    expect(await box()).toHaveValue(words);
  });

  it("says an edit opened on words not sent last time, and can go back to the saved sentence", async () => {
    const first = renderWrite({ route: "/Write/s1" });
    await userEvent.type(await box(), ", and more");
    first.unmount();

    renderWrite({ route: "/Write/s1" });
    expect(await screen.findByRole("group", { name: "The box has words you didn't send last time." })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start from my saved sentence" }));
    expect(await box()).toHaveValue("Show 1");
    expect(Object.keys(window.sessionStorage)).toEqual([]);
  });

  it("lets go of them once the sentence is saved", async () => {
    renderWrite();
    await userEvent.type(await box(), "Leaves crunched under my boots.");
    await userEvent.click(sendButton());
    await screen.findByRole("heading", { name: "Scribbles is checking!" });
    expect(Object.keys(window.sessionStorage)).toEqual([]);
  });

  it("keeps the words that are being sent, until a failed send gives them back", async () => {
    const first = renderWrite({ route: "/Write/s1" });
    await userEvent.type(await box(), ", and more");
    first.unmount();

    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    renderWrite({ route: "/Write/s1", save: () => held });
    await box();
    await userEvent.click(sendButton());
    const startAgain = () => screen.getByRole("button", { name: "Start from my saved sentence" });
    expect(startAgain()).toBeDisabled();
    await userEvent.click(startAgain());

    release("offline");
    await screen.findByRole("alert");
    expect(await box()).toHaveValue("Show 1, and more");
    expect(readDraft(tabDraftKey("g-ada", "s1"))).toBe("Show 1, and more");
    expect(startAgain()).toBeEnabled();
  });

  it("leaves no cut-off draft behind when the browser ran out of room while they typed", async () => {
    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (value.length > 10) throw new Error("full");
      real.call(this, key, value);
    });
    try {
      renderWrite({ route: "/Write/s1" });
      await userEvent.type(await box(), " and lots more");
      expect(readDraft(tabDraftKey("g-ada", "s1"))).toBe("Show 1 and");
      await userEvent.click(sendButton());
      await screen.findByRole("heading", { name: "Scribbles is checking!" });
      expect(readDraft(tabDraftKey("g-ada", "s1"))).toBeNull();
    } finally {
      full.mockRestore();
    }
  });

  it("keeps newer words typed on a page opened again while the send was on its way", async () => {
    let release!: (outcome: Outcome) => void;
    const held = new Promise<Outcome>((resolve) => (release = resolve));
    const first = renderWrite({ route: "/Write/s1", save: () => held });
    await userEvent.type(await box(), " first");
    await userEvent.click(sendButton());
    first.unmount();

    renderWrite({ route: "/Write/s1" });
    await userEvent.type(await box(), " and newer");
    await act(async () => release({ status: 200, data: { ...shows(1)[0], show: "Show 1 first" } }));
    await waitFor(() => expect(first.store.getState().usersentences[0]?.show).toBe("Show 1 first"));

    expect(readDraft(tabDraftKey("g-ada", "s1"))).toBe("Show 1 first and newer");
  });

  it("never shows them to another student", async () => {
    const first = renderWrite();
    await userEvent.type(await box(), "Half a thought");
    first.unmount();

    renderWrite({ student: { ...ada, id: "g-ben", firstName: "Ben" } });
    expect(await box()).toHaveValue("");
  });

  it("is calm from the start when kept words may tell of harm", async () => {
    const first = renderWrite();
    await userEvent.type(await box(), "My dad hit me and I hid in the dark closet");
    first.unmount();

    renderWrite();
    expect(await box()).toHaveValue("My dad hit me and I hid in the dark closet");
    expect(bubble()).toHaveTextContent("Thank you for writing this.");
  });

  it("still writes and sends where the browser keeps nothing", async () => {
    const blocked = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      const { saves } = renderWrite();
      await userEvent.type(await box(), "Leaves crunched under my boots.");
      await userEvent.click(sendButton());
      await screen.findByRole("heading", { name: "Scribbles is checking!" });
      expect(saves()).toHaveLength(1);
    } finally {
      blocked.mockRestore();
    }
  });
});

// An emptied edit has nothing worth bringing back: the saved sentence shows
it.each([
  ["a kid", { id: "kid-1", firstName: "Brave Otter", lastName: "", role: "kid" as const }],
  ["a Google student", ada],
])("opens %s's edit on the saved sentence after they emptied it and left", async (_name, student) => {
  window.localStorage.clear();
  const first = renderWrite({ route: "/Write/s1", student });
  await userEvent.clear(await box());
  expect(await box()).toHaveValue("");
  first.unmount();

  renderWrite({ route: "/Write/s1", student });
  expect(await box()).toHaveValue("Show 1");
  expect(screen.queryByText("The box has words you didn't send last time.")).not.toBeInTheDocument();
});
