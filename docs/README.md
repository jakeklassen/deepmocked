# deepmocked docs

- [Type accuracy](type-accuracy.md): what the types promise, why call results keep their declared types, why `mocked()` checks at runtime, and what types can't catch.
- [Type system deep dive](type-system-deep-dive.md): how the types work, the Kysely research, and a recipe for mocking fluent libraries.

## Examples

Every example is type-checked and run in CI, and imports `deepmocked/<adapter>` the way your tests would.

| Example                        | Vitest                                               | `node:test`                                      | Sinon                                              |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------- |
| When to use `mocked()`         | [vitest](examples/vitest/when-to-use-mocked.test.ts) | [node](examples/node/when-to-use-mocked.test.ts) | [sinon](examples/sinon/when-to-use-mocked.test.ts) |
| Type accuracy, case by case    | [vitest](examples/vitest/type-accuracy.test.ts)      |                                                  |                                                    |
| Mocking Kysely (query builder) | [vitest](examples/vitest/kysely.test.ts)             |                                                  |                                                    |

Run them with `pnpm test` (Vitest) and `pnpm run test:node` (`node:test` and Sinon).
