# يولّد src/timing.json من بدايات فقرات التعليق (بالثواني) ونصوص الترجمة
import json, sys

FPS = 30


def build(cfg, out):
    starts, end, caps, cues, ids = cfg['starts'], cfg['end'], cfg['caps'], cfg['cues'], cfg['ids']
    fr = [round(s * FPS) for s in starts]
    vo_end = round(end * FPS)
    duration = vo_end + cfg.get('tail', 75)
    scenes = []
    for i, sid in enumerate(ids):
        a = fr[i]
        b = fr[i + 1] if i + 1 < len(fr) else duration
        scenes.append({'id': sid, 'from': a, 'dur': b - a})
    captions = []
    cue_f = [round(c * FPS) + 3 for c in cues]
    for i, parts in enumerate(caps):
        a = fr[i] + 3
        b = (fr[i + 1] if i + 1 < len(fr) else vo_end) - 6
        if i == 0:  # الخطّاف: مع كل سؤال
            for j, t in enumerate(parts):
                captions.append({'from': cue_f[j], 'to': (cue_f[j + 1] - 6) if j + 1 < len(parts) else b, 'text': t})
            continue
        tot = sum(len(p) for p in parts)
        t = a
        for p in parts:
            n = round((b - a) * len(p) / tot)
            captions.append({'from': t, 'to': t + n - 4, 'text': p})
            t += n
    json.dump({'id': cfg['id'], 'duration': duration, 'voEnd': vo_end, 'cues': cue_f, 'scenes': scenes, 'captions': captions},
              open(out, 'w'), ensure_ascii=False, indent=1)
    print(cfg['id'], 'duration', duration, duration / FPS)


if __name__ == '__main__':
    build(json.load(open(sys.argv[1])), sys.argv[2])
