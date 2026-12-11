import js from '@eslint/js';
import globals from 'globals';

function layerImports(layer, disallowed) {
  return {
    files: [`public/${layer}/**/*.js`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `(^|/)(${disallowed.join('|')})/`,
              message: 'Pass actions from the application entry or move common code to a lower layer.',
            },
          ],
        },
      ],
    },
  };
}

export default [
  { ignores: ['node_modules/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  layerImports('shared', ['entities', 'features', 'widgets', 'app']),
  layerImports('entities', ['features', 'widgets', 'app']),
  layerImports('features', ['widgets', 'app']),
  layerImports('widgets', ['app']),
  {
    files: ['public/**/*.js'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'max-lines': ['error', { max: 320, skipBlankLines: true, skipComments: true }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
    },
  },
  { files: ['tests/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['eslint.config.js'], languageOptions: { globals: globals.node } },
];
