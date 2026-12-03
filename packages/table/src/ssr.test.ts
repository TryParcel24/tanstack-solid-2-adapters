import { renderToString } from "@solidjs/web";
import { createComponent } from "solid-js";
import { expect, test } from "vitest";
import { PeopleTable } from "./reference-table.tsx";

// Requirement: the adapter renders on the server (Solid's server build, in
// which effects never run): the first page's rows, their templates and the
// derived state are in the HTML.

test("a table renders to HTML on the server", () => {
  const html = renderToString(() =>
    createComponent(PeopleTable, {
      people: [
        { id: "1", name: "Ada", age: 36 },
        { id: "2", name: "Grace", age: 45 },
        { id: "3", name: "Linus", age: 28 },
      ],
    }),
  );
  expect(html).toContain("<td>Ada</td><td>36 years</td>");
  expect(html).toContain("<td>Grace</td><td>45 years</td>");
  expect(html).not.toContain("Linus");
  expect(html).toContain('<output aria-label="Page">1 of 2</output>');
});
