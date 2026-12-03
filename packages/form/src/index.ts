import {
  FieldApi,
  FormApi,
  type DeepKeys,
  type DeepValue,
  type FieldApiOptions,
  type FieldAsyncValidateOrFn,
  type FieldValidateOrFn,
  type FormAsyncValidateOrFn,
  type FormOptions,
  type FormState,
  type FormValidateOrFn,
} from "@tanstack/form-core";
import {
  createEffect,
  createSignal,
  createUniqueId,
  omit,
  onSettled,
  untrack,
  type Accessor,
} from "solid-js";
import type { JSX } from "@solidjs/web";

/*
 * TanStack Form v1 on Solid 2: `@tanstack/form-core` with Solid 2
 * reactivity. A stand-in for `@tanstack/solid-form`, which does not import
 * on Solid 2 (it and `@tanstack/solid-store` reach the removed
 * `solid-js/web` subpath and `createComputed`, `mergeProps`, `onMount`;
 * TanStack/form#2342, TanStack/form#2122).
 *
 * The public API is upstream's 1.x API, minus its form hooks and groups:
 * `createForm(() => options)` returns form-core's `FormApi` with `Field`,
 * `Subscribe` and `useSelector`; `createField(() => options)` returns the
 * `FieldApi` as an accessor; `useSelector(store, selector)` reads any
 * TanStack Store. Validators, errors, submission and types are form-core's
 * own, so replacing this package with the upstream adapter is an import
 * change (README.md, "Upstream migration").
 *
 * How the reactivity is wired. form-core keeps its state in TanStack
 * Stores and calls their subscribers synchronously on every change. Each
 * read here is a signal set from such a subscription, so a change reaches
 * Solid as a write and renders at Solid's next flush (a microtask): several
 * changes in one task render once. Subscriptions start in `onSettled` and
 * end with the owner, so nothing subscribes during a server render. The
 * signals are `ownedWrite`, since form-core writes its stores from inside
 * component bodies and memos (mount, validation).
 */

/** What `useSelector` reads: a TanStack Store, or anything shaped like one. */
export interface Subscribable<S> {
  readonly state: S;
  subscribe(listener: (state: S) => void): { unsubscribe(): void };
}

export interface UseSelectorOptions<T> {
  /** When two selections are the same, so nothing re-renders. `Object.is` by default. */
  readonly compare?: (a: T, b: T) => boolean;
}

/**
 * A slice of a store as an accessor: re-read when the slice changes. Call
 * it under an owner (a component, or `createRoot`); it holds the store's
 * value at creation until the owner settles, then follows it.
 */
export function useSelector<S>(store: Subscribable<S>): Accessor<S>;
export function useSelector<S, T>(
  store: Subscribable<S>,
  selector: (state: S) => T,
  options?: UseSelectorOptions<T>,
): Accessor<T>;
export function useSelector<S, T>(
  store: Subscribable<S>,
  selector?: (state: S) => T,
  options?: UseSelectorOptions<S | T>,
): Accessor<S | T> {
  function select(state: S): S | T {
    return selector ? selector(state) : state;
  }
  const compare = options?.compare ?? Object.is;
  // Boxed: a generic value cannot be told apart from createSignal's
  // function form.
  const [box, setBox] = createSignal(
    { value: select(store.state) },
    { equals: (a, b) => compare(a.value, b.value), ownedWrite: true },
  );
  onSettled(() => {
    setBox({ value: select(store.state) });
    const subscription = store.subscribe((state) => setBox({ value: select(state) }));
    return () => subscription.unsubscribe();
  });
  return () => box().value;
}

/** A field's options, as `createField` and `form.Field` take them. */
export type CreateFieldOptions<
  TParentData,
  TName extends DeepKeys<TParentData>,
  TData extends DeepValue<TParentData, TName>,
  TOnMount extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChange extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChangeAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnBlur extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnBlurAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnSubmit extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnSubmitAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnDynamic extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnDynamicAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TFormOnMount extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChange extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChangeAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnBlur extends undefined | FormValidateOrFn<TParentData>,
  TFormOnBlurAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnSubmit extends undefined | FormValidateOrFn<TParentData>,
  TFormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnDynamic extends undefined | FormValidateOrFn<TParentData>,
  TFormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnServer extends undefined | FormAsyncValidateOrFn<TParentData>,
  TParentSubmitMeta,
> = FieldApiOptions<
  TParentData,
  TName,
  TData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TFormOnMount,
  TFormOnChange,
  TFormOnChangeAsync,
  TFormOnBlur,
  TFormOnBlurAsync,
  TFormOnSubmit,
  TFormOnSubmitAsync,
  TFormOnDynamic,
  TFormOnDynamicAsync,
  TFormOnServer,
  TParentSubmitMeta
> & {
  /**
   * `"array"` re-renders the field when items are added, removed or moved,
   * not when a value inside an item changes (each item's own fields
   * render that).
   */
  mode?: "value" | "array";
};

