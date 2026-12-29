import express from "express";
import owner from "../middlewares/owner.js";
import grownUp from "../middlewares/grownUp.js";
import writer from "../middlewares/writer.js";
import jsonOnly from "../middlewares/jsonOnly.js";
import pageOf from "../middlewares/pageOf.js";
import {
  getUserSentences,
  createNewUserSentence,
  editUserSentence,
  setSentenceLook,
  markRefresherSeen,
  chooseSet,
  getTellSentences,
  getUserInfo,
  getPendingApprovalSentences,
  updatePendingApprovalSentences,
  getReviewTips,
  getReviewCounts,
  getRecentDecisions,
  undoDecision,
  getLooks,
  markSeen,
  fetchApprovedSentences,
  logoutUser,
} from "../controllers/routes.js";
import { googleAuth } from "../controllers/auth.js";
import { deleteStudentAccount, keepStudentAccount } from "../controllers/deleteStudent.js";
import { getReviewerStatus, updateReviewerSwitch } from "../controllers/reviewerSwitch.js";
import { getOwnerSettings, updateOwnerSettings } from "../controllers/ownerSettings.js";
import { getPausedFamilies, pauseFamily, unpauseFamily } from "../controllers/pauseFamily.js";
import {
  addKid,
  deleteMyAccount,
  forgetKidDevices,
  getFamilies,
  getKidSecret,
  keepKid,
  keepMyAccount,
  removeKid,
  renameKid,
  renewFamilyCode,
  renewKidSecret,
  setKidPrivate,
  setKidSet,
} from "../controllers/classes.js";
import { lookAtStartCode, makeStartCode, startHere, startWithCode } from "../controllers/startCode.js";
import { classCodesOn, deviceKids, findFamily, forgetDevice, fromSite, kidLogin, kidOnly, ownSite, rememberDevice, tapName } from "../controllers/kidLogin.js";
import { testLogin, testLoginDoor } from "../controllers/testLogin.js";
import { getWork, postAnswers, releaseWork } from "../controllers/worker.js";
import workerKey from "../middlewares/workerKey.js";
import {
  getLikes,
  likeSentence,
  unlikeSentence,
} from "../controllers/likes.js";
import auth from "../middlewares/auth.js";
import { features } from "../config/features.js";
import { FeaturesAnswer } from "../contract/api.js";
import { checkSiteKey } from "../controllers/turnstile.js";
import { answer } from "../utils/answer.js";
import admin from "../middlewares/admin.js";
import {
  classesRateLimit,
  decisionsRateLimit,
  looksRateLimit,
  likesRateLimit,
  logoutRateLimit,
  lookRateLimit,
  refresherRateLimit,
  setRateLimit,
  reviewCountRateLimit,
  reviewerSwitchRateLimit,
  reviewTipsRateLimit,
  sentenceWritesRateLimit,
  signedInRateLimit,
  testLoginRateLimit,
  workerRateLimit,
} from "../middlewares/rateLimit.js";

import { health } from "./health.js";

const router = express.Router();

router.get("/", getTellSentences); // Fetch Tell sentences on the home route

// Which git commit this server was deployed from (APP_VERSION is written by
// the deploy workflows). Used by "Promote to production" to know what is on
// staging and to confirm what reached production.
router.get("/version", (req, res) => {
  res.json({ version: process.env.APP_VERSION || "local" });
});

// Whether this server's database answers, for an uptime check (routes/health.ts)
router.get("/health", health);

// Which features being tried out are on here (config/features.ts). Anyone
// may ask: the website needs it before sign-in, and it holds no secrets.
router.get("/features", (req, res) => {
  const flags = features();
  // The sign-up step's "are you a person" check: its site key, only where
  // family sign-up is on and this server holds both keys
  const signUpCheckKey = flags.classCodes ? checkSiteKey() : null;
  answer(res, 200, FeaturesAnswer, signUpCheckKey ? { ...flags, signUpCheckKey } : flags);
});

router.post("/auth", googleAuth); // Google authentication route
// Login for automated browser tests; only works on staging (see controllers/testLogin.ts)
router.post("/auth/test", testLoginDoor, testLoginRateLimit, testLogin);

