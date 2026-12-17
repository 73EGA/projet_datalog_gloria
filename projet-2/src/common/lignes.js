// src/common/lignes.js
// Cadrage : transforme un flux TCP en messages JSON, un par ligne
'use strict';

// Retourne une fonction à brancher sur socket.on('data', ...).
// La socket doit avoir fait setEncoding('utf8') pour recevoir des chaînes.
// Une ligne incomplète reste dans le tampon jusqu'à son '\n' ;
// plusieurs lignes reçues ensemble sont séparées.
function creerLecteur(surMessage) {
  let tampon = '';
  return (morceau) => {
    tampon += morceau;
    let fin;
    while ((fin = tampon.indexOf('\n')) !== -1) {
      const ligne = tampon.slice(0, fin);
      tampon = tampon.slice(fin + 1);
      if (ligne.trim()) surMessage(JSON.parse(ligne));
    }
  };
}

module.exports = { creerLecteur };
