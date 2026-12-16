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