/**
 * One field of a form, as upstream's `createField`: the `FieldApi` behind
 * an accessor. Reading `field()` tracks the field's value and meta (touched,
 * blurred, dirty, errors, validating), so `field().state.value` in JSX
 * re-renders when the value changes. The field mounts when its owner
 * settles and unmounts with it.
 */
export function createField<
  TParentData,
  TName extends DeepKeys<TParentData>,
  TData extends DeepValue<TParentData, TName>,
  TOnMount extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChange extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChangeAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnBlur extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnBlurAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnSubmit extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnSubmitAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnDynamic extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnDynamicAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TFormOnMount extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChange extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChangeAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnBlur extends undefined | FormValidateOrFn<TParentData>,
  TFormOnBlurAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnSubmit extends undefined | FormValidateOrFn<TParentData>,
  TFormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnDynamic extends undefined | FormValidateOrFn<TParentData>,
  TFormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnServer extends undefined | FormAsyncValidateOrFn<TParentData>,
  TParentSubmitMeta,
>(
  opts: () => CreateFieldOptions<
    TParentData,
    TName,
    TData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TFormOnMount,
    TFormOnChange,
    TFormOnChangeAsync,
    TFormOnBlur,
    TFormOnBlurAsync,
    TFormOnSubmit,
    TFormOnSubmitAsync,
    TFormOnDynamic,
    TFormOnDynamicAsync,
    TFormOnServer,
    TParentSubmitMeta
  >,
): Accessor<
  FieldApi<
    TParentData,
    TName,
    TData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TFormOnMount,
    TFormOnChange,
    TFormOnChangeAsync,
    TFormOnBlur,
    TFormOnBlurAsync,
    TFormOnSubmit,
    TFormOnSubmitAsync,
    TFormOnDynamic,
    TFormOnDynamicAsync,
    TFormOnServer,
    TParentSubmitMeta
  >
> {
  const options = untrack(opts);
  const api = new FieldApi(options);
  // The same FieldApi, announced again whenever what a field renders from
  // changes. A field's store recomputes whenever the form's does, so the
  // announcement is keyed on the field's own slices, not on the store.
  const [field, setField] = createSignal(api, { equals: false, ownedWrite: true });
  function slices(): readonly unknown[] {
    const { value, meta } = api.state;
    return [
      api.name,
      options.mode === "array" ? meta._arrayVersion : value,
      meta.isTouched,
      meta.isBlurred,
      meta.isDirty,
      meta.errorMap,
      meta.errorSourceMap,
      meta.isValidating,
    ];
  }
  let last = slices();
  function announce() {
    const next = slices();
    if (next.every((slice, index) => Object.is(slice, last[index]))) return;
    last = next;
    setField(api);
  }
  let unmount: (() => void) | undefined;
  onSettled(() => {
    unmount = api.mount();
    announce();
    const subscription = api.store.subscribe(announce);
    return () => {
      subscription.unsubscribe();
      unmount?.();
    };
  });
  // form-core reads a field's options (its validators, listeners) when it
  // uses them, so later options replace them. A new name is a new field to
  // form-core: `mount` registers the field under its name and `update` does
  // not move it, so a mounted field is unmounted under the old name and
  // mounted under the new one. (Render array items by index, as form-core's
  // array operations expect, and their names do not change; README.md.)
  createEffect(
    opts,
    (next) => {
      if (!unmount || next.name === api.name) {
        api.update(next);
        return;
      }
      unmount();
      const info = api.getInfo();
      if (info.instance === api) info.instance = null;
      api.update(next);
      unmount = api.mount();
      announce();
    },
    { defer: true },
  );
  return field;
}

/** `form.Field`: a field for its children, which get it as an accessor. */
export type FieldComponent<
  TParentData,
  TFormOnMount extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChange extends undefined | FormValidateOrFn<TParentData>,
  TFormOnChangeAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnBlur extends undefined | FormValidateOrFn<TParentData>,
  TFormOnBlurAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnSubmit extends undefined | FormValidateOrFn<TParentData>,
  TFormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnDynamic extends undefined | FormValidateOrFn<TParentData>,
  TFormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TParentData>,
  TFormOnServer extends undefined | FormAsyncValidateOrFn<TParentData>,
  TParentSubmitMeta,
> = <
  const TName extends DeepKeys<TParentData>,
  TData extends DeepValue<TParentData, TName>,
  TOnMount extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChange extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnChangeAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnBlur extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnBlurAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnSubmit extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnSubmitAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
  TOnDynamic extends undefined | FieldValidateOrFn<TParentData, TName, TData>,
  TOnDynamicAsync extends undefined | FieldAsyncValidateOrFn<TParentData, TName, TData>,
