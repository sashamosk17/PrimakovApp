// ESLint (flat config) для backend: typescript-eslint recommended + no-floating-promises.
// Линтуются только src/ и tests/; разовые скрипты в корне backend/ и scripts/ — нет (BE-44, BE-45).
const js = require("@eslint/js");
const tseslint = require("typescript-eslint");

module.exports = tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "scripts/**", "*.js", "coverage/**"],
  },
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.test.json",
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // У ошибки Postgres `detail` содержит строку таблицы с ПДн, а console печатает все поля объекта (BE-231)
    files: ["src/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: [
            "CallExpression[callee.object.name='console'] > Identifier.arguments[name=/^(e|ex|err|error|exception|cause|reason|failure|.*Error)$/]",
            "CallExpression[callee.object.name='console'] > LogicalExpression.arguments > Identifier[name=/^(e|ex|err|error|exception|cause|reason|failure|.*Error)$/]",
            "CallExpression[callee.object.name='console'] > ObjectExpression.arguments > Property > Identifier.value[name=/^(e|ex|err|error|exception|cause|reason|failure|.*Error)$/]",
            "CallExpression[callee.property.name='catch'] > MemberExpression.arguments[object.name='console']",
          ].join(", "),
          message: "Пойманную ошибку пиши в лог через describeError() из shared/describeError.",
        },
      ],
    },
  },
);
