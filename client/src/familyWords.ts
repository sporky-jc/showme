// Words My kids (pages/MyKids.tsx) and its start panel
// (components/StartPanel.tsx) both use.

export const FAILED = "That didn't work. Check your internet connection, then press the button again.";
// A refusal (409: a full family, a paused one) carries the server's own words.
// Not theirs (any more): someone else signed in here, or the kid is gone.
export const whyFailed = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
  return response?.status === 409 && typeof response.data?.message === "string"
    ? `${response.data.message}.`
    : response?.status === 403 || response?.status === 404
      ? "That didn't work. Reload this page, then try again."
      : FAILED;
};

// A code in two groups of four, as it is printed on a badge
export const inGroups = (code: string) => code.replace(/(.{4})(?=.)/g, "$1 ");
// A code read out one letter at a time
export const spelled = (code: string) => code.split("").join(" ");

// Kids' names as one line: "Mia", "Mia and Leo", "Mia, Leo and Ava"
export const together = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
