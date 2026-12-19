import {build} from 'esbuild'
import {mkdir, writeFile, readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const root = resolve(import.meta.dirname,'..')
const manifest = JSON.parse(await readFile(resolve(root,'package.json'),'utf8'))
await mkdir(resolve(root,'lib'),{recursive:true})
await mkdir(resolve(root,'release'),{recursive:true})
const common={absWorkingDir:root,bundle:true,charset:'utf8',legalComments:'inline',minifySyntax:true}
await build({...common,entryPoints:['src/host/index.mjs'],platform:'node',format:'esm',
  target:'node24',outfile:'lib/index.mjs'})
const client=await build({...common,entryPoints:['src/client/index.jsx'],platform:'browser',format:'cjs',
  write:false,loader:{'.css':'text'},external:['react'],target:'es2022'})
const bundle='window.__ModuleLoader__.load({ id: '+JSON.stringify(manifest.name)+', factory: (require) => {\n'+
  'var module = { exports: {} }; var exports = module.exports;\n'+client.outputFiles[0].text+
  '\nreturn module.exports;\n} });\n'
await writeFile(resolve(root,'lib/client.js'),bundle)
await writeFile(resolve(root,'lib/THIRD-PARTY.txt'),'zod '+manifest.devDependencies.zod+'\n\n'+await readFile(resolve(root,'node_modules/zod/LICENSE'),'utf8'))
console.log('Built',manifest.name,manifest.version)
