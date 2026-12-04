const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { build } = require('./build');
const ROOT = path.resolve(__dirname, '..');
const TARGETS = ['chrome', 'firefox'];
const STAGING_NAME = /^\.peek-package-(\d+)-[a-zA-Z0-9]{6}$/;
const VERSION = /^\d+\.\d+\.\d+(?:\.\d+)?$/;
const activeDestinations = new Set();

async function readVersion() {
  const { version } = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'manifest.json'), 'utf8'));
  if (manifest.version !== version) throw new Error('Versions du manifeste et de package.json différentes.');
  return version;
}

async function pruneArchives(destination, currentVersion) {
  const archives = (await fs.readdir(destination, { withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => ({ name: entry.name, match: /^preview-link-tab-(\d+\.\d+\.\d+(?:\.\d+)?)-(?:chrome|firefox)\.zip$/.exec(entry.name) }))
    .filter(entry => entry.match);
  const versions = [...new Set(archives.map(entry => entry.match[1]))];
  versions.sort((left, right) => {
    const a = left.split('.').map(Number);
    const b = right.split('.').map(Number);
    for (let index = 0; index < 4; index++) {
      const difference = (b[index] || 0) - (a[index] || 0);
      if (difference) return difference;
    }
    return left.localeCompare(right);
  });
  const retained = new Set([currentVersion, ...versions.filter(version => version !== currentVersion).slice(0, 2)]);
  for (const archive of archives) {
    if (!retained.has(archive.match[1])) await fs.unlink(path.join(destination, archive.name));
  }
}

function archiveNames(version) {
  if (!VERSION.test(version)) throw new Error('Version des archives invalide.');
  return [...TARGETS.map(target => `preview-link-tab-${version}-${target}.zip`), 'SHA256SUMS'];
}

async function existingFile(file) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile()) throw new Error(`Une entrée non régulière occupe ${file}.`);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

async function restoreArchives(staging, destination) {
  const journal = path.join(staging, 'publication');
  if (!await existingFile(journal)) return;
  const version = await fs.readFile(journal, 'utf8');
  for (const name of archiveNames(version)) {
    if (await existingFile(path.join(staging, name))) continue;
    const backup = path.join(staging, 'backup', name);
    const output = path.join(destination, name);
    if (await existingFile(backup)) {
      const restored = path.join(staging, `restore-${name}`);
      await fs.copyFile(backup, restored);
      await fs.rename(restored, output);
    } else if (await existingFile(output)) {
      await fs.unlink(output);
    }
  }
  // Keep backups available until the whole restoration finishes.
  await fs.unlink(journal);
}

async function recoverPreviousPublication(staging, destination) {
  // Each writer creates its own claim before inspecting other claims.
  const abandoned = [];
  for (const entry of await fs.readdir(destination, { withFileTypes: true })) {
    const other = path.join(destination, entry.name);
    const match = STAGING_NAME.exec(entry.name);
    if (!entry.isDirectory() || !match || other === staging) continue;
    const pid = Number(match[1]);
    if (pid !== process.pid && isRunning(pid)) {
      throw new Error(`Une génération d’archives est déjà en cours dans ${destination}.`);
    }
    abandoned.push(other);
  }
  for (const other of abandoned) {
    await restoreArchives(other, destination);
    await fs.rm(other, { recursive: true, force: true });
  }
}

async function publishArchives(staging, destination, version, names) {
  const backup = path.join(staging, 'backup');
  await fs.mkdir(backup);
  for (const name of names) {
    const output = path.join(destination, name);
    if (await existingFile(output)) await fs.copyFile(output, path.join(backup, name));
  }

  // The journal becomes visible only once all backups are ready. Its removal
  // commits the publication, even if the process stops before cleanup.
  const journal = path.join(staging, 'publication');
  const pending = path.join(staging, 'publication.tmp');
  await fs.writeFile(pending, version);
  await fs.rename(pending, journal);
  try {
    for (const name of names) await fs.rename(path.join(staging, name), path.join(destination, name));
    await fs.unlink(journal);
  } catch (error) {
    try {
      await restoreArchives(staging, destination);
    } catch (recoveryError) {
      throw new AggregateError([error, recoveryError], `Publication et restauration incomplètes. Sauvegarde conservée dans ${staging}.`);
    }
    throw error;
  }
}

async function packageExtensions(output = path.join(__dirname, '..', 'dist', 'packages')) {
  const version = await readVersion();
  const names = archiveNames(version);
  const destination = path.resolve(output);
  await fs.mkdir(destination, { recursive: true });
  const key = await fs.realpath(destination);
  if (activeDestinations.has(key)) throw new Error(`Une génération d’archives est déjà en cours dans ${destination}.`);
  activeDestinations.add(key);
  let staging;
  try {
    staging = await fs.mkdtemp(path.join(destination, `.peek-package-${process.pid}-`));
    await recoverPreviousPublication(staging, destination);
    const checksums = [];
    for (const [index, target] of TARGETS.entries()) {
      const folder = await build(target, path.join(staging, 'build'));
      const manifest = JSON.parse(await fs.readFile(path.join(folder, 'manifest.json'), 'utf8'));
      if (manifest.version !== version) throw new Error('Versions du manifeste et de package.json différentes.');
      const name = names[index];
      const archive = path.join(staging, name);
      execFileSync('zip', ['-q', '-r', '-X', archive, '.'], { cwd: folder });
      execFileSync('unzip', ['-tq', archive]);
      const data = await fs.readFile(archive);
      checksums.push(`${createHash('sha256').update(data).digest('hex')}  ${name}`);
    }
    await fs.writeFile(path.join(staging, 'SHA256SUMS'), `${checksums.join('\n')}\n`);
    await publishArchives(staging, destination, version, names);
    await pruneArchives(destination, version);
    for (const name of names.slice(0, -1)) console.log(path.join(destination, name));
  } finally {
    try {
      if (staging && !await existingFile(path.join(staging, 'publication'))) {
        await fs.rm(staging, { recursive: true, force: true });
      }
    } finally {
      activeDestinations.delete(key);
    }
  }
}

async function prepareDistribution(outputRoot = path.join(ROOT, 'dist')) {
  await readVersion();
  for (const target of TARGETS) await build(target, outputRoot);
  await packageExtensions(path.join(outputRoot, 'packages'));
}

if (require.main === module) {
  prepareDistribution(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { packageExtensions, prepareDistribution, pruneArchives };
