// Mocking a fluent query builder: Kysely. Explained in docs/type-system-deep-dive.md.
//
// Kysely itself recommends testing against a real database, or wrapping it in a
// repository you own and mocking that (the last test). When you do mock it directly,
// this is how: every builder call you didn't provide returns an auto-mock, so walk
// the chain with mocked() and provide the last step.
import { createMock, mocked } from 'deepmocked/vitest';
import type {
	Generated,
	Insertable,
	Kysely,
	Selectable,
	Transaction,
} from 'kysely';
import { describe, expect, it } from 'vitest';

interface UserTable {
	id: Generated<number>;
	name: string;
	email: string;
}

interface PetTable {
	id: Generated<number>;
	owner_id: number;
	name: string;
}

interface Database {
	user: UserTable;
	pet: PetTable;
}

type User = Selectable<UserTable>;

const ada: User = { id: 1, name: 'Ada', email: 'ada@example.com' };

// The code under test
const findUser = (db: Kysely<Database>, id: number) =>
	db.selectFrom('user').selectAll().where('id', '=', id).executeTakeFirst();

const createUser = (db: Kysely<Database>, user: Insertable<UserTable>) =>
	db.insertInto('user').values(user).returningAll().executeTakeFirstOrThrow();

const petNames = (db: Kysely<Database>, ownerId: number) =>
	db
		.selectFrom('pet')
		.innerJoin('user', 'user.id', 'pet.owner_id')
		.select(['pet.name as pet', 'user.name as owner'])
		.where('pet.owner_id', '=', ownerId)
		.execute();

const rename = (db: Kysely<Database>, id: number, name: string) =>
	db.transaction().execute(async (trx) => {
		await trx.updateTable('user').set({ name }).where('id', '=', id).execute();
	});

describe('mocking Kysely directly', () => {
	it('selects', async () => {
		const db = createMock<Kysely<Database>>();

		// Each step is an auto-mock: name the ones you'll check, provide the last one.
		// Kysely's overloads and generics are kept, so every call is fully type-checked.
		const query = mocked(mocked(db.selectFrom('user')).selectAll());
		mocked(query.where('id', '=', 1)).executeTakeFirst.mockResolvedValue(ada);

		// The mock is typed as a Kysely<Database>, private fields and all
		expect(await findUser(db, 1)).toBe(ada);

		// An auto-mocked call returns the same auto-mock whatever its arguments, so the
		// stub above applies to any where(): check the arguments separately
		expect(db.selectFrom).toHaveBeenCalledWith('user');
		expect(query.where).toHaveBeenCalledWith('id', '=', 1);

		// Type-level only (never called): Kysely's own checks still apply
		const unsafe = () => {
			// @ts-expect-error 'nope' is not a column of user
			query.where('nope', '=', 1);
			// @ts-expect-error 'dog' is not a table
			db.selectFrom('dog');
		};
		void unsafe;
	});

	it('inserts', async () => {
		const db = createMock<Kysely<Database>>();
		const insert = mocked(db.insertInto('user'));

		mocked(
			mocked(
				insert.values({ name: 'Ada', email: 'ada@example.com' }),
			).returningAll(),
		).executeTakeFirstOrThrow.mockResolvedValue(ada);

		expect(
			await createUser(db, { name: 'Ada', email: 'ada@example.com' }),
		).toBe(ada);
		expect(insert.values).toHaveBeenCalledWith({
			name: 'Ada',
			email: 'ada@example.com',
		});
	});

	it('joins', async () => {
		const db = createMock<Kysely<Database>>();
		const rows = [{ pet: 'Rex', owner: 'Ada' }];

		const joined = mocked(
			mocked(db.selectFrom('pet')).innerJoin('user', 'user.id', 'pet.owner_id'),
		);
		const selected = mocked(
			joined.select(['pet.name as pet', 'user.name as owner']),
		);
		mocked(selected.where('pet.owner_id', '=', 1)).execute.mockResolvedValue(
			rows,
		);

		expect(await petNames(db, 1)).toBe(rows);
		expect(joined.select).toHaveBeenCalledWith([
			'pet.name as pet',
			'user.name as owner',
		]);
	});

	it('runs a transaction against a mocked Transaction', async () => {
		const db = createMock<Kysely<Database>>();
		const trx = createMock<Transaction<Database>>();

		// Run the callback with your own Transaction mock: no cast needed
		mocked(db.transaction()).execute.mockImplementation(async (callback) =>
			callback(trx),
		);

		await rename(db, 1, 'Grace');

		expect(mocked(trx.updateTable('user')).set).toHaveBeenCalledWith({
			name: 'Grace',
		});
	});
});

describe('the recommended alternative: a repository you own', () => {
	// What the app needs, in its own words. Mocking it needs no knowledge of Kysely,
	// and the repository itself is tested against a real database.
	interface UserRepository {
		findById(id: number): Promise<User | undefined>;
	}

	const greet = async (users: UserRepository, id: number) =>
		`Hello, ${(await users.findById(id))?.name ?? 'stranger'}`;

	it('greets a user', async () => {
		const users = createMock<UserRepository>();
		users.findById.mockResolvedValue(ada);

		expect(await greet(users, 1)).toBe('Hello, Ada');
		expect(users.findById).toHaveBeenCalledWith(1);
	});
});
