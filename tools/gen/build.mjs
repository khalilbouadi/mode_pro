import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
const r = await build({ entryPoints: [new URL('./gen.ts', import.meta.url).pathname], bundle: true, minify: true, format: 'iife', write: false })
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')
const html = readFileSync(new URL('./shell.html', import.meta.url), 'utf8').replace('__JS__', () => js)
writeFileSync(new URL('../ModePro-License-Generator.html', import.meta.url), html)
console.log('ok', html.length)
