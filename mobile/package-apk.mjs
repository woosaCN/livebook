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
const textbooks = await getTextbooks(withContent);
verifyAssets(path.join(mobile, 'www'), textbooks);
if (withContent !== fs.existsSync(path.join(mobile, 'www/voice'))) throw new Error('Rebuild the requested Android variant first');
if (!fs.existsSync(android)) run(mobile, process.execPath, [cap, 'add', 'android']);
run(mobile, process.execPath, [cap, 'sync', 'android']);
verifyAssets(path.join(android, 'app/src/main/assets/public'), textbooks);
// Keep the generated platform disposable. Apply branding only to the debug source set.
fs.cpSync(path.join(mobile, 'debug'), path.join(android, 'app/src/debug'), { recursive: true });
const args = ['--no-daemon', '--max-workers=3', ':app:assembleDebug'];
if (withContent) args.push('--init-script', path.join(mobile, 'content-version.gradle'));
if (process.argv.includes('--offline')) args.unshift('--offline');
run(android, './gradlew', args);
const apk = path.join(android, 'app/build/outputs/apk/debug/app-debug.apk');
if (!fs.statSync(apk).size) throw new Error('Missing APK');
console.log('Debug APK:', apk);
