import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const outDir = path.join(rootDir, 'release-artifacts');

if (!fs.existsSync(distDir)) {
  console.error('Error: dist/ directory not found. Run "npm run build" first.');
  process.exit(1);
}

const pkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
);
const tagArg = process.argv.find((a) => a.startsWith('--tag='));
const tag = tagArg ? tagArg.slice('--tag='.length) : `v${pkg.version || '1.0.2'}`;
const baseName = `sanxia-ward-calendar-${tag}`;

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 1. Collect all files in dist/ recursively
const walkFiles = (dir, base = dir) => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full, base));
    } else if (entry.isFile()) {
      const rel = '/' + path.relative(base, full).split(path.sep).join('/');
      files.push({ rel, full });
    }
  }
  return files;
};

const distFiles = walkFiles(distDir);
const embeddedAssets = {};
for (const f of distFiles) {
  embeddedAssets[f.rel] = fs.readFileSync(f.full).toString('base64');
}

// 2. Generate self-contained CommonJS standalone executable server (also target for Windows .exe packaging)
const standaloneServerCode = `#!/usr/bin/env node
'use strict';
const http = require('node:http');
const { exec } = require('node:child_process');

const PORT = Number(process.env.PORT || 3000);
const ASSETS = ${JSON.stringify(embeddedAssets)};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const getMime = (p) => {
  const dot = p.lastIndexOf('.');
  return dot >= 0 ? (MIME[p.slice(dot).toLowerCase()] || 'application/octet-stream') : 'application/octet-stream';
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const key = urlPath === '/' ? '/index.html' : urlPath;
  const payload = ASSETS[key] || ASSETS['/index.html'];
  const servedKey = ASSETS[key] ? key : '/index.html';
  const buf = Buffer.from(payload, 'base64');
  res.writeHead(200, {
    'Content-Type': getMime(servedKey),
    'Content-Length': buf.length,
    'Cache-Control': servedKey === '/index.html' ? 'no-cache' : 'public, max-age=31536000',
  });
  res.end(buf);
});

server.listen(PORT, '127.0.0.1', () => {
  const url = 'http://localhost:' + PORT;
  console.log('====================================================');
  console.log(' 三峽支會行事曆管理 (${tag}) 已啟動');
  console.log(' 請在瀏覽器開啟：' + url);
  console.log(' 關閉此視窗即可停止程式');
  console.log('====================================================');
  if (process.platform === 'win32') {
    exec('start "" "' + url + '"');
  } else if (process.platform === 'darwin') {
    exec('open "' + url + '"');
  } else {
    exec('xdg-open "' + url + '"');
  }
});
`;

const standalonePath = path.join(outDir, `${baseName}-standalone.cjs`);
fs.writeFileSync(standalonePath, standaloneServerCode, 'utf8');
fs.chmodSync(standalonePath, 0o755);

// 3. Build portable folder with launchers for Windows, macOS, and Linux
const portableDir = path.join(outDir, `${baseName}-portable`);
fs.mkdirSync(portableDir, { recursive: true });
fs.cpSync(distDir, path.join(portableDir, 'dist'), { recursive: true });
fs.copyFileSync(standalonePath, path.join(portableDir, 'app-server.cjs'));

fs.writeFileSync(
  path.join(portableDir, '啟動三峽支會行事曆.bat'),
  `@echo off\r\nchcp 65001 >nul\r\necho 正在啟動三峽支會行事曆管理 (${tag})...\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (\r\n  echo 請先安裝 Node.js (https://nodejs.org) 後再執行。\r\n  pause\r\n  exit /b 1\r\n)\r\nnode "%~dp0app-server.cjs"\r\npause\r\n`,
  'utf8'
);

const macLauncher = path.join(portableDir, '啟動三峽支會行事曆.command');
fs.writeFileSync(
  macLauncher,
  `#!/bin/sh\ncd "$(dirname "$0")"\nnode ./app-server.cjs\n`,
  'utf8'
);
fs.chmodSync(macLauncher, 0o755);

const linuxLauncher = path.join(portableDir, 'start.sh');
fs.writeFileSync(
  linuxLauncher,
  `#!/bin/sh\ncd "$(dirname "$0")"\nnode ./app-server.cjs\n`,
  'utf8'
);
fs.chmodSync(linuxLauncher, 0o755);

fs.writeFileSync(
  path.join(portableDir, 'README.txt'),
  `三峽支會行事曆管理 (${tag}) 可攜式執行包\n\n使用方式：\n- Windows：雙擊「啟動三峽支會行事曆.bat」（或直接下載 Release 中的 .exe 單一執行檔）\n- macOS：雙擊「啟動三峽支會行事曆.command」\n- Linux：執行 ./start.sh\n\n啟動後將自動開啟瀏覽器前往 http://localhost:3000。\n`,
  'utf8'
);

// 4. Archive portable bundle & pure dist bundle
const tarPath = path.join(outDir, `${baseName}-dist.tar.gz`);
execSync(`tar -czf "${tarPath}" -C "${distDir}" .`);

const portableTarPath = path.join(outDir, `${baseName}-portable.tar.gz`);
execSync(`tar -czf "${portableTarPath}" -C "${outDir}" "${baseName}-portable"`);

let hasZip = false;
try {
  execSync('command -v zip', { stdio: 'ignore' });
  hasZip = true;
} catch {
  hasZip = false;
}

if (hasZip) {
  const zipPath = path.join(outDir, `${baseName}-portable.zip`);
  execSync(`zip -rq "${zipPath}" "${baseName}-portable"`, { cwd: outDir });
}

// Clean staging folder so release-artifacts/ only contains uploadable release files
fs.rmSync(portableDir, { recursive: true, force: true });

// 5. Generate SHA256SUMS.txt
const artifactFiles = fs
  .readdirSync(outDir)
  .filter((f) => f !== 'SHA256SUMS.txt' && !f.endsWith('-standalone.cjs'))
  .sort();

const checksums = artifactFiles.map((file) => {
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(outDir, file)))
    .digest('hex');
  return `${hash}  ${file}`;
});

fs.writeFileSync(
  path.join(outDir, 'SHA256SUMS.txt'),
  checksums.join('\n') + '\n',
  'utf8'
);

console.log(`[package-release] Generated release artifacts for ${tag}:`);
for (const f of fs.readdirSync(outDir).sort()) {
  const sizeKb = (fs.statSync(path.join(outDir, f)).size / 1024).toFixed(1);
  console.log(`  - release-artifacts/${f} (${sizeKb} KB)`);
}
