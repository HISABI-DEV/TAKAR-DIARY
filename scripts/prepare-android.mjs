import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appDir = path.join(androidDir, 'app');
const resDir = path.join(appDir, 'src', 'main', 'res');

if (!fs.existsSync(appDir)) {
  console.error('Android project not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Update app name in strings.xml
const stringsXmlPath = path.join(resDir, 'values', 'strings.xml');
const stringsXml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">টাকার ডায়েরি</string>
    <string name="title_activity_main">টাকার ডায়েরি</string>
    <string name="package_name">com.takardiary.app</string>
    <string name="custom_url_scheme">com.takardiary.app</string>
</resources>
`;
fs.mkdirSync(path.dirname(stringsXmlPath), { recursive: true });
fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');

// 2. Update adaptive icon background to match Sky-White theme (#F8FAFC)
const bgXmlPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
if (fs.existsSync(path.dirname(bgXmlPath))) {
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#F8FAFC</color>
</resources>
`;
  fs.writeFileSync(bgXmlPath, bgXml, 'utf8');
}

// 3. Copy PWA icons into Android mipmap/drawable folders
const icon512 = path.join(root, 'public', 'pwa-512x512.png');
const icon192 = path.join(root, 'public', 'pwa-192x192.png');
const iconApple = path.join(root, 'public', 'apple-touch-icon.png');
const primaryIcon = fs.existsSync(icon512)
  ? icon512
  : fs.existsSync(icon192)
  ? icon192
  : iconApple;

if (primaryIcon && fs.existsSync(primaryIcon)) {
  const mipmapDirs = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];
  for (const dirName of mipmapDirs) {
    const targetDir = path.join(resDir, dirName);
    if (!fs.existsSync(targetDir)) continue;
    const srcForDensity =
      dirName === 'mipmap-mdpi' || dirName === 'mipmap-hdpi'
        ? (fs.existsSync(icon192) ? icon192 : primaryIcon)
        : primaryIcon;
    fs.copyFileSync(srcForDensity, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(srcForDensity, path.join(targetDir, 'ic_launcher_round.png'));
    fs.copyFileSync(srcForDensity, path.join(targetDir, 'ic_launcher_foreground.png'));
  }

  // Ensure adaptive icon uses the PNG foreground cleanly instead of default Android vector
  for (const anydpiFile of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const anydpiPath = path.join(resDir, 'mipmap-anydpi-v26', anydpiFile);
    if (fs.existsSync(anydpiPath)) {
      const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
      fs.writeFileSync(anydpiPath, adaptiveXml, 'utf8');
    }
  }
}

// 4. Update versionCode, versionName, and optional release signing in app/build.gradle
const appBuildGradlePath = path.join(appDir, 'build.gradle');
let gradleContent = fs.readFileSync(appBuildGradlePath, 'utf8');

const versionCode = Number(process.env.APK_VERSION_CODE || '1') || 1;
const versionName = (process.env.APK_VERSION_NAME || '1.0.0').replace(/"/g, '');

gradleContent = gradleContent
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

const keystorePath = process.env.ANDROID_KEYSTORE_PATH;
const keystorePassword = process.env.ANDROID_KEYSTORE_PASSWORD;
const keyAlias = process.env.ANDROID_KEY_ALIAS;
const keyPassword = process.env.ANDROID_KEY_PASSWORD;

if (
  keystorePath &&
  keystorePassword &&
  keyAlias &&
  keyPassword &&
  fs.existsSync(keystorePath) &&
  !gradleContent.includes('signingConfigs')
) {
  const escapedKeystore = keystorePath.replace(/\\/g, '/').replace(/'/g, "\\'");
  const signingBlock = `    signingConfigs {
        release {
            storeFile file('${escapedKeystore}')
            storePassword '${keystorePassword.replace(/'/g, "\\'")}'
            keyAlias '${keyAlias.replace(/'/g, "\\'")}'
            keyPassword '${keyPassword.replace(/'/g, "\\'")}'
        }
    }
    buildTypes {`;

  gradleContent = gradleContent.replace(/\s*buildTypes\s*\{/, `\n${signingBlock}`);
  gradleContent = gradleContent.replace(
    /(release\s*\{[\s\S]*?)(minifyEnabled\s+\w+)/,
    `$1signingConfig signingConfigs.release\n            $2`
  );
}

fs.writeFileSync(appBuildGradlePath, gradleContent, 'utf8');
console.log(
  `Prepared Android project: app_name="টাকার ডায়েরি", versionCode=${versionCode}, versionName=${versionName}`
);
