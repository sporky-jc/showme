// Makes sure a pull request's Netlify preview runs its latest commit.
//
// Netlify builds a pull request from GitHub's pull/<number>/head pointer, and
// GitHub sometimes updates that pointer late. Then the first build fails
// ("git ref pull/549/head does not exist"), or a later one builds the commit
// before the newest and calls it ready. This waits for the pointer, then asks
// Netlify to build again. A build that fails for any other reason is left
// alone: building the same code again wouldn't help.
//
// Environment: PULL_NUMBER, HEAD_SHA, NETLIFY_TOKEN. The *_URL ones and
// WAIT_MS are only for the tests (backend/tests/fixStalePreview.test.ts).
const {
  PULL_NUMBER = "",
  HEAD_SHA = "",
  NETLIFY_TOKEN = "",
  NETLIFY_API_URL = "https://api.netlify.com/api/v1",
  GITHUB_API_URL = "https://api.github.com",
  GITHUB_REPOSITORY = "sporky-jc/showme",
  GITHUB_TOKEN = "",
  WAIT_MS = "10000",
} = process.env;
const PREVIEW_URL = process.env.PREVIEW_URL ?? `https://deploy-preview-${PULL_NUMBER}--show-me-not-tell.netlify.app`;
const SITE = "show-me-not-tell.netlify.app";
const CHECKS = 60; // x 10 seconds = 10 minutes
const MOST_REBUILDS = 3;

const stop = (message) => {
  console.log(`::error::${message}`);
  process.exit(1);
};
if (!/^\d+$/.test(PULL_NUMBER) || !/^[0-9a-f]{40}$/.test(HEAD_SHA)) stop("PULL_NUMBER or HEAD_SHA is not right");
if (!NETLIFY_TOKEN) stop("NETLIFY_TOKEN is not set");

const get = (url, headers = {}) => fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
const netlify = { authorization: `Bearer ${NETLIFY_TOKEN}` };

// The commit the preview was built from (client/vite.config.ts writes it)
const previewCommit = async (check) => {
  const answer = await get(`${PREVIEW_URL}/version.txt?check=${check}`);
  return answer.ok ? (await answer.text()).trim() : "";
};
// The commit GitHub's pull/<number>/head points to, or "" before it exists
const pointerCommit = async () => {
  const answer = await get(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/git/ref/pull/${PULL_NUMBER}/head`, {
    authorization: `Bearer ${GITHUB_TOKEN}`,
  });
  return answer.ok ? (await answer.json()).object.sha : "";
};
const newestDeploy = async () => {
  const answer = await get(`${NETLIFY_API_URL}/sites/${SITE}/deploys?per_page=50`, netlify);
  if (answer.status === 401 || answer.status === 403) stop("Netlify refused the token: it may have expired");
  if (!answer.ok) throw new Error(`Netlify answered ${answer.status}`);
  return (await answer.json())
    .filter((deploy) => deploy.context === "deploy-preview" && deploy.review_id === Number(PULL_NUMBER))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
};

let rebuilds = 0;
// A build seen ready with the wrong commit: rebuilt only when the next check
// sees the same, as a new build can take a moment to reach the address
let wrongOnce = "";
for (let check = 1; check <= CHECKS; check++) {
  try {
    if ((await previewCommit(check)) === HEAD_SHA) {
      console.log(`The preview runs ${HEAD_SHA}`);
      process.exit(0);
    }
    const deploy = (await pointerCommit()) === HEAD_SHA ? await newestDeploy() : undefined;
    if (!deploy) {
      console.log("Waiting for GitHub's pointer or Netlify's first build...");
    } else if (deploy.state === "error" && !/git ref \S+ does not exist/.test(deploy.error_message ?? "")) {
      stop(`The preview's build failed: ${deploy.error_message ?? "see Netlify"}`);
    } else if (deploy.state !== "error" && !(deploy.state === "ready" && wrongOnce === deploy.id)) {
      if (deploy.state === "ready") wrongOnce = deploy.id;
      console.log(`Netlify's newest build is ${deploy.state}...`);
    } else if (rebuilds === MOST_REBUILDS) {
      stop(`The preview still doesn't run ${HEAD_SHA} after ${MOST_REBUILDS} rebuilds`);
    } else {
      const answer = await fetch(`${NETLIFY_API_URL}/deploys/${deploy.id}/retry`, {
        method: "POST",
        headers: netlify,
        signal: AbortSignal.timeout(10_000),
      });
      if (!answer.ok) throw new Error(`Netlify answered ${answer.status} to the rebuild`);
      rebuilds++;
      console.log("Netlify built before GitHub's pointer was up to date: building again");
    }
  } catch (error) {
    console.log(`Trying again: ${error.message}`);
  }
  await new Promise((done) => setTimeout(done, Number(WAIT_MS)));
}
stop(`The preview did not run ${HEAD_SHA} within 10 minutes`);
