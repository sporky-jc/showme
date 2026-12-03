import { randomUUID } from "node:crypto";

// Kids who sign in with a class code have no Google account, so the app
// makes their id. Every one starts with this, so a kid's id can never be
// mistaken for a Google account's (all digits) or a test account's ("test-",
// config/testAccounts.ts).
export const KID_ID_PREFIX = "kid-";
export const isKidAccount = (id: string | undefined) =>
  id?.startsWith(KID_ID_PREFIX) ?? false;
// A new kid's id: random, so it says nothing about the kid
export const newKidId = () => `${KID_ID_PREFIX}${randomUUID()}`;
