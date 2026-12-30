import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'dist-server/**', 'node_modules/**', '.planning/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['src/engine/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'Keep src/engine/ pure — no React imports.' },
            { name: 'react-dom', message: 'Keep src/engine/ pure — no React DOM imports.' },
            { name: 'motion', message: 'Keep src/engine/ pure — no Motion imports.' },
            { name: 'motion/react', message: 'Keep src/engine/ pure — no Motion imports.' },
          ],
        },
      ],
    },
  },
);
