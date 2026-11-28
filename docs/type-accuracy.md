# Type accuracy

`deepmocked` aims for types that never promise something the mock doesn't do. This page explains what the types promise, why call results are typed the way they are, and the few things types can't catch.

Runnable version: [examples/vitest/type-accuracy.test.ts](examples/vitest/type-accuracy.test.ts).

## Words used here

- **Provided:** you said what a function does or returns, either in the partial (`createMock<Svc>({ getUser: async () => user })`) or through the mock API (`mockReturnValue`, `mockResolvedValue`, `mockImplementation`, Sinon's `returns`/`resolves`/`callsFake`, ...). "Stubbed" means the same thing.
- **Auto-mock:** what you get for anything you didn't provide. An auto-mocked function's calls return another auto-mock.

## What the types promise

| You reach it by                             | Typed as                    | True because                                                         |
| ------------------------------------------- | --------------------------- | -------------------------------------------------------------------- |
| A method of the mock: `m.getUser`           | the library's mock function | provided or not, every method is wrapped in a mock function          |
| A nested property: `m.repo.find`            | a deep mock                 | nested objects you provide are deep-mocked, missing ones auto-mocked |
| A call: `m.getRepo()`, `await m.getUser(1)` | **its declared type**       | see below                                                            |
| `mocked(value)`                             | a deep mock                 | `mocked()` checks at runtime that `value` is a mock, or throws       |

## Why call results have their declared type

A call returns an auto-mock only when you didn't provide it. When you did, it returns your own value. The type of `m` is fixed when the mock is created, and what you provide can change at any time after that:

```ts
const m = createMock<Svc>({ make: () => () => 1 });
m.make(); // your arrow function: not a mock

m.make.mockReset(); // Vitest drops the implementation, so auto-mocking returns
m.make(); // an auto-mock: now it IS a mock

m.make.mockReturnValue(() => 2);
m.make(); // your arrow function again
```

No type can follow that, so the only accurate type for `m.make()` is the one `Svc` declares: `() => number`. Both your arrow function and an auto-mock are that.

In 0.4.0 and earlier (and in `@golevelup/ts-jest`, which this started as a port of), call results were typed as deep mocks. That compiled and crashed whenever the call was provided:

```ts
const m = createMock<Svc>({ make: () => () => 1 });
m.make().mock.calls; // 0.4.0: compiles, then "Cannot read properties of undefined"
// 0.5.0: compile error, `() => number` has no `.mock`
```

When you know a call wasn't provided, `mocked()` gives you its auto-mock's mock API back. See [Return values and `mocked()`](../README.md#return-values-and-mocked) for when to use it.

## Why `mocked()` checks at runtime

Under these types, `a.make()` and `b.make()` below have the same type and different runtime values:

```ts
const a = createMock<Svc>(); // make not provided
const b = createMock<Svc>({ make: () => () => 1 }); // make provided

a.make(); // type () => number, runtime: an auto-mock
b.make(); // type () => number, runtime: your arrow function

mocked(a.make()); // ✅ an auto-mock
mocked(b.make()); // 💥 TypeError: mocked() expects a mock, but received a function that isn't a mock (anonymous)
```

TypeScript can't tell them apart, so `mocked()` takes any value and checks it. Vitest's `vi.mocked()` is only a cast; this one also fails right away if you were wrong, instead of with an unclear crash later.

## What types can't catch

An auto-mock stands in for whatever the declared type says, but at runtime nothing knows what that type is. So a call you didn't provide returns an auto-mock even where the type promises a real value:

```ts
const m = createMock<Svc>(); // getUser not provided
const user = await m.getUser(1); // typed User, actually an auto-mock

user.email; // typed string, actually an auto-mock
user.email.toUpperCase(); // compiles, returns another auto-mock
user.name; // typed string, actually "Mock": the name of the vi.fn()

m.getUser(1).then(handle); // typed Promise, throws: ".then is not a function"
m.getUser(1).catch(handle); // throws: ".catch is not a function"
m.getUser(1).finally(cleanUp); // throws: ".finally is not a function"
```

- Awaiting works: `await m.getUser(1)` gives you the auto-mock. Calling `.then()` can't, because a `then` method would make `await` wait for a resolve that never comes.
- `.catch()` and `.finally()` throw so they can't silently skip your handler. (Up to 0.4.0 they did: a test of error handling could pass without running it.)
- **Strict mode avoids all of this.** With `createMock<Svc>({}, { strict: true })`, calling anything you didn't provide throws `Method mock.getUser was called without being explicitly stubbed`. Every call then returns something you provided, which is exactly what its declared type describes.

Two more cases are trusted rather than checked:

- An object your implementation returns is trusted to be the full type, as if you'd written `as User`. The partial check accepts partial objects there.
- A class instance (or any other non-plain object) you provide as a property is used as-is, so its methods aren't mocks even though they're typed as mocks. Provide plain objects or existing mocks for nested values you want to configure.
- A mock of a class with `private`/`#private` members is typed as that class too, so you can pass it where the class is expected. It has no private fields at runtime (nothing outside the class can read them, and its methods are mocked), and `instanceof` is false.
