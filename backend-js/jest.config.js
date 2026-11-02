module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  setupFiles: ['<rootDir>/test/env.js'],
  globalSetup: '<rootDir>/test/global-setup.js',
  testTimeout: 30000,
  transform: { '^.+\\.js$': 'babel-jest' },
}
