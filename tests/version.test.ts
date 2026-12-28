// The version is written in several places: the program, the installers and the citation file must agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
test('one version everywhere', () => {
  const v = JSON.parse(read('package.json')).version;
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version, v);
  assert.equal(JSON.parse(read('package-lock.json')).version, v);
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "(.+)"/m)?.[1], v);
  assert.equal(read('CITATION.cff').match(/^version: "?([\d.]+)/m)?.[1], v);
});
