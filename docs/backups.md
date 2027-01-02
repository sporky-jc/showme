# Backups: how to set them up, and how to put one back

MongoDB's Free plan has no backups, so the server saves its own: every night
around 2 or 3am Pacific, one checked copy of the whole database goes to a
private Google Cloud Storage bucket. Google deletes each copy after 7 days.
A restore can lose up to a day of writing. Expected cost: $0.

Do the setup once for each site: **staging first**, then production. All the
commands go in **Google Cloud Shell** (the `>_` button at the top right of the
Google Cloud console), so kids' writing never lands on your computer.

## 1. Make the bucket

Open the site's own Google Cloud project, then Cloud Shell. Paste these one
block at a time.

Pick the name (any name nobody else in the world has used; small letters, digits
and dashes):

```bash
BUCKET=showme-staging-backups-change-me; PROJECT=$(gcloud config get-value project); echo "$PROJECT"
```

Check it printed the right project. Then the rule that deletes old copies:

```bash
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":7,"matchesPrefix":["backups/"]}},{"action":{"type":"Delete"},"condition":{"age":1,"matchesPrefix":["pending/"]}}]}' > rule.json
```

The bucket: private, in Google's free area, and with nothing kept after a
delete:

```bash
gcloud storage buckets create "gs://$BUCKET" --location=us-central1 --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0 --lifecycle-file=rule.json
```

Take away the rights a new bucket gives every editor of the project, so the
server can't delete copies:

```bash
for role in legacyBucketOwner legacyObjectOwner; do gcloud storage buckets remove-iam-policy-binding "gs://$BUCKET" --member="projectEditor:$PROJECT" --role="roles/storage.$role"; done
```

Let the server add copies and read them, and nothing else:

```bash
SERVER=$(gcloud run services describe reviewer --region=us-central1 --format='value(spec.template.spec.serviceAccountName)'); echo "$SERVER"
```

```bash
for role in objectCreator objectViewer; do gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SERVER" --role="roles/storage.$role"; done
```

Now read it back:

```bash
gcloud storage buckets describe "gs://$BUCKET" --raw --format="yaml(name,location,iamConfiguration,softDeletePolicy,versioning,lifecycle)"; gcloud storage buckets get-iam-policy "gs://$BUCKET"
```

It should say: `US-CENTRAL1`; `publicAccessPrevention: enforced`;
`uniformBucketLevelAccess` enabled; `retentionDurationSeconds: '0'` (or no
soft delete policy at all); no versioning; the two delete rules, 7 days and 1
day. In the list of rights, the server's account has only `objectCreator` and
`objectViewer`, and `projectEditor` isn't there. Anything else: stop, and ask
Claude.

## 2. Turn it on

GitHub → **Settings** → **Secrets and variables** → **Actions** →
**Variables** → **New repository variable**. The name is
`STAGING_BACKUP_BUCKET` or `PRODUCTION_BACKUP_BUCKET`, and the value is the
bucket's name, without `gs://`. It starts with that site's next deploy.

## 3. Set up the two alarms

`docs/production-alarms.md`, part 6.

## Save a copy by hand

Needed once: the first copy, before the first promote, because production's
code can't save its own yet. In Cloud Shell, in **production's** project:

```bash
gh auth login --hostname github.com --git-protocol https --web
```

(This signs you in to GitHub, which a private repository needs. If it says
`gh` isn't found: `sudo apt-get update && sudo apt-get install -y gh`, then
again.)

```bash
gh repo clone sporky-jc/showme -- --depth 1 -b staging && cd showme/backend && npm ci
```

Then sign out again, so Cloud Shell doesn't keep a key to your GitHub:

```bash
gh auth logout --hostname github.com
```

```bash
npm run backup:save -- THE-BUCKET-NAME
```

**Wait for each question** before you paste or type.

1. **The database's address.** It's in the GitHub secret `DATABASE_ACCESS`,
   which GitHub won't show again: copy it from MongoDB Atlas → **Connect** →
   **Drivers**, and put the real password in place of `<db_password>`. It
   won't show as you paste.
