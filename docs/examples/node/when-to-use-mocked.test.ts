// When to use mocked(), with node:test: the same example as ../vitest. Explained in the
// README ("Return values and mocked()"). Runs under `node --test` (pnpm run test:node).
//
// The rule: look at how you reach the thing you want to use mock methods on.
// - Only dots from the mock (`m.repo.find`): it is always a mock. No mocked().
// - Through a call (`m.getMailer().send`): it depends on whether you provided the call.
//   - Not provided: the call returns an auto-mock. Wrap the call: mocked(m.getMailer()).
//   - Provided: the call returns your own value. Keep it in a variable and use that.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createMock, mocked } from 'deepmocked/node';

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
	test('1. nothing provided: reach through the call with mocked()', async () => {
		const m = createMock<Svc>();

		// Arrange
		m.repo.find.mock.mockImplementation(() => ada); // only dots: no mocked()
		mocked(m.getMailer()).send.mock.mockImplementation(async () => {}); // through a call

		// Act: welcome() calls m.repo.find(1), then m.getMailer().send('ada@example.com')
		const sent = await welcome(m, 1);

		// Assert
		assert.equal(sent, true);
		assert.deepEqual(m.repo.find.mock.calls[0]?.arguments, [1]);
		assert.deepEqual(mocked(m.getMailer()).send.mock.calls[0]?.arguments, [
			'ada@example.com',
		]);

		// The test's own mocked(m.getMailer()) calls are calls too: 2 by the test, 1 by
		// welcome()
		assert.equal(m.getMailer.mock.callCount(), 3);
	});

	test('2. provided: keep your own variable, no mocked() (recommended)', async () => {
		const mailer = createMock<Mailer>();
		const m = createMock<Svc>({ getMailer: () => mailer });

		m.repo.find.mock.mockImplementation(() => ada);

		const sent = await welcome(m, 1);

		assert.equal(sent, true);
		assert.deepEqual(mailer.send.mock.calls[0]?.arguments, ['ada@example.com']);
		assert.equal(m.getMailer.mock.callCount(), 1); // exact: the test never called it
	});

	test('3. the mistake mocked() catches: a provided value is not a mock', async () => {
		const m = createMock<Svc>({
			getMailer: () => ({ send: async () => {} }), // a plain object: send is NOT a mock
		});
		m.repo.find.mock.mockImplementation(() => ada);

		await welcome(m, 1);

		// Type-level only (never called)
		const unsafe = () => {
			// @ts-expect-error getMailer() is typed as the Mailer it is, not as a mock
			void m.getMailer().send.mock.calls;
		};
		void unsafe;

		assert.throws(
			() => mocked(m.getMailer()),
			/mocked\(\) expects a mock, but received an object that isn't a mock/,
		);
	});
});
