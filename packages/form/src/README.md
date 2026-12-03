# @tryparcel24/solid2-tanstack-form

Headless TanStack Form v1 for Solid 2: `@tanstack/form-core` with Solid 2
reactivity. It stands in for `@tanstack/solid-form`, which does not work on
Solid 2 yet, and has the same API (without form hooks and groups), so
replacing it later is an import change (see "Upstream migration").

It is a compatibility layer only: no fields, controls, markup, styles or
design tokens, and no validation library. Each application builds its own
form UI and picks its validators.

## Tested versions

Verified on 2026-11-29 with exactly these versions (the peer ranges are pinned
to them on purpose; see "Changing versions"):

| Package               | Version |
| --------------------- | ------- |
| `solid-js`            | 2.0.4   |
| `@solidjs/web`        | 2.0.4   |
| `@tanstack/form-core` | 1.33.6  |

Why not upstream: `@tanstack/solid-form` 1.33.5 (`latest`) and 2.0.0-alpha.2
install under Solid 2, because their peer ranges (`>=1.9.9`, `>=1.9.5`) are
open, but fail at import: their `@tanstack/solid-store` dependency imports
`solid-js/web`, which Solid 2 removed, and they use `createComputed`,
`mergeProps`, `onMount` or the Solid 1 form of `createRenderEffect`.
Upstream: [TanStack/form#2342](https://github.com/TanStack/form/issues/2342)
(the import failure) and
[TanStack/form#2122](https://github.com/TanStack/form/pull/2122) (work in
progress on the v1 line, closed unmerged on 2026-11-12). On 2026-11-18, after
Solid 2.0.0, 1.33.5 is still `latest` and `@tanstack/solid-store` 0.11.2 still
imports `solid-js/web`. Since 1.33.6 (2026-11-26, `latest`) its `solid-js`
peer is capped at `^1` (TanStack/form#2456): upstream declares it does not
support Solid 2. The full record is in jana-v2's
`docs/migration/ecosystem-facts.md`, "TanStack Table and Form on Solid 2".

## What it provides

| Export                                                                         | Upstream equivalent (`@tanstack/solid-form` 1.x) |
| ------------------------------------------------------------------------------ | ------------------------------------------------ |
| `createForm(() => options)`                                                    | `createForm(() => options)`                      |
| `form.Field`                                                                   | `form.Field`                                     |
| `form.Subscribe`                                                               | `form.Subscribe` (here `selector` is required)   |
| `form.useSelector(selector)`                                                   | `form.useSelector(selector)`                     |
| `createField(() => options)`                                                   | `createField(() => options)`                     |
| `useSelector(store, selector)`                                                 | `useSelector` (from `@tanstack/solid-store`)     |
| `SolidFormApi`, `SolidFormExtendedApi`, `FieldComponent`, `CreateFieldOptions` | same names                                       |

The form is form-core's `FormApi` itself (`form.handleSubmit()`,
`form.reset()`, `form.setFieldValue()`, `form.state`, ...), and a field is
its `FieldApi` (`field().handleChange()`, `field().state.meta.errors`,
`field().pushValue()`, ...). Everything else (`formOptions`, validator types,
`DeepKeys`, `DeepValue`, ...) is imported from `@tanstack/form-core`; this
package does not re-export it.

Not provided: `createFormHook` and its app-form components, `FormGroup` and
field groups, the deprecated `useStore` alias, devtools.

## Install

This package is published as a release tarball on
[TryParcel24/tanstack-solid-2-adapters](https://github.com/TryParcel24/tanstack-solid-2-adapters/releases).
Install the tarball for the version you want:

```sh
pnpm add @tryparcel24/solid2-tanstack-form@https://github.com/TryParcel24/tanstack-solid-2-adapters/releases/download/form-v0.1.0/tryparcel24-solid2-tanstack-form-0.1.0.tgz
```

The tarball ships compiled JavaScript and type declarations (`dist/`). Its peers
are `solid-js`, `@solidjs/web` and `@tanstack/form-core` at the tested versions
above; to pin them too:

```sh
pnpm add -E solid-js@2.0.4 @solidjs/web@2.0.4 @tanstack/form-core@1.33.6
```

### What the package needs

- A bundler that compiles TypeScript for your own code, as usual.
- TypeScript that type-checks it with your settings (checked here with
  `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`,
  `noPropertyAccessFromIndexSignature` and `verbatimModuleSyntax`).
- No dependency on Jana, Effect, Zod or any validation library: it imports
  only `solid-js`, `@solidjs/web` (types) and `@tanstack/form-core`.

## A form

A complete form: a nested field, an array of items, validation on change, on
blur, asynchronous and on submit, errors returned by the server, and reset.
This is `reference-form.tsx` in this package, which compiles and is tested
(`index.test.tsx`), with the import of the package's own entry rewritten:

```tsx
import type { AnyFieldApi } from "@tanstack/form-core";
import { For, Show } from "solid-js";
import { createForm } from "@tryparcel24/solid2-tanstack-form";

/*
 * A test fixture and the README's example, not part of the package's API:
 * a form with a nested field, an array of items, synchronous, blur and
 * asynchronous validation, server-returned errors and reset. Headless
 * markup only; validation is plain functions (any Standard Schema works
 * the same way, passed as a validator).
 */

export interface Order {
  customer: string;
  email: string;
  address: { city: string };
  lines: Array<{ sku: string; quantity: number }>;
}

/** What the server says about a submitted order: nothing when it was accepted. */
export interface Refusal {
  readonly form?: string;
  readonly fields?: Partial<Record<"email" | "address.city", string>>;
}

export interface OrderFormProps {
  /** Looks up whether an email may be used: a message when it may not. */
  readonly checkEmail: (email: string) => Promise<string | undefined>;
  /** Sends the order: a refusal, or nothing when it was saved. */
  readonly save: (order: Order) => Promise<Refusal | undefined>;
  readonly onSaved: (order: Order) => void;
}

const EMPTY: Order = { customer: "", email: "", address: { city: "" }, lines: [] };

/** The message to show for a field: its first error, once it was touched. */
function shown(field: AnyFieldApi): string | undefined {
  const [error] = field.state.meta.errors;
  return field.state.meta.isTouched && typeof error === "string" ? error : undefined;
}

export function OrderForm(props: OrderFormProps) {
  const form = createForm(() => ({
    defaultValues: EMPTY,
    validators: {
      // The server's verdict: field errors land on their fields.
      onSubmitAsync: async ({ value }) => {
        const refusal = await props.save(value);
        return refusal ? { form: refusal.form, fields: refusal.fields ?? {} } : undefined;
      },
    },
    onSubmit: ({ value }) => props.onSaved(value),
  }));

  return (
    <form
      id={form.formId}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field
        name="customer"
        validators={{
          onChange: ({ value }) =>
            value.trim().length < 2 ? "Enter the customer's name" : undefined,
        }}
      >
        {(field) => (
          <div>
            <label>
              Customer
              <input
                name={field().name}
                value={field().state.value}
                onInput={(event) => field().handleChange(event.currentTarget.value)}
                onBlur={() => field().handleBlur()}
              />
            </label>
            <span role="alert">{shown(field())}</span>
          </div>
        )}
      </form.Field>

      <form.Field
        name="email"
        validators={{
          onBlur: ({ value }) => (value.includes("@") ? undefined : "Enter an email address"),
          onChangeAsync: ({ value }) => props.checkEmail(value),
        }}
      >
        {(field) => (
          <div>
            <label>
              Email
              <input
                name={field().name}
                value={field().state.value}
                onInput={(event) => field().handleChange(event.currentTarget.value)}
                onBlur={() => field().handleBlur()}
              />
            </label>
            <Show when={field().state.meta.isValidating}>
              <span role="status">Checking</span>
            </Show>
            <span role="alert">{shown(field())}</span>
          </div>
        )}
      </form.Field>

      <form.Field
        name="address.city"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Enter a city") }}
      >
        {(field) => (
          <div>
            <label>
              City
              <input
                name={field().name}
                value={field().state.value}
                onInput={(event) => field().handleChange(event.currentTarget.value)}
                onBlur={() => field().handleBlur()}
              />
            </label>
            <span role="alert">{shown(field())}</span>
          </div>
        )}
      </form.Field>

      <form.Field name="lines" mode="array">
        {(lines) => (
          <fieldset>
            <legend>Lines</legend>
            {/* By index, as form-core's array operations expect: removing or
                moving an item moves the values, and each field keeps its
                name (lines[0], lines[1], ...). */}
            <For each={lines().state.value} keyed={false}>
              {(_, index) => (
                <form.Field
                  name={`lines[${index}].quantity`}
                  validators={{
                    onChange: ({ value }) => (value > 0 ? undefined : "At least one"),
                  }}
                >
                  {(quantity) => (
                    <div>
                      <label>
                        Quantity {index + 1}
                        <input
                          type="number"
                          value={quantity().state.value}
                          onInput={(event) =>
                            quantity().handleChange(event.currentTarget.valueAsNumber)
                          }
                          onBlur={() => quantity().handleBlur()}
                        />
                      </label>
                      <span role="alert">{shown(quantity())}</span>
                      <button type="button" onClick={() => lines().removeValue(index)}>
                        Remove line {index + 1}
                      </button>
                      <button type="button" onClick={() => lines().moveValue(index, index + 1)}>
                        Move line {index + 1} down
                      </button>
                    </div>
                  )}
                </form.Field>
              )}
            </For>
            <button type="button" onClick={() => lines().pushValue({ sku: "", quantity: 1 })}>
              Add line
            </button>
          </fieldset>
        )}
      </form.Field>

      <form.Subscribe
        selector={(state) => {
          const error = state.errorMap.onSubmit;
          return typeof error === "string" ? error : "";
        }}
      >
        {(error) => <p role="alert">{error()}</p>}
      </form.Subscribe>

      {/* Selections are primitives: a selector that builds an object is a new
          value on every change of the form, and re-renders every time. */}
      <form.Subscribe
        selector={(state) =>
          [
            state.isDirty ? "dirty" : "pristine",
            state.isTouched ? "touched" : "untouched",
            state.isValid ? "valid" : "invalid",
            state.isSubmitSuccessful ? "submitted" : "unsubmitted",
          ].join(" ")
        }
      >
        {(summary) => <output aria-label="Form state">{summary()}</output>}
      </form.Subscribe>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <button type="submit" aria-busy={submitting() ? "true" : undefined}>
            Place order
          </button>
        )}
      </form.Subscribe>
      <button type="button" onClick={() => form.reset()}>
        Reset
      </button>
    </form>
  );
}
```

What to notice:

- `createForm` takes a function returning the options, as upstream does.
  It reads them once to build the form; when signals they read change later,
  form-core's `update` takes the new options (new `defaultValues` replace the
  values only while the form is untouched).
- `field` is an accessor: `field().state.value`, `field().state.meta`,
  `field().handleChange(value)`. Read it in JSX so it re-renders.
- Names are typed paths: `"address.city"`, `` `lines[${index()}].quantity` ``.
  A wrong path, or a value of the wrong type, is a type error (see
  `types.check.tsx`).
- Validators are plain functions here. Any Standard Schema (Effect Schema
  through `Schema.toStandardSchemaV1`, Zod, Valibot, ArkType) can be passed
  where a function is, at the form or the field; this package knows none of
  them.
- A server's refusal comes back from `validators.onSubmitAsync` as
  `{ form, fields }`; form-core puts each message on its field and the rest
  on the form, and `onSubmit` is not called.

## Array fields

form-core's array operations work by index: `removeValue(1)` moves every
later value, and its meta and errors, one index down and deletes the last
index; `moveValue` and `swapValues` move values between indexes. The fields
are expected to stay where they are, `lines[0]`, `lines[1]`, ..., while the
values move under them. Render the items by index, as the reference form
does:

```tsx
<For each={lines().state.value} keyed={false}>
  {(_, index) => <form.Field name={`lines[${index}].quantity`}>{...}</form.Field>}
</For>
```

`<For keyed={false}>` is Solid 2's `<Index>`: the index is a plain number
and a row stays with it. A `<For>` keyed by item keeps a row with its item
instead, so a row that survives a removal is renamed (`lines[1]` becomes
`lines[0]`). The adapter handles that too: a mounted field whose name
changes is unmounted under the old name and mounted under the new one,
because form-core registers a field under its name and its `update` does not
move that registration (its `onMount` validator and listener run again).
`index.test.tsx` checks both renderings.

## How Solid 2 is connected to the form

form-core keeps its state in TanStack Stores and calls their subscribers
synchronously on every change. This package turns each read into a Solid
signal set from such a subscription:

- `useSelector(store, selector)` holds a slice in a signal and writes it when
  the selection changes (`Object.is`, as upstream's `===`, or your
  `compare`), so a component re-renders only when what it selected changed.
  Select primitives: a selector that builds an object or array is a new value
  on every change of the form, and re-renders every time (`form.Subscribe`
  takes no `compare`; `useSelector` does);
- `createField` announces its `FieldApi` again only when the field's own
  value or meta changes (touched, blurred, dirty, errors, validating; for
  `mode: "array"` only additions, removals and moves), not on every change of
  the form;
- writes reach the UI at Solid's next flush (a microtask), so several changes
  in one task render once;
- subscriptions and `mount()` start in `onSettled`, when the owner has
  rendered, and end with it; nothing subscribes during a server render, and
  the form's id comes from Solid's `createUniqueId`, so the server's markup
  and the client's agree.

## Data that loads first (an edit form)

`createForm` reads `defaultValues` when it is created, so they must be there
already. In Solid 2 a pending async value may only be read where tracking can
suspend and resume (JSX, a memo, an effect's compute); read in a component
body, it is the `PENDING_ASYNC_UNTRACKED_READ` error. Create the form once
the record has loaded:

```tsx
function Page() {
  const record = createMemo(() => loadCustomer());
  return (
    <Loading fallback={<p>Loading</p>}>
      <Show when={record()} keyed>
        {(customer) => <EditCustomer customer={customer} />}
      </Show>
    </Loading>
  );
}
```

`EditCustomer` then calls `createForm(() => ({ defaultValues: props.customer
}))`. This is an excerpt; the complete, tested version is
`index.test.tsx`, "async default values".

## Common mistakes

Most published Solid form examples are Solid 1, or React TanStack Form. None
of these work here:

| Wrong                                                                               | Right                                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `import { createForm } from "@tanstack/solid-form"`                                 | this package (jana-v2's lint refuses `@tanstack/solid-form` and `@tanstack/solid-store`)          |
| `useForm`, `useField`, `form.useStore` (React and deprecated names)                 | `createForm`, `createField`, `form.useSelector`                                                   |
| `createForm({ defaultValues })` (an object)                                         | `createForm(() => ({ defaultValues }))` (a function)                                              |
| `field.state.value` (React's field object)                                          | `field().state.value` (an accessor)                                                               |
| `<form.Subscribe>{(state) => ...}</form.Subscribe>` without `selector`              | pass a `selector`; it is required here                                                            |
| `onMount`, `createComputed`, `mergeProps`, `splitProps`, `batch`                    | `onSettled`, `createMemo` or `createEffect(compute, effect)`, `merge`, `omit`, nothing            |
| `createEffect(() => console.log(form.state.values))`                                | `createEffect(form.useSelector((s) => s.values), (values) => console.log(values))`                |
| Reading `form.state` in JSX and expecting it to update                              | `form.useSelector(...)`, `form.Subscribe`, or a field accessor: `form.state` is not tracked       |
| `selector={(s) => ({ dirty: s.isDirty, valid: s.isValid })}` (new object each time) | one primitive per selection, or `useSelector(store, selector, { compare })`                       |
| `<Index each={items()}>{(item, i) => ...}</Index>` (Solid 1)                        | `<For each={items()} keyed={false}>{(item, i) => ...}</For>`: `i` is a number, `item` an accessor |
| A pending async value in `defaultValues`                                            | create the form once the value has loaded ("Data that loads first")                               |
| Asserting right after a change in a test                                            | `flush()` first; for async validators, wait (`vi.waitFor`) and `flush()` again                    |

## Testing your form

Use `@solidjs/testing-library` with a real browser (Vitest browser mode).
After any change, call `flush()` from `solid-js` before asserting; for
asynchronous validation and submission, wait with `vi.waitFor`, calling
`flush()` inside it. `index.test.tsx` in this package shows each case.

## Limitations

- Pinned to the versions above. A new Solid RC or form-core release is
  re-tested before the peer range moves.
- form-core 1.x only. Upstream's v2 line (`2.0.0-alpha`) changes the API.
- No form hooks (`createFormHook`), field groups or form groups.
- `form.Subscribe` requires its `selector` (upstream defaults it to the
  whole state).
- form-core sets an async validator's debounce timer after a microtask: a
  field disposed in the same task as a change may still run that validator
  once. A field disposed later cancels it.
- A field whose name changes is remounted under the new name (its `onMount`
  validator and listener run again); render array items by index and names
  do not change ("Array fields").
- Server rendering renders the form's initial state; nothing subscribes on
  the server.

## Changing versions

1. Bump `solid-js`, `@solidjs/web` or `@tanstack/form-core` in the consuming
   app.
2. Run this package's tests (in jana-v2: `pnpm exec vitest run
   packages/solid2-tanstack-form`, and `pnpm run check` for the type checks
   in `types.check.tsx`).
3. When they pass, move the peer range in `package.json` to the tested
   version and update "Tested versions" above.

## Upstream migration

When `@tanstack/solid-form` publishes a release whose peer range includes
Solid 2 and that imports and passes the checks below, switch to it. The
public API here is upstream's 1.x API, so screens do not change; only imports
do.

Checklist:

1. Confirm upstream support: `npm view @tanstack/solid-form dist-tags` and
   `npm view @tanstack/solid-form@<version> peerDependencies` (a range that
   includes `2.0.0-...`, not just an open `>=1.9`), and TanStack/form#2342
   and #2122. Note which form-core line it is on: if Solid 2 support lands
   only on form v2, the form-core v1 to v2 changes come with it, which is
   more than an import change.
2. Probe it: a scratch project with your exact `solid-js` and
   `@solidjs/web`, then `import("@tanstack/solid-form")` must not throw (its
   `@tanstack/solid-store` must import too).
3. Install it: `pnpm add -E @tanstack/solid-form@<version>`, matching its
   `@tanstack/form-core` dependency.
4. Change imports. `createForm`, `createField`, `useSelector` and the types
   move from `@tryparcel24/solid2-tanstack-form` to `@tanstack/solid-form`.
   Imports from `@tanstack/form-core` may stay, or move to
   `@tanstack/solid-form`, which re-exports the core. One search and
   replace:
   `rg -l "@tryparcel24/solid2-tanstack-form" | xargs sed -i 's#@tryparcel24/solid2-tanstack-form#@tanstack/solid-form#'`.
5. Check the API still matches: `createForm(() => options)`;
   `form.Field` with a function child receiving an accessor;
   `form.Subscribe` with `selector`; `form.useSelector`;
   `createField(() => ({ form, name }))` returning an accessor. Upstream's
   1.x types are a superset of these (an optional `selector`, `useStore`,
   groups), so code written for this package should compile against them;
   that is unverified until a Solid 2 release exists, and step 6 checks it.
6. Run the regression tests against the upstream adapter: copy this
   package's `index.test.tsx`, `ssr.test.ts`, `types.check.tsx` and
   `reference-form.tsx`, change their import to `@tanstack/solid-form`, and
   run them. They must pass unchanged: values and meta, change, blur, async
   and submit validation, superseded async checks, submission success,
   failure and server errors, array fields (adding, removing and moving
   items; registrations after a removal, by index and by item), a renamed
   field, reset, defaults from a signal
   and from loaded data, one render per flush, a field re-rendering only for
   itself, subscription cleanup, server rendering with a stable form id, and
   the type checks.
7. Remove this package: the vendored copy's directory (in jana-v2,
   `packages/solid2-tanstack-form` and its entry in the root
   `package.json`), and the lint rules that refuse `@tanstack/solid-form` and
   `@tanstack/solid-store` (jana-v2: `upstreamAdapterPaths` in
   `oxlint.config.ts`). In jana-v2 the kit's form kernel
   (`src/kit/form/form.tsx`) imports `createForm`, `createField` and
   `useSelector` under this package's name; it changes like any other
   consumer.
8. Record the switch (jana-v2: `docs/migration/ecosystem-facts.md` and
   `known-gaps.md`).
