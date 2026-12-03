import { createField, createForm } from "./index.ts";

// Type-level requirement: the adapter keeps form-core's inference. Field
// names are paths into the form's values, nested and through arrays, and
// a field's value has the type at that path. `pnpm run check` fails if a
// line below a directive ever compiles.

interface Order {
  address: { city: string };
  lines: Array<{ quantity: number }>;
}

const defaultValues: Order = { address: { city: "" }, lines: [] };

export function OrderFields() {
  const form = createForm(() => ({ defaultValues }));
  const quantity = createField(() => ({ form, name: "lines[0].quantity" }));
  const count: number = quantity().state.value;
  // @ts-expect-error a quantity is a number.
  quantity().handleChange("3");
  const city: () => string = form.useSelector((state) => state.values.address.city);
  // @ts-expect-error "address.town" is not a path into Order.
  createField(() => ({ form, name: "address.town" }));
  return (
    <>
      <form.Field name="address.city">
        {(field) => <input value={field().state.value} />}
      </form.Field>
      {/* @ts-expect-error "lines[0].qty" is not a path into Order. */}
      <form.Field name="lines[0].qty">{() => null}</form.Field>
      <output>
        {count} {city()}
      </output>
    </>
  );
}