>(
  props: Omit<
    CreateFieldOptions<
      TParentData,
      TName,
      TData,
      TOnMount,
      TOnChange,
      TOnChangeAsync,
      TOnBlur,
      TOnBlurAsync,
      TOnSubmit,
      TOnSubmitAsync,
      TOnDynamic,
      TOnDynamicAsync,
      TFormOnMount,
      TFormOnChange,
      TFormOnChangeAsync,
      TFormOnBlur,
      TFormOnBlurAsync,
      TFormOnSubmit,
      TFormOnSubmitAsync,
      TFormOnDynamic,
      TFormOnDynamicAsync,
      TFormOnServer,
      TParentSubmitMeta
    >,
    "form"
  > & {
    children: (
      field: Accessor<
        FieldApi<
          TParentData,
          TName,
          TData,
          TOnMount,
          TOnChange,
          TOnChangeAsync,
          TOnBlur,
          TOnBlurAsync,
          TOnSubmit,
          TOnSubmitAsync,
          TOnDynamic,
          TOnDynamicAsync,
          TFormOnMount,
          TFormOnChange,
          TFormOnChangeAsync,
          TFormOnBlur,
          TFormOnBlurAsync,
          TFormOnSubmit,
          TFormOnSubmitAsync,
          TFormOnDynamic,
          TFormOnDynamicAsync,
          TFormOnServer,
          TParentSubmitMeta
        >
      >,
    ) => JSX.Element;
  },
) => JSX.Element;

/**
 * `form.Subscribe`: its children read a slice of the form's state. The
 * selector is required here (upstream defaults it to the whole state);
 * code written against this signature compiles against upstream's.
 */
export type SubscribeComponent<S> = <T>(props: {
  selector: (state: S) => T;
  children: ((state: Accessor<T>) => JSX.Element) | JSX.Element;
}) => JSX.Element;

/** `form.useSelector`: a slice of the form's state as an accessor. */
export interface FormSelector<S> {
  (): Accessor<S>;
  <T>(selector: (state: S) => T, options?: UseSelectorOptions<T>): Accessor<T>;
}

/** What `createForm` adds to form-core's `FormApi`. */
export interface SolidFormApi<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
> {
  Field: FieldComponent<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >;
  Subscribe: SubscribeComponent<
    FormState<
      TFormData,
      TOnMount,
      TOnChange,
      TOnChangeAsync,
      TOnBlur,
      TOnBlurAsync,
      TOnSubmit,
      TOnSubmitAsync,
      TOnDynamic,
      TOnDynamicAsync,
      TOnServer
    >
  >;
  useSelector: FormSelector<
    FormState<
      TFormData,
      TOnMount,
      TOnChange,
      TOnChangeAsync,
      TOnBlur,
      TOnBlurAsync,
      TOnSubmit,
      TOnSubmitAsync,
      TOnDynamic,
      TOnDynamicAsync,
      TOnServer
    >
  >;
}

export type SolidFormExtendedApi<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
> = FormApi<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer,
  TSubmitMeta
> &
  SolidFormApi<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >;

/**
 * A form, as upstream's `createForm`: form-core's `FormApi` with `Field`,
 * `Subscribe` and `useSelector`. The options are read once to build the
 * form; when signals they read change, form-core's `update` takes the new
 * options (new `defaultValues` reset the values only while the form is
 * untouched). The form mounts when its owner settles and unmounts with it.
 */
export function createForm<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
>(
  opts?: () => FormOptions<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >,
): SolidFormExtendedApi<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer,
  TSubmitMeta
> {
  const options = untrack(() => opts?.());
  // Without a formId form-core takes a random one, which differs between
  // the server render and the client; Solid's id is the same on both.
  const formId = createUniqueId();
  const api = new FormApi({ ...options, formId: options?.formId ?? formId });
  type State = typeof api.state;

  onSettled(() => api.mount());
  if (opts) {
    createEffect(
      opts,
      (next) => {
        api.update(next);
      },
      { defer: true },
    );
  }

  const Field: FieldComponent<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  > = (props) => {
    const fieldOptions = omit(props, "children");
    const field = createField(() => ({ ...fieldOptions, form: api }));
    return untrack(() => props.children(field));
  };

  function Subscribe<T>(props: {
    selector: (state: State) => T;
    children: ((state: Accessor<T>) => JSX.Element) | JSX.Element;
  }): JSX.Element {
    const selected = useSelector(
      api.store,
      untrack(() => props.selector),
    );
    return untrack(() => {
      const children = props.children;
      return typeof children === "function" ? children(selected) : children;
    });
  }

  function select(): Accessor<State>;
  function select<T>(selector: (state: State) => T, options?: UseSelectorOptions<T>): Accessor<T>;
  function select<T>(
    selector?: (state: State) => T,
    options?: UseSelectorOptions<T>,
  ): Accessor<State | T> {
    return selector ? useSelector(api.store, selector, options) : useSelector(api.store);
  }

  return Object.assign(api, { Field, Subscribe, useSelector: select });
}
