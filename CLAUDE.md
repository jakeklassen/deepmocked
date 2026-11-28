# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**deepmocked** provides `createMock<T>()`: type-safe deep mocks for TypeScript tests, originally a port of [@golevelup/ts-jest](https://github.com/golevelup/nestjs/tree/master/packages/testing/ts-jest). It was previously published as `vitest-create-mock`.

It is a mock-library-agnostic core plus one adapter per mock library, each exposed as a subpath export: `deepmocked/vitest`, `deepmocked/node` (`node:test`) and `deepmocked/sinon`. A `jest` adapter is planned.

## Package Manager

This project uses **pnpm** (not npm or yarn). Always use `pnpm` commands.

## Common Commands

### Development

- `pnpm run dev` - Rebuild on file changes (tsdown --watch)
- `pnpm run build` - Build the library using tsdown
- `pnpm run typecheck` - Type check without emitting files

### Testing

- `pnpm run test` - Run the Vitest tests
- `pnpm run test:node` - Build, then run the `node:test` and Sinon adapters' tests and docs examples under `node --test` against `dist/`
- `pnpm run check:package` - Pack the tarball (`prepack` builds), install it into a consumer under `tmp/`, type-check the fixtures in [test/package/](test/package/) against it (nodenext and bundler, no skipLibCheck) and import every entry point. Add type assertions there for anything consumers rely on.
- `pnpm run test -- path/to/file.test.ts` - Run a single test file

### Release

- `pnpm run release` - Bump version and publish to npm. The user runs this themselves.

## Architecture

### Source Structure

