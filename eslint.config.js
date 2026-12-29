import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'web-ext-artifacts/**', '.superpowers/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        browser: 'readonly',
        chrome: 'readonly',
        StructuredClone: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { args: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
  {
    files: ['scripts/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];