// A kid signs in with their slip (controllers/kidLogin.ts): the family's
// code, then their name and secret words. Only while the classCodes feature
// is on, and only as the site's own JSON requests. No request limit, on
// purpose: see the controller.
router.post("/auth/class", classCodesOn, fromSite, findFamily);
router.post("/auth/kid", classCodesOn, fromSite, kidLogin);
// The device cookie: the kids this device knows ("Who's writing?"), a tap
// on a name, and the signed-in kid saying "Yes, it's ours" or "Forget me
// on this computer" (those two are limited per signed-in kid, like My kids)
router.get("/auth/device", classCodesOn, ownSite, deviceKids);
router.post("/auth/tap", classCodesOn, fromSite, tapName);
// A start code (controllers/startCode.ts): who it is for, then using it.
// No request limit, as for a family's code: there are as many of them.
router.post("/auth/start/look", classCodesOn, fromSite, lookAtStartCode);
router.post("/auth/start", classCodesOn, fromSite, startWithCode);
router.post("/auth/device", classCodesOn, fromSite, classesRateLimit, auth, kidOnly, rememberDevice);
router.post("/auth/device/forget", classCodesOn, fromSite, classesRateLimit, auth, kidOnly, forgetDevice);

// Route for create/update/fetch user sentences
router.get("/MyPage", signedInRateLimit, auth, pageOf, getUserSentences);
// Saving a sentence is limited per user (see middlewares/rateLimit.ts): each
// save is sent to the AI reviewer. A grown-up who signed up can't save one
// (middlewares/writer.ts).
router.post("/MyPage", jsonOnly, sentenceWritesRateLimit, auth, writer, createNewUserSentence);
router.patch("/MyPage", jsonOnly, sentenceWritesRateLimit, auth, writer, editUserSentence);
// Pick how an approved sentence looks in the gallery: a frame and a sticker
router.put("/MyPage/:id/look", lookRateLimit, auth, setSentenceLook);

// // Route for fetching Tell sentences
// router.get("/Login", getTellSentences);
// Route for getting user info
router.get("/Login", signedInRateLimit, auth, getUserInfo);
// The student has seen a refresher, so it won't open by itself again
router.put("/Login/refreshers/:technique", refresherRateLimit, auth, pageOf, markRefresherSeen);
// The student picks the set of Tells they start at
router.put("/Login/set", jsonOnly, setRateLimit, auth, writer, chooseSet);

// Route for logging out user (its own count: see middlewares/rateLimit.ts)
router.post("/Logout", logoutRateLimit, logoutUser);

