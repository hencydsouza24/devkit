# Databases Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A devkit tool that backs up, restores, copies and schedules databases of any type described by a recipe file.

**Architecture:** Everything that touches processes, secrets or persistent job state is Rust (`src-tauri/src/databases/`), because scheduled runs have no webview. The same Rust `Runner` serves Tauri commands and a headless `devkit run-job <id>` mode started by launchd. React (`src/tools/databases/`) is a thin view over commands behind a `DatabaseServices` interface, mocked in stories.

**Tech Stack:** Tauri 2, Rust 2024, `serde_yaml_ng`, `regex`, `sha2`, `/usr/bin/security`, `/usr/bin/osascript`, launchd, React 19, TanStack Query, Base UI.

**Spec:** `docs/superpowers/specs/2026-12-16-databases-tool-design.md`

## Global Constraints

- macOS only. No GrubGenie-specific names, patterns or defaults in code.
- Command templates are argv arrays run without a shell. Placeholder values never re-split.
- Secrets: macOS Keychain only. Never in state files, argv where the tool offers env/config-file, logs, errors, exports, or values returned to the webview.
- `prod` connections are refused as restore targets, in Rust.
- Snapshot root default: `~/devkit-backups`. Snapshots are built in `<name>.partial` and renamed on success.
- Non-secret state: JSON files in `<app_data>/databases/`, written atomically by Rust. (Departure from "Drizzle for state": Drizzle lives in the webview and the headless runner has none.)
- Live tests use their own throwaway servers on random ports with temp data dirs. **Never connect to the user's mongod on 27017, their Postgres, or any saved URI.**
- Checks: `pnpm typecheck`, `pnpm test`, `pnpm build`; in `src-tauri/` `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

## Review Focus

1. A unit name from `list` containing `/`, `..` or a leading `-`: rejected before it becomes a path or an argument. (Task 2)
2. A pattern that matches zero units: the job fails with "nothing matched", it does not produce an empty "successful" snapshot that retention then prefers over good ones. (Task 4)
3. A secret echoed by a failing tool in its own error output, including the password alone out of a URI: redacted in logs and errors. (Task 3)
4. A scheduled run starting while the same job is still running: the second exits without touching anything. (Task 7)
5. devkit moved or updated after a schedule was created: the plist points at the current executable after the next app launch. (Task 7)

## File map

```
src-tauri/src/databases/
  mod.rs        Tauri commands, error type
  recipe.rs     parse, validate, render argv, content hash
  secrets.rs    Keychain via /usr/bin/security, redaction
  store.rs      connections, jobs, approvals, confirmations (JSON)
  runner.rs     backup / restore / copy, snapshots, retention
  schedule.rs   launchd plists, headless run-job, notifications
  recipes/*.yaml  mongodb, postgresql, mysql, sqlite
src/tools/databases/
  tool.ts, index.tsx, services.ts, logic/*.ts (pure), view/*.tsx (+ stories)
```

---

### Task 1: Spike: Keychain and notification from launchd

**Files:** scratchpad only; findings appended to this plan.

- [ ] Build a throwaway ad-hoc-signed Rust binary that reads a test Keychain item through `/usr/bin/security find-generic-password -w` and runs `osascript -e 'display notification ...'`, writing both exit codes to a file.
- [ ] Create the item with `/usr/bin/security -i` (secret on stdin), run the binary from a one-shot LaunchAgent via `launchctl bootstrap gui/$UID`.
- [ ] Change the binary, re-sign ad-hoc, run again (simulates an app update).
- [ ] Pass: both runs read the secret with no prompt and `osascript` exits 0. Fail on Keychain: stop and report. Remove the agent and the test item either way.

### Task 2: Recipes

**Files:** create `recipe.rs`, `recipes/mongodb.yaml`; modify `Cargo.toml`, `lib.rs` (mod).

**Interfaces — produces:**
- `Recipe::parse(yaml: &str) -> Result<Recipe, Error>`; `Recipe::hash(&self) -> String` (sha256 of the source text)
- `enum Op { Test, List, Backup, Restore, Verify }`
- `Recipe::render(&self, op: Op, ctx: &Ctx) -> Result<Invocation, Error>`; `Ctx { fields: BTreeMap<String,String>, unit: Option<String>, dir: PathBuf, tmp: PathBuf, drop: bool }`; `Invocation { argv: Vec<String>, env: BTreeMap<String,String>, files: Vec<(PathBuf, String)>, stdin: Option<PathBuf>, stdout: Option<PathBuf> }`
- `valid_unit(name: &str) -> bool`
- YAML: `name`, `tools[{bin, install}]`, `fields[{key,label,secret,default}]`, `ops.<op>.{run, env, files, stdin, stdout}`, `drop: [args]` (a whole argv item `{{drop}}` expands to these or to nothing), `artifact` (path template inside the snapshot), `failure_pattern`.

- [ ] Failing tests: `substitutes_a_value_with_spaces_as_one_argument`, `drop_token_expands_only_when_requested`, `unknown_placeholder_is_an_error`, `missing_required_op_is_an_error` (test/backup/restore), `unit_names_that_escape_are_invalid` (`"../x"`, `"a/b"`, `"-rf"`, `""`, `".."` false; `"users"`, `"AB12_CD34"` true), `bundled_recipes_parse`.
- [ ] Run red, implement, run green, commit `feat(databases): recipe format`.

### Task 3: Secrets and store

**Files:** create `secrets.rs`, `store.rs`.

**Interfaces — produces:**
- `trait Vault: Send + Sync { fn get(&self, key:&str) -> Result<String,Error>; fn set(&self, key:&str, value:&str) -> Result<(),Error>; fn delete(&self, key:&str) -> Result<(),Error>; }`, impls `Keychain` (service `com.devkit.databases`) and `MemoryVault` (tests)
- `redact(text: &str, secrets: &[String]) -> String` (also masks the userinfo password of URI-shaped secrets, raw and percent-decoded)
- `Connection { id, name, recipe, tag: Tag, fields }` (non-secret fields only), `enum Tag { Local, Dev, Prod }`
- `Job { id, name, source, selection: Selection, destination: Option<String>, drop: bool, schedule: Option<Schedule>, keep: u32, confirmation: Option<String> }`; `enum Selection { All, Names(Vec<String>), Pattern(String) }`; `enum Schedule { Daily { hour: u8, minute: u8 } }`
- `Store::open(dir, vault)`: CRUD for both; `Store::resolve(id) -> Resolved` (fields incl. secrets); `Store::fingerprint(job) -> String` (keyed hash over target id, resolved target values, recipe hash, selection, drop); approvals by recipe hash.

- [ ] Failing tests: `secret_values_never_reach_the_json_file`, `redacts_password_taken_out_of_a_uri`, `fingerprint_changes_when_target_host_changes`, `fingerprint_changes_when_selection_or_drop_changes`, `fingerprint_stable_across_reopen`, `editing_a_recipe_revokes_its_approval`.
- [ ] Red, implement, green, commit `feat(databases): connections, jobs and keychain secrets`.

### Task 4: Runner

**Files:** create `runner.rs`, `tests/databases_live.rs` (ignored by default).

**Interfaces — produces:**
- `Runner::backup(&self, source:&str, sel:&Selection, job:Option<&str>, ev:&Events) -> Result<Snapshot, Error>`
- `Runner::restore(&self, snapshot:&Path, target:&str, drop:bool, ev:&Events) -> Result<(), Error>`
- `Runner::run_job(&self, id:&str, ev:&Events) -> Result<Report, Error>` (copy = backup then restore; checks fingerprint when destination is set)
- `Snapshot { path, manifest: Manifest }`; `Manifest { recipe, source_name, job, created, units: Vec<Unit>, verified: bool }` in `devkit-snapshot.json`; `Report { units, new_units: Vec<String>, warnings }`
- `Events`: line sink + `AtomicBool` cancel. Tools resolved on `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin` + PATH.
- `prune(root, job_id, keep)`

- [ ] Failing tests with a fake recipe over `/bin` tools: `failed_unit_leaves_partial_and_no_snapshot`, `zero_matches_is_an_error`, `empty_artifact_fails_verification`, `restore_refuses_prod`, `restore_refuses_partial_dir`, `failure_pattern_fails_a_zero_exit_restore`, `job_with_stale_confirmation_does_not_run`, `new_pattern_matches_run_and_are_reported`, `cancel_kills_the_child`, `prune_keeps_n_and_ignores_other_jobs_and_partials`.
- [ ] Red, implement, green.
- [ ] Live test `mongodb_round_trip`: two temp `mongod` on free ports, seed, backup, restore with drop, assert counts and that a target-only collection survives. Run with `cargo test --test databases_live -- --ignored`. Commit.

### Task 5: Commands and UI: connections, jobs, snapshots

**Files:** create `mod.rs` commands, `src/tools/databases/**`; modify `src/app/tools.ts`, `lib.rs`.

**Interfaces — produces:** `DatabaseServices` in `services.ts`, one method per command: `recipes`, `connections`, `saveConnection`, `deleteConnection`, `testConnection`, `listUnits`, `jobs`, `saveJob`, `deleteJob`, `confirmJob`, `runJob`, `backup`, `restore`, `cancel`, `snapshots`, `deleteSnapshot`, `importSnapshot`, `reveal`. Confirmation is a native dialog raised by Rust; the webview cannot mint a fingerprint.

- [ ] Invoke `component-docs` and `write-stories` before UI edits; read `DESIGN.md`.
- [ ] Failing stories, one per state: no connections; add connection (secret field masked); test fails with message; jobs list with last failure; running with live log + Stop; snapshots list; prod absent from restore targets; drop-first requires typing target name.
- [ ] Pure logic unit tests: `describeJob`, `isStale(job, lastSuccess, now)`.
- [ ] Implement, green, typecheck, commit `feat(databases): connections, jobs and snapshots UI`.

### Task 6: More recipes and the recipe editor

**Files:** create `postgresql.yaml`, `mysql.yaml`, `sqlite.yaml`, `view/recipes.tsx` (+ stories); extend `tests/databases_live.rs`.

- [ ] Live tests `postgresql_round_trip` (temp `initdb`), `sqlite_round_trip`, `mysql_round_trip` (throwaway docker container). A recipe that cannot be live-verified does not ship.
- [ ] Commands: `saveRecipe`, `importRecipe`, `exportRecipe`, `approveRecipe` (native dialog listing the argv templates). Runner refuses unapproved non-bundled recipes: test `unapproved_recipe_does_not_run`.
- [ ] Editor stories: list, invalid YAML error, unapproved badge. Commit.

### Task 7: Schedules

**Files:** create `schedule.rs`; modify `main.rs` (dispatch `run-job` before Tauri starts), schedule fields in job form.

**Interfaces — produces:** `plist(job, exe: &Path) -> String`, label `com.devkit.job.<id>`; `sync_agents(store, exe)` called on app start and after job save/delete; `run_headless(id) -> ExitCode`.

- [ ] Failing tests: `plist_escapes_xml_in_paths`, `sync_rewrites_agents_pointing_at_an_old_executable`, `sync_removes_agents_for_deleted_jobs`, `second_run_of_a_locked_job_exits_without_running`, `failure_notification_text_is_redacted_and_quoted`.
- [ ] Red, implement, green.
- [ ] Live: release-build binary, temp store dir and temp mongods, kickstart the agent with `launchctl kickstart`; assert snapshot exists and target has the data; break the target and assert failure is recorded. Remove the agent. Commit.

### Task 8: Acceptance and review

- [ ] On temp mongods: express the spec's acceptance job (`users` + pattern, drop first, daily 22:00) purely through saved connections and a job; run it; add a new matching db to the source; run again; assert it arrived and was reported.
- [ ] All checks in Global Constraints.
- [ ] One fresh whole-branch review; fix Critical and Important.
- [ ] Report to Hency. Merge and release only on their say.
