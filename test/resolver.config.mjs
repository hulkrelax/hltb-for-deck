/*
  Bundles the cache-lifecycle helpers for node. Companion to matcher.config.mjs.

      npx rollup -c test/resolver.config.mjs && node test/resolver.cjs

  statsResolver reaches decky-frontend-lib only for types, so nothing in the
  Steam runtime is pulled in. GameInfoData is stubbed because it sits under
  hooks/ next to modules that do import React.
*/

import typescript from '@rollup/plugin-typescript';
import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';

export default {
    input: 'src/services/statsResolver.ts',
    output: {
        file: 'test/build/resolver.cjs',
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
