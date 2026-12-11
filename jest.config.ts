import type { Config } from 'jest';

const config: Config = {
  preset: 'jest-expo',
  testMatch: ['**/?(*.)+(test).{ts,tsx}'],
  moduleNameMapper: {
    '^react-native-reanimated$': '<rootDir>/test-mocks/react-native-reanimated.ts',
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  clearMocks: true,
  restoreMocks: true,
};

export default config;
