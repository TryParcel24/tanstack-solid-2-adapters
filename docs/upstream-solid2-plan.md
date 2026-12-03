# Upstream-first Solid 2 distribution — implementation plan

Status: proposed for review, 2026-12-03. Baseline: `3b013b582eb0a31d260f40c6c92dd71f87d04fb8`.

## Goal and boundaries

Turn this existing workspace into the single headless, upstream-first compatibility distribution for TryParcel24's Solid 2 applications. Do not wait for upstream stable releases; use the best available implementation, finish missing work, and validate it against real consumer needs. Do not build a UI kit, fork application business logic, or redesign TanStack APIs. Keep the current 0.1.0 release tarballs immutable and the existing Table/Form adapters as working fallback paths until candidates pass. No production rollout, consumer merges, or public package publication without owner review.

## Source candidates (verified 2026-12-03)

These are immutable starting heads, not a claim of readiness. Re-check refs, reviews, newer upstream changes and official releases before implementation; record every actual imported SHA and its base. Preserve upstream MIT notices, authorship and source attribution.

| Workstream | PR and source branch | Head SHA | Status / scope |
| --- | --- | --- | --- |
| Table | [TanStack/table#6648](https://github.com/TanStack/table/pull/6648), ryansolid/table:solid-table-solid-2 | `406e88aea278eaecbf421bdde015884c6b0e7569` | Open, mergeable; adapter intended v10, core 9.3.1 plus patches |
| Form | [TanStack/form#2464](https://github.com/TanStack/form/pull/2464), ryansolid/form:solid-form-solid-2 | `22d7156b5cf2158c1afa281d52d992fdc66dc8e8` | Open, conflicts against alpha; Form v2 alpha.3 source, core must match |
| Virtual | [TanStack/virtual#1350](https://github.com/TanStack/virtual/pull/1350), ryansolid/virtual:solid-virtual-solid-2 | `9226bcad24d2bd5a7566a87c689f3729552caaff` | Open, mergeable; intended adapter v4 RC, core 3.19.9 at pinned head |
| Store | [TanStack/store#404](https://github.com/TanStack/store/pull/404) | merge `744dae53bee53f4f20a03e16d0858212e299ab4d` | Merged; official solid-store 1.0.0-alpha.0 available |
| Pacer | [TanStack/pacer#307](https://github.com/TanStack/pacer/pull/307), ryansolid/pacer:solid-pacer-solid-2 | `fbb3271d0c9f7974a66a79a7cf9bff3c0a492523` | Open, mergeable; expects unpublished solid-store 0.12 RC |
| DB | [TanStack/db#1728](https://github.com/TanStack/db/pull/1728), MAST1999/db:solid-renderer-rework | `de29fda0ec2a3a63178ed843c21d48397d71b1d3` | Open, mergeable; broad live-query changes; experimental only |

Do not vendor Query v6 RC, Router/Start v2 RC, Hotkeys or Devtools unless a reproduced consumer blocker requires it. Use compatible published releases directly; check peer ranges and companion packages independently. Do not change the application's router solely for TanStack compatibility.

## Phase 0 — establish reproducible baseline and architecture

- The latest [CI run](https://github.com/TryParcel24/tanstack-solid-2-adapters/actions/runs/47048166691) passed frozen install, typecheck and build, but root `pnpm exec playwright install --with-deps chromium` failed with Command "playwright" not found. The CLI is installed in packages/table and packages/form, not root. Run it in a package context; verify CI and release workflow. Re-run baseline tests before changing adapter behavior.
- Inventory all published release assets and compare installed artifacts against source. Preserve current versioned assets; never overwrite tags or assets.
- Keep workspace packaging; use a small provenance manifest (per package: repository, PR, original head/base, integrated upstream ref, included paths, licenses, core version, patch list, test evidence and removal conditions). Use pinned upstream source snapshots in-tree and reproducible import/update scripts; isolate raw upstream imports from our packaging and fixes in separate commits. Prefer original upstream tests and types. Do not copy unrelated monorepo infrastructure, examples or framework adapters wholesale; keep upstream examples needed as test fixtures.
- Choose one documented, coherent resolution strategy for custom cores: package aliases or scoped core packages with explicit consumer overrides and rewritten dependency edges, or build a paired upstream-named artifact only under a controlled internal resolution mechanism. No accidental official/unpatched duplicate core or embedded Solid runtime. Verify the full dependency graph and type identity in packed consumer installs; do not just widen peers. Prefer existing @tryparcel24 names; use a distinct candidate name or prerelease version for breaking APIs. Preserve the current v1 Form and Table fallback.
- Baseline Solid 2.0.4 / @solidjs/web 2.0.4, Vite 8.3.8, Vitest 5.1.2, pnpm 12.23.0; check TypeScript 7.0.2 consumer compatibility as well as the workspace checker. Keep strict peer enforcement and test newer compatible Solid patch releases separately. No Solid 1 transitive runtime, no removed solid-js subpaths, no warning suppression to mask actual runtime defects.
- Improve release tooling to select packages, pack all before publishing, make repeat runs safe for existing tags, support distinct candidate tags and dry-run/CI artifacts, and record version-to-SHA/checksum. Validate tarballs in a clean project, including runtime exports, declarations, source map/license inclusion, peer graph and browser/SSR entry behavior. No auto-publish from pull requests.

## Phase 1 — Table (first adoption target)

Import upstream Solid 2 adapter and the eight changed table-core source files (constructTable, coreTablesFeature.utils, cell-selection, column-grouping, column-resizing, row-expanding, row-selection, row-sorting). Determine which changes are already in newer official core before carrying patches. Upstream adapter version in manifest is still 9.3.1; v10 is the intended release, not an existing version. Keep adapter and patched core synchronized. Preserve existing local public API where reasonable; document differences and any core import changes. Do not keep two parallel active implementations except fallback.

Run upstream core and adapter tests and port all existing local regressions. Mandatory: first render before flush; actual SSR hydration without duplicate nodes (Jana #312), no missing initial data, controlled state and released control, external atoms, two writes/toggles/page changes same tick, getters and stable cached models, in-place reactive store updates, async pages and errors under Loading/Errored, dynamic columns, selection, grouping/aggregate, sort/filter/page and stable IDs, template owner/cleanup and RTL resize if used. Verify createTableHook where beneficial without adding shared UI. Reproduce at least a Jana catalogue/order table and CRM record table with realistic server-side state. Do not regress existing table UI or server request count.

## Phase 2 — Form (parallel with Table after baseline)

Keep Form v1 (core 1.33.6) shipping as fallback; import the Form v2 alpha branch and resolve #2464's conflicts on a private work branch in this workspace using a temporary upstream checkout/worktree. Rebase onto current compatible alpha head, keep exact core and adapter coupled, review later alpha fixes. The PR deliberately uses framework-neutral @tanstack/store 0.11 instead of solid-store; do not switch to Store v1 without API/behavior verification. Use older #2122 only as historical reference, not source of truth.

Audit consumer calls and Form v1-to-v2 migration separately from Solid 2. Keep upstream public API and types, including composition/field groups where usable; use a narrow transition facade only if justified, no duplicate state. Test nested and array forms (add/remove/reorder), reactive field names, dynamic and async validation with cancellation, latest response wins, subscriptions and owner disposal, default/reset semantics, touched/dirty/meta, server errors, submit errors and double submit, strict inference, hydration and async record creation. Include existing local tests, upstream tests, realistic Jana merchant/catalogue and CRM record edit forms. If v2 is not ready, backport focused upstream fixes to v1 and report blocker; do not force migration.

## Phase 3 — Virtual and Store/Pacer

Virtual: take #1350 with compatible virtual-core; check newer official core against baseline. Test element and window virtualizers, dynamic size, scrolling, resize, stable item identity, changes to count and options, disposal, SSR where relevant, RTL/horizontal, keyboard/focus and integration with Table. Use browser tests on representative large data sets.

Store: consume official 1.0.0-alpha.0 directly when suitable; pin and validate selectors, reactive selectors, function/promise values, equality, provider, lifecycle. Keep legacy core Store 0.11 where Table/Form require it; don't globally force a major upgrade. If needed, carry minimal upstream-based compatibility backport with separate artifact.

Pacer: import #307; resolve dependency on unavailable solid-store 0.12 RC by testing against official v1 alpha or a narrow compat layer. Verify Pacer core compatibility. Test debounce, throttle, rate limits, queues, cancellation/teardown, enabled/getters and same-tick behavior, fake timers and warning-free execution. Devtools optional; don't ship Solid 1 Pacer devtools.

## Phase 4 — DB (experimental)

Inspect #1728 against current DB core and unresolved review feedback, import matching sources into an isolated candidate only when core/adapter dependencies are coherent. Validate live query consistency, stable read-only row identity, collection updates, cleanup, initial load, errors and sync health, reconnect and realistic performance. No introduction into a production consumer without an agreed use case. No need to implement persistence/sync adapters beyond proven consumer needs.

## Consumer migration and acceptance

- Jana v2 main currently has Solid 2.0.4 and workspace copies of both adapters in packages/solid2-tanstack-{table,form}; core pins 9.3.1 and 1.33.6. Centralize on validated packed artifacts and retain app-owned UI. Check Jana #305 and #312/#316 and current usage rather than treating the original specs as exhaustive.
- Parcel CRM's Solid rewrite is on `next` (default branch remains React/vinext). It has vendored copies in src/vendor/solid2-tanstack-{table,form}, adapter import seams web/src/adapters/{table,form}.ts and an older Solid 2 rc.13 / Table 9.2.4 / Form 1.33.5 dependency baseline. See docs/adapters-verification-2026-11-08.md. Align its Solid and core pins deliberately on the rewrite branch before adopting candidate packages; do not modify master or unrelated migration branches.
- Begin with actual source import/usage inventory at fresh pinned consumer heads. Reuse existing integration tests, add only missing regressions, and run each consumer's actual build/typecheck/browser tests. Install candidate tarballs, not source aliases or workspace-only symlinks. Record the exact heads, package checksums, commands and outcomes. Keep existing app semantics, accessibility, Arabic/RTL and UI ownership. Demonstrate rollback by returning to old package pins.
- Acceptance: frozen strict install, no legacy Solid runtime, typecheck, build, upstream/local tests, Chromium browser tests, SSR/hydration where applicable, packed external install, consumer smoke/integration, no unexplained Solid warnings, reproducible artifacts, documented known gaps and rollback. Do not declare a candidate production-ready based on upstream author-reported tests alone.

## Execution and maintenance

Use one coordinating agent, dedicated worktrees/branches and reviewable PRs. Workstreams after phase 0: Table, Form and Virtual can proceed independently; Store/Pacer follows dependency reconciliation; DB is optional and lower priority. Package/release integration stays with the coordinator to avoid lockfile/manifest conflicts. Keep changes to upstream source minimal and submit upstream fixes separately only with owner approval. Before each import compare upstream latest, prefer already released compatible code, document patch retirement triggers, and repeat the consumer gate before swapping to official packages. No dependency on a guessed release date.

Initial deliverables: baseline CI repair, upstream manifest and import process, Table candidate, Form v2 candidate plus v1 fallback, Virtual candidate, Store/Pacer decision and candidate, optional DB candidate, consumer migration PRs for review. Each PR reports tests actually run and blockers; no merge or rollout without approval.
