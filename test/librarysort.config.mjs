/*
  Bundles the library ordering helpers for node.

      npx rollup -c test/librarysort.config.mjs && node test/librarysort.cjs

  librarySort imports only types from the hooks layer and nothing from the Steam
  runtime, so it bundles for node unchanged.
*/

import typescript from '@rollup/plugin-typescript';
import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';

export default {
    input: 'src/services/librarySort.ts',
    output: {
        file: 'test/build/librarysort.cjs',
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
            include: ['src/services/**/*.ts', 'src/hooks/GameInfoData.ts'],
        }),
    ],
};
