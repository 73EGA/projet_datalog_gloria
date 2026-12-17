'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Policy } = require('../../src/common/policy/policy');
const { DOMAIN } = require('../../src/common/policy/domain');

const SOURCE = fs.readFileSync(path.join(__dirname, '../../src/common/policy/chat.dl'), 'utf8');
const fact = (predicate, ...terms) => ({ predicate, terms });

// Construit les faits d'un état connu. Chaque test change ensuite UN seul élément.
// Construit les faits d'un état connu. Chaque test change ensuite UN seul élément.
function world({
  group = 'atelier',
  exists = true,
  owner = 'alice',
  members = ['alice', 'bob'],
  invited = [],
  banned = [],
  accounts = ['alice', 'bob', 'carol'],
  settings = { join: 'invite', send: 'all', invite: 'all' },
} = {}) {
  const facts = accounts.map(u => fact('account', u));
  if (exists) {
    facts.push(fact('group', group));
    for (const [key, value] of Object.entries(settings)) {
      facts.push(fact('setting', group, key, value));
    }
    // Si le propriétaire n'est pas dans members, on garde son rôle quand même.
    if (!members.includes(owner)) facts.push(fact('role', group, owner, 'owner'));
    members.forEach(u => {
      facts.push(fact('member', group, u));
      facts.push(fact('role', group, u, u === owner ? 'owner' : 'member'));
    });
    invited.forEach(u => facts.push(fact('invited', group, u)));
    banned.forEach(u => facts.push(fact('banned', group, u)));
  }
  return facts;
}

