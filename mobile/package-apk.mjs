import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root } from '../tools/release-books.mjs';
import { verifyAssets } from './assets.mjs';
import { getTextbooks } from './textbooks.mjs';

const mobile = path.join(root, 'mobile');
const android = path.join(mobile, 'android');
const run = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const cap = path.join(mobile, 'node_modules/@capacitor/cli/bin/capacitor');
const withContent = process.argv.includes('--content');
const lan = process.argv.includes('--lan');
if (withContent && lan || lan !== fs.existsSync(path.join(mobile, 'www/lan-catalog.json')))
  throw new Error('Rebuild the requested Android variant first');
const textbooks = await getTextbooks(withContent);
verifyAssets(path.join(mobile, 'www'), textbooks);
if (withContent !== fs.existsSync(path.join(mobile, 'www/voice'))) throw new Error('Rebuild the requested Android variant first');
if (!fs.existsSync(android)) run(mobile, process.execPath, [cap, 'add', 'android']);
run(mobile, process.execPath, [cap, 'sync', 'android']);
verifyAssets(path.join(android, 'app/src/main/assets/public'), textbooks);
// Keep the generated platform disposable. Apply branding only to the debug source set.
fs.cpSync(path.join(mobile, 'debug'), path.join(android, 'app/src/debug'), { recursive: true });
const debug = path.join(android, 'app/src/debug');
const java = path.join(debug, 'java/app/livebook/lite');
for (const name of ['LiveBookLanPlugin.java', 'LanTransfer.java']) {
  const dest = path.join(java, name);
  if (lan) {
    fs.mkdirSync(java, { recursive: true });
    fs.copyFileSync(path.join(mobile, 'lan', name), dest);
  } else if (fs.existsSync(dest)) {
    if (!fs.readFileSync(dest).equals(fs.readFileSync(path.join(mobile, 'lan', name))))
      throw new Error('Edited generated LAN source. Preserve it before switching variants.');
    fs.unlinkSync(dest);
  }
}
if (lan) {
  const manifest = path.join(debug, 'AndroidManifest.xml');
  fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace('    <application', [
    '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '    <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />',
    '    <application',
  ].join('\n')));
  const modify = (name, change) => {
    const file = path.join(android, 'app/src/main/assets', name);
    const obj = JSON.parse(fs.readFileSync(file, 'utf8'));
    change(obj);
    fs.writeFileSync(file, JSON.stringify(obj));
  };
  modify('capacitor.plugins.json', plugins => plugins.push({ pkg: 'livebook-lan', classpath: 'app.livebook.lite.LiveBookLanPlugin' }));
  // Prevent debug logs from recording the short-lived pairing code.
  modify('capacitor.config.json', config => { config.android.loggingBehavior = 'none'; });
}
if (process.argv.includes('--sync-only')) process.exit(0);
const args = ['--no-daemon', '--max-workers=3', ':app:assembleDebug'];
if (withContent || lan) args.push('--init-script', path.join(mobile, 'content-version.gradle'));
if (lan) args.push('-PlivebookLan=true');
if (process.argv.includes('--offline')) args.unshift('--offline');
run(android, './gradlew', args);
const apk = path.join(android, 'app/build/outputs/apk/debug/app-debug.apk');
if (!fs.statSync(apk).size) throw new Error('Missing APK');
console.log('Debug APK:', apk);
