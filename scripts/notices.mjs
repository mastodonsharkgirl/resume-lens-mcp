import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
let output = 'RESUME LENS MCP — THIRD-PARTY NOTICES\n\nGenerated from package-lock.json. Runtime packages only; optional packages for other platforms may not be installed here.\n\n';
for (const [location, info] of Object.entries(lock.packages)) {
  if (!location || info.dev) continue;
  const name = location.split('node_modules/').at(-1);
  output += `\n${'='.repeat(72)}\n${name}@${info.version}\nDeclared license: ${info.license ?? 'See upstream package'}\nRegistry archive: ${info.resolved ?? 'Not recorded'}\n`;
  let files;
  try { files = await readdir(location); } catch { output += 'Package absent on this host; consult the pinned registry archive for its license text.\n'; continue; }
  const licenses = files.filter(file => /^(?:license|licence|copying|notice)(?:[._-].*)?$/i.test(file));
  for (const file of licenses) {
    try { output += `\n--- ${file} ---\n${await readFile(path.join(location, file), 'utf8')}\n`; } catch { /* Record metadata even if a file cannot be read as text. */ }
  }
  if (!licenses.length) output += 'No top-level license file found; consult the package metadata and upstream archive.\n';
}
await writeFile('THIRD-PARTY-NOTICES.txt', output.replace(/[ \t]+$/gm, '').trimEnd() + '\n');
console.log('Generated THIRD-PARTY-NOTICES.txt from the pinned runtime dependency inventory.');