- [src/core/types.ts](src/core/types.ts) - `DeepMocked<T, M>`, `PartialFuncReturn<T, M>`, `MockOptions`. Written once and parameterized by a `MockKind` (`M`), which each adapter extends to supply its library's mock type (TypeScript has no higher-kinded types, so `MockOf<M, F>` looks up `(M & { fn: F })['mock']`). `MockKind.fn` must stay `unknown`: a function-typed base would intersect a permissive `(...args: any[]) => any` signature into every mocked function. Adapter kinds are internal (not exported). Partials are checked recursively by `PartialValue` (functions: implementation or callable existing mock; Promises; arrays; objects: nested partial or existing mock; `void` counts as nullish). A mocked function is `F & MockOf<M, F>`, so calls keep `F`'s overloads and generics. A class with private members (nominal: a mapped copy isn't assignable to it) is intersected with itself (`Nominal<T>`) so mocks of it are assignable. Calls on a mock return the function's declared return type, never a mock: a provided call returns the user's own value, and no type can know whether a call was provided (that can change at runtime). `Mocked<T, M>` (what `mocked()` returns) is the deep-mocked version of a value; Promise-typed properties keep their declared type. Accuracy is the design goal: never type something as a mock unless it is one. See [docs/type-accuracy.md](docs/type-accuracy.md).
- [src/core/create-mock.ts](src/core/create-mock.ts) - The proxy engine and `createMockFactory(adapter)`. Imports no mock library. A `MockAdapter` supplies `fn` (create a mock with a given default implementation), `isMock` and `apiKeys` (the library's Mock API, passed through instead of auto-mocked; methods are called with the raw mock as `this` so library internals never go through the proxy). An auto-mocked function's default implementation returns the nested auto-mock (or throws in strict mode), so the library's own call records match what callers get; user stubs replace it and reset/restore bring it back; there is no call interception. Each `createMock()` call has a `MockTree`: one mock per original object/function (WeakMaps), so shared and circular references keep identity. Properties are read live from the target (no per-key value cache): plain objects (`{}`/`Object.create(null)`) nested in partials are deep-mocked, functions become mocks, everything else is returned as-is; keys assigned or defined through the mock are returned as-is; only auto-mocks for missing keys and API wrappers are cached per key. Getters run with the mock as `this`; a class-instance partial runs methods and getters as the instance (`#private` works). On an auto-mocked function, the underlying mock's own non-API keys present at creation are library internals and auto-mock; `length`/`name`/`prototype` are returned as-is. Values pinned by proxy invariants (non-configurable read-only data, non-configurable setter-only accessors) are returned before any other handling. Missing `then`/`catch`/`finally` read as undefined, so an auto-mocked async result is awaitable but `.catch()` throws instead of never running its handler. `createMockedHelper(adapter)` builds each adapter's `mocked()`: returns the value if it is one of the core's proxies or `adapter.isMock(value)`, otherwise throws a `TypeError`.
- [src/vitest.ts](src/vitest.ts) - The Vitest adapter and the `deepmocked/vitest` entry. It must import `vi` from `vitest` itself (not a separate `@vitest/spy`) so `vi.clearAllMocks()` and Vitest's `clearMocks` option reach these mocks.
- [src/node.ts](src/node.ts) - The `node:test` adapter (`deepmocked/node`). Its whole API is on `fn.mock`, the only passthrough key. It wraps implementations in a fresh function before `mock.fn()`, which can't proxy functions that already have a non-configurable `mock` (e.g. a Vitest mock). Mocked functions are typed as our deep-mocked signature plus `{ mock: MockFunctionContext<F> }`, not `node:test`'s `Mock<F>` (which re-adds `F` and its overloads).
- [src/sinon.ts](src/sinon.ts) - The Sinon adapter (`deepmocked/sinon`). Mocks are `sinon.stub().callsFake(impl)` in Sinon's default sandbox (ESM build). `apiKeys` is an explicit allowlist of Sinon's public spy/stub API (a stub has ~110 own properties, many with domain-like names such as `get`/`set`/`invoke`), plus keys Sinon tooling reads off stubs we hand it: `proxy` (must read undefined or `sinon.assert` recurses forever), `id`/`callIds` (cross-stub checks), `isSinonProxy`, `Symbol(SinonType)`, and sinon-chai's `always<Method>` probes that don't exist on real stubs (must read undefined or `.always` assertions falsely pass). Each stub overrides its own `resetBehavior` (every Sinon reset path goes through it) to restore the default implementation, and the `callsArg*` family to drop the default implementation when it's still the fallback (checked via Sinon's internal `defaultBehavior.fakeFn`), so they behave like on a fresh stub. Mocked functions are typed with `SinonChaining` (exported, so consumers' declaration emit can name it): chaining methods return `this`, which in the intersection is the whole mocked function, so `service.get.withArgs(1)` is still the whole typed mock; the `onCall` family keeps Sinon's types because at runtime it returns a behavior object.
- Each adapter exports `createMock` and `mocked`.
- Tests live next to the source as `*.test.ts`. [src/vitest.test.ts](src/vitest.test.ts) runs under Vitest. [src/node.test.ts](src/node.test.ts) runs under `node --test` (excluded in [vitest.config.ts](vitest.config.ts)), imports `deepmocked/node` so Node resolves it to `dist/` via `exports`, and type-checks against `src/` via `paths` in tsconfig.json.
- [docs/](docs/) holds the user docs ([docs/type-accuracy.md](docs/type-accuracy.md), [docs/type-system-deep-dive.md](docs/type-system-deep-dive.md) with the Kysely research) and runnable examples in `docs/examples/<adapter>/`, which the README links to and quotes. They import `deepmocked/<adapter>` like a consumer: Vitest aliases that to `src/` ([vitest.config.ts](vitest.config.ts)); the `node:test` and Sinon examples run under `pnpm run test:node` against `dist/`. Keep the README's code in step with them.

Adding an adapter: create `src/<lib>.ts` (exporting `createMock` and `mocked`), add it to `entry` in [tsdown.config.ts](tsdown.config.ts) and to `exports` in package.json, add the library as an optional peer dependency, run its tests under the library's own runner in CI ([.github/workflows/unit-test.yml](.github/workflows/unit-test.yml)), add a consumer fixture to [test/package/](test/package/) plus its import to [scripts/check-package.mjs](scripts/check-package.mjs), and add `docs/examples/<lib>/` examples.

### Build System

**tsdown** (not tsc or other bundlers), configured in [tsdown.config.ts](tsdown.config.ts): one entry per adapter, platform neutral, mock libraries never bundled. Declarations are generated with oxc because `isolatedDeclarations` is on, so exported values need explicit types.

### TypeScript Configuration

TypeScript 7 (native `tsc`), strict, `module: preserve` with bundler resolution, `noUnusedLocals`, `isolatedDeclarations`.

### Scratch Work

Put throwaway files and trial projects in `tmp/` (gitignored, and excluded from Vitest), never in the system `/tmp`.
