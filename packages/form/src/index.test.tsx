import { cleanup, render, screen } from "@solidjs/testing-library";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  For,
  Loading,
  Show,
  untrack,
} from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createField, createForm, useSelector, type Subscribable } from "./index.ts";
import { OrderForm, type Order, type OrderFormProps, type Refusal } from "./reference-form.tsx";

// Requirement: the Solid 2 adapter over @tanstack/form-core (README.md):
// field values and meta, form state and validation results (synchronous,
// on blur, asynchronous, on submit, from the server) reach the UI at the
// next flush; reset and default values follow form-core's rules; nothing
// subscribes before its owner settles, and everything ends with the owner.

afterEach(cleanup);

/** A promise the test settles. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** Waits for form-core's timers and promises, flushing Solid each time. */
async function until(assertion: () => void) {
  await vi.waitFor(() => {
    flush();
    assertion();
  });
}

function renderForm(overrides: Partial<OrderFormProps> = {}) {
  const props: OrderFormProps = {
    checkEmail: async () => undefined,
    save: async () => undefined,
    onSaved: () => {},
    ...overrides,
  };
  render(() => <OrderForm {...props} />);
  flush();
}

function input(name: string) {
  return screen.getByRole("textbox", { name });
}

/** The alert beside a field's control. */
function errorOf(name: string) {
  return input(name).closest("div")?.querySelector("[role=alert]")?.textContent ?? "";
}

function quantity(line: number) {
  return screen.getByRole("spinbutton", { name: `Quantity ${line}` });
}

/** The alert beside a control. */
function errorBeside(control: HTMLElement) {
  return control.closest("div")?.querySelector("[role=alert]")?.textContent ?? "";
}

/** Fills the fields an order needs besides its lines. */
async function fillCustomer() {
  await userEvent.type(input("Customer"), "Ada");
  await userEvent.type(input("Email"), "ada@example.com");
  await userEvent.type(input("City"), "Muscat");
}

function formState() {
  return screen.getByRole("status", { name: "Form state" }).textContent;
}

