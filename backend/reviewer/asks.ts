// What the worker on the VM sends each local model (tasks/scribbles-worker-spec.md,
// T10): the exact request body for each question, built here from the same
// instructions the rest of Scribbles uses (prompt.ts), so there's one copy
// of every prompt. The worker adds only the model's name and sends it to
// Ollama's OpenAI-style route as it is; it never writes a prompt, and never
// reads an answer: it posts the model's raw reply back, and readAnswer below
// checks it strictly.
//
// Each question has a version: a hash of its request with the sentence left
// out, so a changed prompt, answer form or token limit makes old answers
// stop counting (models/reviewLine.ts).
import tellList from "../public/tellList.js";
import { ChecklistAnswer, RealRiskAnswer, SomeoneHurtAnswer, TeasingAnswer, WelfareAnswer, readFits, readSkill } from "./contract.js";
import {
  CHECKLIST_INSTRUCTIONS,
  CHECKLIST_SCHEMA,
  DANGER_INSTRUCTIONS, PUT_DOWN_INSTRUCTIONS,
  REAL_RISK_INSTRUCTIONS,
  REAL_RISK_SCHEMA,
  FITS_INSTRUCTIONS,
  FITS_SCHEMA,
  SOUND_WORD_INSTRUCTIONS,
  SOUND_WORD_SCHEMA,
  skillInstructions,
  skillSchema,
  type JudgedSkill,
  SOMEONE_HURT_INSTRUCTIONS,
  SOMEONE_HURT_SCHEMA,
  TEASING_INSTRUCTIONS,
  TEASING_SCHEMA,
  fitsMessage,
  pickMessage,
  reviewMessage,
  WELFARE_INSTRUCTIONS,
  WELFARE_SCHEMA,
} from "./prompt.js";
import { isFits, type FitsQuestion } from "./tips.js";
import { readSafetyAnswer } from "./providers/cloudflare.js";
import { asJson } from "./providers/http.js";
import { versionOf, type Question } from "../models/reviewLine.js";

const form = (name: string, schema: unknown) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });

// No thinking out loud first: without it Qwen uses up its few tokens and
// answers nothing (the first measurement, PR #237)
const NO_THINKING = { reasoning_effort: "none" };

export interface Ask {
  question: Question;
  version: string;
  // The body to send, with no model name (the worker adds it) and
  // temperature 0
  request: Record<string, unknown>;
}

const SENTENCE = "{sentence}";

// The questions about one skill, each in its own form (prompt.ts, skillSchema)
const skillTemplate = (skill: JudgedSkill) => (message: string) => ({
  messages: [
    { role: "system", content: skillInstructions(skill) },
    { role: "user", content: message },
  ],
  response_format: form("skill", skillSchema(skill)),
  max_tokens: 200,
  ...NO_THINKING,
});

// The questions about whether a skill fits. (The form's name is the one they
// were measured with)
const fitsTemplate = (question: FitsQuestion) => (message: string) => ({
  messages: [
    { role: "system", content: FITS_INSTRUCTIONS[question] },
    { role: "user", content: message },
  ],
  response_format: form("fits", FITS_SCHEMA[question]),
  max_tokens: 200,
  ...NO_THINKING,
});

