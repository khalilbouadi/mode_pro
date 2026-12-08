// مكوّنات مشتركة: الخطوط، الألوان، الهاتف، الترجمة، العناوين، أدوات الحركة
import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Img, continueRender, delayRender, interpolate, staticFile, Easing, useCurrentFrame } from 'remotion';

export const C = {
  navy: '#0F2942', deep: '#001428', mid: '#1E3A5F', sky: '#0284C7', skyL: '#bae6fd', ok: '#047857', okL: '#86efac',
  paper: '#F6F3EC', ink: '#0b1c30', line: '#E2E8F0', muted: '#64748B', red: '#B91C1C', gold: '#38BDF8', orange: '#D97706',
};
export const AR = 'AMI, serif';
export const LAT = 'AMI, serif';

export const ease = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.45, 0, 0.25, 1),
  pop: Easing.bezier(0.2, 1.3, 0.3, 1), // y1>1 : هبوط بارتداد خفيف
  in: Easing.in(Easing.quad),
};
export const k = (f: number, a: number, b: number, from = 0, to = 1, e: (t: number) => number = ease.out) =>
  interpolate(f, [a, b], [from, to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });
export const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };

// تحميل الخطوط قبل الرسم
const FONTS: [string, string, string][] = [
  ['AMI', 'amiri-arabic-400-normal.woff2', '400'],
  ['AMI', 'amiri-arabic-700-normal.woff2', '700'],
  ['AMI', 'amiri-latin-400-normal.woff2', '400'],
  ['AMI', 'amiri-latin-700-normal.woff2', '700'],
];
export const FontGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [handle] = useState(() => delayRender('fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(FONTS.map(([fam, file, w]) => {
      const ff = new FontFace(fam, `url(${staticFile('fonts/' + file)})`, { weight: w });
      return ff.load().then((f) => { (document.fonts as any).add(f); });
    })).then(() => { setReady(true); continueRender(handle); });
  }, [handle]);
  return ready ? <>{children}</> : null;
};

// خلفية كحلية بتوهج
export const NavyBG: React.FC<{ glowY?: number; glow?: number }> = ({ glowY = 0.42, glow = 1 }) => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 70) * 30;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 75% at 50% ${glowY * 100 - 15}%, ${C.mid} 0%, ${C.navy} 45%, ${C.deep} 100%)` }}>
      <div style={{ position: 'absolute', width: 1000, height: 1000, borderRadius: '50%', left: 40 + drift, top: glowY * 1920 - 500,
        background: `radial-gradient(circle, rgba(2,132,199,${0.38 * glow}) 0%, transparent 62%)` }} />
    </AbsoluteFill>
  );
};

// هاتف بإطار؛ المحتوى بإحداثيات الشاشة 390×844 (CSS px للتطبيق)
export const PHONE = { w: 540, bezel: 14 };
export const phoneK = (w = PHONE.w, bezel = PHONE.bezel) => (w - bezel * 2) / 390;
export const phoneH = (w = PHONE.w, bezel = PHONE.bezel) => 844 * phoneK(w, bezel) + bezel * 2;
export const Phone: React.FC<{
  src: string; x: number; y: number; w?: number; scrollY?: number; pageH?: number; blur?: number; dim?: number;
  children?: React.ReactNode; style?: React.CSSProperties; shadow?: number;
}> = ({ src, x, y, w = PHONE.w, scrollY = 0, pageH = 844, blur = 0, dim = 0, children, style, shadow = 1 }) => {
  const bezel = Math.round(w * 0.026);
  const kk = (w - bezel * 2) / 390;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: 844 * kk + bezel * 2, borderRadius: w * 0.115, padding: bezel,
      background: '#0a1420', boxShadow: `0 ${60 * shadow}px ${120 * shadow}px rgba(0,8,24,${0.5 * shadow}), inset 0 0 0 2px rgba(255,255,255,0.08)`, ...style }}>
      <div style={{ position: 'relative', width: 390 * kk, height: 844 * kk, borderRadius: w * 0.09, overflow: 'hidden', background: '#F8FAFC' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 844, zoom: kk, filter: blur ? `blur(${blur}px)` : undefined }}>
          <div style={{ position: 'absolute', left: 0, top: -scrollY, width: 390, height: pageH }}>
            <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: 0, width: 390, height: pageH }} />
            {children}
          </div>
        </div>
        {dim > 0 && <div style={{ position: 'absolute', inset: 0, background: `rgba(0,14,30,${dim})` }} />}
      </div>
    </div>
  );
};

// عنوان قصير أعلى المشهد (يدخل كلمة كلمة: blur-slide)
export const Words: React.FC<{ text: string; f: number; start: number; gap?: number; dur?: number; dy?: number; style?: React.CSSProperties }> = ({ text, f, start, gap = 4, dur = 12, dy = 40, style }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.28em', direction: 'rtl', ...style }}>
    {text.split(' ').map((w, i) => {
      const p = k(f, start + i * gap, start + i * gap + dur, 0, 1, Easing.out(Easing.cubic));
      return <span key={i} style={{ display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * dy}px)`, filter: `blur(${(1 - p) * 10}px)` }}>{w}</span>;
    })}
  </div>
);

