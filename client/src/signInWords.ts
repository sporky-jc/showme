// What a sign-in that didn't work says, in the pop-up (pages/Login.tsx) and
// under the names on the home page (components/HomeNames.tsx)

export const FAILED = "That didn't work. Check your internet connection, then try again.";
export const COULDNT_OPEN =
  "You're signed in, but we couldn't open your page. Try again. If it still won't open, check your internet connection.";

// Whether it refused because the kid's family is paused: nothing the kid
// typed was wrong
export const refusedAsPaused = (error: unknown) =>
  (error as { response?: { data?: { paused?: unknown } } } | null)?.response?.data?.paused === true;
export const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;

// What our backend said when it refused a sign-in, or the plain line
export const whyRefused = (error: unknown) => {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  return typeof message === "string" && message ? message : FAILED;
};
