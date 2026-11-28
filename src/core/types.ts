// oxlint-disable-next-line typescript/no-explicit-any -- matches any function signature
export type AnyFunction = (...args: any[]) => any;

/**
 * Describes how a mock library types a mocked function, so the core types can be
 * written once and reused by every adapter.
 *
 * TypeScript can't pass a generic type such as `Mock` around as a parameter, so each
 * adapter extends this interface and computes `mock` from `this['fn']`:
 *
 * ```ts
 * interface VitestMockKind extends MockKind {
 *   readonly mock: this['fn'] extends AnyFunction ? Mock<this['fn']> : never;
 * }
 * ```
 *
 * `fn` must stay `unknown` here: `MockOf` intersects it with the real function type,
 * and a function-typed base would add its own permissive `(...args: any[]) => any`
 * signature to every mocked function.
 */
export interface MockKind {
	readonly fn: unknown;
	readonly mock: unknown;
}

/** The mock type an adapter's library uses for a function of type `F`. */
export type MockOf<K extends MockKind, F extends AnyFunction> = (K & {
	readonly fn: F;
})['mock'];

/**
 * What a partial may supply for a value of type `V`, checked at every level:
 * - a function: an implementation (whose return value is checked the same way) or an
 *   existing mock of it (mock composition)
 * - a Promise: a Promise of a valid value
 * - an array: an array of valid elements; other built-ins: the real thing
 * - an object: a partial of it (recursively), or an existing mock of it
 * - `null`/`undefined` where `V` allows them; anything else: a `V`
 */
type PartialValue<V, M extends MockKind> =
	IsAny<V> extends true
		? V
		: IsUnknown<V> extends true
			? V
			: IsOnlyNullish<V> extends true
				? V
				: NonNullable<V> extends (...args: infer A) => infer U
					? | ((...args: A) => PartialValue<U, M>)
						| (NonNullable<V> & MockOf<M, NonNullable<V>>)
						| Nullish<V>
					: NonNullable<V> extends Promise<infer P>
						? Promise<PartialValue<P, M>> | Nullish<V>
						: NonNullable<V> extends Array<infer E>
							? Array<PartialValue<E, M>> | Nullish<V>
							: NonNullable<V> extends ReadonlyArray<infer E>
								? ReadonlyArray<PartialValue<E, M>> | Nullish<V>
								: NonNullable<V> extends Unmocked
									? V
									: NonNullable<V> extends object
										? | PartialFuncReturn<NonNullable<V>, M>
											| DeepMocked<NonNullable<V>, M>
											| Nullish<V>
										: V;

/**
 * Type for the partial object passed to createMock. All properties are optional, and
 * every supplied value is checked recursively (see `PartialValue`): functions as
 * implementations or existing mocks, nested objects as partials or existing mocks.
 */
export type PartialFuncReturn<T, M extends MockKind> = {
	[K in keyof T]?: PartialValue<T[K], M>;
};

/**
 * Helper to detect if a type is exactly `unknown` (not `any` or other types).
 *
 * Logic breakdown:
 * - `unknown extends T` is true for both `unknown` and `any`
 * - `T extends {}` is true for `any` but false for `unknown`
 * - Therefore: if `unknown extends T` is true AND `T extends {}` is false, then T is `unknown`
 *
 * This is needed because Record<string, unknown> properties should become `any` for
 * proxy support, while concrete types should maintain their proper types.
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- {} intentionally used to detect unknown type
type IsUnknown<T> = unknown extends T ? (T extends {} ? false : true) : false;

/** Detects `any`: only `any` makes `1 & T` something `0` is assignable to. */
type IsAny<T> = 0 extends 1 & T ? true : false;

/** The `null` and `undefined` members of `T`, kept on mocked members so narrowing stays required. */
type Nullish<T> = Extract<T, null | undefined>;

/**
 * Whether `T` is nothing but `null`, `undefined` and/or `void`. `void` needs its own
 * check: `NonNullable<void>` is `void & {}`, which would otherwise pass as an object
 * (and demand a partial of `void` from an implementation returning nothing).
 */
