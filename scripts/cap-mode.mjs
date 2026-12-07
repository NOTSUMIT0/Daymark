import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const mode = process.argv[2];
const rootDir = process.cwd();
const configPath = path.join(rootDir, 'capacitor.config.json');

if (!['emu', 'usb', 'prod'].includes(mode)) {
  console.error('Usage: node scripts/cap-mode.mjs <emu|usb|prod>');
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

function run(cmd, allowFailure = false) {
  console.log(`\n> ${cmd}`);
  try {
    execSync(cmd, { stdio: 'inherit', cwd: rootDir });
    return true;
  } catch (err) {
    if (!allowFailure) {
      throw err;
    }
    return false;
  }
}

if (mode === 'emu') {
  config.server = {
    url: 'http://10.0.2.2:5173',
    cleartext: true
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  console.log('Capacitor configured for Android Emulator Live Reload (http://10.0.2.2:5173)');
  run('npx cap copy android');
  console.log('\nNext: Run "npm run dev" in one terminal, then click Run in Android Studio.');
} else if (mode === 'usb') {
  config.server = {
    url: 'http://localhost:5173',
    cleartext: true
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  console.log('Capacitor configured for USB Device Live Reload (http://localhost:5173)');
  const reversed = run('adb reverse tcp:5173 tcp:5173', true);
  if (!reversed) {
    console.warn('Warning: adb reverse failed (is your USB phone connected with USB Debugging enabled?). Run "adb reverse tcp:5173 tcp:5173" once connected.');
  }
  run('npx cap copy android');
  console.log('\nNext: Run "npm run dev" in one terminal, then click Run in Android Studio.');
} else if (mode === 'prod') {
  config.server = {
    androidScheme: 'https'
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  console.log('Capacitor restored to Offline Production HTTPS bundle mode.');
  run('npm run build');
  run('npx cap sync android');
  console.log('\nReady: Open Android Studio and click Build -> Build APK(s) for offline APK.');
}
