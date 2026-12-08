// Usage: node tools/flat-harness/serve.mjs (vite dev server on 5199), then node tools/flat-harness/shots.mjs | touchrun.mjs | feed.mjs
import { createServer } from '/Users/a311/Documents/works/chain-duel-garden/node_modules/vite/dist/node/index.js';
const server = await createServer({ root: '/Users/a311/Documents/works/chain-duel-garden', configFile: false, logLevel: 'warn', server: { port: 5199, strictPort: true } });
await server.listen();
console.log('ready');
