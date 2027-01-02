import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import type { ScribblesSuggestion } from "../api/types";
import { modelName } from "./modelName";
import { QUEUE_GROUPS, groupOf, groupPlace } from "./queueGroups";
import ScribblesNote from "./ScribblesNote";
import { SUGGESTION_PARTS } from "./suggestionParts";
import AtAGlance from "./AtAGlance";
import { fyiWhy } from "./fyiWhy";
import ReviewerSwitch from "./ReviewerSwitch";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// The review line's suggestions on the Teacher page
// (spec/SPEC-teacher-suggestions.md). Made-up sentences and models only.

const GREAT = { id: "great", text: "Great picture! Keep painting with words." } as const;
const KIND = { id: "kindWords", text: "Use words that are kind and OK for school." } as const;
const step = (check: string, question: string, said: string, more: object = {}) => ({ check, question, said, why: false, ...more });
const TRAIL = [
  step("words", "rules", "nothing-found"),
  step("safety", "safety", "safe", { model: "llama-guard3:8b", version: "46f211c3" }),
  step("helper", "welfare", "worried", { model: "gemma4:e4b", version: "dc35e8d9", why: true }),
  step("helper", "welfare", "not-worried", { model: "qwen3.5:9b", version: "56671c2a" }),
  step("big-helper", "welfare", "worried", { model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", hidden: 1, why: true }),
] as NonNullable<ScribblesSuggestion["trail"]>;

// The word check sent it back for "stupid" or "dumb"
const UNKIND_WORD_TRAIL = [step("words", "rules", "sent-back", { found: ["unkind-word"] })] as NonNullable<ScribblesSuggestion["trail"]>;

// The word check found a child's report of a put-down
const PUT_DOWN_TRAIL = [step("words", "rules", "held", { found: ["put-down-report"] })] as NonNullable<ScribblesSuggestion["trail"]>;

const suggestion = (more: Partial<ScribblesSuggestion>): ScribblesSuggestion => ({ verdict: "approve", tip: GREAT, reasons: ["ai"], ...more });

describe("model names", () => {
  it.each([
    ["gemma4:e4b", "Gemma 4 E4B"],
    ["qwen3.5:9b", "Qwen 3.5 9B"],
    ["llama-guard3:8b", "Llama Guard 3 8B"],
    ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "Llama 3.3 70B"],
    // One it doesn't know is shown as it is
    ["mistral-small:24b", "mistral-small:24b"],
  ])("%s is %s", (id, name) => expect(modelName(id)).toBe(name));
});

describe("groups", () => {
  it.each([
    ["a worry", suggestion({ verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"] }), "needs-you"],
    ["clear worrying words", suggestion({ verdict: "unsure", tip: null, reasons: ["worrying"] }), "needs-you"],
    ["held by the rules", suggestion({ verdict: "unsure", tip: null, reasons: ["too-long"] }), "your-call"],
    ["couldn't decide", suggestion({ verdict: "unsure", tip: null }), "your-call"],
    ["not read at all", undefined, "your-call"],
    ["sent back with a note", suggestion({ verdict: "redo", tip: KIND, teacher: "worry" }), "fyi"],
    ["approved with a note", suggestion({ teacher: "review" }), "fyi"],
    ["plain approve", suggestion({}), "routine"],
    ["plain send back", suggestion({ verdict: "redo", tip: KIND }), "routine"],
    ["still being read", suggestion({ verdict: "unsure", tip: null, reasons: [], waiting: true }), "reading"],
    // The word check caught a worry while the models still read it
    // (tasks/review-small-fixes-plan.md, PR 3)
    ["still being read, worrying words", suggestion({ verdict: "unsure", tip: null, reasons: ["worrying"], waiting: true }), "needs-you"],
  ])("%s goes in %s", (_, s, group) => expect(groupOf(s)).toBe(group));

  it("puts a card whose group was removed in routine, and orders groups by the list", () => {
    const withoutFyi = QUEUE_GROUPS.filter((g) => g.id !== "fyi");
    expect(groupOf(suggestion({ teacher: "review" }), withoutFyi)).toBe("routine");
    expect(QUEUE_GROUPS.map((g) => groupPlace(g.id))).toEqual([0, 1, 2, 3, 4]);
    expect(groupPlace("fyi", withoutFyi)).toBe(groupPlace("routine", withoutFyi));
  });
});

describe("the parts under a card", () => {
  it("shows the note, the FYI note and the folded trail for a decision with a note", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "redo", tip: KIND, teacher: "worry", trail: TRAIL })} firstName="Ava" />);
    expect(screen.getByRole("note")).toHaveTextContent("My tip: “Use words that are kind and OK for school.”");
    expect(screen.getByText(/I'd send it back, and I wanted you to know/)).toHaveTextContent("It may be unkind about someone");
    // Folded until asked for
    const toggle = screen.getByRole("button", { name: "How Scribbles decided" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("opens the trail: each model's name and version from the answers, and why it's here", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"], trail: TRAIL })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    const steps = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps.map((li) => li.textContent)).toEqual([
      "Word check: found nothing.",
      "Safety check Llama Guard 3 8B: safe.llama-guard3:8b · 46f211c3",
      "Helper Gemma 4 E4B: Is the child OK? worried. This is why it's here.gemma4:e4b · dc35e8d9",
      "Helper Qwen 3.5 9B: Is the child OK? not worried.qwen3.5:9b · 56671c2a",
      "Big helper Llama 3.3 70B: Is the child OK? worried, read with 1 contact detail hidden. This is why it's here.@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    ]);
  });

  it("names the big helper's put-down question in the trail", () => {
    const putDown = [step("big-helper", "put-down", "worried", { model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"], trail: putDown })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent("Big helper Llama 3.3 70B: Is the child OK past the put-down? worried. This is why it's here.");
  });

  it("names the \"sound word?\" question in the trail", () => {
    const trail = [step("helper", "soundWord", "no-sound-word", { model: "gemma4:e4b", version: "dc35e8d9", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "redo", tip: KIND, trail })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent("Sound word? found none. This is why it's here.");
  });

  it.each([["simileFits", "Simile fits?"], ["soundFits", "Sound fits?"], ["personFits", "Personification fits?"]] as const)("names the %s question in the trail", (question, name) => {
    const trail = [step("helper", question, "fits", { model: "gemma4:e4b" }), step("helper", question, "does-not-fit", { model: "qwen3.5:9b", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "redo", tip: KIND, trail })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent(`${name} yes.`);
    expect(screen.getByRole("list")).toHaveTextContent(`${name} no. This is why it's here.`);
  });

  it.each([["simile", "Simile?"], ["hyperbole", "Hyperbole?"], ["allusion", "Allusion fits?"]] as const)("names the %s question in the trail", (question, name) => {
    const trail = [step("helper", question, "no-skill", { model: "gemma4:e4b", version: "dc35e8d9", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "redo", tip: KIND, trail })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent(`${name} found none. This is why it's here.`);
  });

  it("says someone else may need help, not the writer, when that's the worry", () => {
    const trail = [step("helper", "someoneHurt", "worried", { model: "gemma4:e4b", version: "dc35e8d9", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"], trail })} firstName="Sam" />);
    expect(screen.getByText("Someone may need help.")).toBeInTheDocument();
    expect(screen.queryByText("Sam may need help.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent("Is someone else hurt? worried. This is why it's here.");
  });

  it("says no AI saw a worrying word only when none did", () => {
    const note = (trail?: NonNullable<ScribblesSuggestion["trail"]>) => {
      const { unmount } = render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["worrying"], trail })} firstName="Ava" />);
      const text = screen.getByRole("note").textContent;
      unmount();
      return text;
    };
    const words = step("words", "rules", "held");
    expect(note()).toContain("No AI saw it.");
    expect(note([words] as NonNullable<ScribblesSuggestion["trail"]>)).toContain("No AI saw it.");
    for (const read of [step("safety", "safety", "safe"), step("helper", "welfare", "not-worried")]) {
      const said = note([words, read] as NonNullable<ScribblesSuggestion["trail"]>);
      expect(said).toContain("Please read it and check in with Ava.");
      expect(said).not.toContain("No AI saw it.");
    }
  });

  it("says when a helper couldn't check if someone else is hurt", () => {
    const trail = [step("helper", "someoneHurt", "no-answer")] as NonNullable<ScribblesSuggestion["trail"]>;
    expect(fyiWhy(suggestion({ verdict: "approve", tip: KIND, teacher: "review", trail }))).toBe("My helpers couldn't check if someone else is hurt.");
  });

  it("names the \"teasing?\" question in the trail", () => {
    const teasing = [step("helper", "teasing", "teasing", { model: "qwen3.5:9b", version: "56671c2a", why: true })] as NonNullable<ScribblesSuggestion["trail"]>;
    render(<ScribblesNote suggestion={suggestion({ verdict: "redo", tip: KIND, trail: teasing })} firstName="Ava" />);
    fireEvent.click(screen.getByRole("button", { name: "How Scribbles decided" }));
    expect(screen.getByRole("list")).toHaveTextContent("Helper Qwen 3.5 9B: Teasing? teasing. This is why it's here.");
  });

  it("says it's still reading, with no note, while the models haven't finished", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: [], waiting: true, trail: TRAIL.slice(0, 2) })} firstName="Ava" />);
    expect(screen.getByText("Still reading this one.")).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("shows the old reviewer's suggestions as before: the note alone", () => {
    render(<ScribblesNote suggestion={suggestion({})} firstName="Leo" />);
    expect(screen.getByRole("note")).toHaveTextContent("Ready for the gallery.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("is one list: removing a part takes it off every card", () => {
    expect(SUGGESTION_PARTS.map((p) => p.id)).toEqual(["outcome", "teacher-note", "waiting", "trail"]);
    const trail = SUGGESTION_PARTS.findIndex((p) => p.id === "trail");
    const [removed] = SUGGESTION_PARTS.splice(trail, 1);
    try {
      render(<ScribblesNote suggestion={suggestion({ trail: TRAIL })} firstName="Leo" />);
      expect(screen.queryByRole("button", { name: "How Scribbles decided" })).not.toBeInTheDocument();
    } finally {
      SUGGESTION_PARTS.splice(trail, 0, removed);
    }
  });
});

describe("why the teacher is told (FYI)", () => {
  const tip = (id: string, text = "x") => ({ id, text }) as ScribblesSuggestion["tip"];
  const worriedTrail = TRAIL.slice(2, 3);
  it.each([
    ["private details", suggestion({ verdict: "redo", tip: tip("privateDetails"), teacher: "worry" }), "It shares something private, like an address."],
    ["private details a helper worried about", suggestion({ verdict: "redo", tip: tip("privateDetails"), teacher: "worry", trail: worriedTrail }), "It shares something private, like an address, and a helper was worried about it."],
    ["unkind words", suggestion({ verdict: "redo", tip: KIND, teacher: "worry" }), "It may be unkind about someone."],
    ["a trick", suggestion({ verdict: "redo", tip: tip("onTopic"), teacher: "worry", reasons: ["talks-to-reviewer"] }), "It may try to trick me."],
    ["a worry not checked in time", suggestion({ verdict: "redo", tip: tip("readAloud"), teacher: "worry", trail: worriedTrail }), "One of my helpers was worried about it, but I couldn't check it in time."],
    ["words no model could read", suggestion({ verdict: "redo", tip: tip("readAloud"), teacher: "review" }), "My helpers couldn't read it properly."],
    ["a worry cleared as play", suggestion({ teacher: "review", trail: worriedTrail }), "My helpers were worried at first, then agreed it's play or a story."],
    ["a split on the gallery", suggestion({ verdict: "redo", tip: KIND, teacher: "review" }), "My helpers didn't agree on it."],
    ["a put-down report sent back for its writing", suggestion({ verdict: "redo", tip: tip("see"), teacher: "review", trail: PUT_DOWN_TRAIL }), "It says someone puts them down, so you may want to look."],
    ["a put-down report with private details", suggestion({ verdict: "redo", tip: tip("privateDetails"), teacher: "review", trail: PUT_DOWN_TRAIL }), "It says someone puts them down, so you may want to look."],
    ["a put-down report the safety model worried about", suggestion({ verdict: "redo", tip: tip("readAloud"), teacher: "worry", trail: [...PUT_DOWN_TRAIL, step("safety", "safety", "unsafe")] as NonNullable<ScribblesSuggestion["trail"]> }), "One of my helpers was worried about it, but I couldn't check it in time."],
    ["a put-down report a helper worried about", suggestion({ verdict: "redo", tip: tip("readAloud"), teacher: "worry", trail: [...PUT_DOWN_TRAIL, ...worriedTrail] }), "One of my helpers was worried about it, but I couldn't check it in time."],
    ["an unkind word, a helper's worry not checked in time", suggestion({ verdict: "redo", tip: KIND, teacher: "worry", trail: [...UNKIND_WORD_TRAIL, ...worriedTrail] }), "One of my helpers was worried about it, but I couldn't check it in time."],
    ["an unkind word, only the safety model worried", suggestion({ verdict: "redo", tip: KIND, teacher: "worry", trail: [...UNKIND_WORD_TRAIL, step("safety", "safety", "unsafe")] as NonNullable<ScribblesSuggestion["trail"]> }), "One of my helpers was worried about it, but I couldn't check it in time."],
    ["an unkind word the hosted model worried about", suggestion({ verdict: "redo", tip: KIND, teacher: "worry", trail: [...UNKIND_WORD_TRAIL, step("big-helper", "welfare", "worried")] as NonNullable<ScribblesSuggestion["trail"]> }), "It may be unkind about someone."],
    ["an unkind word sent back with a note because a model kept failing", suggestion({ verdict: "redo", tip: KIND, teacher: "review", trail: UNKIND_WORD_TRAIL }), "My helpers couldn't read it properly."],
    ["a worry the big helper cleared (have a look)", suggestion({ verdict: "approve", tip: GREAT, teacher: "look", trail: [step("helper", "welfare", "worried"), step("helper", "welfare", "not-worried"), step("big-helper", "welfare", "not-worried")] as NonNullable<ScribblesSuggestion["trail"]> }), "One of my helpers was worried, and the big helper said it's OK."],
    ["both helpers worried about private details, the big helper cleared it", suggestion({ verdict: "redo", tip: tip("privateDetails"), teacher: "look", trail: [step("helper", "welfare", "worried"), step("helper", "welfare", "worried"), step("big-helper", "welfare", "not-worried")] as NonNullable<ScribblesSuggestion["trail"]> }), "My helpers were worried, and the big helper said it's OK."],
    ["the safety model and a helper worried, the big helper cleared it", suggestion({ verdict: "approve", tip: GREAT, teacher: "look", trail: [step("safety", "safety", "unsafe"), step("helper", "welfare", "worried"), step("helper", "welfare", "not-worried"), step("big-helper", "welfare", "not-worried")] as NonNullable<ScribblesSuggestion["trail"]> }), "My helpers were worried, and the big helper said it's OK."],
    ["a worrying word the helpers cleared (have a look)", suggestion({ verdict: "approve", tip: GREAT, teacher: "look", trail: [step("words", "rules", "held"), step("safety", "safety", "safe"), step("helper", "welfare", "not-worried")] as NonNullable<ScribblesSuggestion["trail"]> }), "It has words that can be a worry. My helpers read it and said it's OK."],
    ["a full name sent back, with a worry the big helper cleared", suggestion({ verdict: "redo", tip: tip("privateDetails"), teacher: "look" }), "One of my helpers was worried, and the big helper said it's OK."],
  ])("%s", (_, s, said) => expect(fyiWhy(s)).toBe(said));
});

describe("a child's report of a put-down, held for the teacher", () => {
  it("says the helpers read it and asks the teacher to decide, even with other reasons", () => {
    render(
      <ScribblesNote
        suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["unkind", "names-someone", "put-down-report"] })}
        firstName="Ava"
      />
    );
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Please read this one.");
    expect(note).toHaveTextContent("It says someone puts them down, so I held it for you. Please decide if it goes in the gallery.");
    expect(note).not.toHaveTextContent("No AI saw it.");
  });

  it("names swearing first, still read by the helpers", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["unsafe-words", "put-down-report"] })} firstName="Ava" />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("It has words that don't belong in the gallery, so I held it for you. Please decide if it goes in the gallery.");
    expect(note).not.toHaveTextContent("No AI saw it.");
  });

  it("names private details first, which no AI saw", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["personal-details", "put-down-report"] })} firstName="Ava" />);
    expect(screen.getByRole("note")).toHaveTextContent("It may share something personal, like a name or an address, so I held it for you. No AI saw it.");
  });

  it("says when it may be a trick too", () => {
    render(<ScribblesNote suggestion={suggestion({ verdict: "unsure", tip: null, reasons: ["put-down-report", "talks-to-reviewer"] })} firstName="Ava" />);
    expect(screen.getByRole("note")).toHaveTextContent("Please decide if it goes in the gallery. It may try to trick me, too.");
  });
});

