import { describe, expect, it } from "vitest";
import { modelVersion, readTags } from "../scripts/modelVersion.js";

// collect-answers.ts asks nothing unless Ollama gives the model's exact
// version (tasks/collect-known-digest-plan.md)
const HEX = "0123456789abcdef".repeat(4);
const cut = (value: string) => JSON.stringify(value.length > 57 ? `${value.slice(0, 57)}…` : value);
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
    ["uppercase", HEX.toUpperCase(), cut(HEX.toUpperCase())],
    ["a sha256: prefix", `sha256:${HEX}`, cut(`sha256:${HEX}`)],
    ["63 characters", HEX.slice(1), cut(HEX.slice(1))],
    ["65 characters", `${HEX}0`, cut(`${HEX}0`)],
    ["a trailing newline", `${HEX}\n`, cut(`${HEX}\n`)],
    ["no digest", undefined, "none"],
    ["not text", 12, "none"],
  ])("stops on a listed model whose version is %s", (_, digest, shown) => {
    const result = modelVersion({ models: [{ name: "gemma4:e4b", digest } as never] }, "gemma4:e4b");
    expect(result).toEqual({ stop: `Ollama lists "gemma4:e4b", but its version (${shown}) isn't the 64-character kind. ${STOP}` });
  });

  it("shows a newline in a name as \\n, and cuts long names and lists", () => {
    const odd = modelVersion({ models: [{ name: "a\n::warning::b", digest: HEX }] }, "x\ny");
    expect("stop" in odd && odd.stop).toBe(`Ollama has no model called "x\\ny" (it lists: "a\\n::warning::b"). ${STOP}`);
    expect("stop" in odd && odd.stop.includes("\n")).toBe(false);

    const many = modelVersion({ models: Array.from({ length: 12 }, (_, i) => ({ name: `m${i}${"z".repeat(100)}`, digest: HEX })) }, "gemma4:e4b");
    const listed = "stop" in many ? (many.stop.match(/\(it lists: (.*)\)\. /)?.[1] ?? "") : "";
    expect(listed.split(", ")).toHaveLength(10);
    expect(listed.split(", ").every((name) => name.length === 60 && name.endsWith('…"'))).toBe(true);

    // A cut never splits an escape or drops the closing quote
    const long = modelVersion({ models: [{ name: "gemma4:e4b", digest: `${"a".repeat(56)}\n${"b".repeat(20)}` }] }, "gemma4:e4b");
    expect("stop" in long && long.stop).toContain(`(${JSON.stringify(`${"a".repeat(56)}\n…`)})`);
  });
});

// collect-answers.ts stops with one plain line when Ollama's model list
// can't be read (tasks/collect-safe-save-plan.md)
describe("reading Ollama's model list", () => {
  const NOTHING = "Nothing was asked.";
  const answer = (status: number, body: string | (() => Promise<string>)) => async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: typeof body === "string" ? async () => body : body,
  });
  const stopOf = async (get: Parameters<typeof readTags>[1], url = "http://localhost:11434") => {
    const result = await readTags(url, get);
    return "stop" in result ? result.stop : "";
  };

  it("gives the list, and asks at /api/tags with trailing slashes taken off", async () => {
    const asked: string[] = [];
    const list = { models: [{ name: "gemma4:e4b", digest: HEX }] };
    const get = async (address: string) => {
      asked.push(address);
      return answer(200, JSON.stringify(list))();
    };
    expect(await readTags("http://x:11434//", get)).toEqual({ tags: list });
    expect(asked).toEqual(["http://x:11434/api/tags"]);
    expect(await readTags("http://x:11434", answer(200, "{}"))).toEqual({ tags: {} });
  });

  it("says no one answered, with the reason's code", async () => {
    const refused = async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    };
    expect(await stopOf(refused)).toBe(`Could not read Ollama's model list at "http://localhost:11434" (no answer ("ECONNREFUSED")). ${NOTHING}`);
    const bare = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await stopOf(bare)).toBe(`Could not read Ollama's model list at "http://localhost:11434" (no answer). ${NOTHING}`);
  });

  it("says what status came back, and never the server's own words", async () => {
    const stop = await stopOf(answer(404, "<!DOCTYPE html>secret page"));
    expect(stop).toBe(`Could not read Ollama's model list at "http://localhost:11434" (it answered 404). ${NOTHING}`);
  });

  it("says when the answer isn't JSON or was cut off, without the text or the parse error", async () => {
    const notJson = await stopOf(answer(200, "<!DOCTYPE html>\n<x>"));
    expect(notJson).toBe(`Could not read Ollama's model list at "http://localhost:11434" (the answer isn't JSON). ${NOTHING}`);
    const cut = await stopOf(
      answer(200, async () => {
        throw new TypeError("terminated");
      }),
    );
    expect(cut).toBe(`Could not read Ollama's model list at "http://localhost:11434" (the answer was cut off). ${NOTHING}`);
  });

  it.each(["null", "[]", "5", '"x"', '{"models":"x"}', '{"models":{}}', '{"models":[null]}', '{"models":[1]}', '{"models":[{}]}', '{"models":[{"name":null}]}'])(
    "says %s isn't a model list",
    async (body) => {
      expect(await stopOf(answer(200, body))).toBe(`Could not read Ollama's model list at "http://localhost:11434" (it isn't a model list). ${NOTHING}`);
    },
  );

  it("shows only the address's origin, quoted, with no path or new line", async () => {
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    const stop = await stopOf(down, "http://ollama.local:11434/a/b?k=v");
    expect(stop).toBe(`Could not read Ollama's model list at "http://ollama.local:11434" (no answer). ${NOTHING}`);
    const odd = await stopOf(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "E\n::warning::x" } });
    });
    expect(odd.includes("\n")).toBe(false);
  });

  it("stops, asking nothing, on an address that isn't a web address", async () => {
    let asked = false;
    const get = async () => {
      asked = true;
      return answer(200, "{}")();
    };
    for (const url of ["not a url", "ftp://x:11434", "localhost\n:11434"]) {
      expect(await stopOf(get, url)).toBe(`Could not read Ollama's model list: LOCAL_AI_URL isn't a web address. ${NOTHING}`);
    }
    expect(await stopOf(get, "http://user:pass@ollama.local:11434")).toBe(
      `Could not read Ollama's model list: LOCAL_AI_URL has a user name or password in it, which can't be sent. ${NOTHING}`,
    );
    expect(asked).toBe(false);
  });
});
