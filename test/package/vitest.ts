// Type-checked by scripts/check-package.mjs against the packed tarball, as a consumer.
import { createMock, mocked, type DeepMocked } from 'deepmocked/vitest';
import { vi } from 'vitest';

interface UserService {
	getUser: (id: number) => Promise<{ name: string; load: () => number }>;
	save: (name: string) => boolean;
}

export async function usage(): Promise<string> {
	const service: DeepMocked<UserService> = createMock<UserService>({
		save: vi.fn(() => true),
	});

	// Unstubbed: getUser() resolves to an auto-mock, reached with mocked()
	mocked(await service.getUser(1)).load.mockReturnValue(2);
	service.getUser.mockResolvedValue({ name: 'Ada', load: () => 1 });
	service.save.mockImplementation((name) => name.length > 0);
	// @ts-expect-error call results are typed as declared, not as mocks
	(await service.getUser(1)).load.mockReturnValue(2);

	// @ts-expect-error wrong argument type
	service.save(1);
	// @ts-expect-error a number is not an implementation
	createMock<UserService>({ save: 1 });
	// Overloads and generics survive, and classes with private members are satisfied
	interface Store {
		get<T>(key: string): T;
		find(id: number): string;
		find(name: string): string[];
	}
	const store = createMock<Store>();
	const one: number = store.get<number>('a');
	const many: string[] = store.find('a');
	void [one, many];
	class Db {
		#connection = 1;
		query(): number {
			return this.#connection;
		}
	}
	const db: Db = createMock<Db>();
	void db;

	// Implementations returning nothing are accepted
	createMock<{ log: () => void; flush: () => Promise<void> }>({
		log: () => {},
		flush: async () => {},
	});
	// Explicit undefined is allowed where the type allows it (checked with
	// exactOptionalPropertyTypes on)
	createMock<{ save: ((name: string) => boolean) | undefined }>({
		save: undefined,
	});

	return (await service.getUser(1)).name;
}
