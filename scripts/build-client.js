import {mkdir,copyFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {files} from '../server/publicFiles.js';

// Reuse the local HTTP manifest so cloud and local module URLs stay identical.
const assets=new Map(Object.entries(files));
assets.set('/socket.io/socket.io.js',['node_modules/socket.io/client-dist/socket.io.min.js']);
const raw=process.env.VITE_SERVER_URL?.trim();
const backend=raw?new URL(raw):null;
if(backend && (!['http:','https:'].includes(backend.protocol)||backend.username||backend.password))
  throw new Error('VITE_SERVER_URL must be an HTTP(S) origin');
for(const [route,[source]] of assets){
  if(route==='/sandbox') continue;
  const output=join('dist',route.endsWith('/')?route+'index.html':route);
  await mkdir(dirname(output),{recursive:true});
  await copyFile(source,output);
}
await writeFile('dist/runtime-config.js','window.__BLACKOUT_SERVER_URL__ ??= '+JSON.stringify(backend?.origin??'')+';\nwindow.__BLACKOUT_CUTSCENES__='+String(process.env.BLACKOUT_CUTSCENES!=='false')+';\n');
console.log('Static game and Drift Chamber written to dist/');
