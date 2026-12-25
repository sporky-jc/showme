# Plan: the two GitHub file tools

## Size

Big, because it changes workflows (`.github/workflows`), though only five
lines of them.

## Goal

The workflows keep their files with current tools. Nothing kids or teachers
see changes, and neither does anything Scribbles decides.

How we'll know it worked: "Score the decider" on this pull request saves and
gets all its answer files with both new tools (see the check below). After
merge, the next runs of the other two workflows (both started by hand) get
their files.

## What changes

- `score-decider.yml`, `sense-words.yml`: `actions/upload-artifact` 4 to 7
- `score-decider.yml`, `sense-words.yml`, `ask-hosted-soften.yml`:
  `actions/download-artifact` 4 to 8

What's new in them that could matter to us:

- Both run on Node 24 and need a current runner. Ours are GitHub's own
  `ubuntu-24.04` and `ubuntu-24.04-arm` machines.
- A download whose contents don't match what was uploaded now stops the job.
  Before, it only warned. That's stricter, and we want it.
- A download by id lands in a different folder. We never download by id, only
  by name or by pattern.
- An upload can skip zipping. We don't ask for that.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The workflows' tokens and permissions, and what starts them | The diff: only the five version lines | |
| The answer files land where the scoring reads them | "Score the decider" on this pull request. A pass isn't enough: it only warns when answers are missing. Its log must show four uploads (safety-1, first-1, second-1, second-2), "Total of 4 artifact(s) downloaded", no "No answers from the ... reader", and a report with answers from all three readers | |
| Answers from an earlier run, uploaded by the old tool, can still be read | The new tool unzips only files that look like zips. Two real old files' download links both end in `.zip` and ask for `application/zip`, so it will (Audit A). The same code path runs on this pull request; then the owner's next run by hand | |
| The sense words file lands where the check reads it | The same `name` and `path` rules, in the tool's code or notes (Audit C); the job stops if the file is missing | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 1 important: a passing "Score the decider" doesn't prove the files arrived. 2 nits: one machine type missing, firmer proof for old files. 1 older: that run can pass with answers missing, by design | Important and nits fixed in the plan; Audit C checks the fixes. Older: left, it's meant to |

## The owner's OKs

- Plan: the owner asked for these updates (Dec 25); the standing permission of
  Dec 17 covers building after Audit A, and the low "scan changes".
- Mockup: none, no screen changes.
