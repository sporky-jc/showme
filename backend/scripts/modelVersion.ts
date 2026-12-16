// The model's exact version from Ollama's tag list (/api/tags), for
// collect-answers.ts: answers from an unknown version can't be told apart
// from another version's (tasks/collect-known-digest-plan.md)

export type Tags = { models?: { name: string; digest?: unknown }[] };

// Cut, then quoted (a newline shows as \n, so it can't start a log line)
const shown = (value: string) => JSON.stringify(value.length > 57 ? `${value.slice(0, 57)}…` : value);
const STOP = "Nothing was asked, so no answers from an unknown version are saved.";

// Ollama's digest: 64 lowercase hex characters, the same test as
// unknownVersions (reviewer/eval/softenCheck.ts)
export const modelVersion = (tags: Tags, model: string): { digest: string } | { stop: string } => {
  const models = tags.models ?? [];
  const found = models.find((m) => m.name === model || m.name === `${model}:latest`);
  if (!found) {
    const listed = models.slice(0, 10).map((m) => shown(m.name)).join(", ") || "none";
    return { stop: `Ollama has no model called ${shown(model)} (it lists: ${listed}). ${STOP}` };
  }
  const { digest } = found;
  if (typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest)) {
    const version = typeof digest === "string" ? shown(digest) : "none";
    return { stop: `Ollama lists ${shown(found.name)}, but its version (${version}) isn't the 64-character kind. ${STOP}` };
  }
  return { digest };
};

// Ollama's model list, or one plain line on why it can't be read. Fixed
// words only: never the server's text or a parse error, and the address's
// origin alone (no user name or password)
type Get = (address: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown): value is Tags =>
  isObject(value) &&
  (value.models === undefined || (Array.isArray(value.models) && value.models.every((m) => isObject(m) && typeof m.name === "string")));

export const readTags = async (url: string, get: Get = fetch): Promise<{ tags: Tags } | { stop: string }> => {
  const base = url.replace(/\/+$/, "");
  const address = URL.canParse(base) ? new URL(base) : undefined;
  if (!address || !/^https?:$/.test(address.protocol)) {
    return { stop: "Could not read Ollama's model list: LOCAL_AI_URL isn't a web address. Nothing was asked." };
  }
  // fetch won't send these, so it would fail before asking anyone
  if (address.username || address.password) {
    return { stop: "Could not read Ollama's model list: LOCAL_AI_URL has a user name or password in it, which can't be sent. Nothing was asked." };
  }
  const stop = (why: string) => ({ stop: `Could not read Ollama's model list at ${shown(address.origin)} (${why}). Nothing was asked.` });
  let answer: Awaited<ReturnType<Get>>;
  try {
    answer = await get(`${base}/api/tags`);
  } catch (error) {
    const code = (error as { cause?: { code?: unknown } }).cause?.code;
    return stop(typeof code === "string" ? `no answer (${shown(code)})` : "no answer");
  }
  if (!answer.ok) return stop(`it answered ${Number(answer.status)}`);
  let text: string;
  try {
    text = await answer.text();
  } catch {
    return stop("the answer was cut off");
  }
  let tags: unknown;
  try {
    tags = JSON.parse(text);
  } catch {
    return stop("the answer isn't JSON");
  }
  return isList(tags) ? { tags } : stop("it isn't a model list");
};
