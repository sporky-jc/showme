import { createHmac } from "node:crypto";
import { jwtSecret } from "../config/session.js";

// A start code (controllers/startCode.ts) looks like a family's code
// (newClassCode, utils/kidWords.ts): 378 billion of them, so one can't be
// found by guessing in its 30 minutes, and wrong tries needn't be counted.
// Only a scrambled copy is kept, made with the server's secret. No family
// is mixed in: the code alone finds its family.
export const startCodeHash = (code: string) => createHmac("sha256", jwtSecret()).update(`start:${code}`).digest("hex");
