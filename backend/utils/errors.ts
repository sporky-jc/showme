import type { Response } from "express";
import type { ZodError } from "zod";

// The message of whatever a `catch` caught. Almost always an Error, but
// JavaScript lets code throw anything (a string, a number), so TypeScript
// can't promise there's a .message to read.
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// What to tell the sender of a request the contract refused
// (contract/api.ts): the first problem found, in the order the contract
// lists the fields
export const firstProblem = (error: ZodError): string =>
  error.issues[0]?.message ?? "Invalid request";

// What a request is told when something broke on the server: one plain
// line, never the error's own words (the database's, the contract's), which
// aren't for the people using the site. The error itself is kept for the
// request's log line (middlewares/requestLog.ts).
export const FAILED = "Something went wrong. Try again.";
export const failed = (res: Response, error: unknown) => {
  res.locals.error = error;
  res.status(500).json({ message: FAILED });
};
