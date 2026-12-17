// src/server/server.js
// Étape 5 (morceau 1) : serveur interactif — présentation, contrôle du sender, commande policy
'use strict';
const net = require('node:net');
const { scenario } = require('../../scenario');
const { creerLecteur } = require('../common/lignes');

const envoyer = (socket, msg) => socket.write(JSON.stringify(msg) + '\n');
const refuser = (socket, code) => envoyer(socket, { action: 'error', status: 'denied', code });

async function demarrer(port = 7012) {
  // les données fixes viennent du scénario fourni : accueil et politique publiée
  const [hello, publication] = await scenario();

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
    }));
  });

  await new Promise((ok) => serveur.listen(port, '127.0.0.1', ok));
  return serveur;
}

if (require.main === module) {
  demarrer().then(() => console.log('Serveur prêt sur 127.0.0.1:7012'));
}

module.exports = { demarrer };
