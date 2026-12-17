'use strict';
const DOMAIN = {
  name: 'chat',
  predicates: [
    ['request', 4, 'edb'],
    ['allow', 4, 'query'],
    ['deliver', 1, 'query'],
    ['group', 1, 'edb'],
    ['member', 2, 'edb'],
    ['role', 3, 'edb'],
    ['muted', 2, 'edb'],            // nouveau : comptes en sourdine
    ['invited', 2, 'edb'],
    ['banned', 2, 'edb'],
    ['account', 1, 'edb'],
    ['consult', 1, 'policy-fact'],
    ['rank', 2, 'policy-fact'],     // nouveau : rang numérique d'un rôle
    ['above', 3, 'idb'],            // nouveau : S au-dessus de T dans G
    ['group_admin', 2, 'idb'],      // nouveau : owner ou admin
    ['setting', 3, 'edb'],
    ['blocked', 2, 'edb'],
    ['capacity', 1, 'policy-fact'],
    ['size', 2, 'idb'],
    ['room', 1, 'idb'],
    ['can_invite', 2, 'idb'],
  ],
  atoms: ['-', 'gbroadcast', 'cgroupe', 'owner', 'admin', 'member',
          'join', 'leave', 'members', 'msgs', 'states', 'invite',
          'kick', 'ban', 'unban', 'promote', 'demote', 'mute', 'unmute',
          'set', 'send', 'open', 'all', 'admins', 'block', 'unblock'],
};

module.exports = { DOMAIN };