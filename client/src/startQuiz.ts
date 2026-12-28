import type { TellSet } from "./api/types";

// The starting quiz (pages/Quiz.tsx): it suggests which set to start at. The
// owner approved these words (tasks/start-quiz.json; startQuiz.test.ts keeps
// the two the same). None of them copies a refresher's example.
export interface Question {
  about: string;
  q: string;
  line?: string; // the sentence it asks about
  choices: readonly string[];
  answer: number; // which choice is right, from 0
}

// The first three are what Starter teaches, the last three what Stretch does.
// None asks about metaphors or allusions: Leap teaches those, and there is no
// higher set to send anyone to.
export const QUESTIONS: readonly Question[] = [
  {
    about: "showing",
    q: "Which one shows instead of tells?",
    choices: [
      "The soup was much too hot to eat.",
      "Steam from the soup fogged my glasses.",
      "I ate a big bowl of soup for lunch today.",
    ],
    answer: 1,
  },
  {
    about: "senses",
    q: "Which word names a sound?",
    line: "The snake hissed under the orange blanket.",
    choices: [
      "orange",
      "blanket",
      "hissed",
    ],
    answer: 2,
  },
  {
    about: "simile",
    q: "Which one is a simile?",
    choices: [
      "The kitten was as soft as a cloud.",
      "The kitten was tiny, gray and very sleepy.",
      "The kitten chased a long piece of string.",
    ],
    answer: 0,
  },
  {
    about: "hyperbole",
    q: "Which one is hyperbole?",
    choices: [
      "My shoes are old, gray and full of holes.",
      "My shoes got wet in the rain again today.",
      "My shoes are older than the dinosaurs.",
    ],
    answer: 2,
  },
  {
    about: "personification",
    q: "Which one is personification?",
    choices: [
      "The hungry mailbox swallowed my letter.",
      "The mailbox was old, green and a bit rusty.",
      "I put three letters in the mailbox today.",
    ],
    answer: 0,
  },
  {
    about: "alliteration",
    q: "Which one uses alliteration?",
    choices: [
      "Penny left for school early today.",
      "Penny packed purple pencils.",
      "Penny has a new red backpack.",
    ],
    answer: 1,
  },
];
const PART = 3;

// The set these answers point to, or undefined while there is more to ask.
// `right`: whether each answer so far was right ("I'm not sure" isn't).
export const suggestSet = (right: readonly boolean[]): TellSet | undefined => {
  if (right.length < PART) return undefined;
  // Showing is what the whole app is for: without it, or with nothing else,
  // they begin at the beginning, and the quiz stops there
  const [showing, ...others] = right.slice(0, PART);
  if (!showing || !others.some(Boolean)) return "beginner";
  if (right.length < QUESTIONS.length) return undefined;
  return right.slice(PART).every(Boolean) ? "advanced" : "intermediate";
};
