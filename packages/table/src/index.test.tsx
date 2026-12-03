import { cleanup, render, screen } from "@solidjs/testing-library";
import { createAtom } from "@tanstack/store";
import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  type PaginationState,
  type SortingState,
} from "@tanstack/table-core";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  Loading,
  untrack,
} from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createTable, type SolidTable } from "./index.ts";
import { PeopleTable, type Person } from "./reference-table.tsx";
import { CustomersTable, type Page, type PageRequest } from "./server-table.tsx";

// Requirement: the Solid 2 adapter over @tanstack/table-core (README.md):
// table reads are tracked, so every state change the table makes or is
// given reaches the UI at the next flush, without stale rows and without
// rebuilding the table; state is internal, controlled or an external atom;
// manual (server-side) modes leave the rows as given; disposing the owner
// ends every subscription.

afterEach(cleanup);

const PEOPLE: readonly Person[] = [
  { id: "1", name: "Ada", age: 36 },
  { id: "2", name: "Grace", age: 45 },
  { id: "3", name: "Linus", age: 28 },
  { id: "4", name: "Margaret", age: 33 },
  { id: "5", name: "Alan", age: 41 },
];

const CUSTOMERS = PEOPLE.map(({ id, name }) => ({ id, name }));

/** The names in the body, top to bottom. */
function shownNames() {
  return [...document.querySelectorAll("tbody tr")].map((row) => row.children[1]?.textContent);
}

/** A microtask for table-core's scheduled work, then Solid's flush. */
async function settle() {
  await Promise.resolve();
  flush();
}

describe("the reference table", () => {
  test("renders the first page through the column templates", () => {
    render(() => <PeopleTable people={PEOPLE} />);
    flush();
    expect(shownNames()).toEqual(["Ada", "Grace"]);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeVisible();
    expect(screen.getByText("36 years")).toBeVisible();
    expect(screen.getByRole("status", { name: "Page" })).toHaveTextContent("1 of 3");
  });

  test("shows new data when the data getter's signal changes", () => {
    const [people, setPeople] = createSignal(PEOPLE);
    render(() => <PeopleTable people={people()} />);
    flush();
    setPeople([{ id: "9", name: "Barbara", age: 30 }]);
    flush();
    expect(shownNames()).toEqual(["Barbara"]);
    expect(screen.getByRole("status", { name: "Page" })).toHaveTextContent("1 of 1");
  });

  test("sorts by a column, ascending then descending", async () => {
    render(() => <PeopleTable people={PEOPLE} />);
    flush();
    await userEvent.click(screen.getByRole("button", { name: "Name" }));
    flush();
    expect(shownNames()).toEqual(["Ada", "Alan"]);
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await userEvent.click(screen.getByRole("button", { name: "Name" }));
    flush();
    expect(shownNames()).toEqual(["Margaret", "Linus"]);
  });

  test("filters a column, and pages over what is left", async () => {
    render(() => <PeopleTable people={PEOPLE} />);
    flush();
    // "a" (case-insensitive): Ada, Grace, Margaret, Alan.
    await userEvent.type(screen.getByRole("textbox", { name: "Filter names" }), "a");
    flush();
    expect(shownNames()).toEqual(["Ada", "Grace"]);
    expect(screen.getByRole("status", { name: "Page" })).toHaveTextContent("1 of 2");
    await userEvent.type(screen.getByRole("textbox", { name: "Filter names" }), "l");
    flush();
    expect(shownNames()).toEqual(["Alan"]);
  });

  test("pages forward and back", async () => {
    render(() => <PeopleTable people={PEOPLE} />);
    flush();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    flush();
    expect(shownNames()).toEqual(["Linus", "Margaret"]);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    flush();
    expect(shownNames()).toEqual(["Alan"]);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    flush();
    expect(screen.getByRole("status", { name: "Page" })).toHaveTextContent("2 of 3");
  });

  test("selects rows by their id", async () => {
    render(() => <PeopleTable people={PEOPLE} />);
    flush();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Grace" }));
    flush();
    expect(screen.getByRole("checkbox", { name: "Select Grace" })).toBeChecked();
    expect(screen.getByRole("status", { name: "Selected" })).toHaveTextContent("1");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Grace" }));
    flush();
    expect(screen.getByRole("status", { name: "Selected" })).toHaveTextContent("0");
  });
});

