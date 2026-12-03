import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'dz.mode.modepro',
  appName: 'ModePro',
  webDir: 'dist',
  android: { allowMixedContent: true },
  plugins: {
    // fetch عبر الطبقة الأصلية: الوصول إلى خادم الحاسوب (http على الشبكة المحلية) دون قيود CORS
    CapacitorHttp: { enabled: true },
  },
}

export default config
