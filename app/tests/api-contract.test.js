'use strict';
/** Hợp đồng giữa giao diện và máy chủ: action nào máy chủ coi là ghi thì giao diện cũng phải coi là ghi. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('mọi action write:true khớp WRITE_RE, và action đọc thì không', () => {
  const router = read('backend', 'src', '90_Router.js');
  const actions = [...router.matchAll(/^\s*'([\w.]+)':\s*\{(\s*write:\s*true)?/gm)].map((m) => ({ name: m[1], write: !!m[2] }));
  assert.ok(actions.filter((a) => a.write).length >= 20, 'đọc được bảng ACTIONS');
  const source = read('frontend', 'js', 'api.js').match(/const WRITE_RE = \/(.*)\/;/)[1];
  const re = new RegExp(source);
  assert.deepEqual(actions.filter((a) => re.test(a.name) !== a.write).map((a) => a.name), []);
});
