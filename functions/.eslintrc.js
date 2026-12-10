module.exports = {
  root: true,
  env: { es6: true, node: true },
  parserOptions: { ecmaVersion: 2022 },
  extends: ["eslint:recommended", "google"],
  rules: {
    quotes: ["error", "double", { allowTemplateLiterals: true }],
    indent: ["error", 2],
    "max-len": "off",
    "require-jsdoc": "off",
    "valid-jsdoc": "off",
    "object-curly-spacing": ["error", "never"],
    "comma-dangle": ["error", "always-multiline"],
    "no-unused-vars": ["error", { args: "none" }],
  },
  globals: { fetch: "readonly", Buffer: "readonly" },
};
