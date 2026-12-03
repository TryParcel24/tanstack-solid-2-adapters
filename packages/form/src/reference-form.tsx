import type { AnyFieldApi } from "@tanstack/form-core";
import { For, Show } from "solid-js";
import { createForm } from "./index.ts";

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
