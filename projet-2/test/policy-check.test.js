// test/policy-check.test.js
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { scenario } = require('../scenario');
const { verifierPolitique, sha256 } = require('../src/client/policy-check');

describe('Étape 1 : politique annoncée', () => {
  it('accepte la politique intacte', async () => {
    const [hello, ok] = await scenario();
    const r = await verifierPolitique(hello, ok);
    assert.equal(r.ok, true, r.raison);
    r.policy.close();
  });

  it('refuse un texte modifié sans mettre à jour le SHA-256', async () => {
    const [hello, ok] = await scenario();
    const r = await verifierPolitique(hello, { ...ok, source: ok.source + ' ' });
    assert.equal(r.ok, false);
    assert.match(r.raison, /SHA-256/);
  });

  it('refuse un autre texte avec son SHA-256 recalculé (ancienne annonce)', async () => {
    const [hello, ok] = await scenario();
    const autre = ok.source + '\n% commentaire\n';
    const r = await verifierPolitique(hello, { ...ok, source: autre, sha256: sha256(autre) });
    r.policy?.close();
    assert.equal(r.ok, false);
    assert.match(r.raison, /empreinte calculée/);
  });

  it('refuse un domaine incomplet', async () => {
    const [hello, ok] = await scenario();
    const domain = { ...ok.domain, predicates: ok.domain.predicates.slice(1) };
    const r = await verifierPolitique(hello, { ...ok, domain });
    r.policy?.close();
    assert.equal(r.ok, false);
  });
});
