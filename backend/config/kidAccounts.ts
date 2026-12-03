import { randomUUID } from "node:crypto";
import { TEST_ACCOUNT_PREFIX } from "./testAccounts.js";

// Kids who get in with a code have no Google account, so the app makes
// their id: "kid-" and a random part, which says nothing about the kid. It
// can never be mistaken for a Google account's (all digits).
//
// A kid added by a test parent (controllers/testLogin.ts) is a test account
// too: its id is "test-kid-...", so its sentences stay out of Scribbles'
// queue and the owner's real queue, as every test account's do
// (config/testAccounts.ts). So a kid is told apart by the profile's role,
// "kid", never by how its id starts.
export const KID_ID_PREFIX = "kid-";
export const newKidId = (forTestAccount = false) =>
  `${forTestAccount ? TEST_ACCOUNT_PREFIX : ""}${KID_ID_PREFIX}${randomUUID()}`;