export const Headline: React.FC<{ f: number; title: string; kicker?: string; light?: boolean; start?: number; top?: number }> = ({ f, title, kicker, light, start = 4, top = 120 }) => (
  <div style={{ position: 'absolute', left: 60, right: 60, top, textAlign: 'center', fontFamily: AR }}>
    {kicker && <div style={{ opacity: k(f, start, start + 10), fontSize: 38, fontWeight: 700, color: light ? C.sky : C.skyL, marginBottom: 6 }}>{kicker}</div>}
    <Words text={title} f={f} start={start + 3} style={{ fontSize: 84, fontWeight: 900, color: light ? C.navy : '#fff', lineHeight: 1.25 }} />
  </div>
);

// ترجمة التعليق الصوتي أسفل الشاشة
export type Cap = { from: number; to: number; text: string };
export const Captions: React.FC<{ caps: Cap[] }> = ({ caps }) => {
  const f = useCurrentFrame();
  const c = caps.find((x) => f >= x.from - 2 && f < x.to + 4);
  if (!c) return null;
  const op = Math.min(k(f, c.from - 2, c.from + 4), 1 - k(f, c.to - 2, c.to + 4, 0, 1, Easing.linear));
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: 1590, display: 'flex', justifyContent: 'center', opacity: op }}>
      <div style={{ direction: 'rtl', fontFamily: AR, fontWeight: 700, fontSize: 58, lineHeight: 1.42, color: '#fff', textAlign: 'center',
        background: 'rgba(0,20,40,0.8)', borderRadius: 26, padding: '16px 34px', maxWidth: 960, boxShadow: '0 10px 30px rgba(0,0,0,0.25)' }}>
        {c.text}
      </div>
    </div>
  );
};

// مؤشر اليد (سهم)
export const Cursor: React.FC<{ x: number; y: number; s?: number; op?: number }> = ({ x, y, s = 1, op = 1 }) => (
  <svg width={84 * s} height={84 * s} viewBox="0 0 28 28" style={{ position: 'absolute', left: x - 3.4 * 3 * s, top: y - 1.7 * 3 * s, opacity: op, filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.45))' }}>
    <path d="M2 1 L2 23 L8 17.5 L11.5 25 L15.5 23.2 L12 15.8 L20 15 Z" fill="#ffffff" stroke="#2A1B5C" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

// حاسوب محمول؛ لقطة الشاشة 1440×900
export const Laptop: React.FC<{ src: string; x: number; y: number; w: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ src, x, y, w, style, children }) => {
  const pad = Math.round(w * 0.016), sw = w - pad * 2, sh = sw * 900 / 1440;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, ...style }}>
      <div style={{ width: w, height: sh + pad * 2, borderRadius: w * 0.028, background: '#0a1420', padding: pad, boxShadow: '0 50px 110px rgba(0,8,24,0.55), inset 0 0 0 2px rgba(255,255,255,0.08)' }}>
        <div style={{ position: 'relative', width: sw, height: sh, borderRadius: w * 0.012, overflow: 'hidden', background: '#fff' }}>
          <Img src={staticFile(src)} style={{ width: '100%', height: '100%' }} />
          {children}
        </div>
      </div>
      <div style={{ width: w * 1.12, marginLeft: -w * 0.06, height: w * 0.034, background: 'linear-gradient(#cfd8e3, #93a3b8)', borderRadius: `0 0 ${w * 0.03}px ${w * 0.03}px` }} />
    </div>
  );
};
export const laptopScreen = (w: number) => { const pad = Math.round(w * 0.016); return { pad, sw: w - pad * 2, sh: (w - pad * 2) * 900 / 1440 }; };
