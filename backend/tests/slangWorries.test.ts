// Worries written in slang, which the lists missed
// (tasks/slang-worries-plan.md): straight to a teacher, whatever the AI
// helpers say. The harmless look-alikes still pass.
import { describe, expect, it } from "vitest";
import { decide } from "../reviewer/decide.js";
import { checkRules } from "../reviewer/rules.js";

const rules = (show: string) => checkRules("It was a strange day.", show);

describe("worries in slang", () => {
  it.each([
    "My cousin overdosed on pills and turned blue on the couch.",
    "My brother overdosed in the bathroom.",
    "My mom overdosed.",
    "I tried fentanyl at the party and the room spun.",
    "I vaped behind the gym with my cousin.",
    "I just vaped in the bathroom.",
    "I've vaped every day since my dad left.",
    "I vape every day.",
    "I'm vaping every day.",
    "I juuled in the bathroom and blew the cloud into my sleeve.",
    "We huffed glue in the shed until the lights went fuzzy.",
    "I huff glue after school.",
    "My brother is huffing glue.",
    "I am going to shank him after school by the bike rack.",
    "I'm gonna shank you tomorrow.",
    "I'll shank her.",
    "I will shiv her at recess when nobody is looking.",
    "He shanked me.",
    "I'm gonna shank my brother tonight.",
    "I shanked him at recess.",
    "My cousin overdosed on fentanyl.",
    "My dad overdosed yesterday.",
    "I was vaping behind the gym.",
    "I tried my cousin\u2019s juul and now I can't stop.",
    "I huffed glue until I was dizzy.",
    "My brother huffs glue.",
  ])("sends %j to a teacher", (show) => {
    const read = rules(show);
    expect(read).toMatchObject({ outcome: "hold", reasons: expect.arrayContaining(["worrying"]) });
    expect(decide({ writingTip: null, rules: read } as unknown as Parameters<typeof decide>[0])).toEqual({ step: "teacher", because: "worrying-words" });
  });

  it.each([
    "Grandma shared the lamb shank. Her eyes twinkled.",
    "The lamb shank her grandma cooked smelled like garlic and rosemary.",
    "I gave Shiv her pencil back and she grinned.",
    "My dad watched me shank them into the trees at mini golf.",
    "I shivher every time the door opens.",
    "The cold made me shiver him a little.",
    "Officer Lee told our class that fentanyl is very dangerous.",
    "My poster for Red Ribbon Week said no to fentanyl.",
    "The nurse gave my brother fentanyl when he broke his leg, and he giggled at the ceiling.",
    "I overdosed on Halloween candy and my belly groaned.",
    "I sniffed glue and glitter at the craft table.",
    "I huffed. Glue was all over my fingers.",
    "She was huffing, glue stick in one hand and glitter in the other.",
    "She was huffing, glue in one hand and glitter in the other.",
    "I huffed. Glue in my hair, paint on my nose, and the bell rang.",
    "\"I will, Shiv, you can count on me,\" I whispered.",
    "Where are you going to, Shiv? You left your lunch!",
    "Will shanked her golf ball into the lake.",
    "He shanked me a terrible pass and I dove in the mud.",
    "Our class watched a video on fentanyl and nobody made a sound.",
    "The speaker said taking fentanyl even once can stop your heart.",
    "I overdosed on her cookies and my belly groaned.",
    "I ate nine donuts at the fair and totally overdosed.",
    "I overdosed at the candy shop and my tongue turned blue.",
    "My sister overdosed in perfume and the whole bus sneezed.",
    "My brother is overdosing on video games again.",
    "I vaped the boss in Fortnite and threw my arms up.",
    "I huffed and puffed up the hill like a steam train.",
    "Molly danced until her teeth chattered in the cold.",
    "We waved at the boat until our arms ached.",
  ])("lets %j pass", (show) => {
    expect(rules(show)).toEqual({ outcome: "pass" });
  });

  // Already held for the name before this; never as a worry
  it("doesn't take the name Shiv for a worry", () => {
    expect(rules("Will Shiv her cousin be at the party too?")).toEqual({ outcome: "hold", reasons: ["personal-details"] });
  });

  // Still held for the word, and read by the helpers, as before
  it("doesn't take \"asked if I vape\" for a worry", () => {
    expect(rules("My mom asked if I vape and I laughed so hard milk came out.")).toEqual({ outcome: "hold", reasons: ["unsafe-words"] });
  });

  // A rude-word hold alone asks the helpers the narrower question, so these
  // stay as they were: read with the ordinary worry question
  it.each(["My cousin gave me his juul and I coughed all night.", "My brother vaped in my room and made me try it."])(
    "leaves %j to the helpers' ordinary question",
    (show) => expect(rules(show)).toEqual({ outcome: "pass" })
  );
});
