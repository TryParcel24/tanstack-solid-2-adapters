import {
  createColumnHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type PaginationState,
  type SortingState,
} from "@tanstack/table-core";
import { createMemo, createSignal, For } from "solid-js";
import { createTable } from "./index.ts";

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
