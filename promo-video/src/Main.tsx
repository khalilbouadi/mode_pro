import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, staticFile, interpolate } from 'remotion';
import { Captions, FontGate, type Cap } from './kit';
import * as S from './Scenes';
import { APP } from './app';
import T from './timing.json';

export const FPS = 30;
export const DURATION: number = T.duration;
export const COMP_ID: string = T.id;

type Sc = { id: string; from: number; dur: number };
const scenes = T.scenes as Sc[];
export const CAPTIONS: Cap[] = T.captions;

const el = (sc: Sc, i: number): React.ReactNode => {
  if (sc.id === 'open') return <S.SceneOpen d={sc.dur} cues={T.cues} qs={APP.qs} />;
  if (sc.id === 'intro') return <S.SceneIntro d={sc.dur} app={APP} />;
  if (sc.id === 'end') return <S.SceneEnd d={sc.dur} app={APP} />;
  return <S.SceneShot d={sc.dur} s={APP.shots[i - 2]} />;
};

const TRANS = ['transition-soft.mp3', 'whoosh-fast.mp3', 'air-woosh-quick.mp3'];
export const SFX = (): { from: number; src: string; volume: number; dur?: number }[] => {
  const r: { from: number; src: string; volume: number; dur?: number }[] = T.cues.map((c) => ({ from: c, src: 'pop.mp3', volume: 0.3 }));
  scenes.forEach((sc, i) => {
    if (sc.id === 'intro') { r.push({ from: sc.from, src: 'impact-deep-whoosh.mp3', volume: 0.4 }, { from: sc.from + 8, src: 'sparkle.mp3', volume: 0.4, dur: 40 }); return; }
    if (sc.id === 'end') { r.push({ from: sc.from - 60, src: 'riser-cine.mp3', volume: 0.3, dur: 60 }, { from: sc.from + 2, src: 'impact-deep-whoosh.mp3', volume: 0.45 }, { from: sc.from + 60, src: 'pop.mp3', volume: 0.3 }); return; }
    if (sc.id === 'open') return;
    const s = APP.shots[i - 2];
    r.push({ from: sc.from, src: TRANS[i % 3], volume: 0.28 });
    if (s.kind === 'label') r.push({ from: sc.from + Math.round(sc.dur * 0.3), src: 'paper-slide.mp3', volume: 0.5 });
    if (s.lens) r.push({ from: sc.from + Math.round(s.lens.at * sc.dur), src: 'switch-tap.mp3', volume: 0.5 });
    s.chips?.forEach((c) => r.push({ from: sc.from + Math.round(c.at * sc.dur), src: 'pop.mp3', volume: 0.24 }));
    if (s.kind === 'tiles') s.tiles!.forEach((_, j) => r.push({ from: sc.from + 6 + j * Math.round(sc.dur * 0.22), src: 'paper-move-quick.mp3', volume: 0.35 }));
  });
  return r;
};

export const Promo: React.FC<{ bgm: boolean }> = ({ bgm }) => (
  <FontGate>
    <AbsoluteFill style={{ background: '#001428' }}>
      {scenes.map((sc, i) => (
        <Sequence key={sc.id} from={sc.from} durationInFrames={sc.dur} name={sc.id}>{el(sc, i)}</Sequence>
      ))}
      <Sequence from={10} durationInFrames={scenes[scenes.length - 1].from - 10} name="logo"><AbsoluteFill><Logo /></AbsoluteFill></Sequence>
      <Captions caps={CAPTIONS} />
      <Sequence from={0} name="vo"><Audio src={staticFile('audio/vo.mp3')} volume={1} /></Sequence>
      {bgm && <Audio src={staticFile('audio/bgm.mp3')} loop volume={(f) => interpolate(f, [0, 20, T.voEnd, T.voEnd + 30, DURATION - 35, DURATION], [0, 0.08, 0.08, 0.2, 0.2, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {SFX().map((s, i) => (
        <Sequence key={i} from={Math.max(0, s.from)} durationInFrames={s.dur ?? 150} name={`sfx:${s.src}`}><Audio src={staticFile('sfx/' + s.src)} volume={s.volume} /></Sequence>
      ))}
    </AbsoluteFill>
  </FontGate>
);

const Logo: React.FC = () => (
  <div style={{ position: 'absolute', left: 34, top: 34, width: 118, height: 118, borderRadius: 26, overflow: 'hidden', background: '#F3F9F9', opacity: 0.94, boxShadow: '0 10px 28px rgba(0,0,0,0.35)' }}>
    <Img src={staticFile('riyadhiyati.png')} style={{ width: '100%', height: '100%' }} />
  </div>
);
