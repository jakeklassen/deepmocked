// When to use mocked(), with Sinon: the same example as ../vitest. Explained in the
// README ("Return values and mocked()"). Runs under `node --test` (pnpm run test:node),
// and works the same under Japa or Mocha.
//
// The rule: look at how you reach the thing you want to use mock methods on.
// - Only dots from the mock (`m.repo.find`): it is always a mock. No mocked().
// - Through a call (`m.getMailer().send`): it depends on whether you provided the call.
//   - Not provided: the call returns an auto-mock. Wrap the call: mocked(m.getMailer()).
//   - Provided: the call returns your own value. Keep it in a variable and use that.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createMock, mocked } from 'deepmocked/sinon';
import sinon from 'sinon';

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
		m.repo.find.returns(ada); // only dots: no mocked()
		mocked(m.getMailer()).send.resolves(); // through a call: mocked()

		// Act: welcome() calls m.repo.find(1), then m.getMailer().send('ada@example.com')
		const sent = await welcome(m, 1);

		// Assert
		assert.equal(sent, true);
		sinon.assert.calledOnceWithExactly(m.repo.find, 1);
		sinon.assert.calledOnceWithExactly(
			mocked(m.getMailer()).send,
			'ada@example.com',
		);

		// The test's own mocked(m.getMailer()) calls are calls too: 2 by the test, 1 by
		// welcome()
		sinon.assert.callCount(m.getMailer, 3);
	});

	test('2. provided: keep your own variable, no mocked() (recommended)', async () => {
		const mailer = createMock<Mailer>();
		const m = createMock<Svc>({ getMailer: () => mailer });

		m.repo.find.returns(ada);

		const sent = await welcome(m, 1);

		assert.equal(sent, true);
		sinon.assert.calledOnceWithExactly(mailer.send, 'ada@example.com');
		sinon.assert.calledOnce(m.getMailer); // exact: the test never called it
	});

	test('3. the mistake mocked() catches: a provided value is not a mock', async () => {
		const m = createMock<Svc>({
			getMailer: () => ({ send: async () => {} }), // a plain object: send is NOT a stub
		});
		m.repo.find.returns(ada);

		await welcome(m, 1);

		// Type-level only (never called)
		const unsafe = () => {
			// @ts-expect-error getMailer() is typed as the Mailer it is, not as a stub
			void m.getMailer().send.callCount;
		};
		void unsafe;

		assert.throws(
			() => mocked(m.getMailer()),
			/mocked\(\) expects a mock, but received an object that isn't a mock/,
		);
	});
});
