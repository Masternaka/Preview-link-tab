const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { packageExtensions, pruneArchives } = require('../../scripts/package');
const { version } = require('../../package.json');

test('la rétention garde trois versions avec leurs deux navigateurs et protège les autres entrées', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'peek-retention-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const versions = ['1.0.0', '1.9.0', '1.10.0', '1.10.0.1', '0.2.3'];
  for (const value of versions) {
    for (const target of ['chrome', 'firefox']) {
      await fs.writeFile(path.join(folder, `preview-link-tab-${value}-${target}.zip`), value);
    }
  }
  const unknown = ['notes.zip', 'preview-link-tab-0.1.0-chrome.zip.bak', 'preview-link-tab-0.1-chrome.zip', 'SHA256SUMS'];
  for (const name of unknown) await fs.writeFile(path.join(folder, name), 'préserver');
  const directory = 'preview-link-tab-0.0.1-chrome.zip';
  const symlink = 'preview-link-tab-0.0.1-firefox.zip';
  await fs.mkdir(path.join(folder, directory));
  await fs.symlink(path.join(folder, 'notes.zip'), path.join(folder, symlink));
  await pruneArchives(folder, '0.2.3');
  const expected = [...unknown, directory, symlink, ...['0.2.3', '1.10.0', '1.10.0.1']
    .flatMap(value => ['chrome', 'firefox'].map(target => `preview-link-tab-${value}-${target}.zip`))].sort();
  assert.deepEqual((await fs.readdir(folder)).sort(), expected);
  assert.equal(await fs.readFile(path.join(folder, 'SHA256SUMS'), 'utf8'), 'préserver');
  assert.ok((await fs.lstat(path.join(folder, symlink))).isSymbolicLink());
  await pruneArchives(folder, '0.2.3');
  assert.deepEqual((await fs.readdir(folder)).sort(), expected);
});

test('les archives contiennent les manifestes à la racine et des empreintes vérifiables', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'peek-archives-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  for (const value of ['90.0.0', '91.0.0', '92.0.0']) {
    for (const target of ['chrome', 'firefox']) {
      await fs.writeFile(path.join(folder, `preview-link-tab-${value}-${target}.zip`), 'ancienne archive');
    }
  }
  await packageExtensions(folder);
  await assert.rejects(fs.access(path.join(folder, 'preview-link-tab-90.0.0-chrome.zip')));
  await assert.rejects(fs.access(path.join(folder, 'preview-link-tab-90.0.0-firefox.zip')));
  assert.equal((await fs.readdir(folder)).filter(name => name.endsWith('.zip')).length, 6);
  const sums = await fs.readFile(path.join(folder, 'SHA256SUMS'), 'utf8');
  for (const target of ['chrome', 'firefox']) {
    const name = `preview-link-tab-${version}-${target}.zip`;
    const archive = path.join(folder, name);
    const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n');
    assert.ok(entries.includes('manifest.json'));
    assert.ok(entries.includes('content.js'));
    assert.ok(entries.includes('icons/icon16.png'));
    assert.ok(entries.every(entry => !entry.includes('..') && !entry.startsWith('/') && !entry.includes('node_modules') && !entry.includes('test/') && !entry.startsWith('tests/') && !entry.startsWith('docs/') && entry !== 'AGENTS.md'));
    const manifest = JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }));
    assert.equal(manifest.version, version);
    assert.equal(Boolean(manifest.background.service_worker), target === 'chrome');
    assert.equal(Boolean(manifest.background.scripts), target === 'firefox');
    const hash = createHash('sha256').update(await fs.readFile(archive)).digest('hex');
    assert.ok(sums.split('\n').includes(`${hash}  ${name}`));
    // A previous, damaged output must be replaced, rather than updated in place.
    await fs.writeFile(archive, 'ancien fichier');
  }
  await packageExtensions(folder);
  for (const target of ['chrome', 'firefox']) {
    execFileSync('unzip', ['-tq', path.join(folder, `preview-link-tab-${version}-${target}.zip`)]);
  }
});

test('un échec de publication restaure les fichiers précédents et retire les nouveaux', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'peek-publish-failure-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const chrome = `preview-link-tab-${version}-chrome.zip`;
  const firefox = `preview-link-tab-${version}-firefox.zip`;
  await fs.writeFile(path.join(folder, firefox), 'ancien ZIP Firefox');
  await fs.writeFile(path.join(folder, 'SHA256SUMS'), 'anciennes empreintes');
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (source, target) => {
    if (path.basename(source) === 'SHA256SUMS') {
      assert.ok(await fs.stat(path.join(folder, chrome)));
      throw new Error('échec de publication simulé');
    }
    return rename(source, target);
  });
  await assert.rejects(packageExtensions(folder), /échec de publication simulé/);
  assert.deepEqual((await fs.readdir(folder)).sort(), ['SHA256SUMS', firefox]);
  assert.equal(await fs.readFile(path.join(folder, firefox), 'utf8'), 'ancien ZIP Firefox');
  assert.equal(await fs.readFile(path.join(folder, 'SHA256SUMS'), 'utf8'), 'anciennes empreintes');
});

test('la prochaine génération restaure un lot interrompu avant de publier', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'peek-publish-interrupted-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const names = [`preview-link-tab-${version}-chrome.zip`, `preview-link-tab-${version}-firefox.zip`, 'SHA256SUMS'];
  for (const name of names) await fs.writeFile(path.join(folder, name), `précédent : ${name}`);
  const script = `
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const { packageExtensions } = require(process.argv[1]);
    const rename = fs.rename;
    fs.rename = async (source, target) => {
      await rename(source, target);
      if (path.basename(source) === process.argv[3]) process.kill(process.pid, 'SIGKILL');
    };
    packageExtensions(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, ['-e', script, require.resolve('../../scripts/package'), folder, names[0]]);
  assert.equal(result.signal, 'SIGKILL', result.stderr.toString());
  assert.notEqual(await fs.readFile(path.join(folder, names[0]), 'utf8'), `précédent : ${names[0]}`);
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (source, target) => {
    if (path.basename(source) === names[0]) {
      for (const name of names) assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), `précédent : ${name}`);
    }
    return rename(source, target);
  });
  await packageExtensions(folder);
  assert.deepEqual((await fs.readdir(folder)).sort(), names.sort());
  assert.match(await fs.readFile(path.join(folder, 'SHA256SUMS'), 'utf8'), /^[0-9a-f]{64} {2}preview-link-tab-/);
});

test('une seconde génération ne peut pas publier dans le même dossier', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'peek-publish-concurrent-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (source, target) => {
    if (path.basename(source) === 'publication.tmp') {
      const script = 'require(process.argv[1]).packageExtensions(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; })';
      const result = spawnSync(process.execPath, ['-e', script, require.resolve('../../scripts/package'), folder], { encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /déjà en cours/);
    }
    return rename(source, target);
  });
  await packageExtensions(folder);
});
