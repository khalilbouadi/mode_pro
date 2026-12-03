# ModePro

نقطة بيع ومخزون بالمقاسات والألوان لمحلات الملابس والأحذية (الجزائر). React + Vite + Dexie، أندرويد (Capacitor) وويندوز (Electron).

- `npm ci` ثم `npm run dev` للتجربة، `npm run build` للبناء.
- كل دفع إلى `main` يبني `ModePro.apk` و`ModePro-Setup-<الإصدار>.exe` في Releases (`.github/workflows/build.yml`).
- مولّد التراخيص: `tools/ModePro-License-Generator.html` (يُعاد بناؤه بـ `npm run gen`).
- مفتاح توقيع أندرويد: `android-signing/modepro.keystore` (كلمة السر `android`) — احتفظ بنسخة منه.
