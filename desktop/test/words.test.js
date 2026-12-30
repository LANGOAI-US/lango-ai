const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { W, LANGS, NOTICE, say } = require('../words');

// Every English sentence the frame can show: each say(..., '<text>') in main.js.
const used = [...fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8').matchAll(/\bt\((['"])((?:\\.|(?!\1).)+)\1/g)].map((m) => m[2].replace(/\\'/g, "'"));

test('main.js shows sentences', () => { assert.ok(used.length > 15, String(used.length)); });

for (const lang of LANGS.filter((l) => l !== 'en')) {
  test(`${lang}: every sentence of the frame is translated, with its placeholders, and no long dash`, () => {
    for (const s of [...new Set([...used, NOTICE])]) {
      const out = W[lang][s];
      assert.ok(out, `${lang} is missing: ${s}`);
      for (const ph of s.match(/\{\w+\}/g) || []) assert.ok(out.includes(ph), `${lang} lost ${ph} in: ${s}`);
      assert.ok(!/[\u2014\u2013]/.test(out), `${lang} has a long dash in: ${s}`);
    }
  });
}

test('placeholders are filled and unknown languages fall back to English', () => {
  assert.equal(say('en', 'A call seems to have started in {app}.', { app: 'Zoom' }), 'A call seems to have started in Zoom.');
  assert.equal(say('xx', 'Close'), 'Close');
  assert.ok(say('de', '{n} conversations added to your report.', { n: 3 }).includes('3'));
});