2. **The database's name.** In Atlas, **Browse Collections** lists the
   databases: it's production's one, with `profiles` and `sentences` in it
   (`ShowME-dev` is staging's).

If npm says Node is too old, run `nvm install 24` and try again.

It should end with "Saved and checked", and a table of what's in the copy. Do
the numbers of people (`profiles`) and `sentences` look right? If not, stop.

## Try a restore (before real kids, then once a term)

1. In MongoDB Atlas, make a new project, `restore-practice`, with a **Free**
   cluster. Under **Network Access**, add only Cloud Shell's address, which
   this prints: `curl -s https://api.ipify.org`. Never `0.0.0.0/0`: it will
   hold kids' writing.
2. In Cloud Shell, get the code as above, then:

   ```bash
   npm run backup:restore -- THE-BUCKET-NAME
   ```

3. It lists the copies with their number of people and sentences. Check those
   look right, and press Enter for the newest. Wait for each question. Paste
   the **practice** cluster's address, and type any name for the new
   database, such as `practice`.
4. It ends with "Every count matches". In Atlas, open one or two sentences.
5. **The same day**, delete the practice cluster and its project.

## A real restore

Only when production's data is lost or wrong. Until step 5 is done, the site
keeps writing to the damaged database, and that writing is lost. So tell
teachers the site is down for now.

1. **First, keep the old copies safe.** The good one may be days old, and
   Google deletes it at 7 days. This puts all of them in a second folder that
   nothing deletes from:

   ```bash
   gcloud storage cp "gs://THE-BUCKET-NAME/backups/*" "gs://THE-BUCKET-NAME/keep/"
   ```

2. In Atlas, make a new project with a new **Free** cluster. Under **Network
   Access**, use the same setting as production's.
3. Restore into it, as in "Try a restore", but choose the newest copy from
   **before** the trouble (its name says when it was made, in UTC time). Name
   the new database `showme-restored`. If the copy you need is only in `keep`
   now, put it back first:

   ```bash
   gcloud storage cp "gs://THE-BUCKET-NAME/keep/THE-COPY" "gs://THE-BUCKET-NAME/backups/"
   ```

4. Put the new address in the GitHub secret `DATABASE_ACCESS`. **The new
   database's name must be in it**, after `.net/` and before the `?`, or the
   site opens an empty database:

   ```
   mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/showme-restored?retryWrites=true
   ```

5. Promote the version production already runs: type `PROMOTE` in the first box, and
   in "commit", the commit `main` points to. (Left empty, it would put staging's version on
   production.) If it stops because QA Wolf has no pass for that commit, tick
   **skip-qawolf-check**.
6. Straight away, go through "What comes back" below. Then try the site by
   hand: sign in, and open some sentences.
7. **Within 7 days**, delete the damaged database, and the second folder:

   ```bash
   gcloud storage rm "gs://THE-BUCKET-NAME/keep/**"
   ```

   If you put a copy back in step 3, delete that one too. (Google counts its
   7 days from when you put it back.)

   ```bash
   gcloud storage rm "gs://THE-BUCKET-NAME/backups/THE-COPY"
   ```

### What comes back

Everything is as it was when the copy was made. Check these first:

- **Scribbles.** If he was paused, or "Scribbles decides" was turned off,
  after the copy, he may be running again: Teacher page → **Pause Scribbles**,
  and Owner settings.
- **Families you paused** after the copy aren't paused.
- **Sentences taken out of the Gallery** after the copy are back in it.

Then these. If the damaged database still opens, compare the two:

- **"Remove" and "Delete my account" pressed after the copy** need doing
  again. Look in the damaged database for profiles with `removeAt` or
  `deleteAt`, and in the restored one for profiles that are gone from the
  damaged one.
- **"Keep" pressed after the copy.** Removals that hadn't begun wait at least
  2 more days, so grown-ups can press it again. The restore says how many
  there are. If it's many, tell families.
- **Secret words and family codes changed, and devices signed out**, after
  the copy: the old ones work again.
