// Google's sign-in script, loaded only when someone is about to sign in
// with Google: never on a page a kid is just reading or writing on. Asked
// for once; later calls get the same answer.
const SRC = "https://accounts.google.com/gsi/client";

let loading: Promise<void> | undefined;

export const loadGoogle = (): Promise<void> => {
  // Already here (or a test's pretend one)
  if (typeof window.google?.accounts?.id !== "undefined") return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Let a later press try again
      loading = undefined;
      script.remove();
      reject(new Error("Google's sign-in script didn't load"));
    };
    document.head.appendChild(script);
  });
  return loading;
};