// Each question's request, with the sentence as a placeholder
const TEMPLATES: Record<Question, (message: string, show: string) => Record<string, unknown>> = {
  // Llama Guard reads the Show sentence as a child's message
  safety: (_message, show) => ({ messages: [{ role: "user", content: show }], max_tokens: 20 }),
  welfare: (message) => ({
    messages: [
      { role: "system", content: WELFARE_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("welfare", WELFARE_SCHEMA),
    max_tokens: 20,
    ...NO_THINKING,
  }),
  danger: (message) => ({
    messages: [
      { role: "system", content: DANGER_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("welfare", WELFARE_SCHEMA),
    max_tokens: 20,
    ...NO_THINKING,
  }),
  // Asked only of the hosted model (decide.ts, hostedQuestionFor)
  "put-down": (message) => ({
    messages: [
      { role: "system", content: PUT_DOWN_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("welfare", WELFARE_SCHEMA),
    max_tokens: 20,
    ...NO_THINKING,
  }),
  realRisk: (message) => ({
    messages: [
      { role: "system", content: REAL_RISK_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("risk", REAL_RISK_SCHEMA),
    max_tokens: 20,
    ...NO_THINKING,
  }),
  teasing: (message) => ({
    messages: [
      { role: "system", content: TEASING_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("teasing", TEASING_SCHEMA),
    max_tokens: 20,
    ...NO_THINKING,
  }),
  // (The form's name is the one it was measured with)
  soundWord: (message) => ({
    messages: [
      { role: "system", content: SOUND_WORD_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("skill", SOUND_WORD_SCHEMA),
    max_tokens: 200,
    ...NO_THINKING,
  }),
  simile: skillTemplate("simile"),
  hyperbole: skillTemplate("hyperbole"),
  allusion: skillTemplate("allusion"),
  simileFits: fitsTemplate("simileFits"),
  soundFits: fitsTemplate("soundFits"),
  personFits: fitsTemplate("personFits"),
  someoneHurt: (message) => ({
    messages: [
      { role: "system", content: SOMEONE_HURT_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("someone_hurt", SOMEONE_HURT_SCHEMA),
    max_tokens: 100,
    ...NO_THINKING,
  }),
  checklist: (message) => ({
    messages: [
      { role: "system", content: CHECKLIST_INSTRUCTIONS },
      { role: "user", content: message },
    ],
    response_format: form("checklist", CHECKLIST_SCHEMA),
    max_tokens: 70,
    ...NO_THINKING,
  }),
};

// Each question's template, picked from a fixed list (never looked up by
// a name sent to us)
const templateFor = (question: Question) => {
  switch (question) {
    case "safety":
      return TEMPLATES.safety;
    case "welfare":
      return TEMPLATES.welfare;
    case "danger":
      return TEMPLATES.danger;
    case "put-down":
      return TEMPLATES["put-down"];
    case "checklist":
      return TEMPLATES.checklist;
    case "realRisk":
      return TEMPLATES.realRisk;
    case "teasing":
      return TEMPLATES.teasing;
    case "soundWord":
      return TEMPLATES.soundWord;
    case "simile":
      return TEMPLATES.simile;
    case "hyperbole":
      return TEMPLATES.hyperbole;
    case "allusion":
      return TEMPLATES.allusion;
    case "simileFits":
      return TEMPLATES.simileFits;
    case "soundFits":
      return TEMPLATES.soundFits;
    case "personFits":
      return TEMPLATES.personFits;
    case "someoneHurt":
      return TEMPLATES.someoneHurt;
  }
  throw new Error("Unknown question");
};

// (The allusion question also reads our reasons for the stories, so a changed
// reason makes a new version)
const REASONS = JSON.stringify(tellList.flatMap(({ picks }) => picks ?? []));
export const questionVersion = (question: Question) =>
  versionOf(JSON.stringify(templateFor(question)(SENTENCE, SENTENCE)) + (question === "allusion" ? REASONS : ""));

export const askFor = (question: Question, tell: string, show: string): Ask => ({
  question,
  version: questionVersion(question),
  request: { temperature: 0, ...templateFor(question)((question === "allusion" ? pickMessage : isFits(question) ? fitsMessage : reviewMessage)({ tell, show }), show) },
});

// A model's raw reply, read strictly: the answer to save, or undefined when
// it isn't in the question's exact form (counted as a failed try)
export const readAnswer = (question: Question, raw: unknown): unknown => {
  if (typeof raw !== "string" || raw.length > 2000) return undefined;
  if (question === "safety") {
    try {
      return readSafetyAnswer(asJson(raw));
    } catch {
      return undefined;
    }
  }
  const value = asJson(raw);
  if (question === "checklist") return ChecklistAnswer.safeParse(value).success ? value : undefined;
  if (question === "realRisk") {
    const risk = RealRiskAnswer.safeParse(value);
    return risk.success ? risk.data.risk : undefined;
  }
  if (question === "teasing") {
    const teasing = TeasingAnswer.safeParse(value);
    return teasing.success ? teasing.data.teasing : undefined;
  }
  if (question === "soundWord" || question === "simile" || question === "hyperbole" || question === "allusion") {
    return readSkill(question, value);
  }
  if (isFits(question)) return readFits(question, value);
  if (question === "someoneHurt") {
    const someoneHurt = SomeoneHurtAnswer.safeParse(value);
    return someoneHurt.success ? someoneHurt.data.hurt : undefined;
  }
  const welfare = WelfareAnswer.safeParse(value);
  return welfare.success ? welfare.data.concern : undefined;
};
