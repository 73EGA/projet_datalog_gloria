// test/why.test.js
'use strict';
const net = require('node:net');
const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { scenario } = require('../scenario');
const { Policy } = require('../src/common/policy/policy');
const { creerCopies, chargerInstantane, recevoirEvenement } = require('../src/client/group-state');
const { why } = require('../src/client/why');

// politique chargée + copie d'atelier à la révision 1
async function preparer(t) {
  const [hello, publication, snapshot, mute] = await scenario();
  const policy = await Policy.load(publication.domain, publication.source, publication.id);
  t.after(() => policy.close());
  const copies = creerCopies();
  chargerInstantane(copies, snapshot);
  return { ctx: { user: hello.sender, policy, copies }, copies, mute };
}

describe('Étape 3 : commande locale why', () => {
  it('autorise Bob à publier à la révision 1', async (t) => {
    const { ctx } = await preparer(t);
    assert.equal(why('why;gbroadcast;atelier', ctx), 'Autorisé (révision 1)');
  });

  it('refuse Bob après muted et explique la sourdine', async (t) => {
    const { ctx, copies, mute } = await preparer(t);
    recevoirEvenement(copies, mute);
    const reponse = why('why;gbroadcast;atelier', ctx);
    assert.match(reponse, /^Refusé \(révision 2\)/);
    assert.match(reponse, /sourdine/);
  });

  it("n'écrit aucune ligne sur le réseau", async (t) => {
    const { ctx } = await preparer(t);
    const ecriture = mock.method(net.Socket.prototype, 'write');
    why('why;gbroadcast;atelier', ctx);
    assert.equal(ecriture.mock.callCount(), 0);
    ecriture.mock.restore();
  });

  it('annonce « décision indisponible » quand il manque quelque chose', async (t) => {
    const { ctx, copies } = await preparer(t);
    assert.match(why('why;gbroadcast;cuisine', ctx), /^Décision indisponible/); // pas d'instantané
    assert.match(why('why;msg;atelier;carol', ctx), /^Décision indisponible/); // donnée privée
    assert.match(why('why;gbroadcast;atelier', { ...ctx, policy: null }), /^Décision indisponible/);
    copies.get('atelier').suspendu = true;
    assert.match(why('why;gbroadcast;atelier', ctx), /^Décision indisponible/); // copie suspendue
  });
});
