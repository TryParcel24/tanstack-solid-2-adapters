import {
  constructTable,
  type Atoms,
  type Cell,
  type CellData,
  type Header,
  type RowData,
  type Table,
  type TableFeatures,
  type TableOptions,
} from "@tanstack/table-core";
import type { TableAtomOptions, TableReactivityBindings } from "@tanstack/table-core/reactivity";
import type { Atom, Observer, ReadonlyAtom, Subscription } from "@tanstack/store";
import {
  createComponent,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  Show,
  getOwner,
  merge,
  onCleanup,
  runWithOwner,
  untrack,
  type Owner,
} from "solid-js";
import type { JSX } from "@solidjs/web";

/*
 * TanStack Table v9 on Solid 2: `@tanstack/table-core` with Solid 2
 * reactivity bindings. A stand-in for `@tanstack/solid-table`, which does
 * not import on Solid 2 (it reaches the removed `solid-js/web` subpath and
 * `createComputed`, `mergeProps`, `batch`, `observable`; TanStack/table#6242).
 *
 * The public API is upstream's: `createTable(options)` returns the core
 * table plus `Subscribe` and `FlexRender`, and `flexRender` and
 * `FlexRender` render column templates. Everything else comes from
 * `@tanstack/table-core` itself, so replacing this package with the
 * upstream adapter is an import change (README.md, "Upstream migration").
 *
 * How the reactivity is wired. table-core asks its adapter for
 * `TableReactivityBindings`: atom factories, and untrack, batch and
 * schedule. Readonly atoms are memos and writable atoms are signals, so a
 * read of any table API inside JSX, a memo or an effect is tracked. The
 * options object is itself an atom (`createOptionsStore`), and the caller's
 * getters stay getters (merged with Solid's `merge`, as upstream does with
 * `mergeProps`): table-core reads `options.data` and the rest inside its
 * memos, so a change reaches exactly what depends on it, a pending async
 * read suspends the nearest `<Loading>`, and the table is built once and
 * never rebuilt.
 */

export type SolidTable<F extends TableFeatures, Row extends RowData> = Table<F, Row> & {
  /** Renders `children` with the table's state atoms; reads in it are tracked. */
  Subscribe: (props: { children: (atoms: Atoms<F>) => JSX.Element }) => JSX.Element;
  /** `FlexRender`, attached to the table as upstream does. */
  FlexRender: typeof FlexRender;
};

function isUpdater<T>(update: T | ((previous: T) => T)): update is (previous: T) => T {
  return typeof update === "function";
}

/**
 * TanStack Store's subscribe over a signal: told of each change, not of the
 * current value. `value` unboxes a boxed signal. The subscription is an
 * effect in its own root under the table's owner, so it ends with the
 * owner or when unsubscribed, whichever comes first.
 */
function createSubscribe<S, T>(owner: Owner | null, read: () => S, value: (source: S) => T) {
  return (observer: Observer<T> | ((value: T) => void)): Subscription => {
    const next = typeof observer === "function" ? observer : observer.next;
    let last = value(untrack(read));
    const dispose = runWithOwner(owner, () =>
      createRoot((dispose) => {
        createEffect(read, (source) => {
          const current = value(source);
          if (current === last) return;
          last = current;
          next?.(current);
        });
        return dispose;
      }),
    );
    return { unsubscribe: () => dispose?.() };
  };
}

function same<T>(value: T): T {
  return value;
}

function unbox<T>(box: { readonly value: T }): T {
  return box.value;
}

