import { inspect } from 'node:util';

import type { Mock } from 'vitest';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import { createMock, mocked } from './vitest';

interface TestInterface {
	someNum: number;
	someBool: boolean;
	optional: string | undefined;
	func: (num: number, str: string) => boolean;
	func2: (entity: TestClass) => void;
	func3: () => Promise<{ prop: number }>;
	nested: {
		someOtherNum: number;
		func4: () => boolean;
	};
}

class TestClass {
	someProperty!: number;

	nested = new NestedTestClass();

	someMethod() {
		return 42;
	}
}

class NestedTestClass {
	someOtherMethod() {
		return 24;
	}
}

describe('Mocks', () => {
	const request = {
		headers: {
			authorization: 'auth',
		},
	};

	describe('passing mocks', () => {
		it('should accept already mocked objects', () => {
			interface HttpArgumentsHost {
				getRequest: () => typeof request | null;
			}

			interface ExecutionContext {
				switchToHttp: () => HttpArgumentsHost;
			}

			// Create a mock of the return value (object type)
			const httpMock = createMock<HttpArgumentsHost>({
				getRequest: () => request,
			});

			// Pass it as the return value of a function
			const mock = createMock<ExecutionContext>({
				switchToHttp: () => httpMock,
			});

			const result = mock.switchToHttp().getRequest();

			expect(result).toBe(request);
			expect(mock.switchToHttp).toHaveBeenCalledTimes(1);
			expect(httpMock.getRequest).toHaveBeenCalledTimes(1);
		});

		it('should accept vi.fn() mocks passed directly as properties', () => {
			interface Service {
				execute: (value: number) => string;
			}

			// Create a vi.fn() mock directly
			const mockFn = vi
				.fn<(value: number) => string>()
				.mockReturnValue('mocked result');

			// Pass the mock function directly as a property
			const service = createMock<Service>({
				execute: mockFn,
			});

			const result = service.execute(42);

			expect(result).toBe('mocked result');
			expect(service.execute).toBe(mockFn); // Should be the same function, not double-wrapped
			expect(mockFn).toHaveBeenCalledTimes(1);
			expect(mockFn).toHaveBeenCalledWith(42);
		});
	});

	describe('user provided', () => {
		it('should convert user provided test object to mocks', () => {
			const request = {
				headers: {
					authorization: 'auth',
				},
			};

			interface ExecutionContext {
				switchToHttp: () => {
					getRequest: () => typeof request;
				};
			}

			const mock = createMock<ExecutionContext>({
				switchToHttp: () => ({
					getRequest: () => request,
				}),
			});

			const result = mock.switchToHttp().getRequest();

			expect(result).toBe(request);
			expect(mock.switchToHttp).toHaveBeenCalledTimes(1);
		});

		it('should work with truthy values properties', () => {
			const mock = createMock<TestInterface>({
				someNum: 1,
				someBool: true,
			});

			expect(mock.someNum).toBe(1);
			expect(mock.someBool).toBe(true);
		});

		it('should work with falsy values properties', () => {
			const mock = createMock<TestInterface>({
				someNum: 0,
				someBool: false,
			});

			expect(mock.someNum).toBe(0);
			expect(mock.someBool).toBe(false);
		});

		it('should work with optional values explicitly returning undefined', () => {
			const mock = createMock<TestInterface>({
				optional: undefined,
			});

			expect(mock.optional).toBe(undefined);
		});

		it('should work with properties and functions', () => {
			const mock = createMock<TestInterface>({
				someNum: 42,
				func: () => false,
			});

			const num = mock.someNum;
			expect(num).toBe(42);

			const funcResult = mock.func(42, '42');
			expect(funcResult).toBe(false);
			expect(mock.func).toHaveBeenCalledTimes(1);
			expect(mock.func).toHaveBeenCalledWith(42, '42');
		});

		it('should allow mocked properties to be reassigned', () => {
			const mock = createMock<TestInterface>();

			mock.someNum = 42;
			expect(mock.someNum).toBe(42);

			mock.someNum = 43;
			expect(mock.someNum).toBe(43);
		});

		it('should match mocked instances', () => {
			const mock = createMock<TestInterface>();
			const mockedInstance = createMock<TestClass>({ someProperty: 42 });

			mock.func2(mockedInstance);
			expect(mock.func2).toHaveBeenCalledWith(mockedInstance);

			expect(mock.func2).not.toHaveBeenCalledWith(42);
			expect(mock.func2).not.toHaveBeenCalledWith('42');
			expect(mock.func2).not.toHaveBeenCalledWith(true);
		});

		it('should work with classes', () => {
			const mock = createMock<TestClass>(undefined, { name: 'TestClass' });

			mock.someMethod.mockReturnValueOnce(42);

			const result = mock.someMethod();
			expect(result).toBe(42);
		});

		it('should work with partial objects and potentially undefined methods', () => {
			type TypeWithOptionalProps = {
				maybe?: () => number;
				another: () => boolean;
			};

			const mock = createMock<TypeWithOptionalProps>();
			mock.maybe?.mockImplementationOnce(() => 42);

			const result = mock.maybe?.();

			expect(result).toBe(42);
		});

		it('should work with promises', async () => {
			type TypeWithPromiseReturningFunctions = {
				doSomethingAsync: () => Promise<number>;
			};

			const mock = createMock<TypeWithPromiseReturningFunctions>({
				doSomethingAsync: async () => 42,
			});

			const result = await mock.doSomethingAsync();
			expect(result).toBe(42);
			expect(mock.doSomethingAsync).toHaveBeenCalledTimes(1);
		});

		it('should work with unknown properties', () => {
			class Base {
				field?: unknown;
			}

			class Test {
				get base(): Base {
					// oxlint-disable-next-line typescript/no-explicit-any -- as any to satisfy Base return type
					return undefined as any;
				}
			}

			const base = createMock<Base>();
			const test = createMock<Test>({
				base,
			});

			expect(test.base).toEqual(base);
		});

		it('should accept mocks returning nullables', async () => {
			interface Test {
				foo(): number | undefined;
			}

			const mock = createMock<Test>();
			mock.foo.mockImplementation(() => {
				return 0;
			});
			expect(mock.foo()).toEqual(0);
			mock.foo.mockImplementation(() => {
				return undefined;
			});
			expect(mock.foo()).toEqual(undefined);
		});

		it('should accept nullable values using mockReturnValueOnce and allow for chaining', async () => {
			interface Test {
				foo(): boolean;
			}
			const serviceMock = createMock<Test>();
			serviceMock.foo
				.mockReturnValueOnce(true)
				.mockReturnValueOnce(false)
				.mockReturnValueOnce(true);

			expect(serviceMock.foo()).toEqual(true);
			expect(serviceMock.foo()).toEqual(false);
			expect(serviceMock.foo()).toEqual(true);
		});

		it('should work with nested properties and functions', () => {
			const mock = createMock<TestInterface>();
			mock.nested.someOtherNum = 99;
			mock.nested.func4.mockReturnValueOnce(true);
			const result = mock.nested.func4();
			expect(mock.nested.someOtherNum).toBe(99);
			expect(result).toBe(true);
		});

		it('should work with classes having nested properties', () => {
			const mock = createMock<TestClass>();
			mock.nested.someOtherMethod.mockReturnValueOnce(99);
			const result = mock.nested.someOtherMethod();
			expect(result).toBe(99);
		});
	});

	describe('auto mocked', () => {
		it('should auto mock functions that are not provided by user', () => {
			interface ExecutionContext {
				switchToHttp: () => {
					getRequest: () => typeof request;
				};
				switchToRpc: () => {
					getContext: () => unknown;
				};
				switchToWs: () => {
					getClient: () => unknown;
				};
			}

			const mock = createMock<ExecutionContext>({
				switchToHttp: () => ({
					getRequest: () => request,
				}),
			});

			const first = mock.switchToRpc();
			const second = mock.switchToRpc();
			const third = mock.switchToWs();

			expect(mock.switchToRpc).toHaveBeenCalledTimes(2);
			expect(mock.switchToWs).toHaveBeenCalledTimes(1);
			expect(first.getContext).toBeDefined();
			expect(second.getContext).toBeDefined();
			expect(third.getClient).toBeDefined();
		});

		it('toString should work', () => {
			const mock = createMock<Record<string, unknown>>();
			expect(mock.toString()).toEqual('[object Object]');
			expect(mock.nested.toString()).toEqual('function () { [native code] }');
		});

		describe('nested partials', () => {
			interface Service {
				repo: { find: (id: number) => number; save: (id: number) => void };
				items: number[];
				when: Date;
			}

			it('should mock nested methods and keep their implementation', () => {
				const mock = createMock<Service>({ repo: { find: (id) => id * 2 } });

				expect(mock.repo.find(2)).toBe(4);
				expect(mock.repo.find).toHaveBeenCalledWith(2);

				mock.repo.find.mockReturnValueOnce(9);
				expect(mock.repo.find(2)).toBe(9);
			});

			it('should auto-mock keys missing from nested partials', () => {
				const mock = createMock<Service>({ repo: { find: () => 1 } });

				mock.repo.save(1);

				expect(mock.repo.save).toHaveBeenCalledWith(1);
				expect(mock.repo).toBe(mock.repo);
			});

			it('should keep existing mocks, class instances and arrays as-is', () => {
				const repo = createMock<Service['repo']>();
				const items = [1, 2];
				const when = new Date(0);
				const mock = createMock<Service>({ repo, items, when });

				expect(mock.repo).toBe(repo);
				expect(mock.items).toBe(items);
				expect(mock.when).toBe(when);
			});

			it('should use frozen values as-is and still auto-mock missing keys', () => {
				// A proxy must return a frozen object's own values unchanged
				const repo = Object.freeze({ find: () => 1 });
				const mock = createMock<{ repo: typeof repo; log: () => void }>(
					Object.freeze({ repo }),
				);

				expect(mock.repo).toBe(repo);
				expect(mock.repo.find()).toBe(1);
				expect(vi.isMockFunction(mock.log)).toBe(true);

				// Reading a frozen method used to throw a proxy invariant TypeError
				const frozenMethod = createMock<{ read: () => number }>(
					Object.freeze({ read: () => 2 }),
				);
				expect(frozenMethod.read()).toBe(2);
			});
		});

		describe('identity and live values', () => {
			it('should give a shared nested object one mock', () => {
				const shared = { read: () => 1 };
				const mock = createMock<{
					a: typeof shared;
					b: typeof shared;
				}>({ a: shared, b: shared });

				mock.a.read.mockReturnValue(9);

				expect(mock.a).toBe(mock.b);
				expect(mock.b.read()).toBe(9);
			});

			it('should keep circular references stable', () => {
				interface Node {
					n: number;
					self: Node;
				}
				const node = { n: 1 } as Node;
				node.self = node;
				const mock = createMock<{ node: Node }>({ node });

				expect(mock.node.self).toBe(mock.node);
				expect(mock.node.self.self).toBe(mock.node);
			});

			it('should read values live, not from a stale cache', () => {
				const partial = { value: 1 };
				const mock = createMock<{ value: number }>(partial);

				expect(mock.value).toBe(1);
				partial.value = 2;
				expect(mock.value).toBe(2);
			});

			it('should not cache a failed write', () => {
				const partial = Object.defineProperty({}, 'value', {
					value: 1,
					writable: false,
					configurable: true,
				}) as { value: number };
				const mock = createMock<{ value: number }>(partial);

				expect(Reflect.set(mock, 'value', 2)).toBe(false);
				expect(mock.value).toBe(1);
			});

			it('should reflect deletes', () => {
				const mock = createMock<{ value?: number }>({ value: 1 });

				delete mock.value;

				expect('value' in mock).toBe(false);
			});

			it('should run getters with the mock as this', () => {
				const mock = createMock<{
					p: { f: () => number; readonly value: number };
				}>({
					p: {
						f: () => 1,
						get value() {
							return this.f();
						},
					},
				});

				mock.p.f.mockReturnValue(2);

				expect(mock.p.value).toBe(2);
			});

			it('should run class-instance methods as the instance (private fields)', () => {
				class Counter {
					#count = 1;
					read() {
						return this.#count;
					}
				}
				const mock = createMock<Counter>(new Counter());

				expect(mock.read()).toBe(1);
				expect(mock.read).toHaveBeenCalledTimes(1);
			});

			it('should keep properties added to auto-mocked values', () => {
				const value = createMock<{ get: () => { value: number } }>().get();

				Object.defineProperty(value, 'value', {
					value: 42,
					configurable: true,
				});

				expect(value.value).toBe(42);
			});

			it('should not deep-mock a function prototype', () => {
				const mock = createMock<{ make: () => void }>();
				const prototype: unknown = Reflect.get(mock.make, 'prototype');

				// The real prototype object: missing keys aren't auto-mocked
				expect(Reflect.get(Object(prototype), 'anything')).toBeUndefined();
			});

			it('should return frozen values as-is, including special keys', () => {
				const then = () => 1;
				const mock = createMock<{ then: () => number }>(
					// oxlint-disable-next-line unicorn/no-thenable -- a real `then` is what this tests
					Object.freeze({ then }),
				);

				expect(Reflect.get(mock, 'then')).toBe(then);
			});
		});

		it('nested properties should equal its partial', () => {
			const mock = createMock<Record<string, unknown>>({ foo: { bar: 1 } });
			expect({ mock }).toEqual({ mock: { foo: { bar: 1 } } });
			expect({ foo: mock.foo }).toEqual({ foo: { bar: 1 } });
		});

		it('nested properties cannot be implicitly casted to string/number', () => {
			// oxlint-disable-next-line typescript/no-explicit-any -- to avoid error on > operator
			const mock = createMock<{ nested: any }>();

			const testFnNumber = () => mock.nested > 0;
			const testFnString = () => `${mock.nested}`;

			expect(testFnNumber).toThrow(Error);
			expect(testFnString).toThrow(Error);
		});

		it('mocked functions returned values can not be implictly casted to string/number', async () => {
			const mock = createMock<TestInterface>();
			const result = await mock.func3();

			const testFnNumber = () => result.prop > 0;
			const testFnString = () => `${result.prop}`;

			expect(testFnNumber).toThrow(Error);
			expect(testFnString).toThrow(Error);
		});

		it('asymmetricMatch should not be set', () => {
			// oxlint-disable-next-line typescript/no-explicit-any -- looseness needed for .nested property
			const mock = createMock<Record<string, any>>();
			expect(mock.asymmetricMatch).toBeUndefined();
			expect(mock.nested.asymmetricMatch).toBeUndefined();
		});

		it('nested properties mocks should be able to set properties and override cache', () => {
			// oxlint-disable-next-line typescript/no-explicit-any -- looseness needed for .nested property
			const mock = createMock<Record<string, any>>();
			const autoMockedFn = mock.nested.f;
			expect(typeof autoMockedFn).toEqual('function');
			const myFn = () => 5;
			mock.nested.f = myFn;
			expect(mock.nested.f === myFn).toBeTruthy();
		});

		it('should allow for mock implementation on automocked properties', () => {
			interface ExecutionContext {
				switchToHttp: () => HttpArgumentsHost;
			}

			interface HttpArgumentsHost {
				getRequest: () => typeof request;
			}

			const executionContextMock = createMock<ExecutionContext>();
			const httpArgsHost = createMock<HttpArgumentsHost>({
				getRequest: () => request,
			});

			executionContextMock.switchToHttp.mockImplementation(() => httpArgsHost);

			const result = executionContextMock.switchToHttp().getRequest();
			expect(result).toBe(request);
			expect(httpArgsHost.getRequest).toHaveBeenCalledTimes(1);
		});

		it('should expose the full Vitest Mock API on automocked functions without wrapping it', () => {
			const mock = createMock<TestInterface>();
			// Derive the API from a real vi.fn() so new Vitest methods fail this
			// test instead of silently being wrapped in another vi.fn().
			const mockApi = Object.keys(vi.fn()).filter(
				(key) => typeof Reflect.get(vi.fn(), key) === 'function',
			);

			expect(mockApi.length).toBeGreaterThan(0);

			for (const key of mockApi) {
				expect(
					vi.isMockFunction(Reflect.get(mock.func, key)),
					`${key} should not be wrapped`,
				).toBe(false);
			}
		});

		it('should support mockThrow and mockThrowOnce on automocked functions', () => {
			const mock = createMock<TestInterface>();

			mock.func.mockThrow(new Error('always'));
			expect(() => mock.func(1, 'a')).toThrow('always');
			expect(() => mock.func(2, 'b')).toThrow('always');

			mock.nested.func4.mockThrowOnce(new Error('once'));
			mock.nested.func4.mockReturnValue(true);
			expect(() => mock.nested.func4()).toThrow('once');
			expect(mock.nested.func4()).toBe(true);
		});

		it('should return the real implementation from getMockImplementation', () => {
			const mock = createMock<TestInterface>();
			const impl = () => true;

			mock.func.mockImplementation(impl);

			expect(mock.func.getMockImplementation()).toBe(impl);
		});

		it('should return the mock itself from chainable Mock API methods', () => {
			const mock = createMock<TestInterface>();

			expect(mock.func.mockReturnValue(true)).toBe(mock.func);
			expect(mock.func.mockReturnValueOnce(false)).toBe(mock.func);
			expect(mock.func.mockImplementation(() => true)).toBe(mock.func);
			expect(mock.func.mockImplementationOnce(() => true)).toBe(mock.func);
			expect(mock.func.mockThrow(new Error())).toBe(mock.func);
			expect(mock.func.mockThrowOnce(new Error())).toBe(mock.func);
			expect(mock.func.mockName('func')).toBe(mock.func);
			expect(mock.func.mockClear()).toBe(mock.func);
			expect(mock.func.mockReset()).toBe(mock.func);
			expect(mock.func3.mockResolvedValue({ prop: 1 })).toBe(mock.func3);
			expect(mock.func3.mockResolvedValueOnce({ prop: 1 })).toBe(mock.func3);
			expect(mock.func3.mockRejectedValue(new Error())).toBe(mock.func3);
			expect(mock.func3.mockRejectedValueOnce(new Error())).toBe(mock.func3);
		});

		it('should keep auto-mocking on functions returned by chained Mock API calls', () => {
			const mock = createMock<{ getUser: () => { id: number } }>();

			const getUser = mock.getUser.mockReturnValueOnce({ id: 1 });

			expect(getUser().id).toBe(1);
			// Once the one-off value is used up, the chained function should still
			// auto-mock its return value instead of returning undefined
			expect(getUser()).toBeDefined();
			expect(getUser().id).toBe(getUser().id);
		});

		it('should not look like a Jasmine spy to jest-style expect', () => {
			// Same duck-typing check jest's `expect` (also used by @japa/expect) runs
			// to decide between `mock.calls` and Jasmine's `calls.all()`
			const isJasmineSpy = (received: unknown) => {
				const calls: unknown = Reflect.get(Object(received), 'calls');

				return (
					calls != null &&
					typeof Reflect.get(Object(calls), 'all') === 'function' &&
					typeof Reflect.get(Object(calls), 'count') === 'function'
				);
			};
			const mock = createMock<TestInterface>();

			expect(isJasmineSpy(mock.func)).toBe(false);
			expect(isJasmineSpy(mock.nested.func4)).toBe(false);
		});

		it('should return a stable reference for Mock API methods', () => {
			const mock = createMock<TestInterface>();

			expect(mock.func.mockReturnValue).toBe(mock.func.mockReturnValue);
		});

		it('should report assertion failures on mocks instead of throwing a TypeError', () => {
			const mock = createMock<TestInterface>();

			expect(() => expect(mock.nested).toEqual({ someOtherNum: 1 })).toThrow(
				/to deeply equal/,
			);
			expect(() => expect(mock.func).toBe(5)).toThrow(/to be 5/);
			expect(() => expect(mock).toBe(5)).toThrow(/to be 5/);
		});

		it('should not auto-mock Symbol.toStringTag but keep real values', () => {
			const mock = createMock<TestInterface>();
			const tagged = createMock<{ [Symbol.toStringTag]: string }>({
				[Symbol.toStringTag]: 'Tagged',
			});

			expect(mock.nested[Symbol.toStringTag as never]).toBeUndefined();
			expect(Object.prototype.toString.call(tagged)).toBe('[object Tagged]');
		});

		it('should respect one-off stubs that return undefined', () => {
			const mock = createMock<{ find: () => { id: number } | undefined }>();

			mock.find.mockReturnValueOnce(undefined);
			mock.find.mockImplementationOnce(() => undefined);

			expect(mock.find()).toBeUndefined();
			expect(mock.find()).toBeUndefined();
			// once both are used up, unstubbed calls auto-mock again
			expect(mock.find()).toBeDefined();
		});

		it('should record the auto-mock an unstubbed call returns', () => {
			const mock = createMock<{ getRepo: () => { find: () => number } }>();

			const repo = mock.getRepo();

			expect(mock.getRepo).toHaveReturnedWith(repo);
			expect(mock.getRepo.mock.results[0]?.value).toBe(repo);
			expect(mock.getRepo()).toBe(repo);
		});

		it('should record strict-mode throws as throws', () => {
			const mock = createMock<{ getRepo: () => number }>({}, { strict: true });

			expect(() => mock.getRepo()).toThrow('without being explicitly stubbed');
			expect(mock.getRepo.mock.results[0]?.type).toBe('throw');
			expect(mock.getRepo).not.toHaveReturned();
		});

		it('should go back to auto-mocking after mockReset', () => {
			const mock = createMock<{ getRepo: () => { find: () => number } }>();

			mock.getRepo.mockReturnValue({ find: () => 1 });
			mock.getRepo.mockReset();

			expect(vi.isMockFunction(mock.getRepo().find)).toBe(true);
		});

		it('should not auto-mock util.inspect.custom', () => {
			const mock = createMock<TestInterface>();

			expect(mock.nested[inspect.custom as never]).toBeUndefined();
			expect(() => inspect(mock.nested)).not.toThrow();
		});

		it('should automock promises so that they are awaitable', async () => {
			type TypeWithPromiseReturningFunctions = {
				doSomethingAsync: () => Promise<number>;
			};

			const mock = createMock<TypeWithPromiseReturningFunctions>();

			const result = await mock.doSomethingAsync();
			expect(result).toBeDefined();
			expect(mock.doSomethingAsync).toHaveBeenCalledTimes(1);
		});

		it('should automock objects returned from automocks', () => {
			interface ExecutionContext {
				switchToHttp: () => {
					getRequest: () => typeof request;
				};
			}

			const mock = createMock<ExecutionContext>();

			mocked(mock.switchToHttp()).getRequest.mockImplementation(() => request);

			const request1 = mock.switchToHttp().getRequest();
			const request2 = mock.switchToHttp().getRequest();
			expect(request1).toBe(request);
			expect(request2).toBe(request);

			expect(mock.switchToHttp).toHaveBeenCalledTimes(3);
			expect(mock.switchToHttp().getRequest).toHaveBeenCalledTimes(2);
		});

		it('should automock objects returned from automocks recursively', () => {
			interface One {
				getNumber: () => number;
			}

			interface Two {
				getOne: () => One;
			}

			interface Three {
				getTwo: () => Two;
			}

			const mock = createMock<Three>();

			mocked(mocked(mock.getTwo()).getOne()).getNumber.mockReturnValueOnce(42);

			const result = mock.getTwo().getOne().getNumber();

			expect(result).toBe(42);
		});

		describe('constructor', () => {
			it('should have constructor defined', () => {
				class Service {}

				const mock = createMock<Service>();

				expect(mock.constructor).toBeDefined();
			});

			it('should have the same constructor defined', () => {
				class Service {}

				const mock = createMock<Service>();

				expect(mock.constructor).toEqual(mock.constructor);
			});

			it('should allow mocks to be equal', () => {
				class Service {}

				const comparable = createMock<Service>();

				expect([comparable]).toEqual([comparable]);
			});
		});

		describe('strict mode', () => {
			it('should throw error when calling unstubbed method in strict mode', () => {
				const mock = createMock<TestInterface>({}, { strict: true });

				expect(() => mock.func(1, 'test')).toThrow(
					'Method mock.func was called without being explicitly stubbed',
				);

				mock.func.mockReturnValue(true);
				expect(mock.func(1, 'test')).toBe(true);
			});

			it('should not throw for one-off stubs that return undefined in strict mode', () => {
				const mock = createMock<{ log: () => void }>({}, { strict: true });

				mock.log.mockImplementationOnce(() => undefined);

				expect(() => mock.log()).not.toThrow();
				expect(() => mock.log()).toThrow(
					'Method mock.log was called without being explicitly stubbed',
				);
			});
		});
	});

	describe('type inference', () => {
		it('should reject wrong arguments and keep implementation parameter types', () => {
			const mock = createMock<{ get: (id: number) => string }>();

			// @ts-expect-error wrong argument type
			mock.get('wrong');
			// @ts-expect-error too many arguments
			mock.get(1, 2);

			mock.get.mockImplementation((id) => {
				expectTypeOf(id).toEqualTypeOf<number>();

				return String(id);
			});
			expectTypeOf(mock.get).parameters.toEqualTypeOf<[id: number]>();
		});

		it('should type functions returned from calls as their declared type', async () => {
			const mock = createMock<{
				factory: () => (id: number) => string;
				load: () => Promise<(id: number) => string>;
			}>();

			expectTypeOf(mock.factory()).toEqualTypeOf<(id: number) => string>();
			expectTypeOf(mock.load()).toEqualTypeOf<
				Promise<(id: number) => string>
			>();

			const made = mocked(mock.factory());
			made.mockReturnValue('made');
			const loaded = mocked(await mock.load());
			loaded.mockReturnValue('loaded');

			expect(made(1)).toBe('made');
			expect(loaded(1)).toBe('loaded');
			expectTypeOf(made).parameters.toEqualTypeOf<[id: number]>();
			expectTypeOf(made).toExtend<Mock>();
			// @ts-expect-error wrong argument type
			made('wrong');
		});

		it('should keep overloads and generics of mocked methods', () => {
			interface Store {
				get<T>(key: string): T;
				find(id: number): string;
				find(name: string): string[];
			}
			const mock = createMock<Store>();

			expectTypeOf(mock.get<number>).returns.toEqualTypeOf<number>();
			expectTypeOf(mock.find(1)).toEqualTypeOf<string>();
			expectTypeOf(mock.find('a')).toEqualTypeOf<string[]>();

			// The mock API is Vitest's Mock<T>, typed by the last overload
			mock.find.mockReturnValue(['a']);
			expect(mock.find('a')).toEqual(['a']);
			expect(mock.find).toHaveBeenCalledWith('a');
		});

		it('should be assignable to classes with private members', () => {
			class Db {
				#connection = 1;
				private secret = 2;

				query(sql: string): number {
					return sql.length + this.#connection + this.secret;
				}
			}
			const run = (db: Db) => db.query('select 1');
			const mock = createMock<{ db: Db }>();

			mock.db.query.mockReturnValue(3);

			// Only a Db instance satisfies `#connection`/`private`: the mock is typed as one
			expect(run(mock.db)).toBe(3);
			expect(run(createMock<Db>())).toBeTypeOf('function');
			expectTypeOf(mock.db).toExtend<Db>();
		});

		it('should accept implementations that return nothing', async () => {
			interface Mailer {
				send: (to: string) => Promise<void>;
			}
			interface Service {
				log: (message: string) => void;
				save: () => Promise<void>;
				getMailer: () => Mailer;
				done: void;
			}
			const mailer: Mailer = { send: async () => {} };

			const mock = createMock<Service>({
				log: () => {},
				save: async () => {},
				getMailer: () => mailer,
			});
			createMock<Service>({ getMailer: () => ({ send: async () => {} }) });

			mock.log('hi');
			await mock.save();

			expect(mock.getMailer()).toBe(mailer);
			expect(mock.log).toHaveBeenCalledWith('hi');
			expectTypeOf(mock.done).toEqualTypeOf<void>();
		});

		it('should keep members that are only null or undefined as they are', () => {
			const mock = createMock<{ none: null; missing: undefined }>({
				none: null,
				missing: undefined,
			});

			expectTypeOf(mock.none).toEqualTypeOf<null>();
			expectTypeOf(mock.missing).toEqualTypeOf<undefined>();
		});

		it('should mock the properties of callable values', () => {
			type Cancellable = (() => number) & { cancel: () => void };
			const mock = createMock<{
				start: () => Cancellable;
				current: Cancellable;
			}>();

			const started = mocked(mock.start());
			started.cancel.mockReturnValue(undefined);
			started.cancel();

			expect(started.cancel).toHaveBeenCalledTimes(1);
			expectTypeOf(started.cancel).toExtend<Mock>();
			expectTypeOf(mock.current.cancel).toExtend<Mock>();
		});

		it('should keep arrays and built-in classes as their real types', () => {
			interface Report {
				items: readonly number[];
				when: Date;
				tags: Set<string>;
			}
			const mock = createMock<Report>({
				items: [1],
				when: new Date(0),
				tags: new Set(),
			});

			const report: Report = mock;

			expect(report.items).toEqual([1]);
			expectTypeOf(mock.items).toEqualTypeOf<readonly number[]>();
			expectTypeOf(mock.when).toEqualTypeOf<Date>();
		});

		it('should keep null on nullable members', () => {
			const mock = createMock<{
				read: ((id: number) => string) | null;
				config: { port: number } | null;
			}>({ read: null, config: null });

			// Type-level only (never called): both may be null
			// @ts-expect-error read may be null
			const unsafeRead = () => mock.read(1);
			// @ts-expect-error config may be null
			const unsafePort = () => mock.config.port;
			void [unsafeRead, unsafePort];

			expect(mock.read?.(1)).toBeUndefined();
			expect(mock.config?.port).toBeUndefined();
			expectTypeOf(mock.read).toExtend<Mock | null>();
		});

		it('should check partials at every level', () => {
			// Type-level only (never called)
			const unsafe = () => {
				// @ts-expect-error a nested method can't be an object
				createMock<{ repo: { find: () => number } }>({ repo: { find: {} } });
				// @ts-expect-error a returned function can't be a number
				createMock<{ make: () => () => number }>({ make: () => 42 });
				createMock<{ load: () => Promise<{ n: number }> }>({
					// @ts-expect-error a Promise-returning method can't return a plain object
					load: () => ({}),
				});
			};
			void unsafe;

			createMock<{ repo: { find: () => number; save: () => void } }>({
				repo: { find: () => 1 },
			});
			createMock<{ load: () => Promise<{ n: number; label: string }> }>({
				load: async () => ({ n: 1 }),
			});
			createMock<{ items: { id: number; name: string }[] }>({
				items: [{ id: 1 }],
			});
		});

		it('should reject partials that are not implementations or mocks', () => {
			interface Reader {
				read: (id: number) => string;
				maybe?: (id: number) => string;
				nullable: ((id: number) => string) | null;
			}

			// @ts-expect-error a number is not an implementation
			createMock<Reader>({ read: 123 });
			// @ts-expect-error a string is not an implementation
			createMock<Reader>({ maybe: 'x' });

			createMock<Reader>({
				read: (id) => String(id),
				maybe: undefined,
				nullable: null,
			});
			createMock<Reader>({ read: vi.fn(), maybe: createMock<Reader>().read });
		});

		it('should type call results as declared, and mocked() as deep mocks', () => {
			interface ExecutionContext {
				switchToHttp: () => {
					getRequest: () => { headers: { authorization: string } };
				};
			}

			const mock = createMock<ExecutionContext>();

			// switchToHttp() returns its declared type: it may have been stubbed
			expectTypeOf(mock.switchToHttp()).toEqualTypeOf<
				ReturnType<ExecutionContext['switchToHttp']>
			>();

			// mocked() types it as a deep mock
			const httpContext = mocked(mock.switchToHttp());
			expectTypeOf(httpContext).toExtend<
				ReturnType<ExecutionContext['switchToHttp']>
			>();
			expectTypeOf(httpContext).toHaveProperty('getRequest');

			// Test that getRequest is a Mock function
			expectTypeOf(httpContext.getRequest).toExtend<Mock>();
			expectTypeOf(httpContext.getRequest).toHaveProperty('mockImplementation');

			// Test that we can call mockImplementation without type errors
			expectTypeOf(httpContext.getRequest.mockImplementation).toBeFunction();
			expectTypeOf(httpContext.getRequest.mockReturnValue).toBeFunction();
		});

		it('should properly type nested mocked function calls', () => {
			interface One {
				getNumber: () => number;
			}

			interface Two {
				getOne: () => One;
			}

			interface Three {
				getTwo: () => Two;
			}

			const mock = createMock<Three>();

			// Test nested calls are properly typed
			const two = mocked(mock.getTwo());
			expectTypeOf(two).toExtend<Two>();
			expectTypeOf(two).toHaveProperty('getOne');

			const one = mocked(two.getOne());
			expectTypeOf(one).toExtend<One>();
			expectTypeOf(one).toHaveProperty('getNumber');

			// Test getNumber is a Mock
			expectTypeOf(one.getNumber).toExtend<Mock>();
			expectTypeOf(one.getNumber).toHaveProperty('mockReturnValueOnce');

			// Without mocked(), chained calls keep their declared types
			expectTypeOf(mock.getTwo().getOne().getNumber).toEqualTypeOf<
				() => number
			>();
		});

		it('should properly type optional functions', () => {
			interface TypeWithOptionalFunction {
				maybe?: () => number;
				required: () => string;
			}

			const mock = createMock<TypeWithOptionalFunction>();

			// Optional function should have mockReturnValueOnce when present
			if (mock.maybe) {
				expectTypeOf(mock.maybe).toExtend<Mock>();
				expectTypeOf(mock.maybe).toHaveProperty('mockReturnValueOnce');
			}

			// Required function should be a Mock
			expectTypeOf(mock.required).toExtend<Mock>();
			expectTypeOf(mock.required).toHaveProperty('mockReturnValue');
		});

		it('should properly type Record<string, unknown>', () => {
			const mock = createMock<Record<string, unknown>>();

			// Properties should be any (for proxy support)
			expectTypeOf(mock.nested).toBeAny();
			expectTypeOf(mock.anything).toBeAny();
		});

		it('should preserve primitive types', () => {
			interface WithPrimitives {
				num: number;
				str: string;
				bool: boolean;
			}

			const mock = createMock<WithPrimitives>();

			// Primitives should keep their types
			expectTypeOf(mock.num).toBeNumber();
			expectTypeOf(mock.str).toBeString();
			expectTypeOf(mock.bool).toBeBoolean();
		});

		it('should properly type Promise return values', async () => {
			interface WithPromise {
				fetchData: () => Promise<{ id: number; name: string }>;
				fetchUser: () => Promise<{ profile: { avatar: string } }>;
			}

			const mock = createMock<WithPromise>();

			// Promise-returning function should be a Mock
			expectTypeOf(mock.fetchData).toExtend<Mock>();

			// Awaited result should have correct type
			const data = await mock.fetchData();
			expectTypeOf(data).toHaveProperty('id');
			expectTypeOf(data).toHaveProperty('name');

			// Nested object in Promise should also be typed
			const user = await mock.fetchUser();
			expectTypeOf(user).toHaveProperty('profile');
			expectTypeOf(user.profile).toHaveProperty('avatar');
		});
	});

	describe('depth boundary regression', () => {
		// DefaultDepth = [1,1,1,1,1] (length 5). Each nested object property decrements it;
		// calls don't, because they return their declared type.
		//
		// Boundary behavior:
		//   D >= 2: MockedFunctionWithDepth uses full typing (Parameters<T>, Mock<T>)
		//   D = 1:  MockedFunctionWithDepth falls back to permissive ((...args: any[]) => any) & Mock
		//   D = 0:  DeepMockedWithDepth returns `any` entirely

		interface Level5 {
			value: number;
			run: () => number;
		}
		interface Level4 {
			value: number;
			run: () => number;
			child: Level5;
		}
		interface Level3 {
			value: number;
			run: () => number;
			child: Level4;
		}
		interface Level2 {
			value: number;
			run: () => number;
			child: Level3;
		}
		interface Level1 {
			value: number;
			run: () => number;
			child: Level2;
		}
		interface Root {
			value: number;
			run: () => number;
			child: Level1;
			next: () => Root;
		}

		it('should be fully typed through 4 levels of nested properties', () => {
			const mock = createMock<Root>();

			// D = 5 down to D = 2: fully typed
			expectTypeOf(mock.run).returns.toBeNumber();
			expectTypeOf(mock.child.run).returns.toBeNumber();
			expectTypeOf(mock.child.child.run).returns.toBeNumber();
			expectTypeOf(mock.child.child.child.run).returns.toBeNumber();
			expectTypeOf(mock.child.child.child.run).toExtend<Mock>();
		});

		it('should degrade to permissive/any at depth boundary', () => {
			const mock = createMock<Root>();

			// D = 1: functions are permissive, still Mock, but return any
			expectTypeOf(mock.child.child.child.child.run()).toBeAny();
			expectTypeOf(mock.child.child.child.child.run).toExtend<Mock>();
			// D = 0: any
			expectTypeOf(mock.child.child.child.child.child).toBeAny();
		});

		it('should preserve primitives at all depths including near boundary', () => {
			const mock = createMock<Root>();

			expectTypeOf(mock.value).toBeNumber();
			expectTypeOf(mock.child.value).toBeNumber();
			expectTypeOf(mock.child.child.value).toBeNumber();
			expectTypeOf(mock.child.child.child.value).toBeNumber();
			expectTypeOf(mock.child.child.child.child.value).toBeNumber();
		});

		it('should not spend depth on calls', () => {
			const mock = createMock<Root>();

			expectTypeOf(
				mock.next().next().next().next().next(),
			).toEqualTypeOf<Root>();
			// mocked() starts a fresh depth budget
			expectTypeOf(
				mocked(mock.next().next().next().next().next()).run,
			).toExtend<Mock<() => number>>();
		});
	});
});
