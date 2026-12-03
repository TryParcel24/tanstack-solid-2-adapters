import { createColumnHelper, rowSortingFeature, tableFeatures } from "@tanstack/table-core";
import { createTable } from "./index.ts";

// Type-level requirement: createTable keeps table-core's generics. Column
// keys and values are checked against the row type, and a feature's API
// exists only when the feature is registered. `pnpm run check` fails if a
// line below a directive ever compiles.

interface Person {
  readonly name: string;
  readonly address: { readonly city: string };
}

const sorting = tableFeatures({ rowSortingFeature });
const column = createColumnHelper<typeof sorting, Person>();

export const columns = column.columns([
  column.accessor("address.city", {
    cell: (context) => context.getValue().toUpperCase(),
  }),
  // @ts-expect-error "nmae" is not a key of Person.
  column.accessor("nmae", {}),
  column.accessor("name", {
    // @ts-expect-error a name is a string, not a number.
    cell: (context) => context.getValue().toFixed(2),
  }),
]);

export function Sortable(props: { people: readonly Person[] }) {
  const table = createTable({
    features: sorting,
    columns,
    get data() {
      return props.people;
    },
  });
  table.setSorting([{ id: "name", desc: false }]);
  const city: string | undefined = table.getRowModel().rows[0]?.original.address.city;
  return city;
}

export function Unsortable(props: { people: readonly Person[] }) {
  const table = createTable({
    features: tableFeatures({}),
    columns: [],
    get data() {
      return props.people;
    },
  });
  // @ts-expect-error sorting is not a registered feature.
  table.setSorting([]);
  return table;
}
