import { logger } from "firebase-functions/logger";

// The check that a new grown-up is a person (Cloudflare Turnstile), on
// sign-up only (spec/SPEC-family-sign-up.md). The page shows Cloudflare's
// widget, which hands it a token; the server asks Cloudflare here whether
// that token is good.
//
// Two keys, both from the server's settings (written on a deploy by
// .github/scripts/reviewer-env.sh): the site key, which the page needs and
// isn't a secret, and the secret key, which never leaves the server. There
// is no "off": without both keys, sign-up is shut.

// What a grown-up reads on the sign-up step
export const CHECK_FAILED = "We couldn't check that you are a person. Please try again.";
export const CHECK_LATER = "That didn't work. Please try again in a minute.";
export const SIGN_UP_SHUT = "Sign-up isn't open right now.";

// The name the page gives its check, which Cloudflare hands back: a token
// from a check made for anything else doesn't count
export const CHECK_ACTION = "sign-up";

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const WAIT_MS = 5000;
const KEY = /^[0-9]x[0-9A-Za-z_-]{16,100}$/;

const keys = (env: NodeJS.ProcessEnv = process.env) => {
  const site = env.TURNSTILE_SITE_KEY ?? "";
  const secret = env.TURNSTILE_SECRET_KEY ?? "";
  return KEY.test(site) && KEY.test(secret) ? { site, secret } : null;
};

// The site key for the page (GET /features), or null when the check can't
// run here: both keys or neither, so they always go live together
export const checkSiteKey = (env: NodeJS.ProcessEnv = process.env) => keys(env)?.site ?? null;

// passed: go on. failed: the person's check didn't pass. later: Cloudflare
// didn't answer. shut: this server can't check at all (its keys).
export type Checked = "passed" | "failed" | "later" | "shut";

export const checkPerson = async (token: string | undefined): Promise<Checked> => {
  const mine = keys();
  if (!mine) {
    logger.error("Sign-up is shut: the bot check has no keys", { signUpCheck: "no-keys" });
    return "shut";
  }
  if (!token) return "failed";
  let said: { success?: unknown; action?: unknown; "error-codes"?: unknown } | null;
  try {
    // The token and the secret, and nothing else: no internet address and
    // nothing about the account
    const res = await fetch(VERIFY, {
      method: "POST",
      body: new URLSearchParams({ secret: mine.secret, response: token }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!res.ok) return "later";
    said = (await res.json()) as typeof said;
  } catch {
    return "later";
  }
  // Not an answer at all (JSON, but no object)
  if (typeof said !== "object" || said === null) return "later";
  if (said.success === true) return said.action === CHECK_ACTION ? "passed" : "failed";
  const codes = Array.isArray(said["error-codes"]) ? said["error-codes"].filter((code) => typeof code === "string") : [];
  // The server's own fault, not the person's
  if (codes.includes("invalid-input-secret") || codes.includes("missing-input-secret")) {
    logger.error("Sign-up is shut: Cloudflare refused the bot check's secret key", { signUpCheck: "bad-secret" });
    return "shut";
  }
  if (codes.includes("internal-error")) return "later";
  // Cloudflare's own words for why (a wrong hostname on the widget would
  // show here), and never the token
  logger.warn("A sign-up check failed", { signUpCheck: "failed", codes });
  return "failed";
};
