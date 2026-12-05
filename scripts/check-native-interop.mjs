// Cross-runtime check using the actual Swift PresetLibrary. No MIDI access.
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createPreset, parseDocument, presetBytes, referenceTime } from '../src/library.mjs';
import { PROFILE, updateParameter } from '../src/protocol.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const runner = join(root, 'scripts/swift.sh');
await access(runner).catch(() => { throw new Error('Execute dentro do repositório completo do Cube Baby Studio, com macOS e Swift 6.'); });
const directory = await mkdtemp(join(tmpdir(), 'cube-web-interop-'));
const read = async name => parseDocument(await readFile(join(directory, name), 'utf8'));
const write = async (name, doc) => writeFile(join(directory, name), JSON.stringify(doc, null, 2));
const single = preset => ({ schemaVersion: 1, preset });
async function native(phase) {
  await new Promise((resolveRun, reject) => {
    const child = spawn(runner, ['test', '--filter', 'WebPresetInteroperabilityTests'], {
      cwd: root, stdio: 'inherit',
      env: { ...process.env, CUBE_WEB_INTEROP_DIR: directory, CUBE_WEB_INTEROP_PHASE: phase },
    });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolveRun() : reject(new Error(`Ensaio Swift falhou: ${code}.`)));
  });
}
try {
  const raw = Uint8Array.from([0, 3, 8, 4, 32, 64, 12, 40, 0, 1, 1, 1, 1, 211, 244, 255]);
  const web = createPreset('Web timbre 🎸', 'Ação & reação', 'Anotação web\nSegunda linha.', raw);
  Object.assign(web, { id: '10000000-0000-4000-8000-000000000001', createdAt: 712345678.125 });
  web.parameters['future.cutoff'] = .375;
  const future = { ...structuredClone(web), id: '10000000-0000-4000-8000-000000000002', name: 'Web future profile', deviceProfile: 'future-profile', devicePayload: '/wCAKg==' };
  const metadata = { ...structuredClone(web), id: '10000000-0000-4000-8000-000000000003', name: 'Web metadata only', parameters: { 'future.resonance': .625 } };
  delete metadata.devicePayload; delete metadata.deviceProfile;
  await write('web-single.json', single(web));
  await write('web-library.json', { schemaVersion: 1, presets: [future, metadata] });
  await native('native-export');
  const entries = await read('native-library.json'); assert.equal(entries.length, 5);
  const unicode = entries.find(p => p.name === '🎸'.repeat(120));
  assert.ok(unicode); assert.equal(unicode.category, '🎛️'.repeat(80));
  assert.equal(unicode.notes, 'e\u0301'.repeat(10000));
  assert.equal(unicode.parameters['e\u0301'.repeat(100)], .5);
  for (const source of [web, future, metadata]) {
    const result = entries.find(p => p.name === source.name); assert.ok(result, source.name);
    for (const key of ['name', 'category', 'notes', 'createdAt', 'parameters', 'devicePayload', 'deviceProfile']) assert.deepEqual(result[key], source[key], `${source.name}: ${key}`);
    assert.notEqual(result.id.toLowerCase(), source.id);
  }
  assert.throws(() => presetBytes(entries.find(p => p.name === future.name)), /Perfil sem suporte/);
  const [seed] = await read('native-single.json');
  assert.equal(seed.deviceProfile, PROFILE); assert.equal(seed.parameters['future.cutoff'], .1875);
  const original = presetBytes(seed), modified = updateParameter(original, 'gain', 7);
  const returned = {
    ...seed, name: 'Native seed · editado na web', updatedAt: referenceTime(),
    parameters: { ...seed.parameters, '1': 7 },
    devicePayload: Buffer.from(modified).toString('base64'),
  };
  await write('web-return.json', single(returned));
  await native('web-return');
  const [roundtrip] = await read('native-roundtrip.json');
  assert.equal(roundtrip.name, returned.name); assert.equal(roundtrip.createdAt, seed.createdAt);
  assert.deepEqual(roundtrip.parameters, returned.parameters);
  assert.deepEqual(presetBytes(roundtrip), modified);
  assert.deepEqual(presetBytes(roundtrip).slice(13), original.slice(13));
  console.log('Intercâmbio real aprovado: Web → Swift → Web e Swift → Web → Swift.');
  console.log('JSON individual/biblioteca, Unicode, datas, parâmetros extras e payloads opacos preservados. Nenhum hardware acessado.');
} finally { await rm(directory, { recursive: true, force: true }); }
