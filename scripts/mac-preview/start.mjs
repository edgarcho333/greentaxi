import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startWeb } from './web.mjs';

const mobile = fileURLToPath(new URL('../../mobile/', import.meta.url));
const env = { ...process.env, EXPO_PUBLIC_SCHEDULE_PREVIEW: '1', EXPO_NO_TELEMETRY: '1' };
const standard = '/Applications/Xcode.app/Contents/Developer';

function run(command, args, options = {}) {
  return spawnSync(command, args, { cwd: mobile, env, stdio: 'inherit', encoding: 'utf8', ...options });
}

function chooseIPhone() {
  const query = () =>
    run('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], {
      stdio: 'pipe',
      timeout: 30000,
    });
  let result = query();
  if (result.status !== 0 && existsSync(standard)) {
    env.DEVELOPER_DIR = standard;
    result = query();
  }
  if (result.status !== 0) {
    console.log('გახსენი Xcode და დაასრულე საწყისი დაყენება.');
    return;
  }
  const { devices } = JSON.parse(result.stdout);
  const phones = Object.entries(devices)
    .filter(([runtime]) => runtime.includes('.iOS-'))
    .sort(([a], [b]) => b.localeCompare(a, 'en', { numeric: true }))
    .flatMap(([, list]) => list)
    .filter(
      (d) =>
        d.isAvailable !== false &&
        (d.deviceTypeIdentifier?.includes('.iPhone-') || d.name.startsWith('iPhone')),
    );
  if (!phones.length) console.log('Xcode-ში გახსენი Settings → Components და დაამატე iOS Simulator.');
  return phones.find((d) => d.state === 'Booted') ?? phones[0];
}

const expo = mobile + 'node_modules/expo/bin/cli';
function installModules() {
  const lock = createHash('sha256')
    .update(readFileSync(mobile + 'package-lock.json'))
    .digest('hex');
  const stamp = mobile + 'node_modules/.green-taxi-preview';
  if (!existsSync(expo) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== lock) {
    console.log('მზადდება აპის მოდულები. პირველ გაშვებას ინტერნეტი სჭირდება.');
    const args = ['ci', '--include=dev', '--no-audit', '--no-fund'];
    const result =
      process.platform === 'win32' ? run('cmd.exe', ['/d', '/c', 'npm.cmd', ...args]) : run('npm', args);
    if (result.status !== 0)
      throw new Error('მოდულების დაყენება ვერ მოხერხდა. გადაამოწმე ინტერნეტი და Node.js-ის ვერსია.');
    writeFileSync(stamp, lock);
  }
}

function startIOS() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!((major === 22 && minor >= 13) || (major === 24 && minor >= 3) || major >= 25)) {
    console.log('iPhone-ისთვის რეკომენდებულია Node.js 24 LTS-ის ბოლო განახლება.');
    return false;
  }
  const device = chooseIPhone();
  if (!device) return false;
  console.log('iPhone-ის სიმულატორი · ' + device.name);
  if (run('xcrun', ['simctl', 'bootstatus', device.udid, '-b'], { timeout: 120000 }).status !== 0)
    return false;

  installModules();
  console.log('იხსნება Expo Go. მუშაობისას Terminal დატოვე ღია. გასაჩერებლად დააჭირე Control + C.');
  const result = run(process.execPath, [expo, 'start', '--go', '--ios', '--localhost']);
  return result.status === 0 || result.signal === 'SIGINT' || result.status === 130;
}

function startBrowser() {
  // The portable ZIP includes a web export. A Git checkout builds from its own sources.
  if (existsSync(mobile + 'dist/.mac-preview') && existsSync(mobile + 'dist/index.html')) {
    return startWeb();
  }
  installModules();
  console.log('მზადდება ბრაუზერის ვერსია…');
  const output = fileURLToPath(new URL('../../.data/mac-preview-web/', import.meta.url));
  const result = run(process.execPath, [expo, 'export', '--platform', 'web', '--output-dir', output]);
  if (result.status !== 0) throw new Error('ბრაუზერის ვერსია ვერ აიწყო.');
  return startWeb(output);
}

console.log('Green Taxi · მოქმედი განრიგი · ჯავშნის გაგზავნა გამორთულია');
try {
  if (process.argv.includes('--web') || process.platform !== 'darwin' || !startIOS()) startBrowser();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
