// When to use mocked(), with Vitest. Explained in the README ("Return values and
// mocked()"); the same example exists for node:test and Sinon in ../node and ../sinon.
//
// The rule: look at how you reach the thing you want to use mock methods on.
// - Only dots from the mock (`m.repo.find`): it is always a mock. No mocked().
// - Through a call (`m.getMailer().send`): it depends on whether you provided the call.
//   - Not provided: the call returns an auto-mock. Wrap the call: mocked(m.getMailer()).
//   - Provided: the call returns your own value. Keep it in a variable and use that.
import { createMock, mocked } from 'deepmocked/vitest';
import { describe, expect, it } from 'vitest';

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

	if (!user) {
		return false;
	}

	await svc.getMailer().send(user.email); // through a call

	return true;
}

describe('welcome', () => {
	it('1. nothing provided: reach through the call with mocked()', async () => {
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

		// This works because an unprovided getMailer() returns the same auto-mock on every
		// call. The catch: the test's own mocked(m.getMailer()) calls are calls too, so
		// getMailer was called 3 times here (twice by the test, once by welcome())
		expect(m.getMailer).toHaveBeenCalledTimes(3);
	});

	it('2. provided: keep your own variable, no mocked() (recommended)', async () => {
		const mailer = createMock<Mailer>();
		const m = createMock<Svc>({ getMailer: () => mailer });

		m.repo.find.mockReturnValue(ada);

		const sent = await welcome(m, 1);

		expect(sent).toBe(true);
		expect(mailer.send).toHaveBeenCalledWith('ada@example.com'); // your variable
		expect(m.getMailer).toHaveBeenCalledTimes(1); // exact: the test never called it
	});

	it('3. the mistake mocked() catches: a provided value is not a mock', async () => {
		const m = createMock<Svc>({
			getMailer: () => ({ send: async () => {} }), // a plain object: send is NOT a mock
		});
		m.repo.find.mockReturnValue(ada);

		await welcome(m, 1);

		// Type-level only (never called): compiled in 0.4.0, then crashed at runtime
		const unsafe = () => {
			// @ts-expect-error getMailer() is typed as the Mailer it is, not as a mock
			void m.getMailer().send.mock.calls;
		};
		void unsafe;

		// Guessing wrong with mocked() fails right away, with a clear message
		expect(() => mocked(m.getMailer())).toThrow(
			"mocked() expects a mock, but received an object that isn't a mock",
		);
	});
});
