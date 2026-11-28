import { mock, type MockFunctionContext } from 'node:test';

import {
	createMockedHelper,
	createMockFactory,
	type MockAdapter,
} from './core/create-mock';
import type {
	AnyFunction,
	DeepMocked as CoreDeepMocked,
	Mocked as CoreMocked,
	MockKind,
	MockOptions,
	PartialFuncReturn as CorePartialFuncReturn,
} from './core/types';

export type { MockOptions };

/**
 * Gives every mocked function `node:test`'s `.mock` context. Internal: not part of the
 * public API.
 *
 * Deliberately not `node:test`'s `Mock<F>`, which is `F & { mock }`: re-intersecting the
 * original `F` lets its own signatures (and overloads) win over the deeply mocked one,
 * so return values would lose their mocks.
 */
interface NodeMockKind extends MockKind {
	readonly mock: this['fn'] extends infer F extends AnyFunction
		? { mock: MockFunctionContext<F> }
		: never;
}

/**
 * A deeply mocked `T`: every function is a `node:test` mock (with its `.mock`
 * context), and nested objects are deeply mocked too (up to 5
 * levels). Calls return their declared type: see `mocked()`.
 */
export type DeepMocked<T> = CoreDeepMocked<T, NodeMockKind>;

/** The partial implementation accepted by `createMock<T>()`. */
export type PartialFuncReturn<T> = CorePartialFuncReturn<T, NodeMockKind>;

/**
 * `node:test` keeps its whole Mock API on `fn.mock` (`calls`, `callCount()`,
 * `mockImplementation()`, `restore()`, ...), so that is the only key passed through.
 */
const apiKeys: ReadonlySet<string> = new Set(['mock']);

const nodeAdapter: MockAdapter = {
	// mock.fn() proxies the function it is given and answers `.mock` itself, which breaks
	// on functions that already have a non-configurable `mock` (a Vitest mock, for one).
	// A fresh wrapper avoids handing it the user's function. It forwards `new` as a
	// construction, so constructors keep `new.target` and `instanceof`.
	fn: (implementation) =>
		mock.fn(function (this: unknown, ...args: unknown[]): unknown {
			return new.target
				? Reflect.construct(implementation, args)
				: Reflect.apply(implementation, this, args);
		}),
	isMock: (value) => {
		if (typeof value !== 'function') {
			return false;
		}

		const context: unknown = Reflect.get(value, 'mock');

		return (
			typeof context === 'object' &&
			context !== null &&
			typeof Reflect.get(context, 'callCount') === 'function' &&
			typeof Reflect.get(context, 'mockImplementation') === 'function'
		);
	},
	apiKeys,
};

/**
 * Creates a deep mock of the specified type with `node:test`'s `mock.fn()`.
 *
 * Features:
 * - All properties and methods are automatically mocked
 * - Nested properties are also deeply mocked (e.g., `mock.user.address.city`)
 * - Unstubbed calls return auto-mocks (awaitable); calls are typed by their declared
 *   return type, so use `mocked()` to reach into an unstubbed call's auto-mock
 * - Supports mock composition: pass existing mocks as partial values
 * - All functions are `node:test` mocks: configure and inspect them through `.mock`
 *
 * Mocks are created on the global `mock` tracker from `node:test`, so
 * `mock.restoreAll()` and `mock.reset()` apply to them.
 *
 * @param partial - Optional object with pre-defined properties/implementations
 * @param options - Optional configuration (name, strict mode)
 * @returns A deeply mocked version of T
 *
 * @example
 * ```typescript
 * import assert from 'node:assert/strict';
 * import { test } from 'node:test';
 * import { createMock } from 'deepmocked/node';
 *
 * interface UserService {
 *   getUser: (id: number) => Promise<{ name: string }>;
 * }
 *
 * test('gets a user', async () => {
 *   const users = createMock<UserService>();
 *   users.getUser.mock.mockImplementation(async () => ({ name: 'Ada' }));
 *
 *   assert.equal((await users.getUser(1)).name, 'Ada');
 *   assert.deepEqual(users.getUser.mock.calls[0].arguments, [1]);
 * });
 * ```
 */
export const createMock: <T extends object>(
	partial?: PartialFuncReturn<T>,
	options?: MockOptions,
) => DeepMocked<T> = createMockFactory<NodeMockKind>(nodeAdapter);

/**
 * Types `value` as a deep mock, after checking at runtime that it is one.
 *
 * Calls on a mock return their declared type, because a stubbed call returns your own
 * value, not a mock. When a call wasn't stubbed it returns an auto-mock; `mocked()`
 * gives you its `node:test` mock API back, and throws if the value isn't a mock after all.
 *
 * @example
 * ```typescript
 * const ctx = createMock<ExecutionContext>();
 * mocked(ctx.switchToHttp()).getRequest.mock.mockImplementation(() => request);
 * ```
 */
export const mocked: <T>(value: T) => CoreMocked<T, NodeMockKind> =
	createMockedHelper<NodeMockKind>(nodeAdapter);
