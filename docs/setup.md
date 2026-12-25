# argiva setup guide

Everything you need to set up **once** before argiva can be built on your computer and deployed to the internet: accounts, tools, Google Cloud, the Neon database, and GitHub settings.

For everyday work after setup (running locally, deploying, rolling back, fixing problems, costs), see the [runbook](runbook.md).

How to read the commands:

- Text in angle brackets, such as `<PROJECT_ID>`, is a value you choose or look up. Replace the whole thing, brackets included.
- No real secret appears in this file. When a command needs a password or connection string, you type it into your own terminal. It never gets saved to a file, a chat, or your shell history.
- Commands are for macOS (zsh). They also work in bash.

---

## 1. Overview and checklist

**Search (redesign part 2) uses a database add-on, `pg_trgm`.** The next deploy switches it on by itself; you do nothing. We have **not yet checked that the hosted database allows it**: the first staging deploy will show. If that deploy fails while preparing the database, see [runbook section 17](runbook.md#17-home-page-words-and-pictures-search-and-known-limits). Production needs it too.

**The product page (redesign part 3) needs nothing new from you:** no account, secret, setting or database change. The wording that still needs your confirmation (the proposed returns text) and the size facts it could show are listed in [runbook section 18](runbook.md#18-the-product-page).

**Products, stock and prices (stage 2a), and price changes, offers and history (stage 3), need no new setup from you:** no new account, secret or GitHub setting. The next deploy adds the new database tables by itself. Photos (stage 2b) need a Cloudflare R2 account: see [section 9](#9-photo-storage-cloudflare-r2-optional). Without it the site deploys as before, with photo uploading off. Showing the site at your own domain (**not yet tried against a real Cloudflare account**) is [section 10](#10-domain-and-cloudflare).

> **Before the admin sign-in work reaches `main`:** if your Google Cloud and GitHub setup already exists, do [section 6, steps 6.1 to 6.3](#6-admin-sign-in-before-the-merge) first. Until then every deploy stops.

Do the steps in this order. Each one depends on the ones before it.

| # | Step | Where | Needed for |
| --- | --- | --- | --- |
| 1 | Install the tools on your computer | [2.1](#21-tools-on-your-computer) | Running the site locally |
| 2 | GitHub account and plan choice | [2.2](#22-github-account-and-plan) | Storing code, CI, deploys |
| 3 | Google account and Google Cloud billing | [2.3](#23-google-account-and-google-cloud-billing) | Hosting |
| 4 | Neon account | [2.4](#24-neon-account) | The database |
| 5 | Commit and push the code to `main` | [2.5](#25-push-the-code) | CI starts running |
| 6 | Google Cloud project, budget, services, accounts, login for GitHub | [3](#3-google-cloud-setup) | Deploys |
| 7 | Neon project and branches | [4](#4-neon-setup) | Staging and production data |
| 8 | Database secrets in Google | [3.8](#38-store-the-database-connection-strings-in-secret-manager) | The site can reach the database |
| 9 | GitHub variables, environments and branch rules | [5](#5-github-settings) | Deploys |
| 10 | Admin sign-in secret and its GitHub variable (Google sign-in is optional) | [6](#6-admin-sign-in-before-the-merge) | Deploys, and signing in at `/admin` |
| 11 | First deploy and check | [7](#7-first-deploy-and-check) | Staging is live |
| 12 | Create the first Owner and check sign-in | [8](#8-create-the-first-owner-and-check-sign-in) | Using the admin |
| 13 | Domain and Cloudflare: show the site at `argivasilvers.com` (staging first) | [10](#10-domain-and-cloudflare) | Visitors using your own address |
| 14 | Mailbox at your own domain (Zoho, free) | [11](#11-email-zoho-mail) | Customers writing to `support@argivasilvers.com` |
| 15 | Stay on free plans, and GitHub security | [12](#12-staying-free), [13](#13-github-security-settings) | No bills; safer releases |
| 16 | Google Search Console and Google Business Profile (before opening) | [14](#14-be-found-on-google-before-opening) | People finding the shop |

Only steps 1, 2 and 5 are needed to work on the site locally. The other steps are only for putting it on the internet. If the code already on `main` includes the admin, do step 10 before you set `GCP_PROJECT_ID` (step 9), because that variable switches deploys on.

The storefront needs one extra permission so that deploys can prepare the database: see [section 3.8](#38-store-the-database-connection-strings-in-secret-manager). If you set up Google Cloud before 26 November 2026, run that last command block once **before** merging to `main`. The admin sign-in adds one new secret per environment ([section 6](#6-admin-sign-in-before-the-merge)). The policies are drafts and require owner and legal review before publication.

---

## 2. Accounts and tools

### 2.1 Tools on your computer

| Tool | Why | Install | Check |
| --- | --- | --- | --- |
| **Git** | Version control | Comes with Apple's Command Line Tools: run `xcode-select --install` | `git --version` |
| **Node.js 22 or newer** | Builds and runs the site | <https://nodejs.org> (choose the LTS installer), or Homebrew: `brew install node@22` | `node --version` |
| **Docker Desktop** | Runs the site and database exactly as in production | <https://www.docker.com/products/docker-desktop/> | `docker compose version` |
| **Google Cloud CLI (`gcloud`)** | One-time cloud setup (section 3) | <https://cloud.google.com/sdk/docs/install> | `gcloud --version` |
| GitHub CLI (`gh`), optional | Set GitHub variables from the terminal | <https://cli.github.com> | `gh --version` |
| VS Code, optional | Editor | <https://code.visualstudio.com> | |

You **don't** need to install pnpm (the package manager). The repo runs it through `npx`. See [runbook section 1](runbook.md#how-we-run-pnpm).

Docker Desktop's licence is free for personal use and small businesses. Check its current terms on the Docker website if your business grows.

### 2.2 GitHub account and plan

1. If you don't have one, sign up at <https://github.com/signup>. Turn on two-factor authentication: **Settings → Password and authentication**.
2. The repository is `github.com/surendar0101/argiva`.
3. Decide whether the repository is **public** or **private**. On the free plan this decides which safety features you get.

| Feature we use | Free, public repo | Free, private repo | Pro, private repo |
| --- | --- | --- | --- |
| CI on every push | Yes, unlimited minutes | Yes, within a monthly free quota | Yes, bigger quota |
| Environments (`staging`, `production`) with their own variables | Yes | **No** | Yes |
| Your approval before each production deploy ("required reviewers") | Yes | **No** | **No** (needs Enterprise for private repos) |
| Protecting `main` (CI must pass first) | Yes | **No** | Yes |

Check GitHub's current pricing page before you decide, because plans change: <https://github.com/pricing>.

**Recommended: Free plan with a public repository.** Everything in this guide works as written. Nothing secret is in the repository:

- GitHub logs in to Google with short-lived tokens, so no key is stored.
- Database passwords live in Google Secret Manager.
- `.env.local` files are never committed.

What becomes public: the code and the documents in `docs/` and `sdd/`, including decisions, plans, the budget and brand content.

**Free plan with a private repository** works too, but the deploy workflows must first be changed:

- Per-environment variables become repository variables with `STAGING_` / `PROD_` prefixes.
- Pushing a version tag replaces the approval step.
- Google login is limited to `main` and version tags.

Those changes are **not made yet**. Tell the assistant which option you chose, and it will update the workflows and section 5 of this guide.

To change visibility: **Settings → General → Danger Zone → Change repository visibility**.

### 2.3 Google account and Google Cloud billing

1. Use a Google account that you control, preferably the business one. All cloud resources will belong to it.
2. Open <https://console.cloud.google.com>, accept the terms, and choose your country.
3. Create a **billing account** under **Billing → Manage billing accounts → Create account**. Follow the prompts: it asks for a payment method and may ask for business details. Google sometimes offers new accounts a free trial credit; the sign-up page shows the current offer.
4. Note the billing account's **currency**. The ₹500 budget alert in section 3.4 must use the same currency.
5. Install the `gcloud` CLI (section 2.1) and log in:

   ```sh
   gcloud auth login
   gcloud billing accounts list
   ```

   The second command shows your billing account ID, which looks like `XXXXXX-XXXXXX-XXXXXX`. You need it in section 3.2.

Why Google Cloud Run in Mumbai: see [ADR 0003](adr/0003-cloud-hosting.md).

### 2.4 Neon account

1. Sign up at <https://neon.tech>. Using "Sign in with GitHub" or your Google account is fine.
2. Stay on the free plan. Don't create the project yet; section 4 covers that.

Why Neon: see [ADR 0004](adr/0004-tech-stack.md).

### 2.5 Push the code

All workflows, deploys and branch protection use a branch called `main`. It must exist on GitHub and be the **default branch**.

If you haven't got `main` yet (for example, the work is on `develop`), create it once:

```sh
git switch develop
git pull
git switch -c main
git push -u origin main
```

Then on GitHub go to **Settings → General → Default branch**, switch it to `main` and confirm. You can delete leftover branches such as `master` from the **Branches** page afterwards.

From then on, review the changes, then commit and push them to `main` yourself:

```sh
git status
git add -A
git commit -m "Describe the change"
git push origin main
```

Then open the repository's **Actions** tab. The **CI** workflow should run and turn green. The deploy workflows show as skipped until section 5 is finished. That's expected.

---

## 3. Google Cloud setup

This sets up Google Cloud so that GitHub can deploy the site. Do it once. It takes about an hour, and most of that is waiting for pages to load.

### Words used in this section

- **Google Cloud project:** a container for everything argiva uses in Google Cloud. Billing and permissions are attached to it.
- **Cloud Run:** the Google service that runs our container image and gives it a web address. It starts copies of the site ("instances") when visitors arrive and stops them when nobody is visiting.
- **Revision:** every deploy to Cloud Run creates a new, numbered, unchangeable revision. Older revisions stay available, which is what makes rollback possible.
- **Artifact Registry:** Google's storage for container images. CI pushes each built image here.
- **Service account:** a non-human Google account that a program uses. We make two of them:
  - `argiva-deployer` is used by GitHub Actions to push images and deploy.
  - `argiva-runtime` is the identity the running website uses. It can read only the secrets you give it: the database secret ([3.8](#38-store-the-database-connection-strings-in-secret-manager)) and the sign-in secrets ([section 6](#6-admin-sign-in-before-the-merge)).
- **Secret Manager:** Google's locked store for secrets such as the database password. The site reads the secret when it starts. The secret never appears in GitHub or in the code.
- **Workload Identity Federation (WIF):** lets GitHub Actions log in to Google Cloud with a short-lived token that GitHub issues for each workflow run. No long-lived key file is created or stored anywhere, so there is nothing to leak. The token uses a standard called **OIDC** (OpenID Connect).
- **Role:** a named set of permissions, such as `roles/run.admin`.

### 3.1 Install and log in to the Google Cloud CLI

If you didn't already do it in section 2.3, install `gcloud` (<https://cloud.google.com/sdk/docs/install>) and log in:

```sh
gcloud auth login
```

### 3.2 Choose names and keep them in your terminal

Paste this block once, after replacing the placeholders. The later commands reuse these values. If you open a new terminal window, paste the block again.

```sh
PROJECT_ID="<PROJECT_ID>"                  # your choice: 6–30 characters, lowercase letters, digits and hyphens, globally unique, e.g. argiva-site
BILLING_ACCOUNT_ID="<BILLING_ACCOUNT_ID>"  # from: gcloud billing accounts list
GITHUB_REPO="<GITHUB_OWNER>/<REPO>"        # e.g. surendar0101/argiva
REGION="asia-south1"                       # Mumbai
POOL="github"                              # WIF pool name (you can keep this)
PROVIDER="argiva-repo"                     # WIF provider name (you can keep this)
DEPLOYER_SA="argiva-deployer@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="argiva-runtime@${PROJECT_ID}.iam.gserviceaccount.com"
```

### 3.3 Create the project and link billing

```sh
gcloud projects create "$PROJECT_ID" --name="argiva"
gcloud config set project "$PROJECT_ID"
gcloud billing projects link "$PROJECT_ID" --billing-account="$BILLING_ACCOUNT_ID"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
echo "$PROJECT_NUMBER"
```

The project number is a long number that Google assigns. Some later values need it.

### 3.4 Set a ₹500 monthly budget alert

A budget alert sends an email when spending passes 50 %, 90 % and 100 % of ₹500 in a month. **It does not stop spending.** It only warns you.

```sh
gcloud services enable billingbudgets.googleapis.com
gcloud billing budgets create \
  --billing-account="$BILLING_ACCOUNT_ID" \
  --display-name="argiva monthly" \
  --budget-amount=500INR \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=0.9 \
  --threshold-rule=percent=1.0 \
  --filter-projects="projects/$PROJECT_ID"
```

- The emails go to the billing account's administrators and billing users, which is you.
- The currency in `--budget-amount` must match your billing account's currency. If your billing account isn't in INR, the command fails. Use the account's currency, or create the budget in the console instead: <https://console.cloud.google.com/billing/budgets>.
- If anything about the flags fails, run `gcloud billing budgets create --help` to see the exact flags your installed version accepts.

### 3.5 Turn on the Google services we use

```sh
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  iamcredentials.googleapis.com \
  secretmanager.googleapis.com \
  sts.googleapis.com
```

`iamcredentials` and `sts` are the two services behind Workload Identity Federation.

### 3.6 Create the image repository and keep only the last 10 images

```sh
gcloud artifacts repositories create argiva \
  --repository-format=docker \
  --location="$REGION" \
  --description="argiva container images"
```

Old images cost storage, so a **cleanup policy** deletes them automatically. A "keep" rule alone deletes nothing. You need a "delete everything" rule plus a "keep the 10 newest" rule. When both rules match an image, the keep rule wins.

```sh
cat > /tmp/argiva-cleanup-policy.json <<'EOF'
[
  {
    "name": "delete-old",
    "action": { "type": "Delete" },
    "condition": { "tagState": "any" }
  },
  {
    "name": "keep-last-10",
    "action": { "type": "Keep" },
    "mostRecentVersions": { "keepCount": 10 }
  }
]
EOF

# 1. Preview first: this only logs what it would delete.
gcloud artifacts repositories set-cleanup-policies argiva \
  --location="$REGION" --policy=/tmp/argiva-cleanup-policy.json --dry-run

# 2. Then turn it on for real.
gcloud artifacts repositories set-cleanup-policies argiva \
  --location="$REGION" --policy=/tmp/argiva-cleanup-policy.json --no-dry-run
```

Cleanup runs in the background and can take about a day to start working.

**Important:** production deploys reuse an image that staging already built (see [runbook section 6](runbook.md#6-deploying)). Production can only deploy a commit whose image is still among the 10 newest. Tag releases soon after staging is verified.

### 3.7 Create the two service accounts

```sh
gcloud iam service-accounts create argiva-deployer --display-name="argiva deployer (GitHub Actions)"
gcloud iam service-accounts create argiva-runtime  --display-name="argiva runtime (Cloud Run)"
```

Give the deployer only what deploying needs:

```sh
# Deploy and manage Cloud Run services in this project.
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$DEPLOYER_SA" --role="roles/run.admin"

# Push images to the argiva image repository.
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$DEPLOYER_SA" --role="roles/artifactregistry.writer"

# Start Cloud Run services that run as argiva-runtime (on that one account only, not project-wide).
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:$DEPLOYER_SA" --role="roles/iam.serviceAccountUser"
```

Why `run.admin` and not the smaller `run.developer`: the deploy uses `--allow-unauthenticated` so that the public can visit the site. That flag changes who may call the service, and only `run.admin` includes that permission. The role applies to this project only.

The runtime account gets no project-wide roles. Section 3.8 lets it read the two database secrets, and lets the deployer read those same two secrets so that it can prepare the database. [Section 6](#6-admin-sign-in-before-the-merge) lets the runtime account (not the deployer) read the sign-in secrets.

### 3.8 Store the database connection strings in Secret Manager

Do section 4 (Neon) first so that you have the two connection strings. Then create one secret per environment. The secrets are kept in Mumbai only:

```sh
gcloud secrets create argiva-staging-database-url    --replication-policy=user-managed --locations="$REGION"
gcloud secrets create argiva-production-database-url --replication-policy=user-managed --locations="$REGION"
```

Add each value without it showing on screen or in your shell history. Do this in two separate steps; never paste both blocks at once.

First, run this line **on its own**. The terminal then waits and shows nothing. Paste the **staging** connection string and press Enter:

```sh
read -rs DB_URL
```

Then run these lines. They store the value and forget it. If nothing was pasted, nothing is stored:

```sh
[ -n "$DB_URL" ] && printf '%s' "$DB_URL" | gcloud secrets versions add argiva-staging-database-url --data-file=-
unset DB_URL
```

Repeat both steps with the **production** connection string and `argiva-production-database-url`.

(`printf '%s'` matters. It sends the value without an extra line break at the end, which would otherwise become part of the password.)

Let the runtime account read these two secrets, and only these:

```sh
for SECRET in argiva-staging-database-url argiva-production-database-url; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:$RUNTIME_SA" --role="roles/secretmanager.secretAccessor"
done
```

Let the **deployer** read the same two secrets. Each deploy creates or updates the database tables and adds missing reference data before the new version goes live, so it needs the connection string:

```sh
DEPLOYER_SA="argiva-deployer@${PROJECT_ID}.iam.gserviceaccount.com"
for SECRET in argiva-staging-database-url argiva-production-database-url; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:$DEPLOYER_SA" --role="roles/secretmanager.secretAccessor"
done
```

If you are running this in a new terminal, set `PROJECT_ID` first (`PROJECT_ID=<PROJECT_ID>`).

The trade-off: a GitHub workflow from this repository can now read the database connection strings, including production's. Production deploys still wait for your approval, and the workload identity rule in [section 3.9](#39-let-github-actions-log-in-workload-identity-federation) limits sign-in to this repository. Protect `main` ([section 5.3](#53-protect-the-main-branch)), and don't add collaborators you wouldn't trust with the data. [ADR 0015](adr/0015-migrations-and-browser-tests.md) records the alternative.

To change a value later, do the same two steps again. That adds a new version. Cloud Run reads `latest` whenever an instance starts, so redeploy (or wait for instances to restart) to use the new value.

### 3.9 Let GitHub Actions log in (Workload Identity Federation)

These steps follow the official guide in the `google-github-actions/auth` README ("Workload Identity Federation through a Service Account").

```sh
# 1. A pool groups outside identity providers.
gcloud iam workload-identity-pools create "$POOL" \
  --project="$PROJECT_ID" --location="global" \
  --display-name="GitHub Actions"

# 2. A provider trusts GitHub's token issuer, but only for tokens from our repository.
gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
  --project="$PROJECT_ID" --location="global" \
  --workload-identity-pool="$POOL" \
  --display-name="argiva repository" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$GITHUB_REPO'"

# 3. Allow workflows from our repository to act as argiva-deployer.
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER_SA" \
  --project="$PROJECT_ID" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$GITHUB_REPO"

# 4. Print the provider's full name. This is the GCP_WIF_PROVIDER value for section 5.
gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --project="$PROJECT_ID" --location="global" \
  --workload-identity-pool="$POOL" --format="value(name)"
```

Step 4 prints something like `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/argiva-repo`.

The `--attribute-condition` line matters for security. Without it, any GitHub repository could ask for a token. With it, only `<GITHUB_OWNER>/<REPO>` can.

New permissions can take up to 5 minutes to take effect. If the first deploy fails at the "auth" step straight after setup, wait and re-run it.

---

## 4. Neon setup

**Neon** is the hosted Postgres database service (see [ADR 0004](adr/0004-tech-stack.md)). Its free plan pauses the database when nobody uses it and wakes it on the next request.

1. In Neon, create a project named `argiva`.
2. **Region:** pick the region closest to Mumbai from Neon's current list. Check the list at the time you sign up, because it changes. If Neon offers no region in India, choose the nearest one and **note it for the data-protection (DPDP) review**, because customer data would then be stored outside India. Record your choice in [docs/decisions.md](decisions.md).
3. **Branches:** a Neon branch is a separate copy of the database.
   - The default branch (usually called `main`) is **production**.
   - Create a second branch named `staging` from it. Staging gets its own data, so testing can't touch production data.
4. For each branch, copy the connection string:
   - Use the **pooled** connection string (its host name contains `-pooler`). Pooling lets many short Cloud Run requests share a few database connections. (The application code in `@argiva/db` is configured with `prepare: false` for full compatibility with Neon's PgBouncer transaction pooling).
   - Make sure it ends with `sslmode=require` so that traffic is encrypted.
   - It starts with `postgresql://`. The app accepts that.
5. Put the two strings into Secret Manager as described in section 3.8. Don't paste them anywhere else: not into GitHub, not into a chat, not into a file in the repo.

---

## 5. GitHub settings

All of this is in the repository's **Settings** on github.com. No GitHub secrets are needed, because Google login uses Workload Identity Federation (section 3.9).

This section assumes a **public** repository, or a plan that includes environments (see section 2.2). On a private repository with the free plan, wait for the workflow changes described in section 2.2 before doing this section.

### 5.1 Repository variables

Go to **Settings → Secrets and variables → Actions → Variables tab → New repository variable**.

| Name | Value |
| --- | --- |
| `GCP_PROJECT_ID` | `<PROJECT_ID>` |
| `GCP_REGION` | `asia-south1` |
| `GCP_AR_REPOSITORY` | `argiva` |
| `GCP_WIF_PROVIDER` | the output of section 3.9 step 4: `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/<POOL>/providers/<PROVIDER>` |
| `GCP_DEPLOY_SA` | `argiva-deployer@<PROJECT_ID>.iam.gserviceaccount.com` |

Both deploy workflows skip themselves until `GCP_PROJECT_ID` is set. Set it **last**, once everything else is in place.

### 5.2 Environments

Go to **Settings → Environments → New environment**. Create `staging` and `production`, and add these **environment variables** to each:

| Name | `staging` | `production` |
| --- | --- | --- |
| `CLOUD_RUN_SERVICE` | `argiva-web-staging` | `argiva-web` |
| `GCP_RUNTIME_SA` | `argiva-runtime@<PROJECT_ID>.iam.gserviceaccount.com` | same |
| `APP_ENV` | `staging` | `production` |
| `APP_BASE_URL` | the staging URL (see [first deploy](runbook.md#first-deploy-of-staging-the-app_base_url-chicken-and-egg) in the runbook) | the production URL (`https://`) |
| `INSTAGRAM_URL` | `https://www.instagram.com/argiva_silvers/` | `https://www.instagram.com/argiva_silvers/` |
| `DATABASE_URL_SECRET` | `argiva-staging-database-url` | `argiva-production-database-url` |
| `CLOUD_RUN_MAX_INSTANCES` | `2` | `2` |
| `AUTH_SECRET_NAME` (required, [6.3](#63-add-the-github-variable)) | `argiva-staging-auth-secret` | `argiva-production-auth-secret` |
| `GOOGLE_CLIENT_ID` (optional, [6.4](#64-google-sign-in-optional)) | staging client ID | production client ID |
| `GOOGLE_CLIENT_SECRET_NAME` (optional, with the one above) | `argiva-staging-google-client-secret` | `argiva-production-google-client-secret` |
| `TRUSTED_PROXY_RANGES` (optional, [6.5](#65-address-ranges-of-a-proxy-in-front-optional-later)) | leave unset | leave unset |
| `EDGE_SHARED_SECRET_NAME` (optional, only with the Cloudflare forwarder) | `argiva-staging-edge-secret` | `argiva-production-edge-secret` |
| `SHOP_LOOK_ID` (optional, [how looks work](looks.md)) | leave unset | leave unset |

`EDGE_SHARED_SECRET_NAME` is the **name** of a Secret Manager secret, never its value (letters, digits, hyphens and underscores, up to 255). When set, the deploy gives the site that secret, and the site then refuses any request that does not carry it. The deploy's smoke test reads the value to send it, so the deploy service account (`GCP_DEPLOY_SA`) needs **Secret Manager Secret Accessor on this one secret** (grant it on the secret, not on the project). The value is masked in the deploy log and is given to the smoke test step only. The full Cloudflare setup is in [section 10](#10-domain-and-cloudflare).

`CLOUD_RUN_MAX_INSTANCES` caps how many copies of the site can run at once. That limits the cost if something floods the site with traffic.
The deploy stops at its first step if `APP_ENV` is not `staging` or `production`, if `APP_BASE_URL` is not a full `https://` address, or if `INSTAGRAM_URL` is set to something that is not a full address.

`INSTAGRAM_URL` is optional, but setting the approved profile URL enables the contact/footer links and the Organization structured-data profile.

On the **production** environment also set:

- **Required reviewers:** add yourself. Every production deploy then waits for your approval.
- **Prevent self-review:** leave this **unticked**. If you are the only reviewer and tick it, you can't approve your own releases.
- **Deployment branches and tags:** choose "Selected branches and tags", click **Add deployment branch or tag rule**, choose **Tag**, and enter `v*.*.*`. Only version tags can deploy to production.

### 5.3 Protect the `main` branch

Go to **Settings → Branches → Add branch protection rule** (or **Rules → Rulesets**). For branch `main`:

- Require a pull request before merging.
- Require status checks to pass, and add `verify` and `container`. GitHub shows them as "CI / verify" and "CI / container", and they only appear in the search box after CI has run at least once.

### 5.4 Things to know

- The staging deploy listens for "CI finished on `main`". GitHub only starts that kind of workflow (`workflow_run`) when the workflow file is already on the default branch. So staging deploys begin from the first CI run on `main` **after** `deploy-staging.yml` has been merged to `main`.
- Optional: you can set variables from the terminal with the GitHub CLI instead of the website, for example `gh variable set GCP_REGION --body asia-south1` or `gh variable set APP_ENV --env staging --body staging`.

---

## 6. Admin sign-in (before the merge)

The admin at `/admin` needs a **sign-in secret**: a long random value that signs the sign-in cookies and encrypts everyone's authenticator keys. The website refuses to start without it.

> **Do steps 6.1 to 6.3 before this work reaches `main`.**
>
> - Without the GitHub variable `AUTH_SECRET_NAME`, the staging deploy stops at its first step, "Check deployment settings". Nothing is built or changed.
> - If the variable holds a wrong secret name, or the runtime account may not read the secret, the check cannot tell. The deploy fails only at the last release step, "Deploy to Cloud Run", **after** the database has already been updated. The old version keeps serving, and the update only adds tables and columns, so the old version still works. Fix the name or the permission and re-run the workflow.
> - The real deploy and real Google sign-in are **unproven** until you try them. The deploy workflow has only been tested with a stand-in for Google's tool, and Google sign-in only with a stand-in for Google.

Do each step for **staging** and for **production**. Production must be done before you push your first release tag.

If you are in a new terminal window, paste the block in [section 3.2](#32-choose-names-and-keep-them-in-your-terminal) again.

### 6.1 Create the sign-in secrets

Create one secret per environment, kept in Mumbai like the database secrets:

```sh
gcloud secrets create argiva-staging-auth-secret    --replication-policy=user-managed --locations="$REGION"
gcloud secrets create argiva-production-auth-secret --replication-policy=user-managed --locations="$REGION"
```

Fill each one with its own random value. The value goes straight from the generator into Secret Manager: it is never shown, saved to a file or put in your shell history. You don't need to know it.

```sh
openssl rand -base64 48 | tr -d '\n' | gcloud secrets versions add argiva-staging-auth-secret --data-file=-
openssl rand -base64 48 | tr -d '\n' | gcloud secrets versions add argiva-production-auth-secret --data-file=-
```

The site requires at least 32 characters (this gives 64) and refuses a value starting `local-only`, which marks the examples in this repository.

**Don't change this secret casually.** Adding a new value signs everyone out and breaks every authenticator. Read [runbook section 10](runbook.md#changing-the-sign-in-secret) first.

### 6.2 Let the website read them

Give the **runtime** account access to these two secrets:

```sh
for SECRET in argiva-staging-auth-secret argiva-production-auth-secret; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:$RUNTIME_SA" --role="roles/secretmanager.secretAccessor"
done
```

The deployer account does **not** need access. Deploys pass only the secret's name to Cloud Run; the only secrets a deploy reads are the database address and, once you do [section 10](#10-domain-and-cloudflare), the edge secret (for the smoke test).

### 6.3 Add the GitHub variable

Go to **Settings → Environments**, open `staging`, and add the **environment variable** `AUTH_SECRET_NAME` with the value `argiva-staging-auth-secret`. Do the same in `production` with `argiva-production-auth-secret`. The value is the secret's **name**, never the secret itself.

While you are there, check `APP_BASE_URL` in each environment. It must be exactly the `https://` address people type to open the site, with no `/` at the end. If it differs, the site still deploys and looks healthy, but **signing in fails**.

### 6.4 Google sign-in (optional)

You can skip this now and add it later. Without it, people sign in with email and password, and no Google button is shown.

For each environment:

1. In the [Google Cloud console](https://console.cloud.google.com), choose your project, open **APIs & Services** (or **Google Auth Platform**), and set up the consent screen if asked. Google changes these screens; follow what it shows. If Google limits who may use the app until it is published, add your staff as test users or publish it.
2. Create an **OAuth client ID** of type **Web application**.
3. Add this **authorised redirect URI**, using that environment's `APP_BASE_URL`:

   ```
   <APP_BASE_URL>/api/auth/callback/google
   ```

4. Google shows a **client ID** and a **client secret**. Store the secret in Secret Manager in three separate steps. Run one block at a time.

   **(a)** Create the empty secret:

   ```sh
   gcloud secrets create argiva-staging-google-client-secret --replication-policy=user-managed --locations="$REGION"
   ```

   **(b)** Run this line **on its own**. The terminal then waits and shows nothing. Paste the client secret and press Enter:

   ```sh
   read -rs GOOGLE_SECRET
   ```

   **(c)** Store the value, forget it, and let the website read it. If nothing was pasted, nothing is stored; do (b) and (c) again.

   ```sh
   [ -n "$GOOGLE_SECRET" ] && printf '%s' "$GOOGLE_SECRET" | gcloud secrets versions add argiva-staging-google-client-secret --data-file=-
   unset GOOGLE_SECRET
   gcloud secrets add-iam-policy-binding argiva-staging-google-client-secret \
     --member="serviceAccount:$RUNTIME_SA" --role="roles/secretmanager.secretAccessor"
   ```

   For production, repeat (a) to (c) with `argiva-production-google-client-secret`.
5. In that GitHub environment, add **both** variables: `GOOGLE_CLIENT_ID` (the client ID) and `GOOGLE_CLIENT_SECRET_NAME` (the secret's name). Setting only one stops the deploy at its first step.
6. Deploy (or re-run the latest deploy), then do the Google check in [section 8.4](#84-check-google-sign-in-only-you-can-do-this).

Google sign-in never creates an account. Only a person the Owner has added, who is active, gets in, and only if Google reports their email as verified. They must first have signed in with their temporary password and chosen their own.

### 6.5 Address ranges of a proxy in front (optional, later)

Leave this alone while people reach Cloud Run directly (its `run.app` address). The Cloudflare route is set up in [section 10](#10-domain-and-cloudflare).

The site limits how often one visitor address may try to sign in. **If you later put Cloudflare in front**, the site would see Cloudflare's addresses instead of your visitors', and many people would share one limit. Then:

1. Set the environment variable `TRUSTED_PROXY_RANGES` to Cloudflare's address ranges, **all of them, IPv4 and IPv6**, separated by commas. Copy them from Cloudflare's published list at <https://www.cloudflare.com/ips/>. Every part must look like `address/number` (for example `203.0.113.0/24`, which is only a documentation example). No trailing comma. Both the deploy check and the website refuse other forms.
2. Re-check that list now and then, because it changes.
3. **Restrict direct access to the `run.app` address**, so that visitors can only arrive through Cloudflare. **Done by the Cloudflare Worker work** ([ADR 0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md)): the Worker adds a shared secret that the site checks. The steps are in [section 10](#10-domain-and-cloudflare); points 1, 2 and 4 are repeated there in order.
4. Update `APP_BASE_URL` if the public address changes (and the Google redirect address with it).

---

## 7. First deploy and check

1. Make sure every variable from sections 5 and 6 is set, with `GCP_PROJECT_ID` set last.
2. Follow the [first staging deploy steps](runbook.md#first-deploy-of-staging-the-app_base_url-chicken-and-egg) in the runbook. Staging needs its own web address in `APP_BASE_URL`, and that address is only known after the first deploy.
3. Open `<staging URL>/api/health`. It should show `"status":"ok"` and the deployed version.
4. Open `<staging URL>/api/ready`. It should show `"db":"ok"`. If it shows `"db":"down"`, see [runbook section 8](runbook.md#8-troubleshooting).
5. Open `<staging URL>/admin`. It should show the sign-in screen.
6. Create the first Owner ([section 8](#8-create-the-first-owner-and-check-sign-in)).
7. Tell the assistant that staging is live. Phase 2 is then complete.

From here on, the [runbook](runbook.md) covers releases to production, rollback and costs.

The admin redesign (Part 2, products) needs no new account, setting or secret. It changes the database, and the deploy workflow applies that change itself (it runs the migrations and the seed before the new version goes live). After a staging deploy, do the [check in runbook section 21](runbook.md#21-staging-check-after-admin-redesign-part-2).

---

## 8. Create the first Owner and check sign-in

Do this **after** a deploy has succeeded for that environment, because the deploy creates the database tables. Do it once for staging and once for production.

### 8.1 Prepare your computer

In Terminal, go to the **project folder** (the one that holds `package.json`; not `apps/edge`, where section 10 leaves you), with the same code that was deployed, and run:

```sh
npx --loglevel=error pnpm@12.16.1 install --frozen-lockfile
npx --loglevel=error pnpm@12.16.1 --filter '@argiva/web^...' run build
```

The second command is needed: without it the Owner command stops with `ERR_MODULE_NOT_FOUND`.

### 8.2 Point the command at the right database

This reads the staging database address from Secret Manager without showing it. For production, use `argiva-production-database-url`.

```sh
export DATABASE_URL="$(gcloud secrets versions access latest --secret=argiva-staging-database-url)"
```

If you paste an address by hand instead, run this line **on its own**, then paste the address (nothing appears) and press Enter:

```sh
read -rs DATABASE_URL && export DATABASE_URL
```

Special characters in the database **user name or password** must be percent-encoded, or the command refuses the address:

| Character | `@` | `/` | `?` | `#` | `:` | `%` | space |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Write it as | `%40` | `%2F` | `%3F` | `%23` | `%3A` | `%25` | `%20` |

### 8.3 Create the Owner

Replace the email and name. Use an email you can sign in to with Google if you plan to use Google sign-in.

```sh
npx --loglevel=error pnpm@12.16.1 owner-account create --email <YOUR_EMAIL> --name "<Your name>"
unset DATABASE_URL
```

> **Type `owner-account`, never `pnpm owner`.** `pnpm owner` runs npm's own `owner` command instead of ours, which contacts the public package registry.

The command prints `Database: <host>:<port>/<name>` and then acts at once, without asking. Check that line is the database you meant. It then prints a **temporary password, once only**. If you lose it, first repeat step 8.2 (the last line above made the terminal forget the database address), then run the same command with `reset-password` instead of `create` (no `--name` needed).

| It says | Meaning |
| --- | --- |
| `DATABASE_URL is not set` | Step 8.2 was skipped, or this is a new terminal window |
| `DATABASE_URL is not a usable address` | Check the address and the percent-encoding |
| `The command failed` straight after the `Database:` line | Nothing changed. Often the database has no tables yet (deploy first) or can't be reached |
| `An active Owner already exists` | Add people from the admin, or use `reset-password` / `reset-code` |
| `Someone with this email has already been added` | That email is taken, even if the person is deactivated |

The extra `ERR_PNPM_...` lines pnpm prints after a refusal can be ignored.

Then, in a browser:

1. Open `<APP_BASE_URL>/admin` and sign in with your email and the temporary password.
2. Choose your own password (12 to 128 characters).
3. Enter that password again, scan the QR code with an authenticator app (or type the setup key), **save the ten backup codes somewhere safe**, and enter the 6-digit code.

You are in. Add other people under **People**. [Runbook section 10](runbook.md#10-admin-accounts-and-sign-in) covers daily use.

Create a second Owner for someone you trust if you can. It is the easiest way back in if you lose your password or phone.

### 8.4 Check Google sign-in (only you can do this)

Only if you set up [6.4](#64-google-sign-in-optional). On staging first:

1. The sign-in screen shows **Sign in with Google**.
2. A person who was added, is active and has already changed their temporary password gets in with Google. An Owner or Manager is then asked for the authenticator code.
3. A Google account that was **not** added is refused with "Google sign-in did not work".

If any of these behaves differently, tell the assistant.

---

## 9. Photo storage: Cloudflare R2 (optional)

Product photos are stored in Cloudflare R2. Until you do this section, deploys work as before and photo uploading stays off. Do it once for staging and, if you want a separate bucket, again for production. **Not yet tried against a real R2 account:** the code is tested against a stand-in, so expect to check the first real upload (and fix a setting here) before relying on it.

**Cost.** Checked on 9 December 2026 on [Cloudflare's R2 pricing page](https://developers.cloudflare.com/r2/pricing/): the free allowance each month is 10 GB of Standard storage, 1 million Class A (write) operations and 10 million Class B (read) operations, and there is no charge for data sent to the internet. It applies to Standard storage only. That page did not say whether a payment method is needed, and I could not confirm it elsewhere. **Cloudflare may ask for a payment method when you enable R2; confirm on their screens**, and check the pricing page again before you rely on these numbers, because they can change.

### 9.1 Account and a private bucket

1. Create a Cloudflare account at cloudflare.com, then open **R2 Object Storage** in the dashboard and enable it (this is where a payment method may be requested).
2. **Create bucket.** Name it, for example, `argiva-photos` (staging) or `argiva-photos-production`. Lowercase letters, digits and hyphens only.
3. Location: choose the **Asia-Pacific** hint. Trade-off: it keeps photos closer to visitors and to the Mumbai (asia-south1) server, and it is only a hint; Cloudflare may place the data elsewhere. You cannot change a bucket's location later.
4. Leave **public access off** (no `r2.dev` address, no custom domain). Trade-off: the site reads photos through its own server, which is a little slower than public links but means shoppers see photos of published products only, staff see the rest, and no one can list your bucket.

### 9.2 An access key limited to this bucket

In **R2 Object Storage → Manage API tokens → Create API token**, create an **Account API token** (not a User API token) with permission **Object Read & Write**, applied to **only this bucket**, **TTL forever**, and **no client IP address filtering** (the website's servers have no fixed address). Copy the **Access Key ID** and **Secret Access Key** now; Cloudflare shows the secret once. Trade-off: a key limited to one bucket can only harm that bucket if it leaks; an account-wide key would put every bucket at risk. Also note your **Account ID** (shown on the R2 overview page).

### 9.3 Cross-origin rule (CORS)

Browsers upload straight to R2 with a signed address, so the bucket must allow it. Bucket → **Settings → CORS policy → Add**, with:

- Allowed origins: the exact site address only, for example `https://staging.example.com`, with no trailing `/`, no `*`. It must start with **`https://`**: a rule written with `http://` looks almost right but the browser's address is `https://`, so every upload is refused and the screen says "The photo did not upload completely". Check it with `npx wrangler r2 bucket cors list <bucket>` from `apps/edge` after `wrangler login`.
- Allowed methods: `PUT`.
- Allowed headers: `content-type`.

Trade-off: allowing only the exact address stops other websites from using a stolen upload link from a visitor's browser; the cost is that this rule must be edited whenever the site address changes. The route to the website is now chosen (a Cloudflare Worker, [section 10](#10-domain-and-cloudflare)). Once the Worker serves an environment, change this rule to that environment's exact public address, for example `https://staging.argivasilvers.com`, and remove the `run.app` address from it. Until then use the real Cloud Run address of that environment. A wrong address shows up as upload errors in the browser.

### 9.4 Delete unfinished uploads after 1 day

Bucket → **Settings → Object lifecycle rules → Add rule**: prefix `pending/`, **delete objects 1 day** after upload. Trade-off: a photo that was uploaded but never attached to a product is removed automatically (no clutter, no cost); the cost is that a person who walks away for more than a day must upload again.

### 9.5 Put the two keys in Secret Manager

Type each value into your own terminal when prompted; never put them in a file or chat. For production use `production` in place of `staging`.

```sh
printf 'Access Key ID: '; read -rs KEY_ID; echo
printf '%s' "$KEY_ID" | gcloud secrets create argiva-staging-r2-key-id --data-file=- --replication-policy=automatic
unset KEY_ID
printf 'Secret Access Key: '; read -rs KEY_SECRET; echo
printf '%s' "$KEY_SECRET" | gcloud secrets create argiva-staging-r2-key-secret --data-file=- --replication-policy=automatic
unset KEY_SECRET

for SECRET in argiva-staging-r2-key-id argiva-staging-r2-key-secret; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:$RUNTIME_SA" --role="roles/secretmanager.secretAccessor"
done
```

The **runtime** account (`$RUNTIME_SA`, section 3.2) needs access; the deployer does not, because a deploy passes only the secret names. Trade-off: the keys live in Google, not GitHub, so they never appear in a workflow or its logs; rotating them means adding a new secret version and redeploying.

### 9.6 GitHub variables

In each environment (**Settings → Environments**) add all four, or none. If only some are set the deploy stops at its first step and names the missing ones.

| Name | Value |
| --- | --- |
| `R2_ACCOUNT_ID` | the Cloudflare Account ID |
| `R2_BUCKET` | the bucket name, such as `argiva-photos` |
| `R2_ACCESS_KEY_SECRET_NAME` | `argiva-staging-r2-key-id` (the secret's **name**) |
| `R2_SECRET_KEY_SECRET_NAME` | `argiva-staging-r2-key-secret` (the secret's **name**) |

With all four set, the next deploy runs the site with `STORAGE_DRIVER=r2`. From stage 2b **every** deploy uses **1 GiB** of memory, with or without the four settings (photo processing needs more than the earlier 512 MiB; with the default request-based billing, Cloud Run charges for memory only while handling requests, so with scale-to-zero the extra cost is small; this does not hold if you switch the service to instance-based billing). To switch uploading off again, remove the four variables and redeploy.

---

## 10. Domain and Cloudflare

This makes the site answer at your own address, for example `https://staging.argivasilvers.com`, instead of the long `run.app` address. Why this route was chosen, and what it costs: [ADR 0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md). In short: Cloudflare (free) holds your domain's DNS, and a small **Worker** (code in `apps/edge`) passes each visit on to Cloud Run. The Worker also adds a **shared secret**, and the site refuses any visit that does not carry it, so nobody can bypass Cloudflare through the `run.app` address.

**Both addresses are live as of 10 December 2026:** staging shows the shop and the main domain shows the coming-soon page. If you repeat this setup, expect to check the first staging deploy carefully (10.8) and to fix a setting here if something differs.

Do staging first. Production comes later, after staging works and you decide the site may be seen.

### 10.1 Already done

- A Cloudflare account exists and `argivasilvers.com` is added to it.
- At Hostinger (where the domain is registered; you bought only the domain, no hosting) the nameservers are set to the two Cloudflare names Cloudflare showed you (yours are `archer` and `zelda`, ending `.ns.cloudflare.com`). Cloudflare shows "Active" for the domain once the change has spread.

Nothing else is needed from Hostinger.

### 10.2 Cloudflare dashboard settings

In the Cloudflare dashboard, open the domain, then:

1. **SSL/TLS → Overview**: set the encryption mode to **Full (strict)**. Trade-off: it makes Cloudflare insist on a valid certificate for any proxied address of this domain, and costs nothing here. The Worker's own calls to the `run.app` address are always encrypted whatever this setting says, so this protects other records you may add later, not the Worker. "Flexible" would send visits to such servers unencrypted; never choose it.
2. **SSL/TLS → Edge Certificates**: turn on **Always Use HTTPS**. The Worker also redirects plain `http` to `https`, so this is a second layer.

### 10.3 The shared secret

The secret is a long random value that lives in two places that must match: Google Secret Manager (for the site) and the Worker. You never need to see it. Order matters, so follow the steps as numbered. Run these in the terminal where you did section 3.2 (so `$REGION`, `$RUNTIME_SA` and `$DEPLOYER_SA` are set).

1. Create the secret, kept in Mumbai like the others (production gets its own, `argiva-production-edge-secret`, later). It has no value yet:

   ```sh
   gcloud secrets create argiva-staging-edge-secret --replication-policy=user-managed --locations="$REGION"
   ```

2. Let **both** accounts read it:

   ```sh
   gcloud secrets add-iam-policy-binding argiva-staging-edge-secret \
     --member="serviceAccount:$RUNTIME_SA" --role="roles/secretmanager.secretAccessor"
   gcloud secrets add-iam-policy-binding argiva-staging-edge-secret \
     --member="serviceAccount:$DEPLOYER_SA" --role="roles/secretmanager.secretAccessor"
   ```

   Why both: the **runtime** account hands the value to the website, which checks it on every visit. The **deployer** account reads it during a deploy so that the smoke test can send it (otherwise the test would be refused). Grant it on this one secret only, never on the whole project. This is an exception to the rule in section 6.2 that the deployer reads almost nothing.
3. Log in to Cloudflare from your terminal (**once**; it opens a browser):

   ```sh
   cd apps/edge
   npx --loglevel=error pnpm@12.16.1 install     # only if you have not installed the project yet
   npx wrangler login
   ```

4. **Deploy the Worker first** (10.4). The secret can only be set on a Worker that exists.
5. Then generate the value once, send it to both places, and forget it. It is never printed or saved in a file. Still in `apps/edge`:

   ```sh
   EDGE_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
   printf '%s' "$EDGE_SECRET" | gcloud secrets versions add argiva-staging-edge-secret --data-file=-
   printf '%s' "$EDGE_SECRET" | npx wrangler secret put EDGE_SHARED_SECRET --env staging
   unset EDGE_SECRET
   ```

6. Last, in GitHub, **Settings → Environments → staging**, add the variable `EDGE_SHARED_SECRET_NAME` with the value `argiva-staging-edge-secret` (the **name**, never the value; see [5.2](#52-environments)), and re-run the latest staging deploy.

From that deploy, any request to the site without the secret gets `403 Forbidden`, except `/api/health` and `/api/ready`.

### 10.4 Deploy the Worker for staging

From the project folder, always through the package script, never a bare `wrangler deploy` (that targets no environment):

```sh
npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge deploy:staging
```

Until its secret exists (step 10.3.5) the Worker answers every request with `500 Edge is not configured: EDGE_SHARED_SECRET is missing.` That is harmless on staging.

`apps/edge/wrangler.jsonc` holds the staging values: `staging.argivasilvers.com` as the public address and the staging Cloud Run address as the origin. Check that origin: get the real address with

```sh
gcloud run services describe argiva-web-staging --region asia-south1 --format='value(status.url)'
```

and if it differs from `env.staging.vars.ORIGIN_URL` in `apps/edge/wrangler.jsonc`, edit that line to match, then run `npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge test` and deploy again.

**DNS for staging is automatic.** The Worker's custom-domain setting makes Cloudflare create the DNS record for `staging.argivasilvers.com` on deploy. You add nothing by hand.

### 10.5 Order in one line

Create the secret and grant both accounts (10.3.1-2), `wrangler login` (10.3.3), deploy the Worker (10.4), put the value in both places (10.3.5), set the GitHub variable and redeploy the website (10.3.6, 10.7). If you set `EDGE_SHARED_SECRET_NAME` and redeploy the website **before** the Worker carries the same value, the public site shows `403 Forbidden` to everyone. That is harmless (nothing is lost) but confusing.

### 10.6 Coming-soon page (now)

Until the shop opens, `argivasilvers.com` shows a coming-soon page. The production Worker serves it by itself: it needs no Google service, secret or production release, and it costs nothing. Merge the code first.

1. In Cloudflare **DNS → Records**, delete only the `A` record for `argivasilvers.com` and the `CNAME` for `www`. **Leave every MX and TXT record: they run your email.** Both addresses stop working until step 2.
2. From the repository's main folder: `npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge deploy:production` (run `wrangler login` first if it asks, see 10.3).
3. Open `https://argivasilvers.com` and `https://www.argivasilvers.com`: both show the page. Check that `https://staging.argivasilvers.com` still shows the shop.
4. Send one email each way to confirm mail still works.

### 10.6a Opening the shop for production (later)

Do this only when you are ready to show the real site. First read [staying free](#12-staying-free): the production release needs changes to fit the free limits. Last of all, set `SITE_MODE` to `"open"` under `production` in `apps/edge/wrangler.jsonc` and deploy the production Worker again.

1. In Cloudflare **DNS → Records**, **delete** the existing record for the bare domain (an `A` record pointing at Hostinger's parking address `2.57.91.91`, shown as proxied) and the `www` `CNAME`. The Worker's custom domains replace them, and Cloudflare will not create them while old records exist.
2. Deploy the website to production once, read its Cloud Run address:

   ```sh
   gcloud run services describe argiva-web --region asia-south1 --format='value(status.url)'
   ```

3. In `apps/edge/wrangler.jsonc`, replace the marked placeholder `ORIGIN_URL` under `production` with that address. Edit that one line, then run `npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge test`.
4. Deploy the production Worker first: `npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge deploy:production`.
5. Then do 10.3 for production (secret `argiva-production-edge-secret`, a different random value, `--env production`, GitHub variable in the `production` environment).

`www` is also served by the Worker, which sends `www` visitors to `https://argivasilvers.com` with a redirect.

### 10.7 Tell the website its public address and Cloudflare's ranges

In each GitHub environment (**Settings → Environments**):

| Name | Value |
| --- | --- |
| `APP_BASE_URL` | the public address, for example `https://staging.argivasilvers.com` (no `/` at the end). Sign-in works only from this exact address. |
| `TRUSTED_PROXY_RANGES` | all of Cloudflare's published ranges, **IPv4 and IPv6**, comma-separated, copied from <https://www.cloudflare.com/ips/> ([6.5](#65-address-ranges-of-a-proxy-in-front-optional-later) says how to write them). Without this the site sees Cloudflare's addresses as visitors and every visitor shares one sign-in limit. |

Then:

- Change the **Google sign-in redirect address** to the new public address, if you use Google sign-in ([6.4](#64-google-sign-in-optional)).
- Change the **R2 CORS rule** to the exact public address ([9.3](#93-cross-origin-rule-cors)).
- Re-run the latest deploy so the new settings reach the site.

### 10.8 Check staging

Do each in order. Write down anything that differs.

1. **The direct address is closed.** With `<RUN_APP_URL>` the staging `run.app` address:

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' <RUN_APP_URL>/              # expect 403
   curl -s -o /dev/null -w '%{http_code}\n' <RUN_APP_URL>/api/health    # expect 200
   ```

2. **The public address works.** Open `https://staging.argivasilvers.com`: the shop appears. `http://staging.argivasilvers.com` redirects to `https://`.
3. **The Worker runs.** If the public address answers 500 or 502 on **every** page, read [runbook, troubleshooting](runbook.md#8-troubleshooting) and the "`cache: 'no-store'`" note in [apps/edge/README.md](../apps/edge/README.md). That setting is untested against a real Cloudflare Worker and is the first thing to suspect.
4. **Sign in** at `/admin` and create a category (any test one).
5. **The visitor address is right.** The newest session row for your sign-in should show **your own public address** as `ip_address`, not a Cloudflare address. In the Neon console open the staging branch, then **SQL Editor**, and run `select ip_address, created_at from sessions order by created_at desc limit 1;`. Compare the result with your own public address (a "what is my IP" website shows it). If it shows a Cloudflare address, `TRUSTED_PROXY_RANGES` is missing or incomplete.
6. **If the deploy's smoke test passed but the public site answers `Forbidden`**, suspect a stray byte (such as a trailing newline) in the value the Worker holds: the smoke step trims the value it reads, the Worker does not. Put it in again exactly: `gcloud secrets versions access latest --secret=argiva-staging-edge-secret | npx wrangler secret put EDGE_SHARED_SECRET --env staging` (or generate a new one with `printf '%s'` as in 10.3.5, which adds no newline).
7. **Photos** (if you did section 9): upload a photo from the public address. A failure that mentions the browser or CORS means 9.3 still has the old address.

Costs: the Cloudflare free plan covers 100,000 Worker requests a day. Check [Cloudflare's current pricing page](https://developers.cloudflare.com/workers/platform/pricing/) before you rely on that, and see the [runbook](runbook.md#12-cloudflare-worker-and-shared-secret) for day-to-day care.

---

## 11. Email: Zoho Mail

This gives you a mailbox at `argivasilvers.com` on Zoho's **free plan** (India data centre). Why Zoho: [ADR 0002](adr/0002-email.md). The free plan has 5 users, 5 GB each and one domain, and works only on [Zoho's website](https://mail.zoho.in) and phone app, not in Outlook or Apple Mail. It does not send the shop's automatic emails, such as order confirmations; Resend will do that, set up before checkout.

### 11.1 Sign up

1. Open the [free plan sign-up](https://workplace.zoho.com/signup?type=org&plan=free). The normal pricing page shows paid plans first. Stop if it asks for a card or says "trial".
2. Choose a domain you already own and enter `argivasilvers.com`.
3. Turn on two-factor authentication.
4. Skip **Email Migration**: there is no old mail to copy.

### 11.2 DNS records at Cloudflare

Copy the values Zoho shows you. These are set up as of 10 December 2026:

| Type | Name | Value |
| --- | --- | --- |
| MX | `@` | `mx.zoho.in` (priority 10), `mx2.zoho.in` (20), `mx3.zoho.in` (50) |
| TXT (SPF) | `@` | `v=spf1 include:zoho.in ~all` |
| TXT (DKIM) | `zmail._domainkey` | the long key from Zoho's Admin Console |
| TXT (DMARC) | `_dmarc` | `v=DMARC1; p=reject` |
| TXT | `@` | Zoho's verification code |

Two rules: keep only **one** SPF record on `@` (two break it), and don't loosen DMARC, which helps stop others faking your address.

### 11.3 Addresses

In the [Admin Console](https://mailadmin.zoho.in), add `support@argivasilvers.com` under **Users → your user → Email Alias**. An alias delivers to your own mailbox.

### 11.4 Check it

1. From another mail account, write to your address and to `support@`. Both should arrive.
2. From Zoho, write to a Gmail account. In Gmail on a computer, open **⋮ → Show original**: SPF, DKIM and DMARC should all say PASS.

If something fails, see [runbook section 13](runbook.md#13-email).

---

## 12. Staying free

The rule: everything stays on free plans until the business grows a lot. Unavoidable costs are the yearly domain renewal and, once you sell, the payment company's fee on each sale. Limits and what to watch: [runbook section 9](runbook.md#9-costs). The website is deployed with startup CPU boost, which uses part of Cloud Run's free CPU; the sum, and when to switch it off, are in [ADR 0025](adr/0025-admin-frame-and-look.md#cost-of-the-start-up-boost).

### 12.1 Keep the Google secrets to the free six

Google charges about $0.06 a month for each active secret version above six. On 10 December 2026 there were seven. Delete the production sign-in secret, which nothing uses until the shop opens. **Deleting can't be undone**, but this one is only a random value: make a new one before the first production release ([6.1](#61-create-the-sign-in-secrets)). Production deploys fail until then; that is intended.

```sh
gcloud secrets delete argiva-production-auth-secret
```

To count the active versions at any time (destroyed ones are free):

```sh
for s in $(gcloud secrets list --format='value(name)'); do
  gcloud secrets versions list "$s" --format='value(name,state)' | grep -v -i destroyed | sed "s|^|$s |"
done
```

Before opening the shop, each environment's secrets should be combined into one secret, so that both environments fit in the free six. That is a code change still to be made.

### 12.2 Lower the budget alert to ₹50

In [Google Cloud budgets](https://console.cloud.google.com/billing/budgets), open **argiva monthly** and change ₹500 to ₹50. It emails you; it does not stop spending.

### 12.3 When the free credit ends: 31 January 2027

The Google account is already upgraded to a full account, so the staging site keeps running after the trial credit ends on 31 January 2027. Until then the credit pays for anything above the free limits. From 1 February 2027 that is charged to the card. An upgrade can't be undone, and a budget alert does not stop spending.

Before that date, see what you would have paid: in [Google Cloud Billing](https://console.cloud.google.com/billing), open **Reports**, and under **Credits** untick only the free-trial or promotional credits. The total that remains is the real cost after the free limits. It should be about ₹0.

## 13. GitHub security settings

All free for a public repository.

1. **Settings → Environments → production → Required reviewers:** add yourself, so no release reaches production without your approval.
2. **Settings → Code security:** turn on **Dependabot security updates**, **Secret scanning** and **Push protection**.

---

## 14. Be found on Google (before opening)

Both are free. You need a Google account; use the business one.

### 14.1 Google Search Console

It tells Google about the shop and shows which searches bring visitors.

1. Open [Search Console](https://search.google.com/search-console) and sign in.
2. Choose **Add property**, then the **Domain** type, and enter `argivasilvers.com`.
3. Google shows a line of text starting `google-site-verification=`. Copy it.
4. In Cloudflare **DNS → Records → Add record**: type `TXT`, name `@`, content the copied line. **Add** it; do not change or delete the existing records, which run your email.
5. Back in Search Console press **Verify**. If it fails, wait an hour and try again.
6. **On opening day**, once the shop (not the coming-soon page) is showing ([10.6a](#106a-opening-the-shop-for-production-later)), check that `https://argivasilvers.com/sitemap.xml` opens and lists pages. Then in Search Console open **Sitemaps**, enter `sitemap.xml` and press **Submit**.

Staging tells search engines to stay away, so do not add it.

### 14.2 Google Business Profile

It is the card with your name, hours and phone number on Google Search and Maps.

1. Open [Google Business Profile](https://business.google.com) and sign in.
2. Enter the business name exactly as you trade, and choose the closest category (for example "Silversmith" or "Jewelry store").
3. If customers cannot visit you, say so: Google then lists the areas you serve and hides your address.
4. Add the phone number and, once the shop is open, the website `https://argivasilvers.com`.
5. Complete Google's verification (it may ask for a video or a code; follow what it shows). It can take several days, so start early.