const sortable = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  columnFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
});
const column = createColumnHelper<typeof sortable, Person>();
const columns = column.columns([column.accessor("name", {}), column.accessor("age", {})]);

type Table = SolidTable<typeof sortable, Person>;

function names(table: Table) {
  return table.getRowModel().rows.map((row) => row.original.name);
}

/** Builds a table under a root of its own; the test disposes it. */
function inRoot(build: () => Table): { table: Table; dispose: () => void } {
  return createRoot((dispose) => ({ table: build(), dispose }));
}

describe("state ownership", () => {
  test("controlled state follows its signal, and changes are only requested", () => {
    const [sorting, setSorting] = createSignal<SortingState>([]);
    const requested: SortingState[] = [];
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        data: PEOPLE,
        get state() {
          return { sorting: sorting() };
        },
        onSortingChange: (update) => {
          requested.push(typeof update === "function" ? update(sorting()) : update);
        },
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
      }),
    );
    flush();
    setSorting([{ id: "age", desc: true }]);
    flush();
    expect(names(table)).toEqual(["Grace", "Alan", "Ada", "Margaret", "Linus"]);

    // The table asks; the owner of the state did not apply it.
    table.setSorting([{ id: "name", desc: false }]);
    flush();
    expect(requested).toEqual([[{ id: "name", desc: false }]]);
    expect(names(table)).toEqual(["Grace", "Alan", "Ada", "Margaret", "Linus"]);
    dispose();
  });

  test("a controlled slice whose handler is the signal's setter round-trips", () => {
    const [sorting, setSorting] = createSignal<SortingState>([]);
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        data: PEOPLE,
        get state() {
          return { sorting: sorting() };
        },
        onSortingChange: setSorting,
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
      }),
    );
    flush();
    table.getColumn("name")?.toggleSorting(false);
    flush();
    expect(untrack(sorting)).toEqual([{ id: "name", desc: false }]);
    expect(names(table)).toEqual(["Ada", "Alan", "Grace", "Linus", "Margaret"]);
    dispose();
  });

  test("released control keeps the last controlled value (it was mirrored into the table)", () => {
    const [sorting, setSorting] = createSignal<SortingState>([]);
    const [controlled, setControlled] = createSignal(true);
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        data: PEOPLE,
        get state() {
          return controlled() ? { sorting: sorting() } : {};
        },
        onSortingChange: setSorting,
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
      }),
    );
    flush();
    setSorting([{ id: "age", desc: true }]);
    flush();
    setControlled(false);
    flush();
    expect(table.atoms.sorting.get()).toEqual([{ id: "age", desc: true }]);
    expect(names(table)).toEqual(["Grace", "Alan", "Ada", "Margaret", "Linus"]);
    dispose();
  });

  test("an external TanStack Store atom owns its slice", () => {
    const pagination = createAtom<PaginationState>({ pageIndex: 1, pageSize: 2 });
    const { table, dispose } = inRoot(() =>
      createTable({ features: sortable, columns, data: PEOPLE, atoms: { pagination } }),
    );
    flush();
    expect(names(table)).toEqual(["Linus", "Margaret"]);
    pagination.set({ pageIndex: 2, pageSize: 2 });
    flush();
    expect(names(table)).toEqual(["Alan"]);
    table.previousPage();
    flush();
    expect(pagination.get()).toEqual({ pageIndex: 1, pageSize: 2 });
    dispose();
  });
});

