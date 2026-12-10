import type { AppAction } from "./types";

// The site key of the sign-up step's "are you a person" check (Cloudflare
// Turnstile), which the backend sends with the features when family sign-up
// is on and it can check (backend/controllers/turnstile.ts). Not a secret.
// None until the backend says so: then the sign-up step is shut.
const KEY = /^[0-9]x[0-9A-Za-z_-]{16,100}$/;

const signUpCheckKey = (key: string | null = null, action: AppAction): string | null => {
  switch (action.type) {
    case "FETCH_FEATURES": {
      const sent: unknown = (action.payload as { signUpCheckKey?: unknown } | undefined)?.signUpCheckKey;
      return typeof sent === "string" && KEY.test(sent) ? sent : null;
    }
    default:
      return key;
  }
};

export default signUpCheckKey;
