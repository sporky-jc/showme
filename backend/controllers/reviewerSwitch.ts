import type { Request, Response } from "express";
import { ReviewerStatus, ReviewerSwitchBody } from "../contract/api.js";
import { readReviewerSwitch, readSuggestionSource, setReviewerPaused, setSuggestionSource } from "../models/reviewerSwitch.js";
import { modelsInUse } from "../reviewer/line.js";
import { reviewerMode } from "../reviewer/settings.js";
import { readAutoDecide } from "../models/ownerSettings.js";
import { isTestAccount } from "../config/testAccounts.js";
import { answer } from "../utils/answer.js";
import { failed, firstProblem } from "../utils/errors.js";

// The Teacher page's off switch for Scribbles (models/reviewerSwitch.ts).
// The admin middleware on these routes has already checked isAdmin.

// Scribbles' mode as the deploy set it, whether he's paused, which
// suggestions the cards show, and the models the review line uses now
// Whether Scribbles is deciding by himself now: the owner's switch is on,
// with its time (reviewer/apply.ts decides nothing without it), and the
// review line's worker is set up (WORKER_KEY: without it the line doesn't
// run). A read that fails says not, rather than hide the pause button.
const decidingNow = () =>
  readAutoDecide().then(
    (auto) => auto.state === "on" && auto.changedAt !== undefined && Boolean(process.env.WORKER_KEY),
    () => false
  );

const statusNow = async () => {
  const source = await readSuggestionSource();
  const mode = reviewerMode();
  return {
    mode,
    ...(mode === "decide" ? { deciding: await decidingNow() } : {}),
    ...(await readReviewerSwitch()),
    suggestionsFrom: source.now,
    suggestionsDefault: source.default,
    models: await modelsInUse(),
  };
};

export const getReviewerStatus = async (req: Request, res: Response) => {
  try {
    answer(res, 200, ReviewerStatus, await statusNow());
  } catch (error) {
    failed(res, error);
  }
};

// Pauses Scribbles, or turns him back on. Who did it, and when, is in the
// request's log line (its userId, see middlewares/requestLog.ts).
export const updateReviewerSwitch = async (req: Request, res: Response) => {
  try {
    // The switch is one for the whole site, every teacher's sentences
    // included, while the test admin (QA Wolf's browser tests) only ever
    // sees test accounts' sentences. A test run mustn't be able to stop
    // Scribbles for real teachers, so the test admin may look but not
    // flip it.
    if (isTestAccount(req.userId)) {
      return res.status(403).json({ message: "Test accounts can't pause Scribbles." });
    }
    const body = ReviewerSwitchBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    // In "decide" the cards always show the review line's notes: a pick made
    // then would be saved, unused, and come back if the deploy went back to
    // "suggest" (Audit C on decide mode PR 4)
    if (body.data.suggestionsFrom !== undefined && reviewerMode() === "decide") {
      return res.status(409).json({ message: "In decide mode the cards always show the review line's notes." });
    }
    if (body.data.paused !== undefined) await setReviewerPaused(body.data.paused);
    if (body.data.suggestionsFrom !== undefined) await setSuggestionSource(body.data.suggestionsFrom);
    answer(res, 200, ReviewerStatus, await statusNow());
  } catch (error) {
    failed(res, error);
  }
};