type IsOnlyNullish<T> = [NonNullable<T>] extends [never]
	? true
	: [T] extends [void]
		? true
		: false;

/**
 * Built-in classes the runtime never deep-mocks (it only wraps plain objects), so their
 * members keep their real types. Mapping them would also break assignability: arrays,
 * for one, have overloaded methods that a mapped mock can't reproduce.
 */
type Unmocked =
	| ReadonlyArray<unknown>
	| Date
	| RegExp
	| Error
	| Map<unknown, unknown>
	| Set<unknown>
	| WeakMap<WeakKey, unknown>
	| WeakSet<WeakKey>;

/**
 * Tuple type used to track recursion depth in DeepMocked.
 * Each level decrements by removing an element from the tuple.
 */
type DecrementDepth<D extends number[]> = D extends [unknown, ...infer Rest]
	? Rest extends number[]
		? Rest
		: []
	: [];

/**
 * Default recursion depth for DeepMocked (5 levels deep).
 * This allows good typing for most use cases while preventing TypeScript
 * from exploding on extremely complex recursive types like Kysely.
 */
type DefaultDepth = [1, 1, 1, 1, 1];

/**
 * Helper type for mocked functions with depth-aware typing.
 *
 * The function's own type `T`, intersected with the library's mock type: calls keep
 * every overload and generic of `T` and return its declared return type, never a mock
 * (a call returns an auto-mock only when it wasn't provided, and a type can't know
 * that). Use `mocked()` to reach into an auto-mocked result; it checks at runtime.
 *
 * At deeper depths (approaching 0): Falls back to permissive typing to bound the cost
 * of very deeply nested types.
 */
type MockedFunctionWithDepth<
	T extends AnyFunction,
	D extends number[],
	M extends MockKind,
> = D['length'] extends 0 | 1
	? // At depth 0-1: use permissive typing to avoid complexity explosion
		// oxlint-disable-next-line typescript/no-explicit-any -- permissive fallback for deep nesting
		((...args: any[]) => any) & MockOf<M, AnyFunction>
	: // At higher depths: the real signature(s), plus the library's mock API
		T & MockOf<M, T>;

/**
 * What `mocked()` returns for a value of type `T`. Unlike a property value, it can
 * itself be a function (an unstubbed call returns an auto-mocked function), so a
 * function type is mocked rather than mapped to `{}`.
 */
type DeepMockedValue<T, D extends number[], M extends MockKind> =
	IsAny<T> extends true
		? T
		: D extends []
			? // oxlint-disable-next-line typescript/no-explicit-any -- fallback for exhausted depth
				any
			: T extends AnyFunction
				? MockedCallable<T, D, M>
				: DeepMockedWithDepth<T, D, M>;

/**
 * A mocked function plus mocks of any properties its type declares (e.g. a returned
 * `fn & { cancel(): void }`). Plain function types declare none, so this is just the
 * mocked function for them.
 */
type MockedCallable<
	T extends AnyFunction,
	D extends number[],
	M extends MockKind,
> = MockedFunctionWithDepth<T, D, M> &
	DeepMockedWithDepth<T, DecrementDepth<D>, M>;

/**
 * Properties that should be excluded from mocking to prevent interference
 * with JavaScript runtime behavior (e.g., Promise detection). Auto-mocks read
 * `catch`/`finally` as undefined, so calling them on an unstubbed async call's result
 * fails loudly instead of silently never running the handler.
 */
type ExcludedMockProperties = 'then' | 'catch' | 'finally' | 'asymmetricMatch';

/**
 * `T` itself when `T` is nominal: a class with `private`/`#private` members, which only
 * an instance of that class is assignable to. A mapped type can't copy those members,
 * so without this a mock of such a class couldn't be passed where the class is expected.
 * `unknown` (no-op in an intersection) for everything else.
 */
type Nominal<T> = T extends AnyFunction
	? unknown
	: { [K in keyof T]: T[K] } extends T
		? unknown
		: T;

