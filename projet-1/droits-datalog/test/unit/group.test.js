'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Récupère la fonction factsFor écrite dans server.js, sans modifier ce fichier
function loadFactsFor() {
  const source = readFileSync(join(__dirname, '../../src/server/server.js'), 'utf8');
  const start = source.indexOf('function factsFor');
  const end = source.indexOf('function dispatch');
  assert.ok(start !== -1 && end > start, 'factsFor introuvable dans server.js');
  return new Function(`${source.slice(start, end)}\nreturn factsFor;`)();
}

// Transforme chaque fait en texte et trie, pour ignorer l'ordre
const norm = (facts) => facts.map((f) => JSON.stringify(f)).sort();

// Un groupe à la forme de l'étape 5 : un rôle par membre, des réglages, une sourdine
const newGroup = (roles, extra = {}) => ({
  roles: new Map(roles),
  settings: new Map([['join', 'invite'], ['send', 'all'], ['invite', 'all']]),
  muted: new Set(),
  invited: new Set(),
  banned: new Set(),
  messages: [],
  events: [],
  ...extra,
});

describe('factsFor', () => {
  it('décrit uniquement le groupe atelier', () => {
    const factsFor = loadFactsFor();

    // 1. Préparer : atelier et projet, pour vérifier qu'ils ne se mélangent pas
    const groups = new Map([
      ['atelier', newGroup([['alice', 'owner'], ['bob', 'member']])],
      ['projet',  newGroup([['bob', 'owner']])],
    ]);

    // 2. Agir
    const obtenu = factsFor('atelier', groups);

    // 3. Vérifier : un member ET un role par utilisateur, puis les réglages
    const attendu = [
      { predicate: 'group',   terms: ['atelier'] },
      { predicate: 'member',  terms: ['atelier', 'alice'] },
      { predicate: 'role',    terms: ['atelier', 'alice', 'owner'] },
      { predicate: 'member',  terms: ['atelier', 'bob'] },
      { predicate: 'role',    terms: ['atelier', 'bob', 'member'] },
      { predicate: 'setting', terms: ['atelier', 'join', 'invite'] },
      { predicate: 'setting', terms: ['atelier', 'send', 'all'] },
      { predicate: 'setting', terms: ['atelier', 'invite', 'all'] },
    ];
    assert.deepStrictEqual(norm(obtenu), norm(attendu));
  });

  it('un groupe inconnu ne produit aucun fait', () => {
    const factsFor = loadFactsFor();
    const groups = new Map([['atelier', newGroup([['alice', 'owner']])]]);
    assert.deepStrictEqual(factsFor('inconnu', groups), []);
  });

  it('une promotion remplace le rôle et la sourdine devient un fait muted', () => {
    const factsFor = loadFactsFor();
    const g = newGroup([['alice', 'owner'], ['bob', 'member']], { muted: new Set(['bob']) });
    const groups = new Map([['atelier', g]]);

    // Avant : Bob est member et muet
    let facts = norm(factsFor('atelier', groups));
    assert.ok(facts.includes(JSON.stringify({ predicate: 'role', terms: ['atelier', 'bob', 'member'] })));
    assert.ok(facts.includes(JSON.stringify({ predicate: 'muted', terms: ['atelier', 'bob'] })));

    // Promotion : la Map remplace l'entrée, il n'y a toujours qu'un seul rôle pour Bob
    g.roles.set('bob', 'admin');
    facts = norm(factsFor('atelier', groups));
    assert.ok(facts.includes(JSON.stringify({ predicate: 'role', terms: ['atelier', 'bob', 'admin'] })));
    assert.ok(!facts.includes(JSON.stringify({ predicate: 'role', terms: ['atelier', 'bob', 'member'] })));
    const rolesDeBob = facts.filter(f => f.includes('"role"') && f.includes('"bob"'));
    assert.equal(rolesDeBob.length, 1);
  });
});