describe("the reference form", () => {
  test("a field's value and meta, and the form's state, follow the user", async () => {
    renderForm();
    expect(formState()).toBe("pristine untouched valid unsubmitted");
    await userEvent.type(input("Customer"), "Ada");
    flush();
    expect(input("Customer")).toHaveValue("Ada");
    expect(formState()).toBe("dirty touched valid unsubmitted");
  });

  test("a change validator's error shows and clears as the value changes", async () => {
    renderForm();
    await userEvent.type(input("Customer"), "A");
    flush();
    expect(errorOf("Customer")).toBe("Enter the customer's name");
    expect(formState()).toBe("dirty touched invalid unsubmitted");
    await userEvent.type(input("Customer"), "da");
    flush();
    expect(errorOf("Customer")).toBe("");
  });

  test("a blur validator runs on blur, not on change", async () => {
    renderForm();
    await userEvent.type(input("Email"), "ada");
    flush();
    expect(errorOf("Email")).toBe("");
    await userEvent.tab();
    flush();
    expect(errorOf("Email")).toBe("Enter an email address");
  });

  test("an async validator shows its pending state, then the latest check's verdict", async () => {
    const checks: Array<ReturnType<typeof deferred<string | undefined>>> = [];
    renderForm({
      checkEmail: () => {
        const check = deferred<string | undefined>();
        checks.push(check);
        return check.promise;
      },
    });
    await userEvent.type(input("Email"), "ada@x");
    await until(() => expect(screen.getByText("Checking")).toHaveAttribute("role", "status"));
    const latest = checks.at(-1);
    // A check the user typed past is superseded: its verdict never shows.
    for (const check of checks.slice(0, -1)) check.resolve("Superseded");
    latest?.resolve("That email is in use");
    await until(() => expect(errorOf("Email")).toBe("That email is in use"));
    expect(screen.queryByText("Checking")).toBeNull();
  });

  test("submitting an invalid form shows every error and saves nothing", async () => {
    // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
    const save = vi.fn(async () => undefined);
    renderForm({ save });
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));
    await until(() => expect(errorOf("City")).toBe("Enter a city"));
    expect(errorOf("Customer")).toBe("Enter the customer's name");
    expect(errorOf("Email")).toBe("Enter an email address");
    // oxlint-disable-next-line vitest/no-restricted-matchers -- test-policy baseline, #476
    expect(save).not.toHaveBeenCalled();
  });

  test("a valid order is saved with its nested and array values, busy while it runs", async () => {
    const saving = deferred<Refusal | undefined>();
    const saved: Order[] = [];
    renderForm({ save: () => saving.promise, onSaved: (order) => saved.push(order) });
    await userEvent.type(input("Customer"), "Ada");
    await userEvent.type(input("Email"), "ada@example.com");
    await userEvent.type(input("City"), "Muscat");
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    flush();
    await userEvent.fill(screen.getByRole("spinbutton", { name: "Quantity 1" }), "3");
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));
    await until(() =>
      expect(screen.getByRole("button", { name: "Place order" })).toHaveAttribute(
        "aria-busy",
        "true",
      ),
    );
    saving.resolve(undefined);
    await until(() => expect(formState()).toBe("dirty touched valid submitted"));
    expect(screen.getByRole("button", { name: "Place order" })).not.toHaveAttribute("aria-busy");
    expect(saved).toEqual([
      {
        customer: "Ada",
        email: "ada@example.com",
        address: { city: "Muscat" },
        lines: [{ sku: "", quantity: 3 }],
      },
    ]);
  });

  test("the server's refusal lands on its field and on the form", async () => {
    // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
    const onSaved = vi.fn();
    renderForm({
      save: async () => ({
        form: "The order was not placed",
        fields: { email: "That email belongs to another customer" },
      }),
      onSaved,
    });
    await userEvent.type(input("Customer"), "Ada");
    await userEvent.type(input("Email"), "ada@example.com");
    await userEvent.type(input("City"), "Muscat");
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));
    await until(() => expect(errorOf("Email")).toBe("That email belongs to another customer"));
    expect(screen.getByText("The order was not placed")).toHaveAttribute("role", "alert");
    expect(formState()).toBe("dirty touched invalid unsubmitted");
    // oxlint-disable-next-line vitest/no-restricted-matchers -- test-policy baseline, #476
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("an array field adds items, and each item's fields validate", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    flush();
    expect(screen.getAllByRole("spinbutton")).toHaveLength(2);
    await userEvent.fill(screen.getByRole("spinbutton", { name: "Quantity 2" }), "0");
    flush();
    expect(
      screen.getByRole("spinbutton", { name: "Quantity 2" }).closest("div")?.textContent,
    ).toContain("At least one");
    expect(
      screen.getByRole("spinbutton", { name: "Quantity 1" }).closest("div")?.textContent,
    ).not.toContain("At least one");
  });

  test("removing a line moves the next one into its place, with its value and its own validation", async () => {
    const saved: Order[] = [];
    renderForm({ onSaved: (order) => saved.push(order) });
    await fillCustomer();
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    flush();
    await userEvent.fill(quantity(1), "5");
    await userEvent.fill(quantity(2), "7");
    await userEvent.click(screen.getByRole("button", { name: "Remove line 1" }));
    await until(() => expect(screen.getAllByRole("spinbutton")).toHaveLength(1));
    expect(quantity(1)).toHaveValue(7);
    await userEvent.fill(quantity(1), "0");
    flush();
    expect(errorBeside(quantity(1))).toBe("At least one");
    await userEvent.fill(quantity(1), "9");
    flush();
    expect(errorBeside(quantity(1))).toBe("");
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));
    await until(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.lines).toEqual([{ sku: "", quantity: 9 }]);
  });

  test("moving a line moves its value, and each line still validates itself", async () => {
    const saved: Order[] = [];
    renderForm({ onSaved: (order) => saved.push(order) });
    await fillCustomer();
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    await userEvent.click(screen.getByRole("button", { name: "Add line" }));
    flush();
    await userEvent.fill(quantity(1), "5");
    await userEvent.fill(quantity(2), "7");
    await userEvent.click(screen.getByRole("button", { name: "Move line 1 down" }));
    flush();
    expect(quantity(1)).toHaveValue(7);
    expect(quantity(2)).toHaveValue(5);
    await userEvent.fill(quantity(2), "0");
    flush();
    expect(errorBeside(quantity(2))).toBe("At least one");
    expect(errorBeside(quantity(1))).toBe("");
    await userEvent.fill(quantity(2), "4");
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));
    await until(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.lines).toEqual([
      { sku: "", quantity: 7 },
      { sku: "", quantity: 4 },
    ]);
  });

  test("reset restores the default values and a pristine form", async () => {
    renderForm();
    await userEvent.type(input("Customer"), "A");
    flush();
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    flush();
    expect(input("Customer")).toHaveValue("");
    expect(errorOf("Customer")).toBe("");
    expect(formState()).toBe("pristine untouched valid unsubmitted");
  });
});

