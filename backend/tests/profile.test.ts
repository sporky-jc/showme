import { afterEach, describe, expect, it } from "vitest";
import Profile, { EMAIL_INDEX, ID_INDEX, OLD_EMAIL_INDEX, prepareProfiles } from "../models/profile.js";
import { newKidId } from "../config/kidAccounts.js";
import { isTestAccount } from "../config/testAccounts.js";

// Everything a new profile needs apart from its Google account id
const student = { firstName: "Ada", email: "ada@example.com" };

describe("Profile model", () => {
  // The app finds a student's profile by their Google account id and puts it
  // in their login token. A profile saved without one used to get the
  // made-up id "test" instead, so it belonged to no Google account.
  it.each([
    ["no Google account id", {}],
    ["an empty Google account id", { id: "" }],
  ])("refuses to save a profile with %s", async (_, fields) => {
    await expect(Profile.create({ ...student, ...fields })).rejects.toThrow(
      "Path `id` is required"
    );
    expect(await Profile.countDocuments()).toBe(0);
  });

  it("saves a profile with the Google account id it was given", async () => {
    await Profile.create({ ...student, id: "google-user-1" });

    expect(await Profile.countDocuments({ id: "google-user-1" })).toBe(1);
  });
});

describe("Profiles without an email (kids who sign in with a class code)", () => {
  it("saves any number of profiles with no email", async () => {
    await Profile.init();
    await Profile.create({ id: newKidId(), firstName: "Brave Otter", role: "kid" });
    await Profile.create({ id: newKidId(), firstName: "Quiet Fox", role: "kid" });

    expect(await Profile.countDocuments({ email: { $exists: false } })).toBe(2);
  });

  it("still refuses a second profile with the same email", async () => {
    await Profile.init();
    await Profile.create({ ...student, id: "google-user-1" });

    await expect(Profile.create({ ...student, id: "google-user-2" })).rejects.toThrow("duplicate key");
  });

  it("refuses a role that isn't on the list", async () => {
    await expect(Profile.create({ ...student, id: "google-user-1", role: "owner" as never })).rejects.toThrow("role");
  });
});

describe("One profile for each id", () => {
  it("refuses a second profile with the same id", async () => {
    await Profile.createIndexes();
    await Profile.create({ id: "kid-1", firstName: "Brave Otter", role: "kid" });

    await expect(Profile.create({ id: "kid-1", firstName: "Quiet Fox", role: "kid" })).rejects.toThrow("duplicate key");
    expect(await Profile.countDocuments()).toBe(1);
  });
});

describe("Kid ids", () => {
  it("are app-made, and never a Google account's", () => {
    const id = newKidId();

    expect(id).toMatch(/^kid-[0-9a-f-]{36}$/);
    expect(isTestAccount(id)).toBe(false);
    expect(newKidId()).not.toBe(id);
  });

  it("are a test account's when a test parent adds the kid", () => {
    const id = newKidId(true);

    expect(id).toMatch(/^test-kid-[0-9a-f-]{36}$/);
    expect(isTestAccount(id)).toBe(true);
  });
});

describe("prepareProfiles (run each time a server starts)", () => {
  // Some of these take an index off: put it back for whatever runs next
  afterEach(async () => {
    await Profile.deleteMany({});
    await Profile.createIndexes();
  });
  const indexNames = async () => (await Profile.collection.indexes()).map((index) => index.name);
  // The database as it was before: the old email index, and no roles
  const oldDatabase = async () => {
    await Profile.init();
    await Profile.collection.dropIndex(EMAIL_INDEX);
    await Profile.collection.createIndex({ email: 1 }, { unique: true, background: true });
    await Profile.collection.insertMany([
      { id: "111", firstName: "Ada", email: "ada@example.com", isAdmin: false },
      { id: "222", firstName: "Grace", email: "grace@example.com", isAdmin: true },
    ]);
  };

  it("replaces the old email index, so more than one profile can have no email", async () => {
    await oldDatabase();
    await Profile.collection.insertOne({ id: "kid-1", firstName: "Brave Otter" });
    await expect(Profile.collection.insertOne({ id: "kid-2", firstName: "Quiet Fox" })).rejects.toThrow("duplicate key");

    await prepareProfiles();

    const names = await indexNames();
    expect(names).toContain(EMAIL_INDEX);
    expect(names).not.toContain(OLD_EMAIL_INDEX);
    await Profile.collection.insertOne({ id: "kid-2", firstName: "Quiet Fox" });
    // An email taken back out leaves no "null" email behind to clash
    await Profile.updateMany({ id: { $in: ["111", "222"] } }, { $unset: { email: 1 } });
    await expect(
      Profile.collection.insertOne({ id: "333", firstName: "Imposter", email: "ada@example.com" })
    ).resolves.toBeTruthy();
    await expect(
      Profile.collection.insertOne({ id: "444", firstName: "Imposter", email: "ada@example.com" })
    ).rejects.toThrow("duplicate key");
  });

  it("builds the id index on a database from before it", async () => {
    await oldDatabase();
    await Profile.collection.dropIndex(ID_INDEX).catch(() => {});

    await prepareProfiles();

    expect(await indexNames()).toContain(ID_INDEX);
    await expect(Profile.collection.insertOne({ id: "111", firstName: "Imposter" })).rejects.toThrow("duplicate key");
  });

  // Not so on either database (the contract check counts them), but a
  // server must still start
  it("still gives roles and the email index when two old profiles share an id, and says the id index failed", async () => {
    await oldDatabase();
    await Profile.collection.dropIndex(ID_INDEX).catch(() => {});
    await Profile.collection.insertOne({ id: "111", firstName: "Twin" });

    await expect(prepareProfiles()).rejects.toThrow("duplicate key");

    expect(await Profile.countDocuments({ role: { $exists: false } })).toBe(0);
    const names = await indexNames();
    expect(names).toContain(EMAIL_INDEX);
    expect(names).not.toContain(OLD_EMAIL_INDEX);
    expect(names).not.toContain(ID_INDEX);
    expect(await Profile.countDocuments({ id: "111" })).toBe(2);
  });

  it("gives old profiles a role and keeps everything else they have", async () => {
    await oldDatabase();
    const before = await Profile.find({}, { role: 0 }).sort({ id: 1 }).lean();

    await prepareProfiles();

    expect(await Profile.find({}, { id: 1, role: 1, _id: 0 }).sort({ id: 1 }).lean()).toEqual([
      { id: "111", role: "googleStudent" },
      { id: "222", role: "grownUp" },
    ]);
    expect(await Profile.find({}, { role: 0 }).sort({ id: 1 }).lean()).toEqual(before);
  });

  it("changes nothing when run again, and never a role already set", async () => {
    await oldDatabase();
    await prepareProfiles();
    await Profile.create({ id: newKidId(), firstName: "Brave Otter", role: "kid" });
    await Profile.updateOne({ id: "111" }, { $set: { isAdmin: true } });
    const before = await Profile.find().sort({ id: 1 }).lean();
    const indexes = await indexNames();

    await Promise.all([prepareProfiles(), prepareProfiles()]);

    expect(await Profile.find().sort({ id: 1 }).lean()).toEqual(before);
    expect(await indexNames()).toEqual(indexes);
  });
});
