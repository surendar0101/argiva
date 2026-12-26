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
git push -u origin admin-1-foundation
```

Open a pull request into `main` on GitHub. Wait for `verify`, `container` and `e2e` to pass. Then choose **Create a merge commit**, not squash: the next parts are built on top of this branch.

If a job stops with "Data limit exceeded", it is the image download, not the code: run that job again.

### 3. Try it on staging (five minutes, on your phone)

The merge deploys staging. Follow [runbook section 20](../../../docs/runbook.md#20-staging-check-after-admin-redesign-part-1).

Good to know:

- Your name, your role and **Sign out** are now behind your initials (**You**).
- Home is **Today**, Staff is **People**, Playground is **Practice**, Lists is **Size lists and tags**. Old links still open.
- **Reset authenticator** still leaves the old password working. Until Part 1b (below) is live: **Reset password** first, then **Reset authenticator**.

### 4. After a day of use

- Take the second set of page speeds (runbook section 19).
- After about a week, open Google Cloud Billing, then Reports, with credits unticked, and look at Cloud Run. The start-up boost added here should cost nothing. If CPU is charged, tell the agent and it comes out.

### If something is wrong

Nothing in the database changed in this part, so going back is safe: revert the merge on GitHub, or [roll back](../../../docs/runbook.md#7-rollback) the staging service.

## Part 1b: Reset authenticator also replaces the password

Branch: `admin-1b-authenticator-reset`, built on Part 1. Merge Part 1 first.

### What changed

- **People, Reset authenticator** now stops the old password too and shows you a temporary one, once. Before, anyone who knew the old password could have set up their own phone.
- You can no longer reset your **own** authenticator on that screen, because you would be signed out before you could read the new password. Another Owner does it, or you run the Owner command with `reset-code`, which prints the temporary password. Moving to a new phone by yourself comes in Part 5.

### Push and open the pull request

```sh
git push -u origin admin-1b-authenticator-reset
```

There is no `git switch` here on purpose: the next part is being built in the same folder, and pushing works from any branch.

Open a pull request into `main`, wait for the checks, then **Create a merge commit**.

### Try it on staging

1. Add a test person in **People** as a **Manager** (a Catalog Editor is never asked for the app) and sign in as them in a private window, up to a working authenticator.
2. As the Owner, use **Reset authenticator** on them. A temporary password appears.
3. In the private window, the old password is refused. The temporary one works, asks for a new password, then for the app.
4. Deactivate the test person.

Nothing in the database changed, so reverting the merge is safe.

## Part 2: products

Branch: `admin-2-products`. Parts 1 and 1b are already in `main`.

### What changed

- **Products** is one quick list with search and chips. A product is one page that saves as you type, keeps your changes if the phone goes offline, and has **Preview**, **Publish** and **Undo**.
- **Add product** is a short sheet with a photo from the phone.
- **Practice → Products** works the same way on made-up products.

**This release changes the database** (migrations `0010` and `0011`). The staging deploy applies them by itself. They only add things: one table, three empty columns and some indexes.

### 1. Push and open the pull request

From the repository folder:

```sh
git push -u origin admin-2-products
```

Open a pull request into `main` on GitHub. Wait for `verify`, `container` and `e2e` to pass, then choose **Create a merge commit**, not squash: the next parts are built on top of this branch.

If a job stops with "Data limit exceeded", it is the image download, not the code: run that job again.

### 2. Try it on staging (ten minutes, on your phone)

Check that the deploy workflow on GitHub turned green, then follow [runbook section 21](../../../docs/runbook.md#21-staging-check-after-admin-redesign-part-2). Use a made-up product.

### If something is wrong

[Roll back](../../../docs/runbook.md#7-rollback) the staging service, or revert the merge on GitHub. Leave the new database pieces where they are: the earlier app ignores them.

## Part 3: prices

Branch: `admin-3-bulk`. Parts 1, 1b and 2 are expected to be in `main` already.

### What changed

- **Prices** is three screens: **Rate change** (rate, check, publish), **Change many** and **Offers**. **why?** shows the sums behind a price and the shop tile.
- **Products** has **Select**: change prices, put on offer or end offers for several products.
- A Manager's new rate and prices reach the Owner as **one card** on Today.
- In **Practice**, the **Products** tab, then **Prices**, works the same way.

**This release changes the database** (migration `0012`: one empty column and an index). The staging deploy applies it by itself.

### 1. Push and open the pull request

Wait until the agent says the checks and the final review have passed. Then, from the repository folder:

```sh
git push -u origin admin-3-bulk
```

Open a pull request into `main` on GitHub. Wait for `verify`, `container` and `e2e` to pass, then choose **Create a merge commit**, not squash.

If a job stops with "Data limit exceeded", it is the image download, not the code: run that job again.

### 2. Try it on staging (twenty minutes, on your phone)

Check that the deploy workflow on GitHub turned green, then follow [runbook section 22](../../../docs/runbook.md#22-staging-check-after-admin-redesign-part-3).

### If something is wrong

Approve or send back any waiting batch on Today first. Then [roll back](../../../docs/runbook.md#7-rollback) the staging service, or revert the merge on GitHub. Leave the new database column where it is: the earlier app ignores it.
