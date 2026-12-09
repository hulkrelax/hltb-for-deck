/*
  Bundles the pure matcher to CommonJS so node can exercise it.

  Uses the rollup and typescript already in the project rather than adding a
  test runner, since the matcher is the only thing here worth unit testing and
  it has no Steam, React or network dependencies.

      npx rollup -c test/matcher.config.mjs && node test/matcher.cjs
*/

import typescript from '@rollup/plugin-typescript';
import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';

export default {
    input: 'src/services/matcher.ts',
    output: {
        file: 'test/build/matcher.cjs',
        format: 'cjs',
        exports: 'named',
        sourcemap: false,
    },
    plugins: [
        nodeResolve({ browser: false }),
        commonjs(),
        typescript({
            tsconfig: false,
            target: 'es2020',
            module: 'esnext',
            moduleResolution: 'node',
            strict: true,
            esModuleInterop: true,
            allowSyntheticDefaultImports: true,
            skipLibCheck: true,
            // Scoped to the module under test. A wider glob pulls in the
            // localization JSON imports and the React components, whose
            // diagnostics are irrelevant here and drown the real output.
            include: ['src/services/**/*.ts'],
        }),
    ],
};
