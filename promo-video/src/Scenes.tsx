// مشاهد عامة للفيديو الترويجي (عمودي 1080×1920) تُقاد بإعدادات app.tsx وtiming.json
import React from 'react';
import { AbsoluteFill, Img, staticFile, Easing, useCurrentFrame } from 'remotion';
import { AR, C, Headline, LAT, NavyBG, Phone, Words, ease, k } from './kit';

export type Chip = { at: number; text: string; icon?: string; x?: number; y: number; bg?: string; fg?: string };
export type Lens = { at: number; src?: string; r: [number, number, number, number]; y: number; w?: number };
export type Tile = { src: string; label: string; r?: [number, number, number, number] };
export type Shot = {
  id: string; kicker: string; title: string;
  kind: 'laptop' | 'phone' | 'duo' | 'phones' | 'tiles' | 'label';
  src?: string; phone?: string; phones?: string[]; tiles?: Tile[];
  zoom?: { fx: number; fy: number; z: number; at?: number };
  lens?: Lens; chips?: Chip[]; label?: { name: string; sub: string; size: string; sku: string };
};
export type Q = { text: string; icon: string };
export type App = { name: string; latin: boolean; tagline: string; url: string; foot: string; qs: Q[]; shots: Shot[]; capBg: string };

const out = (f: number, d: number) => 1 - k(f, d - 10, d, 0, 1, ease.in);
const popIn = (f: number, t0: number) => { const p = k(f, t0, t0 + 14, 0, 1, Easing.out(Easing.back(1.7))); return { opacity: k(f, t0, t0 + 6), transform: `scale(${0.7 + 0.3 * p})` }; };

// لقطة الشاشة 1440×900 مقصوصة على منطقة r=[x,y,w,h] بعرض w
const Crop: React.FC<{ src: string; r: [number, number, number, number]; w: number }> = ({ src, r, w }) => {
  const s = w / r[2];
  return (
    <div style={{ position: 'relative', width: w, height: r[3] * s, overflow: 'hidden' }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', width: 1440 * s, height: 900 * s, left: -r[0] * s, top: -r[1] * s }} />
    </div>
  );
};

// حاسوب بتقريب تدريجي نحو نقطة
const LaptopZ: React.FC<{ src: string; x: number; y: number; w: number; f: number; d: number; zoom?: Shot['zoom']; enter: number }> = ({ src, x, y, w, f, d, zoom, enter }) => {
  const pad = Math.round(w * 0.016), sw = w - pad * 2, sh = sw * 900 / 1440;
  const z = zoom ? k(f, zoom.at ?? 18, d - 6, 1, zoom.z, ease.inOut) : k(f, 0, d, 1, 1.06, Easing.linear);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, opacity: k(f, 0, 10), transform: `translateY(${(1 - enter) * 120}px) scale(${0.92 + 0.08 * enter})` }}>
      <div style={{ width: w, height: sh + pad * 2, borderRadius: w * 0.028, background: '#0a1420', padding: pad, boxShadow: '0 50px 110px rgba(0,8,24,0.55), inset 0 0 0 2px rgba(255,255,255,0.08)' }}>
        <div style={{ position: 'relative', width: sw, height: sh, borderRadius: w * 0.012, overflow: 'hidden', background: '#fff' }}>
          <Img src={staticFile(src)} style={{ width: '100%', height: '100%', transformOrigin: `${(zoom?.fx ?? 0.5) * 100}% ${(zoom?.fy ?? 0.5) * 100}%`, transform: `scale(${z})` }} />
        </div>
      </div>
      <div style={{ width: w * 1.12, marginLeft: -w * 0.06, height: w * 0.034, background: 'linear-gradient(#cfd8e3, #93a3b8)', borderRadius: `0 0 ${w * 0.03}px ${w * 0.03}px` }} />
    </div>
  );
};

const ChipEl: React.FC<{ c: Chip; f: number; d: number }> = ({ c, f, d }) => {
  const t0 = Math.round(c.at * d);
  return (
    <div style={{ position: 'absolute', top: c.y, left: 0, right: 0, display: 'flex', justifyContent: c.x === undefined ? 'center' : c.x < 0.5 ? 'flex-start' : 'flex-end', padding: '0 60px', ...popIn(f, t0) }}>
      <div style={{ padding: '18px 38px', borderRadius: 999, background: c.bg ?? '#fff', color: c.fg ?? C.navy, display: 'flex', alignItems: 'center', gap: 14, fontFamily: AR, fontWeight: 700, fontSize: 48,
        whiteSpace: 'nowrap', boxShadow: '0 18px 40px rgba(0,10,30,0.45)', direction: 'rtl' }}>
        {c.icon && <span style={{ fontSize: 50 }}>{c.icon}</span>}<span>{c.text}</span>
      </div>
    </div>
  );
};

