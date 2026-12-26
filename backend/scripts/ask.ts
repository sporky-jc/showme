import { createInterface } from "node:readline";
import { Writable } from "node:stream";

// Ask one question in the terminal. `hidden`: what's typed isn't shown (a
// database's address holds its password).
export const ask = (question: string, { hidden = false } = {}): Promise<string> =>
  new Promise((resolve) => {
    process.stdout.write(question);
    const shown = new Writable({
      write(chunk, _encoding, done) {
        if (!hidden) process.stdout.write(chunk);
        done();
      },
    });
    const lines = createInterface({ input: process.stdin, output: shown, terminal: process.stdin.isTTY });
    lines.once("line", (answer) => {
      lines.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
