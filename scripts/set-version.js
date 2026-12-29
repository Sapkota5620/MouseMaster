#!/usr/bin/env node
// Single source of truth for versioning: node scripts/set-version.js 0.3.0
// syncs package.json, package-lock.json and manifest.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) {
  console.error('usage: node scripts/set-version.js <major.minor.patch>');
  process.exit(1);
}
for (const f of ['package.json', 'manifest.json']) {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  j.version = v;
  writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
execSync('npm install --package-lock-only --silent', { stdio: 'inherit' });
console.log(`version set to ${v} (package.json, manifest.json, package-lock.json)`);
