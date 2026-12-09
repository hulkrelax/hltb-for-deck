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
      react/jsx-runtime has to be external alongside react itself.

      tsconfig sets "jsx": "react-jsx", so every .tsx file compiles to an import
      from 'react/jsx-runtime'. Left off this list, rollup bundles React's own
      CommonJS jsx-runtime into the plugin, and that copy's require('react')
      comes back through the interop as a namespace object carrying no
      __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED. Reading
      ReactCurrentOwner off that undefined is what threw at plugin load:

          TypeError: Cannot read properties of undefined
                     (reading 'ReactCurrentOwner')
            at requireReactJsxRuntime_production_min

      decky-loader publishes window.SP_JSX with jsx, jsxs and Fragment for
      exactly this purpose, and it is what @decky/rollup maps the module to.
    */
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    output: {
        file: 'dist/index.js',
        globals: {
            react: 'SP_REACT',
            'react-dom': 'SP_REACTDOM',
            'react/jsx-runtime': 'SP_JSX',
        },
        format: 'iife',
        exports: 'default',
        plugins: [],
    },
});
