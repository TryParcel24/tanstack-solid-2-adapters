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
import { createTable } from "./index.ts";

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