const LensEl: React.FC<{ l: Lens; src: string; f: number; d: number }> = ({ l, src, f, d }) => {
  const t0 = Math.round(l.at * d), w = l.w ?? 900;
  const p = k(f, t0, t0 + 16, 0, 1, ease.pop);
  return (
    <div style={{ position: 'absolute', left: (1080 - w) / 2, top: l.y, opacity: k(f, t0, t0 + 6), transform: `translateY(${(1 - p) * 80}px) scale(${0.85 + 0.15 * p})`,
      borderRadius: 30, overflow: 'hidden', border: `6px solid ${C.gold}`, boxShadow: '0 40px 90px rgba(0,8,24,0.6)', background: '#fff' }}>
      <Crop src={l.src ?? src} r={l.r} w={w - 12} />
    </div>
  );
};

// ملصق باركود يخرج من الطابعة
const LabelEl: React.FC<{ lb: NonNullable<Shot['label']>; f: number; d: number }> = ({ lb, f, d }) => {
  const p = k(f, Math.round(d * 0.3), Math.round(d * 0.62), 0, 1, ease.inOut);
  const bars = Array.from({ length: 46 }, (_, i) => ((i * 7919) % 5) + 1);
  return (
    <div style={{ position: 'absolute', left: 560, top: 640, width: 460 }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 460, height: 150, borderRadius: 28, background: 'linear-gradient(#e2e8f0,#94a3b8)', boxShadow: '0 30px 60px rgba(0,0,0,0.45)', zIndex: 2 }}>
        <div style={{ position: 'absolute', left: 50, right: 50, bottom: 22, height: 14, borderRadius: 7, background: '#0f172a' }} />
        <div style={{ position: 'absolute', right: 30, top: 26, width: 16, height: 16, borderRadius: 8, background: '#22c55e' }} />
      </div>
      <div style={{ position: 'absolute', left: 60, top: 136, width: 340, height: 460 * p, overflow: 'hidden', zIndex: 1 }}>
        <div style={{ position: 'absolute', bottom: 0, width: 340, height: 460, background: '#fff', borderRadius: '0 0 18px 18px', boxShadow: '0 20px 40px rgba(0,0,0,0.35)', padding: '30px 26px', boxSizing: 'border-box', direction: 'rtl', fontFamily: AR, color: '#0f172a' }}>
          <div style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.2 }}>{lb.name}</div>
          <div style={{ fontSize: 28, color: '#475569' }}>{lb.sub}</div>
          <div style={{ display: 'inline-block', marginTop: 12, padding: '4px 22px', borderRadius: 12, background: '#0F2942', color: '#fff', fontSize: 34, fontWeight: 700 }}>مقاس {lb.size}</div>
          <div style={{ display: 'flex', gap: 3, height: 130, marginTop: 22, direction: 'ltr', justifyContent: 'center' }}>{bars.map((b, i) => <div key={i} style={{ width: b * 1.6, background: i % 2 ? '#fff' : '#0f172a' }} />)}</div>
          <div style={{ textAlign: 'center', fontFamily: LAT, fontSize: 28, letterSpacing: 4, direction: 'ltr' }}>{lb.sku}</div>
        </div>
      </div>
    </div>
  );
};

// ───────── الخطّاف
export const SceneOpen: React.FC<{ d: number; cues: number[]; qs: Q[] }> = ({ d, cues, qs }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: out(f, d) }}>
      <NavyBG glowY={0.4} />
      {qs.map((q, i) => {
        const p = k(f, cues[i], cues[i] + 16, 0, 1, ease.pop);
        return (
          <div key={i} style={{ position: 'absolute', left: 70, right: 70, top: 400 + i * 310, opacity: k(f, cues[i], cues[i] + 8), transform: `translateY(${(1 - p) * 60}px) rotate(${(i - 1) * -1.5}deg)`,
            background: '#fff', borderRadius: 40, padding: '34px 40px', display: 'flex', alignItems: 'center', gap: 26, direction: 'rtl', boxShadow: '0 30px 70px rgba(0,10,30,0.45)' }}>
            <span style={{ fontSize: 80 }}>{q.icon}</span>
            <span style={{ fontFamily: AR, fontWeight: 700, fontSize: 66, color: C.navy, lineHeight: 1.3 }}>{q.text}</span>
          </div>);
      })}
    </AbsoluteFill>
  );
};