describe("manual (server-side) sorting, filtering and pagination", () => {
  test("leaves the rows as given, counts pages from rowCount, and reports the requests", () => {
    const [page, setPage] = createSignal<readonly Person[]>(PEOPLE.slice(0, 2));
    const [pagination, setPagination] = createSignal<PaginationState>({
      pageIndex: 0,
      pageSize: 2,
    });
    const [sorting, setSorting] = createSignal<SortingState>([]);
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        get data() {
          return page();
        },
        rowCount: 9,
        manualPagination: true,
        manualSorting: true,
        manualFiltering: true,
        get state() {
          return { pagination: pagination(), sorting: sorting() };
        },
        onPaginationChange: setPagination,
        onSortingChange: setSorting,
      }),
    );
    flush();
    expect(table.getPageCount()).toBe(5);

    table.getColumn("age")?.toggleSorting(true);
    table.getColumn("name")?.setFilterValue("zzz");
    table.nextPage();
    flush();
    // Nothing is sorted, filtered or sliced here: the server does it.
    expect(names(table)).toEqual(["Ada", "Grace"]);
    expect(untrack(sorting)).toEqual([{ id: "age", desc: true }]);
    expect(untrack(pagination)).toEqual({ pageIndex: 1, pageSize: 2 });

    setPage(PEOPLE.slice(2, 4));
    flush();
    expect(names(table)).toEqual(["Linus", "Margaret"]);
    dispose();
  });
});

describe("async data (a server page loaded by a memo)", () => {
  test("waits in <Loading>, keeps the shown page while the next loads, and loads each page once", async () => {
    const requests: Array<{ request: PageRequest; resolve: (page: Page) => void }> = [];
    function load(request: PageRequest) {
      return new Promise<Page>((resolve) => requests.push({ request, resolve }));
    }
    function shown() {
      return screen.getAllByRole("listitem").map((item) => item.textContent);
    }
    render(() => (
      <Loading fallback={<p>Loading</p>}>
        <CustomersTable load={load} />
      </Loading>
    ));
    flush();
    expect(screen.getByText("Loading")).toBeVisible();
    requests[0]?.resolve({ rows: CUSTOMERS.slice(0, 2), total: 5 });
    await vi.waitFor(() => {
      flush();
      expect(shown()).toEqual(["Ada", "Grace"]);
    });

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    flush();
    // The page on screen stays until the next one arrives.
    expect(screen.queryByText("Loading")).toBeNull();
    expect(shown()).toEqual(["Ada", "Grace"]);
    requests[1]?.resolve({ rows: CUSTOMERS.slice(2, 4), total: 5 });
    await vi.waitFor(() => {
      flush();
      expect(shown()).toEqual(["Linus", "Margaret"]);
    });

    await userEvent.click(screen.getByRole("button", { name: "Sort by name" }));
    flush();
    expect(requests.map((each) => each.request)).toEqual([
      { sorting: [], pagination: { pageIndex: 0, pageSize: 2 } },
      { sorting: [], pagination: { pageIndex: 1, pageSize: 2 } },
      // One request per change. With manual pagination table-core keeps the
      // page index on a new sort (autoResetPageIndex defaults to off).
      { sorting: [{ id: "name", desc: false }], pagination: { pageIndex: 1, pageSize: 2 } },
    ]);
  });
});