describe('Politique : commandes de groupe', function () {
  let policy;
  before(async function () { policy = await Policy.load(DOMAIN, SOURCE); });
  after(function () { policy.close(); });

  const ask = (user, action, group, facts, dest) => {
    const request = { user, action, group };
    if (dest !== undefined) request.dest = dest;
    return policy.decide(request, facts);
  };
  const allowed = (...args) => assert.equal(ask(...args).allowed, true);
  const denied = (...args) => assert.equal(ask(...args).allowed, false);

  // ---------- A. Créer, entrer, sortir ----------
  describe('cgroupe', function () {
    it('autorise la création quand le nom est libre', function () {
      allowed('bob', 'cgroupe', 'projet', world());
    });
    it('refuse quand le groupe existe déjà (même demande rejouée)', function () {
      denied('bob', 'cgroupe', 'projet', world({ group: 'projet', members: ['bob'], owner: 'bob' }));
    });
  });

  describe('join', function () {
    it('autorise un invité qui n’est ni membre ni banni', function () {
      allowed('carol', 'join', 'atelier', world({ invited: ['carol'] }));
    });
    it('refuse sans invitation', function () {
      denied('carol', 'join', 'atelier', world());
    });
    it('refuse quand le demandeur est déjà membre', function () {
      denied('carol', 'join', 'atelier', world({ members: ['alice', 'bob', 'carol'], invited: ['carol'] }));
    });
    it('refuse quand le demandeur est banni', function () {
      denied('carol', 'join', 'atelier', world({ banned: ['carol'] }));
    });
    it('refuse quand le groupe n’existe pas', function () {
      denied('carol', 'join', 'atelier', world({ exists: false }));
    });
    it('une invitation ne prime jamais sur un bannissement', function () {
      denied('carol', 'join', 'atelier', world({ invited: ['carol'], banned: ['carol'] }));
    });
  });

  describe('leave', function () {
    it('autorise un membre non propriétaire à partir', function () {
      allowed('bob', 'leave', 'atelier', world());
    });
    it('refuse à un non-membre', function () {
      denied('carol', 'leave', 'atelier', world());
    });
    it('refuse au propriétaire', function () {
      denied('alice', 'leave', 'atelier', world());
    });
  });

  // ---------- B. Consulter et publier ----------
  describe('consultations (members, msgs, states)', function () {
    for (const action of ['members', 'msgs', 'states']) {
      it(`${action} : autorisé pour un membre (Bob)`, function () {
        allowed('bob', action, 'atelier', world());
      });
      it(`${action} : refusé pour un non-membre (Carol)`, function () {
        denied('carol', action, 'atelier', world());
      });
    }
    it('la règle ne couvre pas kick : un membre sans dest est refusé', function () {
      denied('bob', 'kick', 'atelier', world());
    });
    it('la règle ne couvre pas kick : un membre non propriétaire visant Alice est refusé', function () {
      denied('bob', 'kick', 'atelier', world(), 'alice');
    });
  });

  describe('gbroadcast', function () {
    it('autorise un membre et livre aux autres membres', function () {
      const verdict = ask('alice', 'gbroadcast', 'atelier', world());
      assert.equal(verdict.allowed, true);
      assert.deepEqual(verdict.recipients, ['bob']);
    });
    it('refuse à un non-membre', function () {
      denied('carol', 'gbroadcast', 'atelier', world());
    });
  });

  // ---------- C. Inviter et modérer ----------
  describe('invite', function () {
    it('autorise un membre à inviter un compte extérieur', function () {
      allowed('bob', 'invite', 'atelier', world(), 'carol');
    });
    it('refuse la même invitation rejouée', function () {
      denied('bob', 'invite', 'atelier', world({ invited: ['carol'] }), 'carol');
    });
    it('refuse d’inviter un membre', function () {
      denied('bob', 'invite', 'atelier', world(), 'alice');
    });
    it('refuse d’inviter un banni', function () {
      denied('bob', 'invite', 'atelier', world({ banned: ['carol'] }), 'carol');
    });
    it('refuse à un non-membre d’inviter', function () {
      denied('carol', 'invite', 'atelier', world(), 'carol');
    });
  });

  describe('kick', function () {
    it('autorise le propriétaire à exclure un autre membre', function () {
      allowed('alice', 'kick', 'atelier', world(), 'bob');
    });
    it('refuse à un membre non propriétaire', function () {
      denied('bob', 'kick', 'atelier', world(), 'alice');
    });
    it('refuse quand la cible n’est pas membre', function () {
      denied('alice', 'kick', 'atelier', world(), 'carol');
    });
    it('refuse que le propriétaire s’exclue lui-même', function () {
      denied('alice', 'kick', 'atelier', world(), 'alice');
    });
  });

  describe('ban', function () {
    it('autorise le propriétaire à bannir un membre', function () {
      allowed('alice', 'ban', 'atelier', world(), 'bob');
    });
    it('autorise à bannir un compte connu qui n’est pas membre', function () {
      allowed('alice', 'ban', 'atelier', world(), 'carol');
    });
    it('refuse si la cible est déjà bannie', function () {
      denied('alice', 'ban', 'atelier', world({ banned: ['bob'], members: ['alice'] }), 'bob');
    });
    it('refuse si la cible est un compte inconnu', function () {
      denied('alice', 'ban', 'atelier', world(), 'dave');
    });
    it('refuse à un non-propriétaire', function () {
      denied('bob', 'ban', 'atelier', world(), 'alice');
    });
    it('refuse de bannir le propriétaire', function () {
      denied('alice', 'ban', 'atelier', world(), 'alice');
    });
    it('après un ban, join échoue même avec une invitation', function () {
      denied('bob', 'join', 'atelier',
        world({ members: ['alice'], invited: ['bob'], banned: ['bob'] }));
    });
  });

  describe('unban', function () {
    it('autorise le propriétaire à lever un bannissement existant', function () {
      allowed('alice', 'unban', 'atelier', world({ members: ['alice'], banned: ['bob'] }), 'bob');
    });
    it('refuse quand la cible n’est pas bannie', function () {
      denied('alice', 'unban', 'atelier', world(), 'bob');
    });
    it('refuse à un non-propriétaire', function () {
      denied('bob', 'unban', 'atelier', world({ banned: ['carol'] }), 'carol');
    });
    it('ne rétablit pas l’appartenance : après unban, Bob ne peut pas rejoindre sans invitation', function () {
      denied('bob', 'join', 'atelier', world({ members: ['alice'] }));
    });
  });

  // ---------- Séquence invitation → entrée → invitation consommée ----------
  describe('séquence d’invitation', function () {
    it('Carol refusée, Bob l’invite, Carol entre, puis l’invitation est consommée', function () {
      // 1. Carol demande à entrer sans invitation → refus
      denied('carol', 'join', 'atelier', world());
      // 2. Bob invite Carol → autorisé ; Carol reste hors du groupe
      allowed('bob', 'invite', 'atelier', world(), 'carol');
      // 3. Carol redemande avec l'invitation → entrée autorisée
      allowed('carol', 'join', 'atelier', world({ invited: ['carol'] }));
      // 4. Invitation consommée (Carol membre, plus invitée) : rejouer join est refusé
      denied('carol', 'join', 'atelier', world({ members: ['alice', 'bob', 'carol'] }));
    });
  });
});