// Route for getting sentences awaiting approval
router.get("/Admin", signedInRateLimit, auth, admin, getPendingApprovalSentences);
// Route for updating status on sentences awaiting approval
router.patch("/Admin", signedInRateLimit, auth, admin, updatePendingApprovalSentences);
// The sentences approved or sent back most recently, and taking one of those
// decisions back (out of the gallery, or no longer sent back), so it waits
// for review again. Protected like the decisions themselves, and limited
// per user like the tips (see middlewares/rateLimit.ts).
router.get("/Admin/decisions", decisionsRateLimit, auth, admin, getRecentDecisions);
router.patch("/Admin/undo", decisionsRateLimit, auth, admin, undoDecision);
// "Have a look" (controllers/routes.ts): the sentences Scribbles decided
// after the big helper cleared a worry, and a teacher's "Seen" on one
router.get("/Admin/looks", looksRateLimit, auth, admin, getLooks);
router.patch("/Admin/seen", looksRateLimit, auth, admin, markSeen);
// The tips a teacher can send back with "Try again", limited per user (see
// middlewares/rateLimit.ts)
router.get("/Admin/tips", reviewTipsRateLimit, auth, admin, getReviewTips);
// How many sentences wait for this teacher, and how many to check in on,
// for the badge on the Teacher link. Protected like the queue itself, and
// limited per user (see middlewares/rateLimit.ts): every teacher's open tab
// asks every few minutes.
router.get("/Admin/count", reviewCountRateLimit, auth, admin, getReviewCounts);
// Scribbles' off switch: whether he's on, paused or off (set by the deploy),
// and pausing him or turning him back on, at once and with no deploy (see
// models/reviewerSwitch.ts). Protected like the queue, and limited per user
// (see middlewares/rateLimit.ts). A test account may read it but not flip
// it (controllers/reviewerSwitch.ts).
router.get("/Admin/reviewer", reviewerSwitchRateLimit, auth, admin, getReviewerStatus);
router.patch("/Admin/reviewer", reviewerSwitchRateLimit, auth, admin, updateReviewerSwitch);
// The site owner's settings (the sense tagger's switch): the owner only
router.get("/Admin/owner", reviewerSwitchRateLimit, auth, admin, owner, getOwnerSettings);
router.patch("/Admin/owner", reviewerSwitchRateLimit, auth, admin, owner, updateOwnerSettings);
// Pause a family (controllers/pauseFamily.ts): the site's owner only (the
// test teacher for test families), checked in the controller on every
// call. Only while the classCodes feature is on, only as the site's own
// JSON requests, and limited per user like the switch above.
router.get("/Admin/family/paused", classCodesOn, ownSite, reviewerSwitchRateLimit, auth, admin, getPausedFamilies);
router.post("/Admin/family/pause", classCodesOn, fromSite, reviewerSwitchRateLimit, auth, admin, pauseFamily);
router.post("/Admin/family/unpause", classCodesOn, fromSite, reviewerSwitchRateLimit, auth, admin, unpauseFamily);
// My kids (controllers/classes.ts): a grown-up's own family, its kids, and
// the kids' secret words. Only while the classCodes feature is on.
router.get("/Family", classesRateLimit, auth, grownUp, getFamilies);
router.post("/Family/:id/kids", classesRateLimit, auth, grownUp, addKid);
router.get("/Family/kids/:id/secret", classesRateLimit, auth, grownUp, getKidSecret);
router.post("/Family/kids/:id/secret", classesRateLimit, auth, grownUp, renewKidSecret);
router.delete("/Family/kids/:id/devices", classesRateLimit, auth, grownUp, forgetKidDevices);
router.post("/Family/kids/:id/name", classesRateLimit, auth, grownUp, renameKid);
router.put("/Family/kids/:id/private", classesRateLimit, auth, grownUp, setKidPrivate);
router.put("/Family/kids/:id/set", classesRateLimit, auth, grownUp, setKidSet);
router.post("/Family/:id/code", classesRateLimit, auth, grownUp, renewFamilyCode);
// Get a kid writing (controllers/startCode.ts): a start code for another
// device, or the kid's session on this one in place of the grown-up's
router.post("/Family/:id/start", fromSite, classesRateLimit, auth, grownUp, makeStartCode);
router.post("/Family/kids/:id/start", fromSite, classesRateLimit, auth, grownUp, startHere);
// Remove a kid, delete my account, and "Keep" for each (task 18): only
// from the site's own pages. The account's two are only for a page of the
// signed-in grown-up's own (with the feature off, still 404 first).
router.post("/Family/kids/:id/remove", fromSite, classesRateLimit, auth, grownUp, removeKid);
router.post("/Family/kids/:id/keep", fromSite, classesRateLimit, auth, grownUp, keepKid);
router.post("/Family/delete", fromSite, classesRateLimit, auth, classCodesOn, pageOf, grownUp, deleteMyAccount);
router.post("/Family/keep", fromSite, classesRateLimit, auth, classCodesOn, pageOf, grownUp, keepMyAccount);

// "Delete my account" and "Keep" for a student who signs in with Google
// (controllers/deleteStudent.ts): only from the site's own pages, for a page
// of the signed-in student's own, and whether the classCodes feature is on or off
router.post("/MyAccount/delete", fromSite, classesRateLimit, auth, pageOf, deleteStudentAccount);
router.post("/MyAccount/keep", fromSite, classesRateLimit, auth, pageOf, keepStudentAccount);

// Route for getting approved sentences
// Scribbles' worker on the VM: work to read, and its answers (behind the
// worker's key: no key set, and these answer as if they weren't there).
// The key comes first, so only the worker's own calls count toward its limit
router.post("/worker/work", workerKey, workerRateLimit, getWork);
router.post("/worker/answers", workerKey, workerRateLimit, postAnswers);
router.post("/worker/release", workerKey, workerRateLimit, releaseWork);

router.get("/Collections", fetchApprovedSentences);

// Likes on approved sentences: signed-in users only (see controllers/likes.ts),
// and limited per user (see middlewares/rateLimit.ts)
router.get("/Collections/likes", likesRateLimit, auth, getLikes);
router.put("/Collections/:id/like", likesRateLimit, auth, likeSentence);
router.delete("/Collections/:id/like", likesRateLimit, auth, unlikeSentence);

export default router;
