# Plan: collect-answers saves safely and says when Ollama can't be read

Copy of `tasks/plan-template.md` (see `.claude/playbook.md`). Built on
sporky-jc/showme#492's branch (`claude/collect-known-digest`). The PR
opens only after #492 merges: changing `collect-answers.ts` starts a
5.5-hour Score-the-decider run, and #492's own run must finish first.

## Size

Normal, because it changes what a script in `backend/scripts` does. It
touches no path CLAUDE.md lists for a scan, and nothing kids see.

## Goal

1. **Safe saves.** `collect-answers.ts` saves the answer file after each
   question with `writeFileSync`, straight over the last save. The job's
   step has a 320-minute limit. If the limit stops it partway through a
   write, the file is cut, and the "Keep the answers" step still uploads
   it. Since sporky-jc/showme#498, the score job then warns that the file
   is broken and counts every one of its sentences as not answered. Hours
   of answers are lost to a cut in the last few milliseconds. After this
   change, each save goes to a side file (`<file>.tmp`) and is then
   renamed over the answer file. A rename is all or nothing, so the answer
   file is always the last whole save.
2. **A plain message when Ollama's model list can't be read.** Today, if
   `fetch(.../api/tags)` fails (Ollama not up), answers with an error page,
   or sends something that isn't JSON, the script dies with a stack trace.
   After this change, it prints one plain line and exits 1, having asked
   nothing:
   `Could not read Ollama's model list at <url>/api/tags (<why>). Nothing was asked.`
   `<why>` is cut and quoted the same way as #492's messages, so it can't
   start a log line or a workflow command.

How we'll know it worked after merge: the next Score-the-decider run on
staging (started by the owner) ends with the same four answer files and a
report like the run before. No run is started for this.

## What changes

- `backend/scripts/saveWhole.ts` (new): `saveWhole(file, text)` writes
  `<file>.tmp` and renames it over `file` (same folder, so the rename is
  all or nothing).
- `backend/scripts/modelVersion.ts`: `readTags(url, get = fetch)` returns
  `Tags` or `{ stop }`. It turns a failed request, a non-2xx answer, or a
  body that isn't JSON into the plain message. The `models` field is still
  checked by `modelVersion`, as now.
- `backend/scripts/collect-answers.ts`: uses `readTags`, stops with exit 1
  on `{ stop }`, and saves with `saveWhole`.
- `backend/tests/saveWhole.test.ts` (new) and
  `backend/tests/modelVersion.test.ts`: tests first.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The answer file's name, place and contents (reader, model, digest, set, answers), so the upload step and score-decider.ts read it as now | A test reads back what `saveWhole` wrote; the `save` call's JSON is untouched in the diff; a hand run with a fake Ollama gives the same file as before | |
| Saved after each question (a timed-out job keeps what it finished) | `onPassDone: save` is unchanged in the diff | |
| The side file is never uploaded | The upload step names the exact file (`answers-<reader>-<part>.json`), not a pattern: read in the workflow; no workflow change | |
| #492's version check: nothing asked without a 64-character version | modelVersion tests all pass unchanged | |
| The Ollama URL is read with trailing slashes removed, as now | readTags test with `http://x:11434/` | |
| Nothing is asked when the model list can't be read | Hand run with Ollama down: exit 1, the plain line, no answer file | |
| Messages stay plain, short words (house rule) | Read in review | |
| No workflow, reviewer or client change | The diff touches only `backend/scripts`, `backend/tests` and this plan | |

## Tools

| Job | Tool |
|---|---|
| defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup: none (no screen changes)

## Not in this PR

- Soften parts from different days may use different runs (item 5, left
  unless the owner wants it).
