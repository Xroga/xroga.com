import { createRequire } from 'node:module';
const require = createRequire('C:/xr-1214/package.json');
const esbuild = require('esbuild');
await esbuild.build({ entryPoints: ['C:/xr-ext1214/apps/xroga-browser-extension/src/local/content-store.ts'], bundle: true, format: 'iife', globalName: 'XL', outfile: 'C:/xr-chk/content-store.iife.js', platform: 'browser', logLevel: 'error',
  nodePaths: ['C:/xr-ext1214/apps/xroga-browser-extension/node_modules', 'C:/xr-1214/node_modules'] });
console.log('bundled');
