"""يعدّل مشروع أندرويد المولَّد بـ cap add android: التوقيع الثابت، الإصدار، الكاميرا، http المحلي، الأيقونات."""
import os, re, shutil, sys

ver = sys.argv[1]            # 1.0.37
code = sys.argv[2]           # 37
root = 'android'

# التوقيع الثابت + رقم الإصدار
g = open(f'{root}/app/build.gradle', encoding='utf-8').read()
g = re.sub(r'versionCode \d+', f'versionCode {code}', g)
g = re.sub(r'versionName "[^"]*"', f'versionName "{ver}"', g)
if 'mpStable' not in g:
    g = g.replace('    buildTypes {', '''    signingConfigs {
        mpStable {
            storeFile file("${rootDir}/../android-signing/modepro.keystore")
            storePassword "android"
            keyAlias "modepro"
            keyPassword "android"
        }
    }
    buildTypes {
        debug { signingConfig signingConfigs.mpStable }''', 1)
open(f'{root}/app/build.gradle', 'w', encoding='utf-8').write(g)

# الكاميرا وhttp على الشبكة المحلية
mf = f'{root}/app/src/main/AndroidManifest.xml'
m = open(mf, encoding='utf-8').read()
if 'android.permission.CAMERA' not in m:
    m = m.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n\n    <application', 1)
if 'usesCleartextTraffic' not in m:
    m = m.replace('<application', '<application\n        android:usesCleartextTraffic="true"', 1)
# ماسح Google للباركود (ML Kit): تنزيل الوحدة تلقائياً مع التطبيق
if 'com.google.mlkit.vision.DEPENDENCIES' not in m:
    m = m.replace('</application>', '    <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui"/>\n    </application>', 1)
open(mf, 'w', encoding='utf-8').write(m)

# الأيقونات المولَّدة مسبقاً في build/icons/
sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, s in sizes.items():
    base = f'{root}/app/src/main/res/mipmap-{d}'
    os.makedirs(base, exist_ok=True)
    for name in ('ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'):
        shutil.copyfile(f'build/icons/mipmap-{d}/ic_launcher.png', f'{base}/{name}')
# إلغاء الأيقونة التكيّفية الافتراضية لتظهر أيقونتنا
for f in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    p = f'{root}/app/src/main/res/mipmap-anydpi-v26/{f}'
    if os.path.exists(p):
        os.remove(p)
print('android patched', ver, code)
