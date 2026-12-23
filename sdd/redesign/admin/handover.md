# Admin redesign: what the owner does

One section for each part. The agent makes local commits only; you push, merge and deploy.

## Part 1: new frame, light and dark, new names

Branch: `admin-1-foundation`.

### 1. Before you merge: take the "before" page speeds

Merging puts Part 1 on staging by itself, so this cannot be done afterwards. Run it once, from the repository folder, signed in to `gcloud`:

```sh
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="argiva-web-staging" AND log_id("run.googleapis.com/requests") AND httpRequest.requestUrl:"/admin"' \
  --project <PROJECT_ID> --freshness=7d --format=json | node scripts/admin-timings.mjs
```

It only reads the log. Keep the table it prints and put the figures in [runbook section 19](../../../docs/runbook.md#19-admin-page-speed). If nobody opened the staging admin in the last 7 days, open Today, Products, one product and Prices a few times first.

### 2. Push and open the pull request

```sh
git switch admin-1-foundation
git status          # expect: nothing to commit
git push -u origin admin-1-foundation
```

Open a pull request into `main` on GitHub. Wait for `verify`, `container` and `e2e` to pass. Then choose **Create a merge commit**, not squash: the next parts are built on top of this branch.

If a job stops with "Data limit exceeded", it is the image download, not the code: run that job again.

### 3. Try it on staging (five minutes, on your phone)

The merge deploys staging. Follow [runbook section 20](../../../docs/runbook.md#20-staging-check-after-admin-redesign-part-1).

Good to know:

- Your name, your role and **Sign out** are now behind your initials (**You**).
- Home is **Today**, Staff is **People**, Playground is **Practice**, Lists is **Size lists and tags**. Old links still open.
- **Reset authenticator** still leaves the old password working. Until the next change is live: **Reset password** first, then **Reset authenticator**.

### 4. After a day of use

- Take the second set of page speeds (runbook section 19).
- After about a week, open Google Cloud Billing, then Reports, with credits unticked, and look at Cloud Run. The start-up boost added here should cost nothing. If CPU is charged, tell the agent and it comes out.

### If something is wrong

Nothing in the database changed in this part, so going back is safe: revert the merge on GitHub, or [roll back](../../../docs/runbook.md#7-rollback) the staging service.
