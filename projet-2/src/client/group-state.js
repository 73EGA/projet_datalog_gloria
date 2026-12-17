// src/client/group-state.js
// Étape 2 : copie locale de l'état de chaque groupe (instantané + événements ordonnés)
'use strict';

// Une copie par groupe : { revision, policy, facts, suspendu }
function creerCopies() {
  return new Map();
}

// ---------- petits outils sur la liste de faits ----------

const fait = (predicate, ...terms) => ({ predicate, terms });
const cle = (f) => f.predicate + '|' + f.terms.join('|');

// ajoute un fait seulement s'il n'y est pas déjà (pas de doublon)
function ajouter(facts, nouveau) {
  return facts.some((f) => cle(f) === cle(nouveau)) ? facts : [...facts, nouveau];
}

// retire les faits `predicate` dont les deux premiers termes sont (groupe, cible)
function retirer(facts, predicate, groupe, cible) {
  return facts.filter(
    (f) => !(f.predicate === predicate && f.terms[0] === groupe && f.terms[1] === cible)
  );
}

// retire l'appartenance, le rôle et la sourdine d'un compte
function retirerMembre(facts, groupe, user) {
  return ['member', 'role', 'muted'].reduce((acc, p) => retirer(acc, p, groupe, user), facts);
}

// ---------- une transition par type d'événement ----------
// Retourne la nouvelle liste de faits, ou null si le type est inconnu.
function transition(facts, ev) {
  const g = ev.group;
  switch (ev.type) {
    case 'muted':
      return ajouter(facts, fait('muted', g, ev.dest));
    case 'unmuted':
      return retirer(facts, 'muted', g, ev.dest);
    case 'joined':
      return ajouter(retirer(facts, 'invited', g, ev.by), fait('member', g, ev.by));
    case 'left':
      return retirerMembre(facts, g, ev.by);
    case 'kicked':
      return retirerMembre(facts, g, ev.dest);
    case 'invited':
      return ajouter(facts, fait('invited', g, ev.dest)); // ⚠ vérifier le nom dans domain.js
    case 'banned': {
      const sans = retirer(retirerMembre(facts, g, ev.dest), 'invited', g, ev.dest);
      return ajouter(sans, fait('banned', g, ev.dest)); // ⚠ idem
    }
    case 'unbanned':
      return retirer(facts, 'banned', g, ev.dest);
    case 'promoted':
    case 'demoted': // ⚠ vérifier le champ qui porte le rôle (ev.role ?)
      return ajouter(retirer(facts, 'role', g, ev.dest), fait('role', g, ev.dest, ev.role));
    case 'setting':
      return ajouter(retirer(facts, 'setting', g, ev.key), fait('setting', g, ev.key, ev.value)); // ⚠
    default:
      return null;
  }
}

// ---------- les deux entrées de la copie ----------

// facts-ok : remplace toute la copie de CE groupe (faits, révision, empreinte)
function chargerInstantane(copies, msg) {
  copies.set(msg.group, {
    revision: msg.revision,
    policy: msg.policy,
    facts: [...msg.facts],
    suspendu: false,
  });
}

// event : vérifie l'ordre, puis applique. Retourne { statut, raison }
// statut : 'applique' | 'ignore' | 'indisponible'
function recevoirEvenement(copies, ev) {
  const copie = copies.get(ev.group);
  const indisponible = (raison) => ({ statut: 'indisponible', raison });

  if (!copie) return indisponible("événement reçu avant l'instantané");
  if (copie.suspendu) return indisponible('copie suspendue : redemander facts');

  if (ev.policy !== copie.policy) {
    copie.suspendu = true;
    return indisponible('empreinte différente de la copie');
  }
  if (ev.revision <= copie.revision) return { statut: 'ignore', raison: 'doublon' };
  if (ev.revision > copie.revision + 1) {
    copie.suspendu = true;
    return indisponible('révision manquante');
  }

  const facts = transition(copie.facts, ev);
  if (!facts) {
    copie.suspendu = true;
    return indisponible("type d'événement inconnu : " + ev.type);
  }

  copie.facts = facts;
  copie.revision = ev.revision;
  return { statut: 'applique' };
}

module.exports = { creerCopies, chargerInstantane, recevoirEvenement };