describe("Solid 2 scheduling", () => {
  // Bug #312: a hydrating client renders the table once, with no flush
  // before it, and claims the server's nodes from that render. A first
  // read without the caller's options drew no headers or rows, and the
  // ones that followed were added beside the server's: each one twice.
  test("the first read, before any flush, has the caller's columns, rows and state", () => {
    const { table, dispose } = inRoot(() => {
      // Getters over memos, as a component passes its props.
      const shownColumns = createMemo(() => columns);
      const people = createMemo(() => PEOPLE);
      const sorting = createMemo((): SortingState => [{ id: "age", desc: true }]);
      return createTable({
        features: sortable,
        get columns() {
          return shownColumns();
        },
        get data() {
          return people();
        },
        get state() {
          return { sorting: sorting() };
        },
      });
    });
    expect(table.getHeaderGroups()[0]?.headers.map((header) => header.id)).toEqual(["name", "age"]);
    // By age, descending: Grace 45, Alan 41, Ada 36, Margaret 33, Linus 28.
    expect(names(table)).toEqual(["Grace", "Alan", "Ada", "Margaret", "Linus"]);
    dispose();
  });

  test("rapid writes render once, with the last data, and keep internal state", () => {
    const [people, setPeople] = createSignal<readonly Person[]>(PEOPLE);
    const rendered: string[][] = [];
    const { table, dispose } = inRoot(() => {
      const table = createTable({
        features: sortable,
        columns,
        get data() {
          return people();
        },
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
      });
      createEffect(
        () => names(table),
        (shown) => {
          rendered.push(shown);
        },
      );
      return table;
    });
    flush();
    table.getColumn("age")?.toggleSorting(false);
    flush();
    expect(rendered).toEqual([
      ["Ada", "Grace", "Linus", "Margaret", "Alan"],
      ["Linus", "Margaret", "Ada", "Alan", "Grace"],
    ]);

    setPeople(PEOPLE.slice(0, 1));
    setPeople(PEOPLE.slice(0, 2));
    setPeople(PEOPLE.slice(0, 3));
    flush();
    // One more render, sorted by the state the table kept: it was not rebuilt.
    expect(rendered.slice(2)).toEqual([["Linus", "Ada", "Grace"]]);
    dispose();
  });

  test("table-core's scheduled reset reaches the UI: new data returns to the first page", async () => {
    const [people, setPeople] = createSignal<readonly Person[]>(PEOPLE);
    let shown: string[] = [];
    const { table, dispose } = inRoot(() => {
      const table = createTable({
        features: sortable,
        columns,
        get data() {
          return people();
        },
        initialState: { pagination: { pageIndex: 0, pageSize: 2 } },
      });
      // What a render does: table-core schedules its resets when the row
      // model it reads recomputes.
      createEffect(
        () => names(table),
        (names) => {
          shown = names;
        },
      );
      return table;
    });
    flush();
    table.nextPage();
    flush();
    expect(shown).toEqual(["Linus", "Margaret"]);
    setPeople([...PEOPLE].reverse());
    flush();
    await settle();
    expect(table.atoms.pagination.get().pageIndex).toBe(0);
    expect(shown).toEqual(["Alan", "Margaret"]);
    dispose();
  });

  test("between changes, reads get table-core's cached rows and columns", () => {
    const [sorting, setSorting] = createSignal<SortingState>([]);
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        data: PEOPLE,
        get state() {
          return { sorting: sorting() };
        },
        onSortingChange: setSorting,
      }),
    );
    flush();
    const descriptor = () => Object.getOwnPropertyDescriptor(table.options, "state");
    const first = descriptor();
    for (const desc of [true, false, true, false, true]) {
      setSorting([{ id: "age", desc }]);
      flush();
    }
    expect(table.getRowModel().rows[0]).toBe(table.getRowModel().rows[0]);
    expect(table.getAllColumns()[0]).toBe(table.getAllColumns()[0]);
    // Republishing controlled state merges the options with themselves: the
    // caller's getter is still the one read, not a view over a view.
    expect(descriptor()).toEqual(first);
    dispose();
  });

  test("table.Subscribe renders with the state atoms, and follows them", async () => {
    render(() => {
      const table = createTable({
        features: sortable,
        columns,
        data: PEOPLE,
        initialState: { pagination: { pageIndex: 0, pageSize: 2 } },
      });
      return (
        <>
          <table.Subscribe>
            {(atoms) => <output aria-label="Page index">{atoms.pagination.get().pageIndex}</output>}
          </table.Subscribe>
          <button type="button" onClick={() => table.nextPage()}>
            Next
          </button>
        </>
      );
    });
    flush();
    expect(screen.getByRole("status", { name: "Page index" })).toHaveTextContent("0");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    flush();
    expect(screen.getByRole("status", { name: "Page index" })).toHaveTextContent("1");
  });

  test("disposing the owner ends the table's subscriptions", () => {
    const [people, setPeople] = createSignal<readonly Person[]>(PEOPLE);
    const told: SortingState[] = [];
    const { table, dispose } = inRoot(() =>
      createTable({
        features: sortable,
        columns,
        get data() {
          return people();
        },
      }),
    );
    // A derived atom (a memo) and a writable one (a signal, which outlives
    // its owner unless the subscription is ended).
    table.atoms.sorting.subscribe((sorting) => told.push(sorting));
    table.baseAtoms.sorting.subscribe((sorting) => told.push(sorting));
    flush();
    table.setSorting([{ id: "age", desc: false }]);
    flush();
    expect(told).toEqual([[{ id: "age", desc: false }], [{ id: "age", desc: false }]]);

    dispose();
    table.setSorting([{ id: "name", desc: false }]);
    setPeople([]);
    flush();
    expect(told).toHaveLength(2);
  });
});
