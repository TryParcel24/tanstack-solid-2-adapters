import { renderToString } from "@solidjs/web";
import { createComponent } from "solid-js";
import { expect, test } from "vitest";
import { OrderForm } from "./reference-form.tsx";

// Requirement: the adapter renders on the server (Solid's server build, in
// which effects and onSettled never run): fields show their default values
// and the form's state, and the form's id is Solid's, not a random one, so
// the client's render matches it.

function html() {
  return renderToString(() =>
    createComponent(OrderForm, {
      checkEmail: async () => undefined,
      save: async () => undefined,
      onSaved: () => {},
    }),
  );
}

test("a form renders to HTML on the server", () => {
  const first = html();
  expect(first).toContain('name="customer" value=""');
  expect(first).toContain('<output aria-label="Form state">pristine untouched valid unsubmitted');
  expect(first.match(/<form id="([^"]+)"/)?.[1]).toBe(html().match(/<form id="([^"]+)"/)?.[1]);
});