/**
 * Depth-limited version of DeepMocked that stops recursing when depth reaches 0.
 * When depth is exhausted, returns `any` to allow continued chaining without
 * type errors. Only nested properties use up depth; calls return declared types.
 *
 * Special handling:
 * - Promises (as passed to `mocked()`): Promise<DeepMocked<T>> instead of deeply mocking
 *   Promise itself. Promise-typed properties keep their declared type, like call results.
 * - Excludes 'then', 'catch', 'finally' and 'asymmetricMatch' to prevent interference
 *   with runtime behavior
 */
type DeepMockedWithDepth<
	T,
	D extends number[],
	M extends MockKind,
> = D extends []
	? // oxlint-disable-next-line typescript/no-explicit-any -- fallback for exhausted depth - enables chaining on complex types
		any
	: // Handle Promise specially - don't mock the Promise, mock its resolved value
		T extends Promise<infer U>
		? Promise<DeepMockedValue<U, DecrementDepth<D>, M>>
		: {
				[
					K in keyof T as K extends ExcludedMockProperties ? never : K
				]: IsUnknown<T[K]> extends true
					? // oxlint-disable-next-line typescript/no-explicit-any -- unknown types become any for proxy support
						any
					: IsOnlyNullish<T[K]> extends true
						? T[K]
						: NonNullable<T[K]> extends AnyFunction
							? MockedCallable<NonNullable<T[K]>, D, M> | Nullish<T[K]>
							: NonNullable<T[K]> extends Unmocked | Promise<unknown>
								? T[K]
								: NonNullable<T[K]> extends object
									? | DeepMockedWithDepth<
												NonNullable<T[K]>,
												DecrementDepth<D>,
												M
										  >
										| Nullish<T[K]>
									: T[K];
			} & Nominal<T>;

/**
 * Recursively transforms a type into a deeply mocked version, using the mock type
 * of the adapter's library (`M`) for every function.
 * Each property is handled based on its type:
 *
 * 1. Unknown types (e.g., Record<string, unknown>):
 *    - Become `any` to support dynamic proxy access
 *    - Enables `mock.anything.nested.deeply` without type errors
 *
 * 2. Functions:
 *    - Typed as the library's mock type, so its Mock API is available
 *    - Calls return the declared return type: a stubbed call returns your value, which
 *      isn't a mock. `mocked(mock.getRepo())` reaches into an unstubbed call's auto-mock.
 *    - Optional and nullable functions keep `undefined`/`null`, so narrowing stays required
 *
 * 3. Objects:
 *    - Recursively transformed to DeepMocked (up to depth limit)
 *    - Optional and nullable objects keep `undefined`/`null`
 *    - Example: `mock.nested.property` is also deeply mocked
 *
 * 4. Primitives (string, number, boolean, etc.):
 *    - Left as-is since they can't have nested properties
 *
 * The depth limit (default 5 levels) prevents TypeScript from exploding
 * on complex recursive types like Kysely query builders.
 */
export type DeepMocked<T, M extends MockKind> = DeepMockedWithDepth<
	T,
	DefaultDepth,
	M
>;

export type MockOptions = {
	/** Debug name for the mock, used in error messages (default: 'mock') */
	name?: string;
	/** If true, throws errors when calling unstubbed methods (default: false) */
	strict?: boolean;
};

/**
 * What `mocked(value)` returns: `value` typed as a deep mock. It throws unless `value`
 * is really a mock, so this never adds a `null`/`undefined` case.
 */
export type Mocked<T, M extends MockKind> = DeepMockedValue<
	NonNullable<T>,
	DefaultDepth,
	M
>;

/** Signature of the `mocked` function every adapter exports. */
export type MockedHelper<M extends MockKind> = <T>(value: T) => Mocked<T, M>;

/** Signature of the `createMock` function every adapter exports. */
export type CreateMock<M extends MockKind> = <T extends object>(
	partial?: PartialFuncReturn<T, M>,
	options?: MockOptions,
) => DeepMocked<T, M>;
