import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import path from 'path';
import fs from 'fs';
const ID = JSON.parse(fs.readFileSync('src/timing.json', 'utf8')).id;
const browserExecutable = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
for (const bgm of (process.argv[2] === 'both' ? [true, false] : process.argv[2] === 'nomusic' ? [false] : [true])) {
  const inputProps = { bgm };
  const composition = await selectComposition({ serveUrl, id: ID, inputProps, browserExecutable });
  const out = `out/${ID}-promo${bgm ? '' : '-no-music'}.mp4`;
  let last = -1;
  await renderMedia({ composition, serveUrl, codec: 'h264', crf: 18, x264Preset: 'veryfast', outputLocation: out, inputProps, browserExecutable, concurrency: 2,
    onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; console.log(out, p * 10 + '%'); } } });
}