// ───────── التعريف
export const SceneIntro: React.FC<{ d: number; app: App }> = ({ d, app }) => {
  const f = useCurrentFrame();
  const pop = k(f, 2, 24, 0, 1, ease.pop), wm = k(f, 10, 30);
  return (
    <AbsoluteFill style={{ opacity: out(f, d) }}>
      <NavyBG glowY={0.36} />
      <div style={{ position: 'absolute', left: 400, top: 420, width: 280, height: 280, borderRadius: 66, overflow: 'hidden', transform: `scale(${0.5 + 0.5 * pop}) rotate(${(1 - pop) * -12}deg)`, opacity: k(f, 2, 10), boxShadow: '0 40px 90px rgba(0,0,0,0.5)' }}>
        <Img src={staticFile('icon.png')} style={{ width: '100%', height: '100%' }} />
      </div>
      <div style={{ position: 'absolute', top: 760, width: '100%', textAlign: 'center', fontFamily: app.latin ? LAT : AR, fontWeight: 700, fontSize: app.latin ? 130 : 120, color: '#fff', direction: app.latin ? 'ltr' : 'rtl', opacity: wm, transform: `translateY(${(1 - wm) * 30}px)`, filter: `blur(${(1 - wm) * 8}px)` }}>{app.name}</div>
      <Words text={app.tagline} f={f} start={24} gap={4} style={{ position: 'absolute', top: 970, left: 60, right: 60, fontFamily: AR, fontWeight: 700, fontSize: 68, color: C.gold, lineHeight: 1.35 }} />
    </AbsoluteFill>
  );
};

// ───────── مشهد ميزة
export const SceneShot: React.FC<{ d: number; s: Shot }> = ({ d, s }) => {
  const f = useCurrentFrame();
  const enter = k(f, 0, 22, 0, 1, ease.out);
  let body: React.ReactNode = null;
  if (s.kind === 'laptop') body = <LaptopZ src={s.src!} x={40} y={500} w={1000} f={f} d={d} zoom={s.zoom} enter={enter} />;
  if (s.kind === 'duo') {
    const pe = k(f, 12, 34, 0, 1, ease.pop);
    body = <>
      <LaptopZ src={s.src!} x={30} y={480} w={900} f={f} d={d} zoom={s.zoom} enter={enter} />
      <Phone src={s.phone!} x={660} y={760 + (1 - pe) * 300} w={380} style={{ opacity: k(f, 12, 20), transform: `rotate(${(1 - pe) * 8 + 3}deg)` }} />
    </>;
  }
  if (s.kind === 'phone' || s.kind === 'label') {
    const x = s.kind === 'label' ? 70 : 290;
    body = <Phone src={s.phone!} x={x} y={440 + (1 - enter) * 200} w={500} style={{ opacity: k(f, 0, 10) }} />;
  }
  if (s.kind === 'phones') {
    const ps = s.phones!;
    body = <>{[1, 2, 0].map((i) => {
      const t0 = i === 0 ? 0 : 8 + i * 6, p = k(f, t0, t0 + 22, 0, 1, ease.pop);
      const side = i === 1 ? -1 : i === 2 ? 1 : 0;
      const w = side ? 400 : 480;
      return <Phone key={i} src={ps[i]} x={540 - w / 2 + side * 300} y={(side ? 560 : 470) + (1 - p) * 260} w={w} shadow={side ? 0.7 : 1}
        style={{ opacity: k(f, t0, t0 + 8), transform: `rotate(${side * 7}deg)`, zIndex: side ? 1 : 2 }} />;
    })}</>;
  }
  if (s.kind === 'tiles') {
    body = <>{s.tiles!.map((t, i) => {
      const t0 = 6 + i * Math.round(d * 0.22), p = k(f, t0, t0 + 18, 0, 1, ease.pop);
      return (
        <div key={i} style={{ position: 'absolute', left: 70, top: 480 + i * 345, width: 940, opacity: k(f, t0, t0 + 8), transform: `translateX(${(1 - p) * (i % 2 ? -160 : 160)}px)` }}>
          <div style={{ borderRadius: 28, overflow: 'hidden', boxShadow: '0 30px 70px rgba(0,8,24,0.55)', background: '#fff' }}>
            <Crop src={t.src} r={t.r ?? [20, 50, 1150, 330]} w={940} />
          </div>
          <div style={{ position: 'absolute', top: -24, right: 30, padding: '8px 28px', borderRadius: 999, background: C.gold, color: C.navy, fontFamily: AR, fontWeight: 700, fontSize: 42, direction: 'rtl', boxShadow: '0 10px 24px rgba(0,0,0,0.3)' }}>{t.label}</div>
        </div>);
    })}</>;
  }
  return (
    <AbsoluteFill style={{ opacity: out(f, d) }}>
      <NavyBG glowY={0.5} glow={0.8} />
      <Headline f={f} kicker={s.kicker} title={s.title} top={110} />
      {body}
      {s.kind === 'label' && s.label && <LabelEl lb={s.label} f={f} d={d} />}
      {s.lens && <LensEl l={s.lens} src={s.src ?? ''} f={f} d={d} />}
      {s.chips?.map((c, i) => <ChipEl key={i} c={c} f={f} d={d} />)}
    </AbsoluteFill>
  );
};

