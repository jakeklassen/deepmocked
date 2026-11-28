// What the types promise, and what they can't. Explained in docs/type-accuracy.md.
//
// Lines marked @ts-expect-error are mistakes the types catch (in 0.4.0 they compiled and
// crashed at runtime). Lines wrapped in a never-called `unsafe` function are type-level
// only. Everything else runs.
import { createMock, mocked } from 'deepmocked/vitest';
import { describe, expect, expectTypeOf, it } from 'vitest';

interface User {
	name: string;
	email: string;
	greet: () => string;
}

interface Repo {
	find: (id: number) => User | undefined;
}

interface Svc {
	make: () => () => number;
	getRepo: () => Repo;
	getUser: (id: number) => Promise<User>;
	repo: Repo;
}

const ada: User = { name: 'Ada', email: 'ada@example.com', greet: () => 'hi' };

describe('the mock itself: its methods and nested properties are mocks', () => {
	it('partials are checked against Svc, and methods are mocks', async () => {
		const m = createMock<Svc>({ getUser: async () => ada });

		// Supplied or not, every method really is a vi.fn(): these types are true
		m.getUser.mockResolvedValueOnce(ada);
		expect(await m.getUser(1)).toBe(ada);
		expect(m.getUser.mock.calls).toEqual([[1]]);

		// Nested properties really are mocks too
		m.repo.find.mockReturnValue(ada);
		expect(m.repo.find(1)).toBe(ada);

		// Type-level only (never called)
		const unsafe = () => {
			// @ts-expect-error the partial is still checked against Svc
			createMock<Svc>({ getUser: async () => 'not a user' });
		};
		void unsafe;
	});
});

describe('call results are typed as declared, not as mocks', () => {
	it('a function returned by a partial is typed as a plain function', () => {
		const m = createMock<Svc>({ make: () => () => 1 });

		expectTypeOf(m.make()).toEqualTypeOf<() => number>();

		// Type-level only (never called)
		const unsafe = () => {
			// @ts-expect-error make() returned your plain () => number, which has no .mock
			void m.make().mock;
		};
		void unsafe;

		// If you guess wrong with mocked(), it fails loudly with a clear message
		expect(() => mocked(m.make())).toThrow(
			/mocked\(\) expects a mock, but received a function that isn't a mock/,
		);
	});

	it('values from mockReturnValue / mockResolvedValue are typed as declared', async () => {
		const m = createMock<Svc>();
		m.getRepo.mockReturnValue({ find: () => ada });
		m.getUser.mockResolvedValue(ada);

		const user = await m.getUser(1);
		expectTypeOf(user).toEqualTypeOf<User>();

		// Type-level only (never called)
		const unsafe = () => {
			// @ts-expect-error getRepo() returns the object you provided, not a mock
			m.getRepo().find.mockReturnValue(undefined);
			// @ts-expect-error getUser() resolves to the User you provided, not a mock
			void user.greet.mock;
		};
		void unsafe;
	});

	it('providing a value later in a test cannot make a type wrong', () => {
		const m = createMock<Svc>();

		// Not provided yet: make() returns an auto-mock, and you say so with mocked()
		mocked(m.make()).mockReturnValue(2);
		expect(m.make()()).toBe(2);

		m.make.mockReturnValue(() => 3); // later, in a test
		expect(m.make()()).toBe(3);
		// The same mocked() call now fails right away, instead of a crash somewhere later
		expect(() => mocked(m.make())).toThrow(TypeError);
	});
});

describe('mocked(): reaching into a call you did not provide', () => {
	it('gives back the mock API of a returned auto-mock', async () => {
		const m = createMock<Svc>();

		mocked(m.getRepo()).find.mockReturnValue(ada);
		expect(m.getRepo().find(1)).toBe(ada);

		// Awaited results too
		const user = mocked(await m.getUser(1));
		user.greet.mockReturnValue('hello');
		expect(user.greet()).toBe('hello');
	});

	it('accepts the mocks of a partial', () => {
		const m = createMock<Svc>({ make: () => () => 1 });

		// m.make itself is a vi.fn(), so this is fine (and useless: it's already typed so)
		expect(mocked(m.make)).toBe(m.make);
	});
});

describe('what types cannot catch: calls you did not provide return auto-mocks', () => {
	it('a string property of an auto-mocked result is an auto-mock too', async () => {
		const m = createMock<Svc>();

		const user = await m.getUser(1);

		// Typed as string, an auto-mock at runtime: nothing at runtime knows it should be a
		// string. Provide getUser, or use strict mode, to avoid it.
		expect(typeof user.email).toBe('function');
	});

	it('.then() on an auto-mocked async result throws', () => {
		const m = createMock<Svc>();

		expect(() => m.getUser(1).then(() => undefined)).toThrow(
			'.then is not a function',
		);
	});

	it('.catch() and .finally() throw too, instead of silently never running', () => {
		const m = createMock<Svc>();

		expect(() => m.getUser(1).catch(() => ada)).toThrow(
			'.catch is not a function',
		);
		expect(() => m.getUser(1).finally(() => undefined)).toThrow(
			'.finally is not a function',
		);
	});

	it('strict mode avoids all of this: calls you did not provide throw', () => {
		const m = createMock<Svc>({}, { strict: true });

		expect(() => m.getUser(1)).toThrow(
			'Method mock.getUser was called without being explicitly stubbed',
		);
	});
});
