// Things the code uses that TypeScript can't find out about on its own

interface ImportMetaEnv {
  // The app's id for Google's sign-in button. Set in Netlify's environment
  // variables (and in .env for local development), not in the code.
  readonly VITE_GOOGLE_CLIENT_ID: string;
  // "on" only in builds for previews and the staging site (netlify.toml)
  readonly VITE_TESTER_LOGIN?: string;
}

// Cloudflare's "are you a person" widget (turnstileScript.ts): the few
// parts of it the sign-up step uses
interface Turnstile {
  render: (
    box: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: "light";
      size: "normal" | "compact";
      retry: "never";
      "refresh-expired": "auto";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => boolean;
    }
  ) => string | null | undefined;
  reset: (widget: string) => void;
  remove: (widget: string) => void;
}
declare const turnstile: Turnstile;

interface Window {
  turnstile?: Turnstile;
  // Requests the script in index.html starts before the app's code has
  // downloaded, by API address (see vite.config.ts and src/api/index.ts)
  earlyRequests?: Record<string, Promise<Response>>;
  // For a student's own requests among them: whose login started each
  earlyRequestsFor?: Record<string, string>;
}
