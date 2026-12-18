import type { Request, Response } from "express";
import { OwnerSettings, OwnerSettingsBody } from "../contract/api.js";
import { readAutoDecide, readOwnerSettings, saveOwnerSettings, type StoredOwnerSettings } from "../models/ownerSettings.js";
import { ReviewLine } from "../models/reviewLine.js";
import { DECIDE_PER_HOUR } from "../reviewer/apply.js";
import { Sentence } from "../models/sentences.js";
import { signUpsToday } from "../models/signUpDay.js";
import { TAGS_PER_DAY, startOfToday } from "../tagger/queue.js";
import { taggerSetup } from "../tagger/settings.js";
import { answer } from "../utils/answer.js";
import { failed, firstProblem } from "../utils/errors.js";

// The Owner settings on the Teacher page (GET and PATCH /Admin/owner), for
// the site's owner only (middlewares/owner.ts): the two feature flags in
// models/ownerSettings.ts, and the daily ceiling on new sign-ups with
// today's count. A PATCH changes the settings it names. Who changed a setting, and
// when, is in the request's log line, as for the reviewer switch.

// Counted as the hourly limit counts (reviewer/apply.ts)
const lastHourCount = (now: Date) => ReviewLine.countDocuments({ appliedAt: { $gte: new Date(now.getTime() - 60 * 60 * 1000) } });

const settingsAnswer = async (stored: StoredOwnerSettings) => {
  const now = new Date();
  const [today, last, signUps, autoDecide, lastHour] = await Promise.all([
    Sentence.countDocuments({ taggedAt: { $gte: startOfToday(now) } }),
    Sentence.findOne({ taggedAt: { $exists: true } }, { taggedAt: 1 })
      .sort({ taggedAt: -1 })
      .lean<{ taggedAt?: Date }>(),
    signUpsToday(now),
    readAutoDecide(),
    lastHourCount(now),
  ]);
  return {
    senseTagger: {
      on: stored.senseTagger,
      ready: taggerSetup() !== null,
      ...(stored.senseTaggerChangedAt ? { changedAt: stored.senseTaggerChangedAt.toISOString() } : {}),
      today,
      perDay: TAGS_PER_DAY,
      ...(last?.taggedAt ? { lastTaggedAt: last.taggedAt.toISOString() } : {}),
    },
    showAiHighlights: {
      on: stored.showAiHighlights,
      ...(stored.showAiHighlightsChangedAt ? { changedAt: stored.showAiHighlightsChangedAt.toISOString() } : {}),
    },
    signUps: { today: signUps, ceiling: stored.signUpCeiling },
    autoDecide: {
      state: autoDecide.state,
      ...(autoDecide.changedAt ? { changedAt: autoDecide.changedAt.toISOString() } : {}),
      // (Read as set: "decide" joins REVIEWER_MODES with PR 4)
      deployDecides: process.env.REVIEWER_MODE === "decide",
      lastHour,
      perHour: DECIDE_PER_HOUR,
    },
  };
};

export const getOwnerSettings = async (_req: Request, res: Response) => {
  try {
    answer(res, 200, OwnerSettings, await settingsAnswer(await readOwnerSettings()));
  } catch (error) {
    failed(res, error);
  }
};

export const updateOwnerSettings = async (req: Request, res: Response) => {
  try {
    const body = OwnerSettingsBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    // Back on after a stop at the hourly limit only once the last hour is
    // under it: otherwise Scribbles would stop again at his next sentence
    if (body.data.autoDecide === "on" && (await readAutoDecide()).state === "limit" && (await lastHourCount(new Date())) >= DECIDE_PER_HOUR) {
      return res.status(409).json({ message: `Scribbles can start again once he has made fewer than ${DECIDE_PER_HOUR} decisions in the last hour.` });
    }
    answer(res, 200, OwnerSettings, await settingsAnswer(await saveOwnerSettings(body.data)));
  } catch (error) {
    failed(res, error);
  }
};
