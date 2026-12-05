import { cp, mkdir, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'dist');
await rm(output, { recursive: true, force: true }); await mkdir(output, { recursive: true });
for (const file of ['index.html', 'src', 'assets', 'icon.svg', 'manifest.webmanifest', 'THIRD_PARTY_NOTICES.md']) {
  await cp(resolve(root, file), resolve(output, file), { recursive: true });
}
async function files(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) result.push(...await files(resolve(directory, entry.name), `${name}/`));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}
const paths = await files(output), digest = createHash('sha256');
for (const path of paths) digest.update(path).update(await readFile(resolve(output, path)));
let sw = await readFile(resolve(root, 'sw.js'), 'utf8');
sw = sw.replace('cube-baby-web-v1', `cube-baby-web-${digest.digest('hex').slice(0, 12)}`);
sw = sw.replace(/const ASSETS = .*?;/, `const ASSETS = ${JSON.stringify(['./', ...paths.map(p => './' + p)])};`);
await writeFile(resolve(output, 'sw.js'), sw);
await writeFile(resolve(output, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: midi=(self), microphone=(self)\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'\n/sw.js\n  Cache-Control: no-cache\n`);
console.log(`Build estático concluído: Web/dist (${paths.length} arquivos no cache offline)`);
