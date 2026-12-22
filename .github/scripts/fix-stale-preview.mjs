// Makes sure a pull request's Netlify preview runs its latest commit.
//
// Netlify builds a pull request from GitHub's pull/<number>/head pointer, and
// GitHub sometimes updates that pointer late. Then the first build fails
// ("git ref pull/549/head does not exist"), or a later one builds the commit
// before the newest and calls it ready. This waits for the pointer, then asks
// Netlify to build again. A build that fails for any other reason is left
// alone: building the same code again wouldn't help.
//
// Runs when Netlify reports a build of HEAD_SHA (fix-stale-preview.yml).
// Environment: HEAD_SHA, NETLIFY_TOKEN, GITHUB_TOKEN. The *_URL ones and
// WAIT_MS are only for the tests (backend/tests/fixStalePreview.test.ts).
const {
  HEAD_SHA = "",
  NETLIFY_TOKEN = "",
  NETLIFY_API_URL = "https://api.netlify.com/api/v1",
  GITHUB_API_URL = "https://api.github.com",
  GITHUB_REPOSITORY = "sporky-jc/showme",
  GITHUB_TOKEN = "",
  WAIT_MS = "10000",
} = process.env;
const SITE = "show-me-not-tell.netlify.app";
const previewUrl = (pull) => process.env.PREVIEW_URL ?? `https://deploy-preview-${pull}--${SITE}`;
const CHECKS = 60; // x 10 seconds = about 10 minutes
const MOST_BUILDS = 4; // the first, and 3 more

const end = (message, kind = "error") => {
  console.log(`::${kind}::${message.replace(/\s+/g, " ")}`);
  process.exit(kind === "error" ? 1 : 0);
};
if (!/^[0-9a-f]{40}$/.test(HEAD_SHA)) end("HEAD_SHA is not a commit");
if (!NETLIFY_TOKEN) end("NETLIFY_TOKEN is not set in the netlify-previews environment");

const call = async (url, headers = {}, method = "GET") => {
  const answer = await fetch(url, { method, headers, signal: AbortSignal.timeout(10_000) });
  if (url.startsWith(NETLIFY_API_URL) && headers.authorization && [401, 403].includes(answer.status))
    end("Netlify refused the token: it may have expired");
  return answer;
};
const netlify = { authorization: `Bearer ${NETLIFY_TOKEN}` };
const github = async (path) => {
  const answer = await call(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
    authorization: `Bearer ${GITHUB_TOKEN}`,
  });
  return answer.ok ? await answer.json() : undefined;
};

// Netlify's preview builds of this commit, newest first. A build it was just
// asked for has no commit yet, so those count when they are for the same pull
// request.
const previewBuilds = async () => {
  const answer = await call(`${NETLIFY_API_URL}/sites/${SITE}/deploys?per_page=50`, netlify);
  if (!answer.ok) throw new Error(`Netlify answered ${answer.status}`);
  const builds = (await answer.json()).filter((build) => build.context === "deploy-preview" && build.review_id);
  const pull = builds.find((build) => build.commit_ref === HEAD_SHA)?.review_id;
  return builds
    .filter((build) => build.review_id === pull && (build.commit_ref ?? HEAD_SHA) === HEAD_SHA)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
};

let pull;
let rebuilds = 0;
// A build seen ready with the wrong commit: rebuilt only when the next check
// sees the same, as a new build can take a moment to reach the address
let wrongOnce = "";
for (let check = 1; check <= CHECKS; check++) {
  try {
    const builds = await previewBuilds();
    const [build] = builds;
    if (!build) end("Netlify has no preview of this commit", "notice");
    pull = build.review_id;
    // The commit the preview was built from (client/vite.config.ts writes it)
    const version = await call(`${previewUrl(pull)}/version.txt?check=${check}`);
    if (version.ok && (await version.text()).trim() === HEAD_SHA) end(`The preview runs ${HEAD_SHA}`, "notice");

    const noPointer = /git ref \S+ does not exist/.test(build.error_message ?? "");
    if (build.state === "error" && !noPointer) {
      end(`Left alone: this build failed for another reason (${build.error_message ?? "see Netlify"})`, "notice");
    } else if (build.state === "ready" && wrongOnce !== build.id) {
      wrongOnce = build.id;
      console.log("The preview holds another commit; looking once more...");
    } else if (build.state !== "ready" && build.state !== "error") {
      console.log(`Netlify's newest build is ${build.state}...`);
    } else if ((await github(`git/ref/pull/${pull}/head`))?.object.sha !== HEAD_SHA) {
      console.log("Waiting for GitHub's pointer...");
    } else if (Math.max(builds.length, rebuilds + 1) >= MOST_BUILDS) {
      end(`The preview still doesn't run ${HEAD_SHA} after ${MOST_BUILDS} builds`);
    } else {
      rebuilds++;
      const answer = await call(`${NETLIFY_API_URL}/deploys/${build.id}/retry`, netlify, "POST");
      if (!answer.ok) throw new Error(`Netlify answered ${answer.status} to the rebuild`);
      console.log("Netlify built before GitHub's pointer was up to date: building again");
    }
  } catch (error) {
    console.log(`Trying again: ${error.message}`);
  }
  await new Promise((done) => setTimeout(done, Number(WAIT_MS)));
}
const now = pull && (await github(`pulls/${pull}`).catch(() => undefined));
if (now && (now.state !== "open" || now.head.sha !== HEAD_SHA)) end("A newer push took over", "notice");
end(`The preview did not run ${HEAD_SHA} in time`);
