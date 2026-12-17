// test/group-state.test.js
'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { scenario } = require('../scenario');
const { creerCopies, chargerInstantane, recevoirEvenement } = require('../src/client/group-state');

const membres = (copie) =>
  copie.facts.filter((f) => f.predicate === 'member').map((f) => f.terms[1]).sort();
const nb = (copie, predicate, ...terms) =>
  copie.facts.filter((f) => f.predicate === predicate && f.terms.join('|') === terms.join('|')).length;

// copies avec le groupe atelier déjà chargé (révision 1)
async function preparer() {
  const [, , snapshot, mute, kick] = await scenario();
  const copies = creerCopies();
  chargerInstantane(copies, snapshot);
  return { copies, snapshot, mute, kick };
}

describe('Étape 2 : copie du groupe', () => {
  it("l'instantané donne les trois membres à la révision 1", async () => {
    const { copies } = await preparer();
    const copie = copies.get('atelier');
    assert.deepEqual(membres(copie), ['alice', 'bob', 'carol']);
    assert.equal(copie.revision, 1);
  });

  it('muted ajoute la sourdine de Bob, et le rejouer ne la double pas', async () => {
    const { copies, mute } = await preparer();
    assert.equal(recevoirEvenement(copies, mute).statut, 'applique');
    const copie = copies.get('atelier');
    assert.equal(copie.revision, 2);
    assert.equal(nb(copie, 'muted', 'atelier', 'bob'), 1);

    assert.equal(recevoirEvenement(copies, mute).statut, 'ignore');
    assert.equal(nb(copie, 'muted', 'atelier', 'bob'), 1);
  });

  it('kicked retire Carol (membre, rôle) sans toucher Bob', async () => {
    const { copies, kick } = await preparer();
    // pas encore de contrôle de droit à l'étape 2 : on met Alice comme auteure
    recevoirEvenement(copies, { ...kick, by: 'alice', revision: 2 });
    assert.deepEqual(membres(copies.get('atelier')), ['alice', 'bob']);
  });

  it('une révision manquante suspend la copie jusqu\'à un nouvel instantané', async () => {
    const { copies, snapshot, mute } = await preparer();
    const r = recevoirEvenement(copies, { ...mute, revision: 3 });
    assert.equal(r.statut, 'indisponible');
    assert.equal(copies.get('atelier').suspendu, true);
    assert.equal(nb(copies.get('atelier'), 'muted', 'atelier', 'bob'), 0);

    // même l'événement attendu est refusé tant que la copie est suspendue
    assert.equal(recevoirEvenement(copies, mute).statut, 'indisponible');

    chargerInstantane(copies, snapshot); // nouvel instantané : on reprend
    assert.equal(recevoirEvenement(copies, mute).statut, 'applique');
  });

  it("une autre empreinte ou un événement avant l'instantané est indisponible", async () => {
    const { copies, mute } = await preparer();
    const r = recevoirEvenement(copies, { ...mute, policy: 'autre-empreinte' });
    assert.equal(r.statut, 'indisponible');
    assert.equal(nb(copies.get('atelier'), 'muted', 'atelier', 'bob'), 0);

    const vides = creerCopies();
    assert.equal(recevoirEvenement(vides, mute).statut, 'indisponible');
    assert.equal(vides.size, 0);
  });

  it("un type d'événement inconnu est signalé et la copie reste intacte", async () => {
    const { copies, mute } = await preparer();
    const r = recevoirEvenement(copies, { ...mute, type: 'inconnu' });
    assert.equal(r.statut, 'indisponible');
    assert.equal(copies.get('atelier').revision, 1);
  });

  it('modifier atelier laisse une autre copie de groupe intacte', async () => {
    const { copies, snapshot, mute } = await preparer();
    chargerInstantane(copies, {
      ...snapshot,
      group: 'cuisine',
      facts: snapshot.facts.map((f) => ({ ...f, terms: ['cuisine', ...f.terms.slice(1)] })),
    });
    recevoirEvenement(copies, mute);
    const cuisine = copies.get('cuisine');
    assert.equal(cuisine.revision, 1);
    assert.equal(nb(cuisine, 'muted', 'cuisine', 'bob'), 0);
  });
});