describe("async default values", () => {
  test("an edit form created once its record has loaded starts from it", async () => {
    const loaded = deferred<{ customer: string }>();
    let created = 0;
    function EditCustomer(props: { customer: string }) {
      created += 1;
      // Read once: form-core builds the form from its default values.
      const form = createForm(() => ({ defaultValues: { customer: props.customer } }));
      return (
        <form.Field name="customer">
          {(field) => (
            <label>
              Customer
              <input value={field().state.value} />
            </label>
          )}
        </form.Field>
      );
    }
    function Page() {
      const record = createMemo(() => loaded.promise);
      // The pending read is in Show's tracked `when`, so <Loading> waits;
      // the form is created with the resolved record.
      return (
        <Show when={record()} keyed>
          {(resolved) => <EditCustomer customer={resolved.customer} />}
        </Show>
      );
    }
    render(() => (
      <Loading fallback={<p>Loading</p>}>
        <Page />
      </Loading>
    ));
    flush();
    expect(screen.getByText("Loading")).toBeVisible();
    loaded.resolve({ customer: "Ada" });
    await until(() => expect(input("Customer")).toHaveValue("Ada"));
    expect(created).toBe(1);
  });
});

describe("headless", () => {
  test("a submit that throws rejects, and the form is no longer submitting", async () => {
    const { form, dispose } = createRoot((dispose) => ({
      form: createForm(() => ({
        defaultValues: { name: "Ada" },
        onSubmit: async () => {
          throw new Error("offline");
        },
      })),
      dispose,
    }));
    flush();
    const submitting = createRoot(() => form.useSelector((state) => state.isSubmitting));
    await expect(form.handleSubmit()).rejects.toThrow("offline");
    flush();
    expect(untrack(submitting)).toBe(false);
    expect(form.state.isSubmitSuccessful).toBe(false);
    dispose();
  });

  test("default values from a signal apply until the form is touched", () => {
    const [name, setName] = createSignal("Ada");
    const { form, dispose } = createRoot((dispose) => ({
      form: createForm(() => ({ defaultValues: { name: name() } })),
      dispose,
    }));
    flush();
    setName("Grace");
    flush();
    expect(form.getFieldValue("name")).toBe("Grace");

    form.setFieldValue("name", "Linus");
    setName("Margaret");
    flush();
    expect(form.getFieldValue("name")).toBe("Linus");
    dispose();
  });

  test("rapid writes render once, with the last value", () => {
    const rendered: string[] = [];
    const { form, dispose } = createRoot((dispose) => {
      const form = createForm(() => ({ defaultValues: { name: "" } }));
      const name = form.useSelector((state) => state.values.name);
      createEffect(name, (value) => {
        rendered.push(value);
      });
      return { form, dispose };
    });
    flush();
    form.setFieldValue("name", "A");
    form.setFieldValue("name", "Ad");
    form.setFieldValue("name", "Ada");
    flush();
    expect(rendered).toEqual(["", "Ada"]);
    dispose();
  });

  test("a selection re-renders when it changes, not when the rest of the form does", () => {
    const rendered: boolean[] = [];
    const { form, dispose } = createRoot((dispose) => {
      const form = createForm(() => ({ defaultValues: { name: "" } }));
      createEffect(
        form.useSelector((state) => state.isDirty),
        (dirty) => {
          rendered.push(dirty);
        },
      );
      return { form, dispose };
    });
    flush();
    form.setFieldValue("name", "A");
    flush();
    form.setFieldValue("name", "Ad");
    flush();
    form.setFieldValue("name", "Ada");
    flush();
    expect(rendered).toEqual([false, true]);
    dispose();
  });

  test("a field re-renders for its own changes, not for another field's", () => {
    const rendered: string[] = [];
    const { form, dispose } = createRoot((dispose) => {
      const form = createForm(() => ({ defaultValues: { first: "", last: "" } }));
      const first = createField(() => ({ form, name: "first" }));
      createField(() => ({ form, name: "last" }));
      createEffect(
        () => first().state.value,
        (value) => {
          rendered.push(value);
        },
      );
      createEffect(first, () => {
        rendered.push("announced");
      });
      return { form, dispose };
    });
    flush();
    form.setFieldValue("last", "Lovelace");
    flush();
    form.setFieldValue("first", "Ada");
    flush();
    expect(rendered).toEqual(["", "announced", "Ada", "announced"]);
    dispose();
  });

  test.each([
    ["by index, as form-core expects", false],
    ["by item, so a surviving field is renamed", true],
  ])(
    "removing an item rendered %s leaves one registered field per remaining item",
    async (_, byItem) => {
      let form: ReturnType<typeof createLines> | undefined;
      function createLines() {
        return createForm(() => ({ defaultValues: { lines: [{ quantity: 5 }, { quantity: 7 }] } }));
      }
      function Quantity(props: { form: ReturnType<typeof createLines>; index: number }) {
        return (
          <props.form.Field name={`lines[${props.index}].quantity`}>
            {(quantity) => (
              <input
                type="number"
                aria-label={`Quantity ${props.index + 1}`}
                value={quantity().state.value}
              />
            )}
          </props.form.Field>
        );
      }
      render(() => {
        const lines = createLines();
        form = lines;
        return (
          <lines.Field name="lines" mode="array">
            {(field) =>
              byItem ? (
                <For each={field().state.value}>
                  {(_, index) => <Quantity form={lines} index={index()} />}
                </For>
              ) : (
                <For each={field().state.value} keyed={false}>
                  {(_, index) => <Quantity form={lines} index={index} />}
                </For>
              )
            }
          </lines.Field>
        );
      });
      flush();
      await form?.removeFieldValue("lines", 0);
      flush();
      expect(screen.getAllByRole("spinbutton")).toHaveLength(1);
      expect(quantity(1)).toHaveValue(7);
      const registered = Object.entries(form?.fieldInfo ?? {})
        .filter(([, info]) => info?.instance)
        .map(([name, info]) => [name, info?.instance?.name]);
      expect(registered).toEqual([
        ["lines", "lines"],
        ["lines[0].quantity", "lines[0].quantity"],
      ]);
    },
  );

  test("a field whose name changes moves to the new name: value, registration and submit validation", async () => {
    const [name, setName] = createSignal<"first" | "second">("first");
    // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
    const submitted = vi.fn();
    const shown: string[] = [];
    const { form, field, dispose } = createRoot((dispose) => {
      const form = createForm(() => ({
        // The same value under both names: only the name changes.
        defaultValues: { first: "", second: "" },
        onSubmit: submitted,
      }));
      const field = createField(() => ({
        form,
        name: name(),
        validators: { onSubmit: ({ value }) => (value ? undefined : "Required") },
      }));
      createEffect(
        () => `${field().name}=${field().state.value}`,
        (text) => {
          shown.push(text);
        },
      );
      return { form, field, dispose };
    });
    flush();
    setName("second");
    flush();
    expect(shown).toEqual(["first=", "second="]);
    expect(form.getFieldInfo("second").instance).toBe(untrack(field));
    expect(form.getFieldInfo("first").instance).toBeNull();

    // The field registered under its new name is the one form-core validates.
    await form.handleSubmit();
    flush();
    expect(untrack(field).state.meta.errors).toEqual(["Required"]);
    // oxlint-disable-next-line vitest/no-restricted-matchers -- test-policy baseline, #476
    expect(submitted).not.toHaveBeenCalled();
    dispose();
  });

  test("useSelector subscribes once its owner settles, and unsubscribes with it", () => {
    let active = 0;
    let state = 1;
    const listeners = new Set<(state: number) => void>();
    const store: Subscribable<number> = {
      get state() {
        return state;
      },
      subscribe(listener) {
        active += 1;
        listeners.add(listener);
        return {
          unsubscribe: () => {
            active -= 1;
            listeners.delete(listener);
          },
        };
      },
    };
    const { doubled, dispose } = createRoot((dispose) => ({
      doubled: useSelector(store, (value) => value * 2),
      dispose,
    }));
    // Nothing subscribes during creation (a server render never settles).
    expect(active).toBe(0);
    flush();
    expect(active).toBe(1);
    state = 5;
    for (const listener of listeners) listener(state);
    flush();
    expect(untrack(doubled)).toBe(10);
    dispose();
    expect(active).toBe(0);
  });

  test("disposing a field's owner cancels its pending async validation", async () => {
    // The debounce runs on a fake clock the test moves (#346), not on time
    // that has to pass.
    // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
    vi.useFakeTimers();
    let dispose = (): void => undefined;
    try {
      // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
      const validate = vi.fn(async () => "Taken");
      const created = createRoot((dispose) => {
        const form = createForm(() => ({ defaultValues: { email: "" } }));
        createField(() => ({
          form,
          name: "email",
          asyncDebounceMs: 20,
          validators: { onChangeAsync: validate },
        }));
        return { form, dispose };
      });
      const { form } = created;
      dispose = created.dispose;
      flush();
      // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
      const before = vi.getTimerCount();
      form.setFieldValue("email", "ada@example.com");
      // form-core sets the debounce timer after a microtask (it awaits the
      // form's own async validation first); dispose once it is set.
      // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
      await vi.advanceTimersByTimeAsync(0);
      // The change set timers before disposing (the debounce may be among
      // them); the check below is what proves the validation was cancelled:
      // a debounce set after disposing would run the validator.
      expect(vi.getTimerCount()).toBeGreaterThan(before);
      dispose();
      // Disposed once: the cleanup below is for an assertion that threw first.
      dispose = () => undefined;
      // Past the debounce: the validation it would have started.
      // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
      await vi.advanceTimersByTimeAsync(21);
      // oxlint-disable-next-line vitest/no-restricted-matchers -- test-policy baseline, #476
      expect(validate).not.toHaveBeenCalled();
    } finally {
      dispose();
      // oxlint-disable-next-line vitest/no-restricted-vi-methods -- test-policy baseline, #476
      vi.useRealTimers();
    }
  });
});
