// Builds dist/tab-switchback-<version>.zip from the extension folder, ready to
// upload to the Chrome Web Store. Uses `zip` on macOS/Linux and PowerShell's
// Compress-Archive on Windows.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const { version } = JSON.parse(readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
const out = path.join(root, 'dist', `tab-switchback-${version}.zip`);
mkdirSync(path.dirname(out), { recursive: true });
rmSync(out, { force: true });

if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${ext}\\*' -DestinationPath '${out}'`], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-X', '-q', out, '.', '-x', '.*'], { cwd: ext, stdio: 'inherit' });
}
console.log(`Built ${path.relative(root, out)}`);
