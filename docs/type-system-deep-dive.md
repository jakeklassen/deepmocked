# DeepMocked type system: design & research

How the types in [src/core/types.ts](../src/core/types.ts) work, and the research behind them. Mocking [Kysely](https://kysely.dev/), a type-safe SQL query builder, was a major motivation for this package, and it has been the stress test for its types twice: once in February 2026, when the types couldn't handle it, and again for 0.5, when they could.

For what the types promise from a user's point of view, see [Type accuracy](type-accuracy.md).

## How the types work

Every type takes a `MockKind` (`M`) that each adapter extends to supply its library's mock type, so they're written once for Vitest, `node:test` and Sinon. `MockOf<M, F>` is the library's mock type for a function `F` (`Mock<F>` for Vitest).

### Functions: the real signature plus the mock API

A mocked function is `F & MockOf<M, F>`: the function's own type, intersected with the library's mock type.

- Calls use `F` itself, so every overload and generic is kept, and calls return their **declared** return type. A call you didn't provide returns an auto-mock, a call you did returns your own value, and no type can know which: see [Type accuracy](type-accuracy.md#why-call-results-have-their-declared-type). `mocked()` reaches into auto-mocked results.
- The mock API comes from the library. Vitest's `Mock<F>` types `mockImplementation`/`mockReturnValue` by the last overload, so with an overloaded `F` those take the last overload's types.

Before 0.5, calls returned deep mocks, so mocked functions were rebuilt as `(...args: Parameters<F>) => DeepMocked<ReturnType<F>>`. That kept only the last overload and dropped generics, and intersecting `F` back in wasn't possible: its own signatures would have won and returned non-mocks.

### Objects: mapped, plus the class itself when it's nominal

An object type becomes a mapped type: functions become mocked functions as above, nested objects are deep-mocked, and primitives, Promises, arrays and built-ins (`Date`, `Map`, ...) keep their declared types.

A class with `private` or `#private` members is nominal: only an instance of that class is assignable to it, and a mapped type can't copy those members. For such a class, the mapped type is intersected with the class itself, so a mock of it can be passed wherever the class is expected (`Kysely<Database>`, for one). The check is "is a plain mapped copy of `T` assignable to `T`?": if not, `T` is nominal.

This is a type-level promise like the others: the mock has no private fields at runtime, but outside code can't read them, and the methods that would are mocked. `instanceof` is still false.

### Depth limit

Nested properties are deep-mocked up to 5 levels (`DefaultDepth`, a tuple whose length is the depth left). At depth 1, functions become permissive (`(...args: any[]) => any` plus the mock API), and at depth 0 the type is `any`. This bounds the cost of very deep or recursive types. Calls don't use up depth, since they return declared types, and `mocked()` starts a fresh 5 levels.

### Promises, excluded properties, partials

- **Promises** keep their declared type as properties and call results. `mocked(promise)` gives `Promise<DeepMocked<T>>`, matching what awaiting an auto-mock gives at runtime.
- **Excluded properties:** `then`, `catch`, `finally` and `asymmetricMatch` are left out of the mapped type, matching the runtime, where auto-mocks read them as `undefined`. Otherwise auto-mocks would look like Promises (and `await` would hang) or like Vitest's asymmetric matchers, and a `.catch()` on an auto-mocked result would silently never run.
- **Partials** are checked recursively by `PartialValue`: a function's implementation is checked down to its return value, nested objects as partials or existing mocks, Promises and arrays by their contents. `void` counts as nothing, so `() => {}` is accepted for a `void` method.

## Kysely, round 1 (February 2026)

Kysely's query builder chains calls, each returning a new builder type with updated generics, and many methods have 10 or more overloads:

```typescript
db.selectFrom('users')
	.select(['id', 'name'])
	.where('id', '=', 1)
	.executeTakeFirst();
```

We wrote 21 tests covering SELECT, INSERT, UPDATE, DELETE, JOINs, subqueries and transactions. **All 21 passed at runtime**: the proxy handled chaining fine. The types didn't. TypeScript (5.x at the time) gave up with `Expression produces a union type that is too complex to represent`. We tried:

1. **`@ts-nocheck`:** works, but defeats the purpose.
2. **Intersecting our mock type with Kysely's:** failed, because the deep-mocked signatures conflicted with Kysely's own.
3. **Depth-limited recursion:** helped, but Kysely's overloads still exceeded the limits at any depth.
4. **Permissive functions at all depths:** fixed Kysely, but made `mock.switchToHttp()` return `any` for everyday interfaces too.

The deciding principle: "Failing to mock Kysely is more acceptable than losing the simpler types." We kept depth-limited recursion, with permissive functions only at the deepest levels, and stopped there. Kysely's own docs agree: its [CONTRIBUTING.md](https://github.com/kysely-org/kysely/blob/master/CONTRIBUTING.md) says "No mocks. Everything is tested against real database instances", and [issue #801](https://github.com/kysely-org/kysely/issues/801) discusses why mocking the chainable API is impractical.

## Kysely, round 2 (0.5)

0.5.0 typed call results as declared rather than as deep mocks, for accuracy. That also removed the reason round 1 failed: the types no longer rebuild every builder a chain returns. So we tried Kysely again, with TypeScript 7.0 and Kysely 0.29: four scenarios (select, insert, join, transaction), each calling code that takes a `Kysely<Database>`.

| Types                                  | Type errors | Instantiations | What failed                                                     |
| -------------------------------------- | ----------- | -------------- | --------------------------------------------------------------- |
| 0.3.0 (calls return deep mocks)        | 7           | 476,644        | builder methods lost overloads; mock not assignable to `Kysely` |
| 0.5.0 (declared call results)          | 10          | 130,286        | `mocked()` builders lost overloads; not assignable              |
| + mocked functions as `F & Mock<F>`    | 4           | 74,915         | not assignable to `Kysely` (`#private`)                         |
| + nominal classes intersected with `T` | **0**       | 86,149         |                                                                 |

"Too complex to represent" didn't come back with either version on TypeScript 7. The remaining failures were overloads, which a mapped signature can't keep, and Kysely's `#private` fields, which nothing but an instance satisfies. Fixing both made Kysely work and also helps everyday code: overloaded and generic methods are typed correctly, and classes with private members can be mocked and passed around. On this repo's own tests the two changes cost about 3% more type instantiations.

## Recipe: mocking a fluent library

Two options, in order of preference.

**1. Wrap it in a repository you own, and mock that.** This is what Kysely recommends, and it's still the better design: your code depends on what it needs, the mock needs no knowledge of the query builder, and the repository is tested against a real database.

```typescript
interface UserRepository {
	findById(id: number): Promise<User | undefined>;
}

const users = createMock<UserRepository>();
users.findById.mockResolvedValue(ada);
```

**2. Mock it directly**, when the query is the thing under test or a wrapper isn't worth it. Each builder call you didn't provide returns an auto-mock, so walk the chain with `mocked()` and provide the last step:

```typescript
const db = createMock<Kysely<Database>>();

const query = mocked(mocked(db.selectFrom('user')).selectAll());
mocked(query.where('id', '=', 1)).executeTakeFirst.mockResolvedValue(ada);

expect(await findUser(db, 1)).toBe(ada); // findUser takes a Kysely<Database>
expect(query.where).toHaveBeenCalledWith('id', '=', 1);
```

- Every call keeps Kysely's own checks: `query.where('nope', '=', 1)` is a compile error.
- An auto-mocked call returns the same auto-mock whatever its arguments, so the stub above applies to any `where()`. Check the arguments with assertions.
- For transactions, run the callback with your own mock: `mocked(db.transaction()).execute.mockImplementation(async (callback) => callback(createMock<Transaction<Database>>()))`.

Both options as runnable tests: [examples/vitest/kysely.test.ts](examples/vitest/kysely.test.ts). The same applies to Prisma, Knex, TypeORM's query builder and other fluent APIs.
