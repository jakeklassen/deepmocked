# deepmocked

Type-safe, deeply mocked objects for TypeScript tests. `createMock<T>()` gives you a `T` where every method is a mock, every nested property is mocked automatically, and calls you don't provide return mocks too. The types never promise a mock where there isn't one: see [Type accuracy](docs/type-accuracy.md).

`deepmocked` has a mock-library-agnostic core with one adapter per mock library, imported by path:

| Import              | Mock library                      | Status       |
| ------------------- | --------------------------------- | ------------ |
| `deepmocked/vitest` | Vitest (`vi.fn`)                  | ✅ Available |
| `deepmocked/node`   | `node:test` (`mock.fn`)           | ✅ Available |
| `deepmocked/sinon`  | Sinon (works with Japa, AdonisJS) | ✅ Available |
| `deepmocked/jest`   | Jest / `jest-mock`                | Planned      |

It started as a port of [@golevelup/ts-jest](https://github.com/golevelup/nestjs/tree/master/packages/testing/ts-jest)'s `createMock`, and was previously published as [`vitest-create-mock`](https://www.npmjs.com/package/vitest-create-mock).

## Features

- 🎯 **Type-Safe Mocking** - Full TypeScript support with proper type inference
- 🔄 **Deep Mocking** - Automatically mocks nested properties and methods
- ⚡ **Auto-Mocking** - Automatically creates mocks for properties not explicitly provided
- 🎭 **Partial Mocking** - Provide only the properties you need to mock
- 🔒 **Strict Mode** - Optional strict mode to catch unmocked method calls
- 🧩 **Proxy-Based** - Efficient proxy-based implementation with caching
- ✨ **Promise Support** - Calls you don't provide can be awaited
- ✅ **Accurate Types** - Call results keep their declared types; `mocked()` reaches into auto-mocked ones, checked at runtime

## Installation

```bash
pnpm add -D deepmocked
```

```bash
npm install --save-dev deepmocked
```

```bash
yarn add -D deepmocked
```

```bash
bun add -d deepmocked
```

Each adapter uses the mock library you already have installed (`vitest` for `deepmocked/vitest`); none of them are installed for you. `deepmocked/node` needs nothing beyond Node itself (and `@types/node` for types). `deepmocked/sinon` needs `sinon` 22 (and `@types/sinon` for types).

`deepmocked` is ESM-only: import it from ES modules. Modern Node can `require()` it, and TypeScript allows that from CommonJS files under `module: nodenext`, but not under the older `module: node16`. With `deepmocked/sinon`, import Sinon as ESM too: Sinon's CommonJS and ESM builds have separate default sandboxes, so a `sinon.reset()` from `require('sinon')` doesn't reach these mocks.

### Upgrading from 0.4

0.5.0 types call results as their declared type instead of as deep mocks, because a call you provided returns your own value, which isn't a mock. Where you used the mock API on a call result, wrap the call in `mocked()` (see [Return values and `mocked()`](#return-values-and-mocked)):

```diff
- import { createMock } from 'deepmocked/vitest';
+ import { createMock, mocked } from 'deepmocked/vitest';

- ctx.switchToHttp().getRequest.mockReturnValue(request);
+ mocked(ctx.switchToHttp()).getRequest.mockReturnValue(request);
```

Each compile error this causes is either one of those (add `mocked()`) or a call you provided, which would have crashed at runtime (use your own value instead). Also new: `.catch()` and `.finally()` on an auto-mocked async result throw instead of silently never running your handler, and Promise-typed properties keep their declared type.

### Migrating from `vitest-create-mock`

The API is the same. Change the package and the import path:

```diff
- import { createMock } from 'vitest-create-mock';
+ import { createMock } from 'deepmocked/vitest';
```

## Quick Start

```typescript
import { createMock } from 'deepmocked/vitest';
import { describe, expect, it } from 'vitest';

interface UserService {
	getUser: (id: number) => Promise<{ name: string; email: string }>;
	deleteUser: (id: number) => Promise<void>;
}

describe('UserController', () => {
	it('should get user', async () => {
		const userService = createMock<UserService>({
			getUser: async () => ({ name: 'John', email: 'john@example.com' }),
		});

		const user = await userService.getUser(1);

		expect(user.name).toBe('John');
		expect(userService.getUser).toHaveBeenCalledWith(1);
	});
});
```

### With `node:test`

`deepmocked/node` works the same way, with `node:test`'s mocks. Their whole API lives on `fn.mock`, so that's where you stub and inspect them:

```typescript
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMock } from 'deepmocked/node';

interface UserService {
	getUser: (id: number) => Promise<{ name: string; email: string }>;
	deleteUser: (id: number) => Promise<void>;
}

test('gets a user', async () => {
	const userService = createMock<UserService>();
	userService.getUser.mock.mockImplementation(async () => ({
		name: 'John',
		email: 'john@example.com',
	}));

	const user = await userService.getUser(1);

	assert.equal(user.name, 'John');
	assert.deepEqual(userService.getUser.mock.calls[0]?.arguments, [1]);
});
```

- Stub with `fn.mock.mockImplementation()` / `mockImplementationOnce()`; inspect with `fn.mock.calls` and `fn.mock.callCount()`.
- A stub that returns `undefined` is respected (it isn't replaced by an auto-mock), including in strict mode.
- Mocks are created on the global `mock` tracker, so `mock.restoreAll()` and `mock.reset()` apply to them; after a restore, unstubbed calls go back to returning auto-mocks.

### With Sinon (Japa, AdonisJS, Mocha, ...)

`deepmocked/sinon` makes every function a real Sinon stub, so it works with any test runner, including [Japa](https://japa.dev/), which has no mocking library of its own:

```typescript
import { createMock } from 'deepmocked/sinon';
import sinon from 'sinon';

const userService = createMock<UserService>();
userService.getUser.resolves({ name: 'John', email: 'john@example.com' });

const user = await userService.getUser(1);

sinon.assert.calledOnceWithExactly(userService.getUser, 1);
userService.deleteUser.rejects(new Error('forbidden'));
```

- Sinon's spy and stub API works: `returns`, `resolves`, `throws`, `callsFake`, `callsArg`, `withArgs`, `onCall`, `calledWith`, `getCall`, ... and so do `sinon.assert` and [sinon-chai](https://github.com/chaijs/sinon-chai). `callThrough` doesn't apply, since these stubs don't wrap a real method.
- Stubs are created with `sinon.stub()` in Sinon's default sandbox, so `sinon.reset()` / `sinon.resetHistory()` apply to them, but cleaning up your own `sinon.createSandbox()` doesn't. After any reset (`stub.reset()`, `stub.resetBehavior()`, `sinon.reset()`), unstubbed calls go back to returning auto-mocks, and a partial's implementation comes back. Stubs you pass in yourself keep Sinon's usual reset behavior.
- One Sinon-specific quirk: values returned by unstubbed calls are stubs too, and Sinon's cross-stub checks (`calledBefore`, `sinon.assert.callOrder`, ...) need their `id`. So `id` on such a value is Sinon's stub id rather than an auto-mock. Stub `id` explicitly if your code reads it.

The rest of this README uses Vitest in its examples.

## Return values and `mocked()`

A call's result is typed as its declared type, not as a mock: when you provided the call (in the partial, or with `mockReturnValue` and friends), it returns your own value, and a type can't know whether you did. `mocked(value)` types a value as a deep mock after checking at runtime that it is one, so you can use the mock API on an auto-mocked result.

**When to use it:** look at how you reach the thing you want to use mock methods on (`mockReturnValue`, `.mock.calls`, ...).

- **Only dots from the mock** (`m.repo.find`): no `mocked()`. A mock's methods and nested properties are always mocks.
- **Through a call** (`m.getMailer().send`):
  - **You didn't provide the call:** it returns an auto-mock. Wrap the call: `mocked(m.getMailer()).send`.
  - **You provided it:** it returns your own value. Keep it in a variable and use that, no `mocked()`.

Here is an example with a small function under test, so you can see who makes each call. Runnable versions: [Vitest](docs/examples/vitest/when-to-use-mocked.test.ts), [`node:test`](docs/examples/node/when-to-use-mocked.test.ts), [Sinon](docs/examples/sinon/when-to-use-mocked.test.ts).

```typescript
import { createMock, mocked } from 'deepmocked/vitest';

interface User {
	email: string;
}
interface Repo {
	find: (id: number) => User | undefined;
}
interface Mailer {
	send: (to: string) => Promise<void>;
}
interface Svc {
	repo: Repo; // a property
	getMailer: () => Mailer; // a call
}

const ada: User = { email: 'ada@example.com' };

// The code under test: it makes the calls, the tests set them up and check them
async function welcome(svc: Svc, id: number): Promise<boolean> {
	const user = svc.repo.find(id); // only dots
	if (!user) return false;
	await svc.getMailer().send(user.email); // through a call
	return true;
}
```

**1. Nothing provided: reach through the call with `mocked()`**

```typescript
it('sends a welcome email', async () => {
	const m = createMock<Svc>();

	// Arrange
	m.repo.find.mockReturnValue(ada); // only dots: no mocked()
	mocked(m.getMailer()).send.mockResolvedValue(undefined); // through a call: mocked()

	// Act: welcome() calls m.repo.find(1), then m.getMailer().send('ada@example.com')
	const sent = await welcome(m, 1);

	// Assert
	expect(sent).toBe(true);
	expect(m.repo.find).toHaveBeenCalledWith(1);
	expect(mocked(m.getMailer()).send).toHaveBeenCalledWith('ada@example.com');
});
```

This works because a call you didn't provide returns **the same** auto-mock every time, so the mailer configured in Arrange is the one `welcome()` gets. The catch: your own `mocked(m.getMailer())` calls are calls too. `m.getMailer` was called 3 times here (twice by the test, once by `welcome()`), so `toHaveBeenCalledTimes(1)` would fail.

**2. Provided: keep your own variable, no `mocked()` (recommended)**

```typescript
it('sends a welcome email (my own mailer)', async () => {
	const mailer = createMock<Mailer>();
	const m = createMock<Svc>({ getMailer: () => mailer });

	m.repo.find.mockReturnValue(ada);

	const sent = await welcome(m, 1);

	expect(sent).toBe(true);
	expect(mailer.send).toHaveBeenCalledWith('ada@example.com'); // your variable
	expect(m.getMailer).toHaveBeenCalledTimes(1); // exact: the test never called it
});
```

Whenever you'll configure or check what a call returns, prefer this: it avoids the call-count catch and says where the mailer came from.

**3. The mistake `mocked()` catches**

```typescript
it('provided a plain object', async () => {
	const m = createMock<Svc>({
		getMailer: () => ({ send: async () => {} }), // a plain object: send is NOT a mock
	});
	m.repo.find.mockReturnValue(ada);

	await welcome(m, 1);

	m.getMailer().send.mock.calls; // ❌ compile error: getMailer() is typed as a Mailer
	mocked(m.getMailer()); // 💥 TypeError: mocked() expects a mock, but received an object that isn't a mock
});
```

Up to 0.4.0, the first line compiled and then crashed. If you want calls on a returned value recorded, return a mock from your implementation (`getMailer: () => createMock<Mailer>()`, or `vi.fn()` for a function).

In one sentence: **if you didn't provide it and you reach it through a call, wrap the call in `mocked()`; otherwise you already have it, or it's already a mock.** Why it works this way, and what types can't catch (such as `.then()` on an auto-mocked async result): [Type accuracy](docs/type-accuracy.md).

## API

### `createMock<T>(partial?, options?)`

Creates a deeply mocked object of type `T`.

#### Parameters

- **`partial`** (optional): A partial implementation of the type to mock
  - Type: `PartialFuncReturn<T>`
  - Default: `{}`
  - Only provide the properties/methods you want to explicitly mock

- **`options`** (optional): Configuration options
  - Type: `MockOptions`
  - Properties:
    - `name?: string` - Name for the mock (useful for debugging), default: `'mock'`
    - `strict?: boolean` - Enable strict mode, default: `false`

#### Returns

A `DeepMocked<T>` object where all methods are Vitest mocks and all properties are accessible.

### `mocked(value)`

Returns `value` typed as a deep mock, after checking at runtime that it is one: an auto-mock, or a mock function from the adapter's library. Otherwise it throws a `TypeError`. Use it on results of calls you didn't provide: see [Return values and `mocked()`](#return-values-and-mocked). Every adapter exports one, typed with its library's mocks.

### Types

#### `DeepMocked<T>`

Recursively transforms a type so that all methods become Vitest mocks while preserving type information. Uses depth-limited recursion (5 levels) to avoid TypeScript complexity explosion on deeply nested types.

- **Functions**: Become `T & Mock<T>`: calls keep every overload and generic of `T` and return the declared return type (use `mocked()` on results of calls you didn't provide)
- **Classes with private members**: Typed as the class too, so a mock can be passed where the class is expected
- **Objects**: Recursively deep-mocked
- **Primitives and Promises**: Left as their declared types
- **Excluded properties**: `then`, `catch`, `finally` and `asymmetricMatch` are excluded: auto-mocks read them as `undefined`, so mocks aren't mistaken for Promises or Vitest matchers, and a `.catch()` on an auto-mocked result throws instead of never running
- **Depth fallback**: At very deep nesting levels, function signatures gracefully degrade to permissive typing to avoid TypeScript complexity limits
- **Arrays and built-ins**: arrays, `Date`, `Map`, `Set`, `RegExp`, `Error` and their weak variants keep their real types (they're never deep-mocked)
- **Known limitations**: with an overloaded method, the mock API (`mockReturnValue`, `mockImplementation`, ...) takes the last overload's types (calls keep all overloads); constructor types aren't mocked; results of calls you didn't provide are auto-mocks even where the declared type is a string or a Promise (`.then()` on them throws; strict mode avoids this, see [Type accuracy](docs/type-accuracy.md)). How the types work, and how they fare with Kysely: [type system deep dive](docs/type-system-deep-dive.md)

#### `PartialFuncReturn<T>`

Allows partial mocking of an object's methods while maintaining type safety.

#### `MockOptions`

Configuration options for `createMock`:

```typescript
type MockOptions = {
	name?: string;
	strict?: boolean;
};
```

## Usage Examples

### Basic Mocking

```typescript
interface Calculator {
	add: (a: number, b: number) => number;
	subtract: (a: number, b: number) => number;
}

const calc = createMock<Calculator>({
	add: (a, b) => a + b,
});

expect(calc.add(2, 3)).toBe(5);
expect(calc.add).toHaveBeenCalledWith(2, 3);
```

### Auto-Mocking

Properties and methods not provided are automatically mocked:

```typescript
interface Service {
	method1: () => string;
	method2: () => number;
}

const service = createMock<Service>(); // No partial provided

service.method1(); // Automatically mocked
service.method2(); // Automatically mocked

expect(service.method1).toHaveBeenCalled();
expect(service.method2).toHaveBeenCalled();
```

### Deep Nested Mocking

```typescript
interface ExecutionContext {
	switchToHttp: () => {
		getRequest: () => Request;
		getResponse: () => Response;
	};
}

const context = createMock<ExecutionContext>({
	switchToHttp: () => ({
		getRequest: () => ({ headers: { authorization: 'Bearer token' } }),
	}),
});

const request = context.switchToHttp().getRequest();
expect(request.headers.authorization).toBe('Bearer token');
```

Values returned by your own implementations are returned exactly as you wrote them (not wrapped in mocks), so `toBe` against them keeps working, and they're typed as their declared types rather than as mocks. Calls you don't provide return auto-mocks: reach into those with [`mocked()`](#return-values-and-mocked).

### Nested Partials

Plain objects nested in a partial are deep-mocked like the root: their methods become mocks that keep your implementation, and keys you leave out are auto-mocked.

```typescript
interface Service {
	repo: {
		find: (id: number) => User | undefined;
		save: (user: User) => void;
	};
}

const service = createMock<Service>({
	repo: { find: (id) => ({ id, name: 'Ada' }) },
});

service.repo.find(1); // { id: 1, name: 'Ada' }
expect(service.repo.find).toHaveBeenCalledWith(1);
service.repo.save(user); // `save` wasn't provided: auto-mocked
```

`service.repo` is a mock wrapping the object you passed, not the same object (`toBe` fails), and its methods are mocks rather than your functions, so `toEqual` against the original only matches when it has no methods.

- An object you reference from two places (or from itself) becomes one mock, so stubbing it through either path affects both.
- Values are read live from your object: changes you make to it later, getters and deletes all show up. Getters run with the mock as `this`, so `this.method()` inside them calls the mock.
- Existing mocks, arrays, and class instances (and other non-plain objects) are used as-is. A class instance passed as the whole partial runs its methods as itself, so `#private` fields work.
- Values of frozen objects are used as-is too: JavaScript doesn't allow a proxy to replace them.

### Using Mock Methods

Since all methods are Vitest mocks, you can use all Vitest mock features:

```typescript
interface DataService {
	fetchData: () => Promise<string>;
}

const service = createMock<DataService>();

// Mock implementation
service.fetchData.mockResolvedValueOnce('first call');
service.fetchData.mockResolvedValueOnce('second call');

expect(await service.fetchData()).toBe('first call');
expect(await service.fetchData()).toBe('second call');

// Verify calls
expect(service.fetchData).toHaveBeenCalledTimes(2);
```

Call records match what callers receive: an unstubbed call's auto-mocked return value is what `mock.results` and `toHaveReturnedWith` see, and a strict-mode error is recorded as a throw. Returning that auto-mock is the mock's default implementation, so `getMockImplementation()` returns a function even before you stub anything, and `mockReset()` / `mockRestore()` go back to auto-mocking.

### Mocking Classes

```typescript
class UserRepository {
	findById(id: number): User | null {
		// Implementation
	}

	save(user: User): void {
		// Implementation
	}
}

const repo = createMock<UserRepository>(undefined, { name: 'UserRepository' });

repo.findById.mockReturnValueOnce({ id: 1, name: 'Alice' });

const user = repo.findById(1);
expect(user?.name).toBe('Alice');
```

### Strict Mode

Strict mode throws an error when calling methods that haven't been stubbed:

```typescript
interface Service {
	doSomething: (value: string) => boolean;
}

const service = createMock<Service>({}, { strict: true });

// This will throw an error
expect(() => service.doSomething('test')).toThrow(
	'Method mock.doSomething was called without being explicitly stubbed',
);

// Stub the method first
service.doSomething.mockReturnValue(true);
expect(service.doSomething('test')).toBe(true); // Now it works
```

### Mocking with Optional Properties

```typescript
interface Config {
	apiUrl: string;
	timeout?: number;
	retries?: number;
}

const config = createMock<Config>({
	apiUrl: 'https://api.example.com',
	timeout: undefined, // Explicitly set optional property
});

expect(config.apiUrl).toBe('https://api.example.com');
expect(config.timeout).toBeUndefined();
```

### Property Assignment

Mocked properties can be reassigned:

```typescript
const service = createMock<{ value: number }>();

service.value = 42;
expect(service.value).toBe(42);

service.value = 99;
expect(service.value).toBe(99);
```

### Chaining Mock Return Values

```typescript
interface Validator {
	validate: () => boolean;
}

const validator = createMock<Validator>();

validator.validate
	.mockReturnValueOnce(true)
	.mockReturnValueOnce(false)
	.mockReturnValueOnce(true);

expect(validator.validate()).toBe(true);
expect(validator.validate()).toBe(false);
expect(validator.validate()).toBe(true);
```

### Mocking Async Functions

```typescript
interface AsyncService {
	fetchUser: (id: number) => Promise<{ id: number; name: string }>;
}

const service = createMock<AsyncService>({
	fetchUser: async (id) => ({ id, name: 'User ' + id }),
});

const user = await service.fetchUser(123);
expect(user).toEqual({ id: 123, name: 'User 123' });
expect(service.fetchUser).toHaveBeenCalledWith(123);
```

## Comparison with Other Solutions

### vs Manual Mocking

**Manual:**

```typescript
const service = {
	method1: vi.fn(),
	method2: vi.fn(),
	nested: {
		method3: vi.fn(),
	},
} as unknown as MyService;
```

**With deepmocked:**

```typescript
const service = createMock<MyService>();
```

The API is close to `@golevelup/ts-jest`'s, so migrating is mostly a matter of imports. The one difference in usage: call results are typed as declared, so reaching into an auto-mocked one takes [`mocked()`](#return-values-and-mocked).

## How It Works

`deepmocked` uses JavaScript Proxies to:

1. Intercept property access on the mocked object
2. Return mock functions from your mock library for methods
3. Recursively create nested proxies for deep mocking
4. Cache created mocks for consistent behavior
5. Allow property assignment and mock configuration

The proxy engine is shared. Each adapter only tells it how to create and recognize its library's mock functions and which of their methods to pass through, and types every mocked function as that library's mock type (`Mock<T>` for Vitest).

The Vitest adapter creates mocks with `vi` from the `vitest` package itself, so `vi.clearAllMocks()`, `vi.resetAllMocks()` and Vitest's `clearMocks` option apply to them like any other `vi.fn()`.

## TypeScript Support

This library is written in TypeScript and provides full type safety:

- Type inference for mocked methods
- Autocomplete for all properties and methods
- Type checking for partial implementations
- Accurate types for nested objects and call results: nothing is typed as a mock unless it is one (see [Type accuracy](docs/type-accuracy.md))

## Documentation

- [Type accuracy](docs/type-accuracy.md): what the types promise, why call results keep their declared types, and what types can't catch
- [Type system deep dive](docs/type-system-deep-dive.md): how the types work, and mocking Kysely (a fluent query builder) directly
- [Runnable examples](docs/examples/), type-checked and run in CI: [when to use `mocked()`](docs/examples/vitest/when-to-use-mocked.test.ts) (also for [`node:test`](docs/examples/node/when-to-use-mocked.test.ts) and [Sinon](docs/examples/sinon/when-to-use-mocked.test.ts)), [type accuracy](docs/examples/vitest/type-accuracy.test.ts), and [mocking Kysely](docs/examples/vitest/kysely.test.ts)

## Development

### Prerequisites

- Node.js
- pnpm

### Commands

```bash
# Install dependencies
pnpm install

# Run tests
pnpm test

# Rebuild the library on file changes
pnpm run dev

# Build the library
pnpm run build

# Type check
pnpm run typecheck
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT © [Jake Klassen](https://github.com/jakeklassen)

## Credits

This library started as a port of the excellent [`@golevelup/ts-jest`](https://github.com/golevelup/nestjs/tree/master/packages/testing/ts-jest) library. Thanks to the original authors for their work!

## Related Projects

- [Vitest](https://vitest.dev/) - Next generation testing framework
- [@golevelup/ts-jest](https://github.com/golevelup/nestjs/tree/master/packages/testing/ts-jest) - The original Jest version
- [@golevelup/ts-vitest](https://github.com/golevelup/nestjs/tree/master/packages/testing/ts-vitest) - golevelup's own Vitest version
