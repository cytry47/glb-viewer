// One click: starts the library server hidden if it isn't running yet, then opens the page in the normal browser.
//   node launch.mjs            open the library
//   node launch.mjs shortcut   put "Asset Library" on the desktop
//   node launch.mjs stop       stop the server that launch.mjs started
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = JSON.parse(fs.readFileSync(path.join(HERE, 'roots.json'), 'utf8')).port || 4232, URL_ = `http://localhost:${PORT}/`, PID = path.join(HERE, '.cache', 'server.pid');
const up = () => fetch(URL_ + 'api/marks', { signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false);
if (process.argv[2] === 'shortcut') {
  const q = s => "'" + s.replace(/'/g, "''") + "'";
  const ps = `$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Asset Library.lnk')); $s.TargetPath="$env:SystemRoot\\System32\\conhost.exe"; $s.Arguments='--headless "'+${q(process.execPath)}+'" "'+${q(path.join(HERE, 'launch.mjs'))}+'"'; $s.WorkingDirectory=${q(HERE)}; $s.IconLocation=${q(path.join(HERE, 'icon.ico'))}; $s.Description='All our 3D models'; $s.Save(); $s.FullName`;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }); console.log(r.stdout, r.stderr); process.exit(r.status);
}
if (process.argv[2] === 'stop') { try { process.kill(+fs.readFileSync(PID, 'utf8')); fs.rmSync(PID); console.log('stopped'); } catch (e) { console.log('not running: ' + e.message); } process.exit(0); }
if (!(await up())) {
  fs.mkdirSync(path.join(HERE, '.cache'), { recursive: true }); const log = fs.openSync(path.join(HERE, '.cache', 'server.log'), 'w');
  const c = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { cwd: HERE, detached: true, windowsHide: true, stdio: ['ignore', log, log] }); fs.writeFileSync(PID, String(c.pid)); c.unref();
  for (let i = 0; i < 40 && !(await up()); i++) await new Promise(r => setTimeout(r, 250));
}
if (process.argv[2] !== 'quiet') spawn('explorer.exe', [URL_], { detached: true, stdio: 'ignore' }).unref();
setTimeout(() => process.exit(0), 300);