// ───────── الخاتمة
export const SceneEnd: React.FC<{ d: number; app: App }> = ({ app }) => {
  const f = useCurrentFrame();
  const a = k(f, 4, 26, 0, 1, ease.pop), num = k(f, 60, 82, 0, 1, ease.pop);
  return (
    <AbsoluteFill>
      <NavyBG glowY={0.34} />
      <div style={{ position: 'absolute', left: 430, top: 200, width: 220, height: 220, borderRadius: 52, overflow: 'hidden', transform: `scale(${0.6 + 0.4 * a})`, opacity: k(f, 2, 10), boxShadow: '0 30px 70px rgba(0,0,0,0.5)' }}>
        <Img src={staticFile('icon.png')} style={{ width: '100%', height: '100%' }} />
      </div>
      <div style={{ position: 'absolute', top: 450, width: '100%', textAlign: 'center', fontFamily: app.latin ? LAT : AR, fontWeight: 700, fontSize: 100, color: '#fff', direction: app.latin ? 'ltr' : 'rtl', opacity: k(f, 8, 22) }}>{app.name}</div>
      <div style={{ position: 'absolute', left: 90, right: 90, top: 640, borderRadius: 40, background: C.gold, color: C.navy, textAlign: 'center', fontFamily: AR, fontWeight: 700, fontSize: 82, padding: '26px 20px', ...popIn(f, 16) }}>جرّب مجاناً 30 يوماً</div>
      <div style={{ position: 'absolute', top: 860, width: '100%', textAlign: 'center', fontFamily: AR, fontSize: 50, color: C.skyL, opacity: k(f, 50, 62) }}>الهاتف والواتساب</div>
      <div style={{ position: 'absolute', top: 930, width: '100%', textAlign: 'center', fontFamily: LAT, fontWeight: 700, fontSize: 120, color: '#fff', direction: 'ltr', opacity: k(f, 60, 70), transform: `scale(${0.8 + 0.2 * num})` }}>0661 61 94 23</div>
      <div style={{ position: 'absolute', top: 1120, width: '100%', textAlign: 'center', fontFamily: LAT, fontSize: 52, color: '#fff', direction: 'ltr', opacity: k(f, 100, 114) }}>{app.url}</div>
      <div style={{ position: 'absolute', top: 1230, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 30, opacity: k(f, 130, 146) }}>
        <div style={{ width: 150, height: 150, borderRadius: 32, overflow: 'hidden', background: '#F3F9F9' }}><Img src={staticFile('riyadhiyati.png')} style={{ width: '100%', height: '100%' }} /></div>
        <div style={{ fontFamily: AR, color: '#fff', direction: 'rtl' }}><div style={{ fontSize: 56, fontWeight: 700 }}>رياضياتي</div><div style={{ fontFamily: LAT, fontSize: 40, direction: 'ltr', opacity: 0.85 }}>facebook.com/riyadhiyati</div></div>
      </div>
      <div style={{ position: 'absolute', bottom: 60, width: '100%', textAlign: 'center', fontFamily: AR, fontSize: 36, color: 'rgba(255,255,255,0.6)', opacity: k(f, 150, 166) }}>{app.foot}</div>
    </AbsoluteFill>
  );
};
