// src/client/why.js
// Étape 3 : commande locale why — répond avec la politique et la copie, sans rien envoyer au serveur
'use strict';

// Commandes évaluables avec les seuls faits publics (celles de l'énoncé)
const PUBLIQUES = new Set(['gbroadcast', 'mute', 'kick']);

const indisponible = (raison) => 'Décision indisponible : ' + raison;

// Cherche dans les obstacles du moteur celui qui explique le refus.
function expliquer(decision) {
  const obstacles = decision.obstacles ?? decision; // ⚠ nom du champ à confirmer
  if (JSON.stringify(obstacles).includes('muted')) return 'vous êtes en sourdine dans ce groupe.';
  return 'la politique refuse cette commande.';
}

// ligne : "why;gbroadcast;atelier" ou "why;kick;atelier;carol"
// ctx : { user, policy, copies }  (user = nom confirmé par server-hello)
function why(ligne, ctx) {
  const [, action, group, dest] = ligne.trim().split(';');
  const copie = ctx.copies.get(group);

  if (!ctx.policy) return indisponible('politique non vérifiée');
  if (!copie) return indisponible("pas d'instantané pour le groupe " + group);
  if (copie.suspendu) return indisponible('copie suspendue, redemander facts');
  if (!PUBLIQUES.has(action)) return indisponible(action + ' ne peut pas être évalué avec les faits publics');

  const demande = { user: ctx.user, action, group };
  if (dest) demande.dest = dest;

  const decision = ctx.policy.decide(demande, copie.facts);
  if (decision.allowed) return `Autorisé (révision ${copie.revision})`;
  return `Refusé (révision ${copie.revision}) : ${expliquer(decision)}`;
}

module.exports = { why };
