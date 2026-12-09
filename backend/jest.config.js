module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  // Тесты живут в backend/tests/, а не рядом с кодом
  roots: ["<rootDir>/tests"],
  testMatch: [
    "**/tests/unit/**/*.test.ts",
    "**/tests/integration/**/*.test.ts",
    "**/tests/api/**/*.test.ts",
  ],
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.test.json" }],
  },
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/*.d.ts",
    "!src/main.ts",
    "!src/infrastructure/database/postgres/**/*.ts",
    "!src/infrastructure/database/migrations/**/*.ts",
    "!src/infrastructure/config/**/*.ts",
    "!src/infrastructure/cache/**/*.ts",
    "!src/infrastructure/external-services/**/*.ts",
  ],
  coverageReporters: ["text", "lcov", "html"],
  // Ratchet (BE-17): текущие значения, округлённые вниз. Повышать вместе с ростом
  // покрытия, не снижать. Проверяется только при --coverage (CI).
  coverageThreshold: {
    global: { statements: 84, branches: 60, functions: 89, lines: 84 },
  },
  coverageDirectory: "coverage",
  testTimeout: 15000,
};
