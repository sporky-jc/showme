// Cloudflare's "are you a person" script (Turnstile), loaded only on the
// sign-up step, once the grown-up has ticked the box: never on a page a kid
// reads or writes on. Asked for once; later calls get the same answer.
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<void> | undefined;

export const loadTurnstile = (): Promise<void> => {
  // Already here (or a test's pretend one)
  if (typeof window.turnstile !== "undefined") return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    const failed = () => {
      // Let a later press try again
      loading = undefined;
      script.remove();
      reject(new Error("The check's script didn't load"));
    };
    // Loaded, but it left nothing to call (some blockers do that): the
    // same as not loading
    script.onload = () => (typeof window.turnstile === "undefined" ? failed() : resolve());
    script.onerror = failed;
    document.head.appendChild(script);
  });
  return loading;
};
