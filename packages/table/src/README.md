# @tryparcel24/solid2-tanstack-table

Headless TanStack Table v9 for Solid 2: `@tanstack/table-core` with Solid 2
reactivity bindings. It stands in for `@tanstack/solid-table`, which does not
work on Solid 2 yet, and has the same API, so replacing it later is an
import change (see "Upstream migration").

It is a compatibility layer only: no components, markup, styles or design
tokens. Each application builds its own table UI on top of it.

## Tested versions

Verified on 2026-11-27 with exactly these versions (the peer ranges are pinned
to them on purpose; see "Changing versions"):

| Package                | Version |
| ---------------------- | ------- |
| `solid-js`             | 2.0.4   |
| `@solidjs/web`         | 2.0.4   |
| `@tanstack/table-core` | 9.3.1   |
| `@tanstack/store`      | 0.11.3  |

Why not upstream: `@tanstack/solid-table` 9.2.5 (the latest, 2026-10-04)
installs under Solid 2, because its peer range `solid-js >=1.3` is open, but
fails at import: it imports `solid-js/web`, which Solid 2 removed, and uses
`createComputed`, `mergeProps`, `observable` and `batch`. 9.3.1 (the latest on
2026-11-18, after Solid 2.0.0) still imports `solid-js/web`. Upstream's Solid 2
draft, [TanStack/table#6242](https://github.com/TanStack/table/pull/6242), was
closed unmerged on 2026-11-04. The full
record is in jana-v2's `docs/migration/ecosystem-facts.md`, "TanStack Table
and Form on Solid 2".

## What it provides

| Export                 | Upstream equivalent (`@tanstack/solid-table`) |
| ---------------------- | --------------------------------------------- |
| `createTable(options)` | `createTable(options)`                        |
| `SolidTable<F, Row>`   | `SolidTable<F, Row>`                          |
| `table.Subscribe`      | `table.Subscribe`                             |
| `table.FlexRender`     | `table.FlexRender`                            |
| `FlexRender`           | `FlexRender`                                  |
| `flexRender(tpl, ctx)` | `flexRender(tpl, ctx)`                        |
| `FlexRenderProps`      | `FlexRenderProps`                             |

Everything else (features, row models, `createColumnHelper`,
`tableFeatures`, `sortFns`, `filterFns`, types such as `SortingState`) is
imported from `@tanstack/table-core` itself; this package does not re-export
it.

Not provided: `createTableHook` and the app-table components built on it,
the experimental worker plugin, and devtools.

## Install

This package is published as a release tarball on
[TryParcel24/tanstack-solid-2-adapters](https://github.com/TryParcel24/tanstack-solid-2-adapters/releases).
Install the tarball for the version you want:

```sh
pnpm add @tryparcel24/solid2-tanstack-table@https://github.com/TryParcel24/tanstack-solid-2-adapters/releases/download/table-v0.1.0/tryparcel24-solid2-tanstack-table-0.1.0.tgz
```

The tarball ships compiled JavaScript and type declarations (`dist/`). Its peers
are `solid-js`, `@solidjs/web` and `@tanstack/table-core` at the tested versions
above; to pin them too:

```sh
pnpm add -E solid-js@2.0.4 @solidjs/web@2.0.4 @tanstack/table-core@9.3.1 @tanstack/store@0.11.3
```

### Agent skills

TanStack's own skills for the core (`core`, `table-state`, `table-features`)
describe `@tanstack/table-core`, not this adapter, so read them with these
corrections:

- Where one says to load the installed adapter's skill, this README is that
  guide. `custom-features` and `migrate-v8-to-v9` are not installed.
- Their examples use `any` and casts (`Column<any, any>`, `SortFn<any, any>`):
  type against the concrete feature registry instead.
- Their examples style cells inline (`cell.style`, `background: 'Canvas'`):
  style through your own tokens and logical properties.
- `columnResizeDirection: 'ltr'` in the resizing example is not a default to
  copy: Arabic is the default locale, so it follows the page's direction.

### What the package needs

- A bundler that compiles TypeScript for your own code, as usual.
- TypeScript that type-checks it with your settings (checked here with
  `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`,
  `noPropertyAccessFromIndexSignature` and `verbatimModuleSyntax`).
- No dependency on Jana: it imports only `solid-js`, `@solidjs/web` (types),
  `@tanstack/table-core` and `@tanstack/store` (types).

## A table

A complete client-side table: sorting, a column filter, pagination and row
selection, with the state held by the table. This is
`reference-table.tsx` in this package, which compiles and is tested
(`index.test.tsx`), with the import of the package's own entry rewritten:

```tsx
import {
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  filterFns,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
} from "@tanstack/table-core";
import { For } from "solid-js";
import { createTable } from "@tryparcel24/solid2-tanstack-table";

/*
 * A test fixture and the README's example, not part of the package's API:
 * a client-side table with sorting, a column filter, pagination and row
 * selection, all state held by the table. Headless markup only.
 */

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly age: number;
}

const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
  filterFns,
});

const column = createColumnHelper<typeof features, Person>();

const columns = column.columns([
  column.display({
    id: "select",
    header: "Select",
    cell: (context) => (
      <input
        type="checkbox"
        aria-label={`Select ${context.row.original.name}`}
        checked={context.row.getIsSelected()}
        onChange={context.row.getToggleSelectedHandler()}
      />
    ),
  }),
  column.accessor("name", { header: "Name", filterFn: "includesString" }),
  column.accessor("age", { header: "Age", cell: (context) => `${context.getValue()} years` }),
]);

function ariaSort(sorted: false | "asc" | "desc") {
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return undefined;
}

export function PeopleTable(props: { people: readonly Person[] }) {
  const table = createTable({
    features,
    columns,
    get data() {
      return props.people;
    },
    getRowId: (person) => person.id,
    initialState: { pagination: { pageIndex: 0, pageSize: 2 } },
  });
  function nameFilter() {
    const value = table.getColumn("name")?.getFilterValue();
    return typeof value === "string" ? value : "";
  }
  return (
    <div>
      <label>
        Filter names
        <input
          value={nameFilter()}
          onInput={(event) => table.getColumn("name")?.setFilterValue(event.currentTarget.value)}
        />
      </label>
      <table>
        <thead>
          <For each={table.getHeaderGroups()}>
            {(group) => (
              <tr>
                <For each={group.headers}>
                  {(header) => (
                    <th aria-sort={ariaSort(header.column.getIsSorted())}>
                      {header.column.getCanSort() ? (
                        <button type="button" onClick={header.column.getToggleSortingHandler()}>
                          <table.FlexRender header={header} />
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  )}
                </For>
              </tr>
            )}
          </For>
        </thead>
        <tbody>
          <For each={table.getRowModel().rows}>
            {(row) => (
              <tr>
                <For each={row.getAllCells()}>
                  {(cell) => (
                    <td>
                      <table.FlexRender cell={cell} />
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <button
        type="button"
        disabled={!table.getCanPreviousPage()}
        onClick={() => table.previousPage()}
      >
        Previous
      </button>
      <output aria-label="Page">
        {table.atoms.pagination.get().pageIndex + 1} of {table.getPageCount()}
      </output>
      <button type="button" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
        Next
      </button>
      <output aria-label="Selected">{table.getSelectedRowModel().rows.length}</output>
    </div>
  );
}
```

What to notice:

- `features` and `columns` are module constants: build them once, not in a
  component or a memo.
- `data` is a getter. A plain `data: props.people` would read the prop once.
- A getter returns a stable reference: a signal's or a prop's value, or a
  `createMemo`. table-core reads options through the getters on every use and
  caches what it derives by their identity, so a getter that builds a new
  array (`get data() { return [...rows()]; }`, or columns mapped in the
  getter) rebuilds every row and header on every read, and `<For>` then
  recreates their DOM (a focused sort button loses focus). Build derived
  options in a `createMemo` and return it from the getter. `state` may return
  a new object (`{ sorting: sorting() }`): table-core reads it inside memos of
  its own.
- Rows, headers and state are read in JSX, where Solid tracks them.
  `table.atoms.pagination.get()` is the state of one slice
  (`table.getState()` was v8).
- `<For>` is keyed by default in Solid 2 and passes the item itself, not an
  accessor (`keyed={false}` passes an accessor).

## How Solid 2 is connected to the table

table-core v9 asks its adapter for reactivity bindings. This package gives:

- writable atoms (state slices, options) as Solid signals, and readonly atoms
  (derived state, row models) as Solid memos, so any table read in JSX, a
  memo or an effect's compute is tracked, and only what read a slice re-runs
  when it changes;
- `batch` as a plain call (Solid 2 batches every write until its microtask
  flush), `untrack` as Solid's, and `schedule` as a microtask, which
  table-core uses for its automatic resets (a page index back to 0 when the
  data changes);
- the caller's options merged with Solid's `merge`, so getters stay getters:
  table-core reads `options.data` inside its memos, a change reaches only
  what depends on it, and a pending async read suspends the nearest
  `<Loading>` instead of being read early. The table is built once and
  never rebuilt; its internal state survives every options change.

The table belongs to the owner it is created under (a component, or
`createRoot`): disposing that owner ends its memos and subscriptions.

## State

One owner per state slice, as table-core documents:

- Internal: nothing to pass. Change it through the APIs (`table.setSorting`,
  `column.toggleSorting`, `table.nextPage`, `row.toggleSelected`).
- Initial: `initialState: { pagination: { pageIndex: 0, pageSize: 20 } }`,
  read once.
- Controlled: a signal behind a `state` getter, and its change handler. A
  Solid 2 setter accepts table-core's value-or-updater as it is:

  ```ts
  const [sorting, setSorting] = createSignal<SortingState>([]);
  const table = createTable({
    features,
    columns,
    get data() {
      return rows();
    },
    get state() {
      return { sorting: sorting() };
    },
    onSortingChange: setSorting,
  });
  ```

  A handler that does not write the signal leaves the state as it is: the
  table only asks. When a slice stops being controlled, the table keeps its
  last controlled value.

- External atom: `atoms: { pagination }` with `createAtom` from
  `@tanstack/store` (not `@tanstack/solid-store`). The table writes it, and
  `pagination.set(...)` elsewhere moves the table.

## A server's pages (manual modes, async data)

The server sorts, filters and pages; the table holds the request's state and
renders the rows it is given. `server-table.tsx`, compiled and tested:

```tsx
import {
  createColumnHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type PaginationState,
  type SortingState,
} from "@tanstack/table-core";
import { createMemo, createSignal, For } from "solid-js";
import { createTable } from "@tryparcel24/solid2-tanstack-table";

/*
 * A test fixture and the README's example, not part of the package's API:
 * a table over a server's pages. The server sorts and pages (manual
 * modes); the table holds the request's state, and a memo loads the page
 * it describes. Render it inside <Loading>.
 */

export interface Customer {
  readonly id: string;
  readonly name: string;
}

export interface PageRequest {
  readonly sorting: SortingState;
  readonly pagination: PaginationState;
}

export interface Page {
  readonly rows: readonly Customer[];
  readonly total: number;
}

const features = tableFeatures({ rowSortingFeature, rowPaginationFeature });
const column = createColumnHelper<typeof features, Customer>();
const columns = column.columns([column.accessor("name", { header: "Name" })]);

export function CustomersTable(props: { load: (request: PageRequest) => Promise<Page> }) {
  const [sorting, setSorting] = createSignal<SortingState>([]);
  const [pagination, setPagination] = createSignal<PaginationState>({
    pageIndex: 0,
    pageSize: 2,
  });
  const page = createMemo(() => props.load({ sorting: sorting(), pagination: pagination() }));
  const table = createTable({
    features,
    columns,
    get data() {
      return page().rows;
    },
    get rowCount() {
      return page().total;
    },
    manualSorting: true,
    manualPagination: true,
    get state() {
      return { sorting: sorting(), pagination: pagination() };
    },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getRowId: (customer) => customer.id,
  });
  return (
    <>
      <button type="button" onClick={() => table.getColumn("name")?.toggleSorting()}>
        Sort by name
      </button>
      <ul>
        <For each={table.getRowModel().rows}>{(row) => <li>{row.original.name}</li>}</For>
      </ul>
      <button type="button" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
        Next
      </button>
    </>
  );
}
```

Render it inside `<Loading>`. The first page shows the fallback; later pages
keep the shown rows until the next arrive, and each change of state loads one
page. With `manualPagination` table-core does not reset the page index on a
new sort or filter (`autoResetPageIndex` defaults to `!manualPagination`):
reset it yourself if your product wants that. `rowCount` (or `pageCount`)
tells the table how many pages there are.

## Rendering column templates

`header`, `cell` and `footer` in a column definition are a string or a
function of their context. `<table.FlexRender header={header} />` (or the
standalone `FlexRender`) renders one: a function becomes a component, so its
body runs once and its JSX stays reactive. With the grouping feature, an
aggregated cell renders `aggregatedCell`, and a placeholder cell nothing.
`flexRender(template, context)` is the same as a function.

## Common mistakes

Most published Solid table examples are Solid 1 or TanStack Table v8. None of
these work here:

| Wrong                                                                                | Right                                                                                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import { createSolidTable } from "@tanstack/solid-table"`                           | `createTable` from this package (jana-v2's lint refuses `@tanstack/solid-table`)                                                                   |
| `import { flexRender } from "@tanstack/solid-table"` with `solid-js/web`             | `FlexRender` or `flexRender` from this package; `@solidjs/web` replaces `solid-js/web`                                                             |
| v8 options: `getCoreRowModel: getCoreRowModel()`, `getSortedRowModel: ...`           | v9: `features: tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })`                                              |
| `table.getState().sorting`                                                           | `table.atoms.sorting.get()`, or `table.store.state` for all of it                                                                                  |
| `data: data()` (read once)                                                           | `get data() { return data(); }`                                                                                                                    |
| `state: { sorting: sorting() }` (read once)                                          | `get state() { return { sorting: sorting() }; }`                                                                                                   |
| `mergeProps`, `createComputed`, `batch`, `on()`, `createResource`, `<Index>`         | `merge`, `createMemo` or `createEffect(compute, effect)`, nothing (batching is automatic), `createMemo` returning a Promise, `<For keyed={false}>` |
| `createEffect(() => console.log(table.getRowModel().rows))`                          | `createEffect(() => table.getRowModel().rows, (rows) => console.log(rows))`                                                                        |
| Building `columns` or `data` anew in a getter (`get data() { return [...rows()]; }`) | Module constants, a signal's value, or a `createMemo` the getter returns                                                                           |
| Creating the async memo and reading it in the same component body                    | Read async values only in JSX, a memo or an effect's compute (the table's getters are)                                                             |
| Asserting right after a change in a test                                             | `flush()` first; after table-core's scheduled resets, `await` a microtask, then `flush()`                                                          |

## Testing your table

Use `@solidjs/testing-library` with a real browser (Vitest browser mode).
After any change, call `flush()` from `solid-js` before asserting: Solid 2
applies writes at a microtask flush. table-core's automatic resets run one
microtask later still, scheduled when a render reads the changed row model.
`index.test.tsx` in this package shows each case.

## Limitations

- Pinned to the versions above. A new Solid RC or table-core release is
  re-tested before the peer range moves.
- `createTableHook` (app tables with pre-bound cell components) is not
  ported.
- Options that table-core fixes at construction are read once: `features`,
  `atoms`, `initialState`. Change them by creating a new table.
- `state` is read when the table is created and when it changes: do not make
  it depend on a pending async value (`data`, `rowCount` and the rest may).
- Server rendering renders the table's first state. Effects and
  subscriptions do not run on the server, so nothing is held after the
  render.
- `createTable` reads every option once, as it is when the table is
  created, so the first render (a hydrating client's, which has no flush
  before it) has the caller's columns, rows and state and claims the
  server's markup. A value still pending then (async `data`), or one whose
  read fails, is read as absent; the live getter follows at the next flush
  and suspends or fails in the table's memos, as any later read does.
  Getters are read at creation, so keep them free of side effects.

## Changing versions

1. Bump `solid-js`, `@solidjs/web` or `@tanstack/table-core` in the
   consuming app.
2. Run this package's tests (in jana-v2: `pnpm exec vitest run
   packages/solid2-tanstack-table`, and `pnpm run check` for the type
   checks in `types.check.ts`).
3. When they pass, move the peer range in `package.json` to the tested
   version and update "Tested versions" above.

## Upstream migration

When `@tanstack/solid-table` publishes a release whose peer range includes
Solid 2 and that imports and passes the checks below, switch to it. The
public API here is upstream's, so screens do not change; only imports do.

Checklist:

1. Confirm upstream support: `npm view @tanstack/solid-table dist-tags` and
   `npm view @tanstack/solid-table@<version> peerDependencies` (a range that
   includes `2.0.0-...`, not just an open `>=1.3`), and the release notes or
   TanStack/table#6242.
2. Probe it: a scratch project with your exact `solid-js` and
   `@solidjs/web`, then `import("@tanstack/solid-table")` must not throw.
3. Install it: `pnpm add -E @tanstack/solid-table@<version>`, matching its
   `@tanstack/table-core` dependency.
4. Change imports. `createTable`, `FlexRender`, `flexRender`, `SolidTable`
   and `FlexRenderProps` move from `@tryparcel24/solid2-tanstack-table` to
   `@tanstack/solid-table`. Imports from `@tanstack/table-core` may stay, or
   move to `@tanstack/solid-table`, which re-exports the core. A codemod is
   one search and replace:
   `rg -l "@tryparcel24/solid2-tanstack-table" | xargs sed -i 's#@tryparcel24/solid2-tanstack-table#@tanstack/solid-table#'`.
5. Check the API still matches: `createTable(options)` takes the options
   object with getters; `table.Subscribe` and `table.FlexRender` exist; a
   state slice is `table.atoms.<slice>.get()`. Upstream's draft also adds a
   `Subscribe` with a `source` prop and a selected-state generic, which this
   package does not have; existing calls are unaffected.
6. Run the regression tests against the upstream adapter: copy this
   package's `index.test.tsx`, `ssr.test.ts`, `types.check.ts` and the two
   fixtures, change their import to `@tanstack/solid-table`, and run them.
   They must pass unchanged: data updates, sorting, filtering, pagination,
   selection, controlled and released state, external atoms, manual modes,
   async pages in `<Loading>`, one render per flush, scheduled resets,
   cleanup on disposal, server rendering, and the type checks.
7. Remove this package: the vendored copy's directory (in jana-v2,
   `packages/solid2-tanstack-table` and its entry in the root
   `package.json`), and the lint rule that refuses `@tanstack/solid-table`
   (jana-v2: `upstreamAdapterPaths` in `oxlint.config.ts`).
8. Record the switch (jana-v2: `docs/migration/ecosystem-facts.md` and
   `known-gaps.md`).
