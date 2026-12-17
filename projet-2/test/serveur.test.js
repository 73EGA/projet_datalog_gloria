// test/serveur.test.js
'use strict';
const net = require('node:net');
const { once } = require('node:events');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { scenario } = require('../scenario');
const { creerLecteur } = require('../src/common/lignes');
const { demarrer } = require('../src/server/server');

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// démarre le serveur sur un port libre et ouvre une connexion
async function connecter(t) {
  const serveur = await demarrer(0);
  const socket = net.connect(serveur.address().port, '127.0.0.1');
  socket.setEncoding('utf8');
  t.after(() => {
    socket.destroy();
    serveur.close();
  });

  const recus = [];
  let attente = null;
  socket.on('data', creerLecteur((msg) => {
    if (attente) {
      const suite = attente;
      attente = null;
      suite(msg);
    } else {
      recus.push(msg);
    }
  }));
  await once(socket, 'connect');

  return {
    envoyer: (obj) => socket.write(JSON.stringify(obj) + '\n'),
    brut: (texte) => socket.write(texte),
    prochain: () =>
      recus.length ? Promise.resolve(recus.shift()) : new Promise((ok) => { attente = ok; }),
  };
}

describe('Étape 5 : serveur (présentation et policy)', () => {
  it('attend client-hello avant de présenter la politique', async (t) => {
    const [, publication] = await scenario();
    const c = await connecter(t);

    c.envoyer({ sender: 'bob', action: 'policy' });
    assert.equal((await c.prochain()).code, 'hello-required');

    c.envoyer({ sender: 'bob', action: 'client-hello' });
    const accueil = await c.prochain();
    assert.equal(accueil.action, 'server-hello');
    assert.equal(accueil.msg, 'Bienvenue bob');
    assert.deepEqual(accueil.policy, { id: publication.id, fingerprint: publication.fingerprint });
  });

  it('répond policy-ok à la demande policy', async (t) => {
    const [, publication] = await scenario();
    const c = await connecter(t);
    c.envoyer({ sender: 'bob', action: 'client-hello' });
    await c.prochain();

    c.envoyer({ sender: 'bob', action: 'policy' });
    const r = await c.prochain();
    assert.equal(r.action, 'policy-ok');
    assert.equal(r.fingerprint, publication.fingerprint);
    assert.equal(r.sha256, publication.sha256);
  });

  it('rejette un sender différent du nom présenté', async (t) => {
    const c = await connecter(t);
    c.envoyer({ sender: 'bob', action: 'client-hello' });
    await c.prochain();

    c.envoyer({ sender: 'alice', action: 'policy' });
    assert.equal((await c.prochain()).code, 'bad-sender');
  });

  it('traite une demande coupée en deux et deux demandes envoyées ensemble', async (t) => {
    const c = await connecter(t);
    c.envoyer({ sender: 'bob', action: 'client-hello' });
    await c.prochain();

    const ligne = JSON.stringify({ sender: 'bob', action: 'policy' }) + '\n';
    c.brut(ligne.slice(0, 10));
    await pause(30);
    c.brut(ligne.slice(10));
    assert.equal((await c.prochain()).action, 'policy-ok');

    c.brut(ligne + ligne);
    assert.equal((await c.prochain()).action, 'policy-ok');
    assert.equal((await c.prochain()).action, 'policy-ok');
  });
});