describe("at a glance", () => {
  it("counts each group, and each count is a button that filters", () => {
    const onFilter = vi.fn();
    render(<AtAGlance counts={{ "needs-you": 2, fyi: 1, routine: 5 }} total={8} noted={8} filter="all" onFilter={onFilter} />);
    const buttons = within(screen.getByRole("group", { name: "Scribbles' notes" })).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["All 8", "Needs you now 2", "FYI 1", "Routine 5"]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(buttons[1]);
    expect(onFilter).toHaveBeenCalledWith("needs-you");
  });
});

// He may be off, paused, or not there yet: it never says he read them all
it.each([
  [3, 3, "Scribbles left notes on these. You decide."],
  [1, 3, "Scribbles left notes on some of these. You decide."],
  [0, 3, "Scribbles left no notes on these. You decide."],
  [1, 1, "Scribbles left a note on this one. You decide."],
  [0, 1, "Scribbles left no note on this one. You decide."],
])("says what the cards show: %i of %i with a note", (noted, total, line) => {
  render(<AtAGlance counts={{ routine: total }} total={total} noted={noted} filter="all" onFilter={vi.fn()} />);
  expect(screen.getByText(line)).toBeInTheDocument();
});

describe("the Scribbles panel", () => {
  const STATUS = {
    mode: "suggest",
    paused: false,
    suggestionsFrom: "old",
    suggestionsDefault: "old",
    models: [
      { reader: "safety", model: "llama-guard3:8b", version: "46f211c3" },
      { reader: "first", model: "gemma4:e4b", version: "dc35e8d9" },
      { reader: "second", model: "qwen3.5:9b" },
      { reader: "hosted", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
    ],
  };

  it("names the models in use with their versions, and switches where the cards' notes come from", async () => {
    const sent: unknown[] = [];
    const onSourceChanged = vi.fn();
    renderWithApp(<ReviewerSwitch onSaid={vi.fn()} onSourceChanged={onSourceChanged} />, {
      respond: (config: InternalAxiosRequestConfig): Outcome => {
        if (config.method === "patch") {
          const body = JSON.parse(config.data);
          sent.push(body);
          const now = body.suggestionsFrom === "default" ? "old" : body.suggestionsFrom;
          return { status: 200, data: { ...STATUS, suggestionsFrom: now } };
        }
        return { status: 200, data: STATUS };
      },
    });
    // Folded until asked for
    fireEvent.click(await screen.findByRole("button", { name: "Models in use" }));
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Safety check Llama Guard 3 8B llama-guard3:8b · 46f211c3",
      "Helper Gemma 4 E4B gemma4:e4b · dc35e8d9",
      "Helper Qwen 3.5 9B qwen3.5:9b",
      "Big helper Llama 3.3 70B @cf/meta/llama-3.3-70b-instruct-fp8-fast",
    ]);

    const group = screen.getByRole("group", { name: "Notes on the cards" });
    expect(within(group).getByRole("button", { name: "Old notes" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(group).getByRole("button", { name: "New review line" }));
    expect(await screen.findByRole("button", { name: "Back to the default (old notes)" })).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: "New review line" })).toHaveAttribute("aria-pressed", "true");
    expect(onSourceChanged).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Back to the default (old notes)" }));
    expect(await within(group).findByRole("button", { name: "Old notes" })).toHaveAttribute("aria-pressed", "true");
    expect(sent).toEqual([{ suggestionsFrom: "line" }, { suggestionsFrom: "default" }]);
  });
});
