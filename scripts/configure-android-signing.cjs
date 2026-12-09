const fs = require('node:fs');
const path = require('node:path');

const requiredVariables = [
  'ANDROID_KEYSTORE_PATH',
  'ANDROID_KEYSTORE_PASSWORD',
  'ANDROID_KEY_ALIAS',
  'ANDROID_KEY_PASSWORD',
];
if (requiredVariables.some((name) => !process.env[name])) {
  throw new Error('Android signing secrets are not fully configured.');
}

const buildFile = path.join(process.cwd(), 'android', 'app', 'build.gradle');
const source = fs.readFileSync(buildFile, 'utf8');
const debugSigning = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }`;
if (!source.includes(debugSigning)) {
  throw new Error('Generated Android signing configuration did not match the expected Expo template.');
}

const releaseSigning = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            storeFile file(providers.environmentVariable('ANDROID_KEYSTORE_PATH').get())
            storePassword providers.environmentVariable('ANDROID_KEYSTORE_PASSWORD').get()
            keyAlias providers.environmentVariable('ANDROID_KEY_ALIAS').get()
            keyPassword providers.environmentVariable('ANDROID_KEY_PASSWORD').get()
        }
    }`;
let updated = source.replace(debugSigning, releaseSigning);
const releaseConfig = updated.lastIndexOf('signingConfig signingConfigs.debug');
if (releaseConfig < 0) {
  throw new Error('Generated Android release signing target was not found.');
}
updated = `${updated.slice(0, releaseConfig)}signingConfig signingConfigs.release${updated.slice(releaseConfig + 'signingConfig signingConfigs.debug'.length)}`;
fs.writeFileSync(buildFile, updated);
