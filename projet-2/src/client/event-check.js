// src/client/event-check.js
// Étape 4 : contrôler le droit de l'auteur d'un événement avant de l'appliquer
'use strict';

// type d'événement -> commande qui l'a provoqué (les deux cas de l'énoncé)
// les autres types ne sont pas contrôlés ici : ils donnent « indisponible »
const COMMANDE = { muted: 'mute', kicked: 'kick' };

// Retourne la fonction à passer en 3e paramètre de recevoirEvenement.
// Elle renvoie null si l'événement est permis, sinon { statut, raison }.
function creerVerificateur(policy) {
  return (copie, ev) => {
    const action = COMMANDE[ev.type];
    if (!action) return { statut: 'indisponible', raison: 'commande inconnue pour ' + ev.type };

    // l'auteur devient user, le type devient action, la cible devient dest
    const demande = { user: ev.by, action, group: ev.group, dest: ev.dest };

    // la copie n'est pas encore modifiée : c'est bien l'état d'avant l'événement
    if (policy.decide(demande, copie.facts).allowed) return null;
    return { statut: 'incoherent', raison: `${ev.by} n'avait pas le droit de faire ${action}` };
  };
}

module.exports = { creerVerificateur };
