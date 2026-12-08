import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'path';
import fs from 'fs';
const ID = JSON.parse(fs.readFileSync('src/timing.json', 'utf8')).id;
const frames = process.argv.slice(2).map(Number);
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const browserExecutable = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const comp = await selectComposition({ serveUrl, browserExecutable, id: ID, inputProps: { bgm: false } });
for (const f of frames) {
  await renderStill({ composition: comp, serveUrl, browserExecutable, output: `out/qa/f${String(f).padStart(4, '0')}.png`, frame: f, inputProps: { bgm: false }, scale: 0.5 });
  console.log('ok', f);
}
