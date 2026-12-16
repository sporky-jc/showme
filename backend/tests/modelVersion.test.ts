import { describe, expect, it } from "vitest";
import { modelVersion } from "../scripts/modelVersion.js";

// collect-answers.ts asks nothing unless Ollama gives the model's exact
// version (tasks/collect-known-digest-plan.md)
const HEX = "0123456789abcdef".repeat(4);
const STOP = "Nothing was asked, so no answers from an unknown version are saved.";

describe("the model version collecting answers takes", () => {
  it("finds a full version under the exact name, or the name with :latest", () => {
    expect(modelVersion({ models: [{ name: "llama3:8b", digest: "x" }, { name: "gemma4:e4b", digest: HEX }] }, "gemma4:e4b")).toEqual({ digest: HEX });
    expect(modelVersion({ models: [{ name: "gemma4:latest", digest: HEX }] }, "gemma4")).toEqual({ digest: HEX });
  });

  it("stops when Ollama has no model by that name, and says what it has", () => {
    expect(modelVersion({ models: [{ name: "llama3:8b", digest: HEX }] }, "gemma4:e4b")).toEqual({
      stop: `Ollama has no model called "gemma4:e4b" (it lists: "llama3:8b"). ${STOP}`,
    });
    expect(modelVersion({ models: [] }, "gemma4:e4b")).toEqual({ stop: `Ollama has no model called "gemma4:e4b" (it lists: none). ${STOP}` });
    expect(modelVersion({}, "gemma4:e4b")).toEqual({ stop: `Ollama has no model called "gemma4:e4b" (it lists: none). ${STOP}` });
  });

  it.each([
    ["unknown", "unknown", '"unknown"'],
    ["empty", "", '""'],
    ["uppercase", HEX.toUpperCase(), JSON.stringify(HEX.toUpperCase())],
    ["a sha256: prefix", `sha256:${HEX}`, JSON.stringify(`sha256:${HEX}`)],
    ["63 characters", HEX.slice(1), JSON.stringify(HEX.slice(1))],
    ["65 characters", `${HEX}0`, JSON.stringify(`${HEX}0`)],
    ["a trailing newline", `${HEX}\n`, JSON.stringify(`${HEX}\n`)],
    ["no digest", undefined, "none"],
    ["not text", 12, "none"],
  ])("stops on a listed model whose version is %s", (_, digest, shown) => {
    const result = modelVersion({ models: [{ name: "gemma4:e4b", digest } as never] }, "gemma4:e4b");
    expect(result).toEqual({ stop: `Ollama lists "gemma4:e4b", but its version (${shown.slice(0, 60)}) isn't the 64-character kind. ${STOP}` });
  });

  it("shows a newline in a name as \\n, and cuts long names and lists", () => {
    const odd = modelVersion({ models: [{ name: "a\n::warning::b", digest: HEX }] }, "x\ny");
    expect("stop" in odd && odd.stop).toBe(`Ollama has no model called "x\\ny" (it lists: "a\\n::warning::b"). ${STOP}`);
    expect("stop" in odd && odd.stop.includes("\n")).toBe(false);

    const many = modelVersion({ models: Array.from({ length: 12 }, (_, i) => ({ name: `m${i}${"z".repeat(100)}`, digest: HEX })) }, "gemma4:e4b");
    const listed = "stop" in many ? (many.stop.match(/\(it lists: (.*)\)\. /)?.[1] ?? "") : "";
    expect(listed.split(", ")).toHaveLength(10);
    expect(listed.split(", ").every((name) => name.length === 60)).toBe(true);
  });
});
