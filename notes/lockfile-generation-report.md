# Lockfile Generation Without `node_modules`

Date: 2026-02-27

## Scope
This report is based on direct source reading in:
- `npm-cli` (npm + Arborist internals)
- `pnpm` monorepo (`@pnpm/core`, resolver, config, lockfile fs)

Goal: determine whether lockfiles can be generated without populating `node_modules`, whether tarball extraction/download can be skipped, and what programmatic APIs/inputs are available.

## Executive Summary
- npm: Yes, lockfile-only generation is supported without `node_modules` population.
  - `--package-lock-only` routes through Arborist with branches that skip reification/linking and write lockfile metadata.
  - However, complete resolution may still fetch/extract package data for bundled deps / shrinkwrap inspection.
- pnpm: Yes, lockfile-only generation is supported without populating `node_modules`.
  - `--lockfile-only` sets resolution to dry-run mode and avoids linking/installing modules.
  - Resolver passes `skipFetch: ctx.dryRun` to store requests, so package fetches are skipped in lockfile-only resolution.
- In-memory output:
  - npm: feasible by using Arborist directly and serializing `tree.meta.toJSON()/toString()`.
  - pnpm: feasible via `@pnpm/core` `install(..., { lockfileCheck })` callback to capture the resolved lockfile object, then serialize with `@pnpm/lockfile.fs` conversion + YAML dump.

## npm Findings

### 1) Configuration gathering path
- npm CLI constructs `@npmcli/config` and calls `config.load()`:
  - `/Users/bret/Developer/npm-cli/lib/npm.js:67`
  - `/Users/bret/Developer/npm-cli/lib/npm.js:100`
- Flattened options propagated to command implementations via `flatOptions`:
  - `/Users/bret/Developer/npm-cli/lib/npm.js:430`

This is the core of npm’s config gathering/normalization pipeline in CLI execution.

### 2) Lockfile-only install path (no `node_modules` population)
- `npm install` supports `package-lock-only` and calls Arborist reify:
  - `/Users/bret/Developer/npm-cli/lib/commands/install.js:28`
  - `/Users/bret/Developer/npm-cli/lib/commands/install.js:151`
- Arborist reify gate for lockfile-only:
  - avoids mkdir/validate node_modules when `packageLockOnly`:
    - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js:101`
  - loads ideal tree with `complete` mode:
    - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js:339`
  - skips diff/reify package filesystem operations:
    - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js:266`
    - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js:392`
  - still saves lockfile metadata:
    - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js:1511`

### 3) Why `pacote.extract` can still happen
Even in complete lockfile-tree building, Arborist may crack open tarballs for bundled deps/shrinkwrap:
- `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/build-ideal-tree.js:804`
- `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/build-ideal-tree.js:820`

There is no clean “skip bundled/shrinkwrap inspection but still produce fully correct lockfile” switch in these code paths. Skipping these would risk incomplete/inaccurate lockfiles for those package shapes.

### 4) Programmatic API status
- npm CLI itself explicitly has no programmatic API:
  - `/Users/bret/Developer/npm-cli/index.js:4`
- Practical programmatic route is Arborist directly (internal but widely used in npm CLI).

### 5) Returning lockfile in-memory
Arborist lockfile metadata object supports serialization without writing files:
- `toJSON()` / `toString()`:
  - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/shrinkwrap.js:1128`
  - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/shrinkwrap.js:1136`
- Disk write happens only in `save()`:
  - `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/shrinkwrap.js:1146`

So returning lockfile as a return type is not fundamental-limitation blocked for npm.

## pnpm Findings

### 1) Configuration gathering path
- Main CLI parses args then calls shared config loader:
  - `/Users/bret/Developer/pnpm/pnpm/src/main.ts:52`
  - `/Users/bret/Developer/pnpm/pnpm/src/main.ts:106`
- Config wrapper enriches hooks/plugins/pnpmfiles and applies derived options:
  - `/Users/bret/Developer/pnpm/cli/cli-utils/src/getConfig.ts:22`
  - `/Users/bret/Developer/pnpm/cli/cli-utils/src/getConfig.ts:47`
- Base config system merges rc types/defaults and loads npm-style config files:
  - `/Users/bret/Developer/pnpm/config/config/src/index.ts:147`
  - `/Users/bret/Developer/pnpm/config/config/src/index.ts:235`
- `lockfile-only` and `enable-modules-dir` are first-class config keys:
  - `/Users/bret/Developer/pnpm/config/config/src/types.ts:23`
  - `/Users/bret/Developer/pnpm/config/config/src/types.ts:63`

### 2) Lockfile-only install path
- CLI advertises lockfile-only as “dependencies are not downloaded; only lockfile updated”:
  - `/Users/bret/Developer/pnpm/pkg-manager/plugin-commands-installation/src/install.ts:135`
- Core options enforce lockfile-only semantics and force ignore scripts:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/extendInstallOptions.ts:312`
- Early lockfile-only branch writes wanted lockfile and returns without headless/linking:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:793`

### 3) Dependency resolution without fetch in lockfile-only
- Core install passes `dryRun: opts.lockfileOnly` into resolver:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:1206`
- Resolver uses that as `lockfileOnly` context:
  - `/Users/bret/Developer/pnpm/pkg-manager/resolve-dependencies/src/index.ts:127`
