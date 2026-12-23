# Android replay check App

Written for `genre-tree-view`, before the library moved into this repository; the registration on
`grow-the-music-tree-frontend` is updated with the replay workflows
(BehindTheMusicTree/grow-the-music-tree-frontend#948).

The `Android / missing tiles` and `Android / pinch jank` checks (see `phone-replays.md`) are written by a dedicated GitHub App, never by the
GitHub Actions token. A PR can add a workflow that writes a check with the Actions
token, but it cannot mint this App's token: the key lives in an environment that
only `main` can deploy to. The required check is bound to the App's ID by `integration_id` in `required-checks.json` of `github-config`
(a separate change, made after this one merges).

An organization owner registers the App once. Do not paste the private key into a
conversation, an issue or a commit.

## 1. Register the App

Open <https://github.com/organizations/BehindTheMusicTree/settings/apps/new> and
fill in the form as follows.

| Section | Field | Value |
| --- | --- | --- |
| Basic information | GitHub App name | `btmt-android-replay` |
| | Description | `Writes the Android / missing tiles check on genre-tree-view pull requests.` |
| | Homepage URL | `https://github.com/BehindTheMusicTree/genre-tree-view` |
| Identifying and authorizing users | Callback URL | empty |
| | Expire user authorization tokens | leave the default (checked); unused |
| | Request user authorization (OAuth) during installation | unchecked |
| | Enable Device Flow | unchecked |
| Post installation | Setup URL | empty |
| | Redirect on update | unchecked |
| Webhook | Active | **unchecked** (the workflows call the API; the App receives no events) |
| | Webhook URL, Secret | empty |
| Repository permissions | Checks | **Read and write** |
| | Pull requests | **Read-only** |
| | Metadata | Read-only (mandatory) |
| | All others | No access |
| Organization permissions | All | No access |
| Account permissions | All | No access |
| Subscribe to events | All | none (unavailable without a webhook) |
| Where can this GitHub App be installed? | | **Only on this account** |

Click **Create GitHub App**. On the App's page, note the **App ID** (numeric,
under *About*). The workflows and the required check use this ID.

## 2. Generate the private key

On the App's page, under *Private keys*, click **Generate a private key**. The
browser downloads a `.pem` file. It is used once, in step 4, then deleted.

## 3. Install the App

On the App's page, open **Install App**, choose **BehindTheMusicTree**, select
**Only select repositories**, pick `genre-tree-view` only, and confirm the
permissions above (Checks write, Pull requests read, Metadata read).

## 4. Configure genre-tree-view

The `android-replay` environment holds the key and accepts deployments from `main`
only, without reviewers or wait timer: `android-replay-route.yml`
(`pull_request_target`, which runs on `main`) and `android-replay-publish.yml`
(dispatched on `main`) can use it, workflows from PR branches cannot.

GitHub blocks `pull_request_target` in public repositories unless an Actions event
policy allows it: the org policy `android-replay-route-pull-request-target`, declared
in `github-config` (`org-actions-policies/android-replay-route.json`), allows it for
`android-replay-route.yml` only. Without it every route run ends in `startup_failure`
and the check is never written. Renaming the workflow file needs the same change there.

```sh
repo=BehindTheMusicTree/genre-tree-view
gh api -X PUT "repos/$repo/environments/android-replay" --input - <<'JSON'
{"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
JSON
gh api -X POST "repos/$repo/environments/android-replay/deployment-branch-policies" -f name=main -f type=branch
gh secret set ANDROID_REPLAY_APP_PRIVATE_KEY --repo "$repo" --env android-replay < /path/to/btmt-android-replay.pem
gh variable set ANDROID_REPLAY_APP_ID --repo "$repo" --body '<App ID>'
gh variable set ANDROID_REPLAY_OPERATORS --repo "$repo" --body 'Andreas-Garcia'
rm /path/to/btmt-android-replay.pem
```

| Setting | Kind | Scope | Value |
| --- | --- | --- | --- |
| `android-replay` | environment | repository | deployment branches: `main` only; no reviewers, no wait timer |
| `ANDROID_REPLAY_APP_PRIVATE_KEY` | secret | `android-replay` environment | the `.pem` content |
| `ANDROID_REPLAY_APP_ID` | variable | repository | the App ID |
| `ANDROID_REPLAY_OPERATORS` | variable | repository | comma-separated GitHub logins, no spaces, allowed to publish a replay |

Do not create the secret at repository or organization level: a workflow on a PR
branch could read it there.

## 5. Verify

```sh
gh api "repos/$repo/environments/android-replay" --jq '.deployment_branch_policy'
gh api "repos/$repo/environments/android-replay/deployment-branch-policies" --jq '[.branch_policies[] | {name, type}]'
gh secret list --repo "$repo" --env android-replay
gh variable list --repo "$repo"
gh api "orgs/BehindTheMusicTree/installations" --jq '.installations[] | select(.app_slug == "btmt-android-replay") | {id, app_id, repository_selection, permissions}'
```

Expect `custom_branch_policies: true` with a single `main` branch policy, the
secret in the environment, both variables, and an installation with
`repository_selection: "selected"` and permissions `checks: write`,
`pull_requests: read`, `metadata: read`. Then open a documentation-only PR: its
`Android / missing tiles` check succeeds with *Not required*, and the API reports
the App as its source:

```sh
gh api "repos/$repo/commits/<head sha>/check-runs?check_name=Android%20/%20missing%20tiles" --jq '.check_runs[] | {app: .app.slug, status, conclusion}'
```

Then test the two GitHub behaviors the gate relies on, on a scratch PR once the
check is required: after a `measured:` success, a new `waiting` run for the same
head makes `mergeStateStatus` `BLOCKED` (the latest run of the App decides); and a
`Android / missing tiles` success written by `github-actions` or as a commit
status does not unblock the PR (the requirement is bound to the App).

## Rotation and removal

To rotate the key, generate a new one, replace the environment secret, check one
route run, then delete the old key on the App's page. To remove the check, first
drop it from `required-checks.json` in `github-config`, along with the Actions policy
in `org-actions-policies/`, then delete the workflows,
the environment, the variables and the App.
