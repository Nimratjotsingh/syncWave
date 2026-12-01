/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          target: 'ES2022',
          module: 'commonjs',
          esModuleInterop: true,
          strict: false,
          types: ['jest', 'node'],
        },
      },
    ],
  },
  setupFiles: ['<rootDir>/tests/setupEnv.ts'],
  testTimeout: 20000,
  forceExit: true,
};