- Store request is called with `skipFetch: ctx.dryRun`:
  - `/Users/bret/Developer/pnpm/pkg-manager/resolve-dependencies/src/resolveDependencies.ts:1350`

This is the key mechanism that avoids package fetches during lockfile-only resolution while still resolving dependency graph metadata.

### 4) Avoiding `node_modules` writes
- Main linking path is gated by `!opts.lockfileOnly && opts.enableModulesDir`:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:1299`
- Headless linker also respects `enableModulesDir !== false` gates:
  - `/Users/bret/Developer/pnpm/pkg-manager/headless/src/index.ts:415`

For lockfile-only generation, linking and module manifest writes are naturally bypassed.

### 5) Programmatic API + in-memory lockfile
- `@pnpm/core` exposes `install(manifest, opts)`:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:159`
- Return type does **not** include lockfile directly:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:147`
- But `lockfileCheck` callback receives original + new lockfile object:
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:1105`
  - `/Users/bret/Developer/pnpm/pkg-manager/core/src/install/index.ts:1570`
- Serialization utilities are in `@pnpm/lockfile.fs` (`convertToLockfileFile`, YAML writer path):
  - `/Users/bret/Developer/pnpm/lockfile/fs/src/write.ts:66`
  - `/Users/bret/Developer/pnpm/lockfile/fs/src/write.ts:78`

So in-memory return is achievable in pnpm by capturing `newLockfile` in `lockfileCheck` and serializing it yourself.

## Arborist Concern Areas (from source walk)
Arborist is the npm dependency graph + reification engine covering:
- building ideal tree (resolution, peer handling, workspace edges)
- reading actual/virtual trees (`loadActual` / `loadVirtual`)
- diffing ideal vs actual trees
- reification filesystem plan (retire/unpack/build/link/remove)
- lockfile/shrinkwrap metadata management and persistence
- selective global/workspace behavior and audits

Representative files:
- `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/build-ideal-tree.js`
- `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/arborist/reify.js`
- `/Users/bret/Developer/npm-cli/workspaces/arborist/lib/shrinkwrap.js`

## Practical Guidance For Static Analysis Workflow
- npm repos without lockfile:
  - Prefer Arborist-based lockfile generation in-memory.
  - Expect possible metadata/tarball activity for bundled/shrinkwrapped packages.
- pnpm repos without lockfile:
  - Use `@pnpm/core` install in `lockfileOnly` mode; capture `newLockfile` via `lockfileCheck`; serialize in-memory.
  - This path is explicitly designed to avoid module linking and package fetch in lockfile-only resolution.

## repo-color wrappers added
- npm in-memory generator:
  - `/Users/bret/Developer/repo-color/lib/npm-lockfile.ts`
- pnpm in-memory generator:
  - `/Users/bret/Developer/repo-color/lib/pnpm-lockfile.ts`

Both wrappers are import-based modules with top-level imports and return `{ json, text }` instead of writing lockfiles to disk.
