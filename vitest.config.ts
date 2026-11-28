import { fileURLToPath } from 'node:url';

import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		// Docs examples import `deepmocked/vitest` like a consumer: run them on the source
		alias: [
			{
				find: /^deepmocked\/(.*)$/,
				replacement: fileURLToPath(new URL('src/$1.ts', import.meta.url)),
			},
		],
	},
	test: {
		exclude: [
			...configDefaults.exclude,
			// tmp/ holds throwaway consumer projects with their own vitest copy
			'tmp/**',
			// run under `node --test` instead: pnpm run test:node
			'src/node.test.ts',
			'src/sinon.test.ts',
			'docs/examples/node/**',
			'docs/examples/sinon/**',
		],
	},
});
