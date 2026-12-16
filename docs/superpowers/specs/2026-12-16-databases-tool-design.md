# Databases tool: design

Date: 2026-12-16. Status: approved 2026-12-16.

## Why

Hency backs up, restores and syncs databases with a folder of bash scripts (backup, restore, dev-to-local sync by cron, wipe). They work, but connection strings are pasted by hand, snapshots are loose dated folders, and a failing nightly sync went unnoticed for over a week. Build that workflow into devkit as a tool, **project-agnostic and not tied to particular database types**.

## Goals

- Save connections once; back up, restore and copy between them in a few clicks.
- A new database type is a config file, not a devkit release.
- Browse snapshots: source, date, size, contents.
- Run a saved job on a schedule and be told when it fails.
- Nothing GrubGenie-specific in the code. Hency's existing setup must be expressible as configuration (acceptance test, below).

## Non-goals

- Cross-type restore (Mongo to Postgres).
- A query client or data browser.
- Incremental or point-in-time backups.
- Wipe / cleanup of databases (dropping everything on a server). The only destructive operation is restore with "drop first".
- Cloud storage for snapshots.

## Anti-goals

- Writing to a prod database because of a mis-click.
- A backup that reports success but is incomplete.
- A scheduled job that fails silently.
- Credentials in devkit's SQLite, in logs, or in exported files.

## Approaches considered

1. **Built-in adapters only.** Best UI, zero setup; every new type needs a release.
2. **User-written commands only.** Works with anything; blank page, no database picker or verification.
3. **Recipes.** Each type is a config file of command templates; devkit ships some and users add their own; one engine runs both. **Picked by Hency**: agnostic without losing the picker and verification.

## The three layers

1. **Recipe**: how to talk to one type of database. YAML. Declares: name, required CLI tools, connection fields (which are secret), and command templates for `test`, `backup`, `restore` (required) and `list`, `verify` (optional). Without `list` the user types unit names or backs up everything; without `verify` the snapshot is marked "not verified".
2. **Connection**: a named instance of a recipe plus field values and a tag: `local`, `dev` or `prod`. Secret fields live in the macOS Keychain.
3. **Job**: source connection, selection (all, picked names, or a saved include pattern), destination (snapshot only, or another connection of the same recipe), drop-first yes/no, optional schedule, keep-last-N.

A copy job is always backup to a snapshot, then restore from that snapshot. There is one code path.

## Screens

- **Connections**: list, add (form generated from the recipe's fields), test.
- **Jobs**: list with last result, run now, live log, stop, schedule.
- **Snapshots**: list, contents and counts, restore to a connection, reveal in Finder, delete. Existing folders can be imported as snapshots by picking the folder and the recipe.
- **Recipes**: list, edit YAML in app, duplicate, import/export. Exports contain no connection values.

## Safety rules

- A `prod` connection cannot be a restore target. Changing that requires editing its tag.
- Any restore shows target name, tag, host, the units that will be written and whether they are dropped first, and asks for confirmation. Drop-first additionally requires typing the target connection's name. A scheduled job records this confirmation when saved and asks again if its target, selection or drop setting changes.
- Snapshots are written to a `.partial` directory and renamed only after every unit succeeded and verify (if present) found no missing units. Restore refuses `.partial`.
- A restore counts as failed if the tool exits non-zero **or** the recipe's failure pattern matches its output (mongorestore exits 0 on insert failures).
- Retention deletes only successful snapshots created by that job, and only after a newer one succeeded.
- Recipes execute programs on this Mac. An imported or edited recipe shows its commands and must be approved in a native dialog before first run; approval is bound to the recipe's content hash and checked in Rust. Templates are argv arrays run without a shell; placeholder values are substituted as whole arguments or within one argument, never re-split.
- Secrets are resolved in Rust, never returned to the webview, passed by env var or a 0600 temp config file where the tool supports it, and redacted from all logs and errors.

## Decisions from review (builder's calls, open to veto)

- **Drop first** means what the tool's own clean flag does: objects present in the snapshot are dropped and recreated. Objects that exist only on the target are left alone.
- **Failure after a drop** has no automatic rollback. The job is marked failed, names the units left incomplete, and can be re-run. A manual drop-first restore offers "back up the target first", on by default.
- **Confirmations are bound to the connection's resolved values**, secrets included (stored as a keyed hash). Editing a target's host or URI invalidates them even if its name and tag are unchanged.
- **Copies are same-name only** in the first version. No `app_dev` to `app` mapping.
- **Verify** fails the backup if a selected unit is missing or its artifact is empty. Count differences against the live source are warnings, since the source changes during a dump. Without `list` or `verify` the snapshot is marked "not verified".
- **New matches of a pattern are synced and reported** (Hency's decision). A scheduled drop-first job includes units that match its pattern but did not exist when it was confirmed, and its notification lists them. Accepted risk: a local-only database with a matching name is overwritten.

## Scheduling

My call: a per-user launchd agent per scheduled job, which starts the devkit binary in a headless `run-job <id>` mode, so jobs run with the app closed and a run missed while asleep happens on wake. Failures post a macOS notification and show on the job row; a scheduled job with no successful run in 3x its interval also shows as stale. The builder must spike Keychain access and notifications from that mode first, since either could force a change.

## CLI tools

Recipes use tools found on the system (searching Homebrew paths explicitly, since GUI apps and launchd do not get the shell PATH). If one is missing, devkit says which and shows the install command from the recipe. My call: no auto-download in the first version, unlike Convert, because these need per-vendor pinned builds and most users of a database already have them.

## Shipped recipes

MongoDB, PostgreSQL, MySQL, SQLite. Each is verified by a real backup and restore against a real local instance before it ships.

## Constraints

- Fits devkit's existing shape: self-contained `src/tools/databases/` registered in the tool registry, pure logic separate from UI, Rust for processes and secrets, Drizzle/SQLite for non-secret state, Base UI + tokens + Storybook stories.
- macOS only.
- Snapshot root defaults to `~/devkit-backups`, changeable in Settings.

## Order of work, each step usable

1. Spike: headless run from launchd with Keychain + notification.
2. Recipes + connections + manual backup to snapshot (MongoDB).
3. Restore and copy jobs with the safety rules.
4. PostgreSQL, MySQL, SQLite recipes; recipe editor, import/export.
5. Schedules, notifications, retention.

## Acceptance

Without any GrubGenie code in devkit, Hency can: add dev and local Mongo connections, create "dev to local, `users` plus databases matching `^[A-Z0-9]+_[A-Z0-9]+$`, drop first, 10pm daily", delete their cron line, and get a notification if it fails.

## Left to the builder

Exact YAML schema, table layouts, copy, module boundaries, log storage and rotation.
