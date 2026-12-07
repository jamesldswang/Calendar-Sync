import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const run = (cmd) =>
  execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const parseSemver = (tag) => {
  const m = tag.match(/^v(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

const compareSemver = (a, b) => {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
};

const printOnly = process.argv.includes('--print-only');

const existingOnHead = run('git tag --points-at HEAD --list "v*"')
  .split('\n')
  .filter(Boolean);

if (existingOnHead.length > 0) {
  if (printOnly) {
    console.log(existingOnHead[0]);
  }
  process.exit(0);
}

const pkgPath = path.resolve(process.cwd(), 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const pkgVersion = pkg.version || '1.0.0';
const pkgTag = `v${pkgVersion}`;

const allTags = run('git tag --list "v*"')
  .split('\n')
  .filter(Boolean);

let nextTag = pkgTag;
if (allTags.includes(pkgTag)) {
  const semvers = allTags
    .map(parseSemver)
    .filter(Boolean)
    .sort(compareSemver);
  if (semvers.length > 0) {
    const latest = semvers[semvers.length - 1];
    nextTag = `v${latest[0]}.${latest[1]}.${latest[2] + 1}`;
  }
}

if (printOnly) {
  console.log(nextTag);
  process.exit(0);
}

const commitSubject = run('git log -1 --pretty=%s').replace(/"/g, '\\"');
run(`git tag -a "${nextTag}" -m "Release ${nextTag} - ${commitSubject}"`);
console.log(`[auto-release] Created release tag ${nextTag} at HEAD`);
