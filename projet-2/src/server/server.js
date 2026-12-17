// src/server/server.js
// Étape 5 : serveur interactif — présentation, contrôle du sender, commandes policy et facts
'use strict';
const net = require('node:net');
const { scenario } = require('../../scenario');
const { Policy } = require('../common/policy/policy');
const { creerLecteur } = require('../common/lignes');

const PRIVES = new Set(['blocked']); // faits privés : ils restent chez le serveur

const envoyer = (socket, msg) => socket.write(JSON.stringify(msg) + '\n');
const refuser = (socket, code) => envoyer(socket, { action: 'error', status: 'denied', code });

async function demarrer(port = 7012) {
  // les données de départ viennent du scénario fourni : accueil, politique, groupe d'exemple
  const [hello, publication, snapshot] = await scenario();
  const policy = await Policy.load(publication.domain, publication.source, publication.id);

  // état du serveur : un groupe avec sa révision et ses faits (publics et privés)
  const groupes = new Map([
    [snapshot.group, { revision: snapshot.revision, facts: [...snapshot.facts] }],
  ]);

  // facts : le serveur vérifie le droit de consulter, puis n'envoie que les faits publics
  function envoyerFaits(socket, nom, group) {
    const g = groupes.get(group);
    const publics = g ? g.facts.filter((f) => !PRIVES.has(f.predicate)) : [];
    const droit = g && policy.decide({ user: nom, action: 'facts', group }, publics).allowed;
    if (!droit) {
      return envoyer(socket, { action: 'facts-denied', status: 'denied', code: 'not-allowed' });
    }
    envoyer(socket, {
      action: 'facts-ok',
      group,
      revision: g.revision,
      policy: publication.fingerprint,
      facts: publics,
    });
  }

  const serveur = net.createServer((socket) => {
    socket.setEncoding('utf8');
    let nom = null; // lié à la connexion après client-hello

    socket.on('data', creerLecteur((msg) => {
      if (!nom) {
        if (msg.action !== 'client-hello') return refuser(socket, 'hello-required');
        nom = msg.sender;
        return envoyer(socket, { ...hello, sender: nom, msg: 'Bienvenue ' + nom });
      }
      if (msg.sender !== nom) return refuser(socket, 'bad-sender');
      if (msg.action === 'policy') envoyer(socket, publication);
      if (msg.action === 'facts') envoyerFaits(socket, nom, msg.group);
    }));
  });

  serveur.groupes = groupes; // exposé pour les tests
  serveur.on('close', () => policy.close());
  await new Promise((ok) => serveur.listen(port, '127.0.0.1', ok));
  return serveur;
}

if (require.main === module) {
  demarrer().then(() => console.log('Serveur prêt sur 127.0.0.1:7012'));
}

module.exports = { demarrer };