function solidReactivity(owner: Owner | null): TableReactivityBindings {
  const subscriptions = new Set<Subscription>();
  function equals<T>(options?: TableAtomOptions<T>) {
    return options?.compare ? { equals: options.compare, name: options.debugName } : {};
  }
  return {
    createOptionsStore: true,
    wrapExternalAtoms: true,
    addSubscription: (subscription) => subscriptions.add(subscription),
    unmount: () => {
      for (const subscription of subscriptions) subscription.unsubscribe();
      subscriptions.clear();
    },
    // table-core defers its automatic resets (a page index after new data)
    // past the current call; Solid 2's own flush is a microtask too.
    schedule: (fn) => queueMicrotask(fn),
    untrack,
    // Solid 2 batches every write until the flush.
    batch: (fn) => fn(),
    createReadonlyAtom: <T>(fn: () => T, options?: TableAtomOptions<T>): ReadonlyAtom<T> => {
      const memo = runWithOwner(owner, () => createMemo(fn, equals(options)));
      return { get: memo, subscribe: createSubscribe(owner, memo, same) };
    },
    createWritableAtom: <T>(value: T, options?: TableAtomOptions<T>): Atom<T> => {
      // Boxed: a generic T cannot be told apart from createSignal's function
      // form. `ownedWrite`, since table-core writes its atoms from inside
      // its own reads (a memo, a component body).
      const [get, set] = createSignal(
        { value },
        {
          ...(options?.debugName ? { name: options.debugName } : {}),
          equals: (a, b) =>
            options?.compare ? options.compare(a.value, b.value) : a.value === b.value,
          ownedWrite: true,
        },
      );
      return {
        get: () => get().value,
        set: (update: T | ((previous: T) => T)) =>
          set((box) => ({ value: isUpdater(update) ? update(box.value) : update })),
        subscribe: createSubscribe(owner, get, unbox),
      };
    },
  };
}

/**
 * Merges options so getters stay getters: table-core reads `options.data`
 * and the rest inside its memos, where Solid tracks them. Merging the
 * options with themselves (to republish controlled state) returns them as
 * they are, so views never nest.
 */
function mergeOptions<O extends object>(current: O, next: Partial<O>): O {
  if (next === current) return current;
  const merged = merge(current, next);
  return merged;
}

/**
 * The option's value now, or undefined while it cannot be read: a pending
 * async read, or one that failed. Either is left to the live getter, read
 * in table-core's memos, where a pending read suspends the nearest
 * `<Loading>` and a failure reaches the nearest `<Errored>`, as before.
 * Read under no owner: a pending read under the component's owner holds
 * the nearest `<Loading>`, which then never shows the rows that arrive
 * (the "async data" test in index.test.tsx).
 */
function readyValue(options: object, key: PropertyKey): unknown {
  try {
    return runWithOwner(null, () => Reflect.get(options, key));
  } catch {
    return undefined;
  }
}

/**
 * The options `constructTable` is given: the caller's, each read once as
 * it is now, with the adapter's reactivity among the features. The live
 * options, getters and all, follow through `setOptions`, but Solid 2 shows
 * that write only at the next flush, and the table's first read comes
 * before it: a hydrating client renders once, with no flush, and claims
 * the server's nodes from that render, so the first read must have the
 * caller's columns, rows and state, or it draws none and adds the later
 * ones beside the server's (#312: every header and row twice). A value
 * still pending (async data), or one whose read fails, is left out; the live
 * getter follows (`readyValue`). A view of the caller's options, so it
 * has their type.
 */
function firstOptions<F extends TableFeatures, Row extends RowData>(
  options: TableOptions<F, Row>,
  reactivity: TableReactivityBindings,
): TableOptions<F, Row> {
  const first: Record<PropertyKey, unknown> = {};
  for (const key of Reflect.ownKeys(options)) {
    const value = readyValue(options, key);
    if (value !== undefined) first[key] = value;
  }
  first["features"] = { coreReactivityFeature: reactivity, ...options.features };
  first["columns"] ??= [];
  first["data"] ??= [];
  first["mergeOptions"] = mergeOptions;
  return new Proxy(options, {
    ownKeys: () => Reflect.ownKeys(first),
    has: (_, key) => Reflect.has(first, key),
    getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(first, key),
    get: (_, key) => Reflect.get(first, key),
  });
}

/**
 * A table over `@tanstack/table-core`, as upstream's `createTable`. Pass
 * what changes as getters (`get data() { return rows(); }`) and controlled
 * state as a getter (`get state() { return { sorting: sorting() }; }`).
 * Call it under an owner (a component, or `createRoot`): the table's
 * memos and subscriptions end with that owner.
 */
