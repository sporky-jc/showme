import { describe, expect, it } from "vitest";
import Profile, { ID_INDEX } from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { checkContract } from "../scripts/contractChecks.js";
import { createSentence, createUser } from "./helpers.js";

// The check behind `npm run check:contract` (scripts/check-contract.ts
// connects, then runs this). It only reads, and prints counts and field
// names, never what is stored.
const run = async () => {
  const lines: string[] = [];
  const fits = await checkContract((line) => lines.push(line));
  return { fits, said: lines.join("\n") };
};

describe("the contract check", () => {
  it("says everything fits, the gallery too, for ordinary sentences", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly.", approved: true });
    await createSentence(ada, { show: "Still waiting." });

    const { fits, said } = await run();

    expect(fits).toBe(true);
    expect(said).toContain("The gallery, as it is sent: 1 fit");
    expect(said).toContain("Everything fits the contract.");
  });

  // The gallery reads sentences without the schema's fill-ins, and fills in
  // a missing date itself (models/gallery.ts): that is no misfit
  it("passes an approved sentence with no stored date, as the gallery now sends it", async () => {
    const ada = await createUser();
    const undated = await createSentence(ada, { approved: true });
    await Sentence.collection.updateOne({ _id: undated._id }, { $unset: { createdAt: "", toRedo: "" } });

    expect((await run()).fits).toBe(true);
  });

  // A saved sense tag naming no real sense, for the sentence's current
  // words. The older checks pass it (they don't read tags); only the
  // gallery, read as the route reads it, can't send it. Checked whatever
  // the owner's switch says: the tags are off by default here.
  it("sees a sentence only the gallery can't send, without printing what is stored", async () => {
    const ada = await createUser();
    const tagged = await createSentence(ada, { show: "Snow crunched under my boots.", approved: true });
    await Sentence.collection.updateOne(
      { _id: tagged._id },
      { $set: { taggedShow: "Snow crunched under my boots.", senseTags: [{ word: "crunched", sense: "sixth" }] } }
    );

    const { fits, said } = await run();

    expect(fits).toBe(false);
    expect(said).toContain("Sentences: 1 fit");
    expect(said).toContain("Sentences shown with their author: 1 fit");
    expect(said).toContain("The gallery, as it is sent: 0 fit, 1 problem");
    expect(said).toContain("senseTags.0.sense");
    expect(said).not.toContain("crunched");
    expect(said).not.toContain("sixth");
  });

  // A database from before the id index (models/profile.ts), where nothing
  // stopped two profiles from holding one id. The index can only be built
  // once this count is 0.
  const beforeTheIndex = async () => {
    await Profile.init();
    await Profile.createIndexes();
    await Profile.collection.dropIndex(ID_INDEX);
  };

  it("counts the ids more than one profile holds, without printing them", async () => {
    await beforeTheIndex();
    const ada = await createUser();
    await createUser({ id: "google-user-2", email: "bea@example.com" });
    await Profile.collection.insertOne({ id: ada.id, firstName: "Twin", role: "googleStudent" });
    await Profile.collection.insertOne({ id: ada.id, firstName: "Triplet", role: "googleStudent" });

    const { said } = await run();

    expect(said).toContain("Ids held by more than one profile: 1");
    expect(said).not.toContain(ada.id);
  });

  it("counts profiles with no id at all as sharing one", async () => {
    await beforeTheIndex();
    await createUser();
    await Profile.collection.insertOne({ firstName: "Nobody", role: "googleStudent" });
    await Profile.collection.insertOne({ firstName: "No one", role: "googleStudent", id: null });

    expect((await run()).said).toContain("Ids held by more than one profile: 1");
  });

  it("says 0 when every profile has an id of its own", async () => {
    await createUser();
    await createUser({ id: "google-user-2", email: "bea@example.com" });

    expect((await run()).said).toContain("Ids held by more than one profile: 0");
  });
});
