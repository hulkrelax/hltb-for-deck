import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import typescript from '@rollup/plugin-typescript';
import { defineConfig } from 'rollup';
import importAssets from 'rollup-plugin-import-assets';
import { name } from './plugin.json';

export default defineConfig({
    input: './src/index.tsx',
    plugins: [
        commonjs(),
        nodeResolve(),
        typescript(),
        json(),
        replace({
            preventAssignment: false,
            'process.env.NODE_ENV': JSON.stringify('production'),
        }),
        importAssets({
            publicPath: `http://127.0.0.1:1337/plugins/${name}/`,
        }),
    ],
    context: 'window',
    /*
      No react/jsx-runtime entry here on purpose.

      tsconfig uses the classic JSX transform aimed at SP_REACT.createElement,
      so nothing imports react/jsx-runtime and there is no runtime module to
      place. Both of the other options were tried against this client and
      failed:

        - bundling React's own CommonJS jsx-runtime, which upstream does, throws
          while initialising it. Rollup's interop hands it SP_REACT.default,
          which carries no __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED,
          so reading ReactCurrentOwner off it fails at module scope.
        - externalising it to the loader's SP_JSX global, which @decky/rollup
          does, is worse: plugins on the legacy loader path do not get SP_JSX,
          and the missing argument killed the Steam client outright rather than
          raising a catchable error.

      The classic transform needs neither, and SP_REACT is the one global this
      loader is known to provide, since decky-frontend-lib itself relies on it.
    */
    external: ['react', 'react-dom'],
    output: {
        file: 'dist/index.js',
        globals: {
            react: 'SP_REACT',
            'react-dom': 'SP_REACTDOM',
        },
        format: 'iife',
        exports: 'default',
        plugins: [],
    },
});