export function createTable<F extends TableFeatures, Row extends RowData>(
  options: TableOptions<F, Row>,
): SolidTable<F, Row> {
  const reactivity = solidReactivity(getOwner());
  const table = untrack(() => {
    const table = constructTable(firstOptions(options, reactivity));
    table.setOptions(options);
    return table;
  });
  // Controlled state is read live too; table-core also mirrors it into its
  // base atoms, which a change of `state` republishes.
  createEffect(
    () => {
      const state = options.state;
      return state ? { ...state } : undefined;
    },
    () => {
      untrack(() => table.setOptions((current) => current));
    },
    { defer: true },
  );
  onCleanup(() => reactivity.unmount?.());
  return Object.assign(table, {
    Subscribe: (props: { children: (atoms: Atoms<F>) => JSX.Element }) =>
      untrack(() => props.children(table.atoms)),
    FlexRender,
  });
}

function isTemplate<P>(template: unknown): template is (props: P) => JSX.Element {
  return typeof template === "function";
}

/**
 * Renders a column template (`header`, `cell`, `footer`) with its context:
 * a function becomes a component (its body runs untracked, its JSX is
 * reactive), anything else is rendered as it is.
 */
export function flexRender<P extends object>(
  template: ((props: P) => JSX.Element) | JSX.Element | undefined,
  props: P,
): JSX.Element {
  if (template === undefined || template === null) return null;
  if (isTemplate<P>(template)) return createComponent(template, props);
  return template;
}

export type FlexRenderProps<
  F extends TableFeatures,
  Row extends RowData,
  Value extends CellData = CellData,
> =
  | { cell: Cell<F, Row, Value>; header?: never; footer?: never }
  | { header: Header<F, Row, Value>; cell?: never; footer?: never }
  | { footer: Header<F, Row, Value>; cell?: never; header?: never };

/** A column's templates, whatever the features registered. */
interface Templates {
  readonly cell?: unknown;
  readonly aggregatedCell?: unknown;
  readonly header?: unknown;
  readonly footer?: unknown;
}

/** What a FlexRender draws: one template and the context it is given. */
interface Slot {
  readonly template: unknown;
  readonly context: object;
}

function slotOf<F extends TableFeatures, Row extends RowData, Value extends CellData>(
  source: FlexRenderProps<F, Row, Value>,
): Slot | undefined {
  const { cell, header, footer } = source;
  if (cell) {
    const templates: Templates = cell.column.columnDef;
    // With the grouping feature registered, a grouped cell renders its
    // aggregate and a placeholder cell nothing.
    if ("getIsAggregated" in cell && cell.getIsAggregated()) {
      return { template: templates.aggregatedCell ?? templates.cell, context: cell.getContext() };
    }
    if ("getIsPlaceholder" in cell && cell.getIsPlaceholder()) return undefined;
    return { template: templates.cell, context: cell.getContext() };
  }
  if (header) {
    const templates: Templates = header.column.columnDef;
    return { template: templates.header, context: header.getContext() };
  }
  if (footer) {
    const templates: Templates = footer.column.columnDef;
    return { template: templates.footer, context: footer.getContext() };
  }
  return undefined;
}

function render(slot: Slot): JSX.Element {
  const { template, context } = slot;
  if (isTemplate<object>(template)) return createComponent(template, context);
  // A column template is a function or a string (`ColumnDefTemplate`).
  return typeof template === "string" ? template : null;
}

// Show's keyed overload, picked for createComponent (it would take the last).
const KeyedShow: (props: {
  when: Slot | undefined;
  keyed: true;
  children: (slot: Slot) => JSX.Element;
}) => JSX.Element = Show;

/**
 * Renders one cell, header or footer from its column's template, and again
 * when the cell, header or footer passed changes.
 */
export function FlexRender<
  F extends TableFeatures,
  Row extends RowData,
  Value extends CellData = CellData,
>(props: FlexRenderProps<F, Row, Value>): JSX.Element {
  const slot = createMemo(() => slotOf(props));
  return createComponent(KeyedShow, {
    get when() {
      return slot();
    },
    keyed: true,
    children: render,
  });
}
