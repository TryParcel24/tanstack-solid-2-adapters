# tanstack-solid-2-adapters

Headless TanStack adapters for [SolidJS 2](https://www.solidjs.com) (`solid-js` 2.x).

`@tanstack/solid-table` and `@tanstack/solid-form` install under Solid 2 (their
peer ranges are open) but fail at import: they reach the removed `solid-js/web`
subpath and Solid 1 APIs (`createComputed`, `mergeProps`, `batch`, `observable`,
`onMount`). These packages reimplement the same public API on Solid 2, so
switching to the upstream adapters later is an import change.

They are compatibility layers only: no components, markup, styles or design
tokens. Each application builds its own UI on top of them.

## Packages

| Package                                | Stands in for              | Core                    |
| -------------------------------------- | -------------------------- | ----------------------- |
| `@tryparcel24/solid2-tanstack-table`   | `@tanstack/solid-table`    | `@tanstack/table-core`  |
| `@tryparcel24/solid2-tanstack-form`    | `@tanstack/solid-form`     | `@tanstack/form-core`   |

Each package has its own README with the full API, examples and the upstream
migration steps.

## Install

Packages are published as per-package release tarballs. Install the tarball for
the version you want (see each package's README for the exact URL), for example:

```sh
pnpm add @tryparcel24/solid2-tanstack-table@https://github.com/TryParcel24/tanstack-solid-2-adapters/releases/download/table-v0.1.0/tryparcel24-solid2-tanstack-table-0.1.0.tgz
```

## Development

```sh
pnpm install
pnpm run typecheck
pnpm run build
pnpm run test
```

## Release

`pnpm run release` builds each package, packs a tarball and publishes it as a
GitHub release (`table-v<version>`, `form-v<version>`). The same runs from the
`Release` GitHub workflow on demand.