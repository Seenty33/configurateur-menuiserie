import { defineConfig } from 'vitest/config';

// `npm test` : tests unitaires. `npm run test:rules` : règles Firestore sur l'émulateur.
const rules = process.env.FIREBASE_RULES === '1';

export default defineConfig({
  test: {
    include: rules ? ['firebase/**/*.test.ts'] : ['src/**/*.test.ts', 'server/**/*.test.ts'],
    testTimeout: rules ? 20_000 : 5_000,
  },
});
