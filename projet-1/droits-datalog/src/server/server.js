'use strict';
const { createServer } = require('node:net');
const { createInterface } = require('node:readline');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { Policy } = require('../common/policy/policy');
const { DOMAIN } = require('../common/policy/domain');

// comptes fictifs du banc (dave sert à tester deux administrateurs de même rang)
const PARTICIPANTS = ['alice', 'bob', 'carol', 'dave'];
// journal des envois simulés (message + destinataires calculés par la politique)
const received = [];

// réglages permis : clé -> valeurs valides
const VALID_SETTINGS = {
  join:   ['open', 'invite'],
  send:   ['all', 'admins'],
  invite: ['all', 'admins'],
};
const defaultSettings = () =>
  new Map([['join', 'invite'], ['send', 'all'], ['invite', 'all']]);

// blocages personnels : bloqueur -> Set des comptes bloqués (hors des groupes)
const blocks = new Map();

const groups = new Map([
  ['atelier', {
    // un seul rôle par membre ; les clés de roles sont les membres du groupe
    roles: new Map([['alice', 'owner'], ['bob', 'member'], ['carol', 'member']]),
    settings: defaultSettings(),
    muted: new Set(),
    invited: new Set(),
    banned: new Set(),
    messages: [],
    events: [],
  }],
  ['projet', {
    roles: new Map([['alice', 'owner'], ['bob', 'admin']]),
    settings: defaultSettings(),
    muted: new Set(),
    invited: new Set(),
    banned: new Set(),
    messages: [],
    events: [],
  }],
]);

function factsFor(name, groups) {
  const g = groups.get(name);
  if (!g) return [];                       // groupe inconnu → aucun fait

  const facts = [{ predicate: 'group', terms: [name] }];
  for (const [u, r] of g.roles) {
    facts.push({ predicate: 'member', terms: [name, u] });
    facts.push({ predicate: 'role',   terms: [name, u, r] });
  }
  for (const [k, v] of g.settings) facts.push({ predicate: 'setting', terms: [name, k, v] });
  for (const u of g.muted)   facts.push({ predicate: 'muted',   terms: [name, u] });
  for (const u of g.invited) facts.push({ predicate: 'invited', terms: [name, u] });
  for (const u of g.banned)  facts.push({ predicate: 'banned',  terms: [name, u] });
  return facts;
}

// blocked(D, U) pour chaque D qui a bloqué l'expéditeur U
function blockFactsAimedAt(sender) {
  const facts = [];
  for (const [blocker, set] of blocks) {
    if (set.has(sender)) facts.push({ predicate: 'blocked', terms: [blocker, sender] });
  }
  return facts;
}

// départ, exclusion ou bannissement : on retire le rôle ET la sourdine
function removeMember(g, u) {
  g.roles.delete(u);
  g.muted.delete(u);
}

// liste des actions
const ACTIONS = ['gbroadcast', 'cgroupe', 'join', 'leave', 'members', 'msgs', 'states',
  'invite', 'kick', 'ban', 'unban', 'promote', 'demote', 'mute', 'unmute',
  'set', 'block', 'unblock'];

// liste des actions avec cible
const TARGETED = ['invite', 'kick', 'ban', 'unban', 'promote', 'demote', 'mute', 'unmute',
  'block', 'unblock'];

// commandes personnelles : pas de champ group
const PERSONAL = ['block', 'unblock'];

function dispatch(user, input, policy) {
  const isText = v => typeof v === 'string' && v.trim() !== '';
  const action = input?.action;
  const isPersonal = PERSONAL.includes(action);
  const needsDest = TARGETED.includes(action);
  const needsReason = action === 'kick' || action === 'ban';

  if (!input || typeof input !== 'object' || Array.isArray(input)
      || input.sender !== user                       // sender = compte de la connexion
      || !ACTIONS.includes(action)                   // action connue
      || (!isPersonal && !isText(input.group))       // nom de groupe présent
      || (action === 'gbroadcast' && !isText(input.msg))
      || (needsDest && !isText(input.dest))
      || (isPersonal && !PARTICIPANTS.includes(input.dest))   // dest = compte connu
      || (needsReason && !isText(input.reason))
      || (action === 'set' && !(isText(input.key) && isText(input.value)
          && Object.hasOwn(VALID_SETTINGS, input.key)
          && VALID_SETTINGS[input.key].includes(input.value)))) {
    return { status: 'invalid-request' };
  }

  const request = { user, action, group: isPersonal ? '-' : input.group };
  if (needsDest) request.dest = input.dest;

  // Faits du groupe + comptes connus du banc + blocages qui visent l'expéditeur
  const facts = factsFor(request.group, groups)
    .concat(PARTICIPANTS.map(u => ({ predicate: 'account', terms: [u] })))
    .concat(blockFactsAimedAt(user));

  const verdict = policy.decide(request, facts);
  if (!verdict.allowed) return { status: 'denied', code: 'not-allowed' };

  const g = groups.get(input.group);   // undefined pour block/unblock
  const dest = input.dest;

  switch (action) {
    case 'gbroadcast':
      g.messages.push({ sender: user, msg: input.msg });
      received.push({ sender: user, msg: input.msg, recipients: verdict.recipients });
      // debug : qui reçoit ? (à retirer ensuite)
      console.log(`[${input.group}] ${user} -> ${verdict.recipients.join(', ') || '(personne)'}`);
      return { status: 'delivered' };              // plus de count (étape 5-C)
    case 'cgroupe':
      groups.set(input.group, {
        roles: new Map([[user, 'owner']]), settings: defaultSettings(),
        muted: new Set(), invited: new Set(), banned: new Set(),
        messages: [], events: [{ type: 'created', user }],
      });
      return { status: 'ok' };
    case 'join':
      g.roles.set(user, 'member');
      g.invited.delete(user);                       // l'invitation est consommée
      g.events.push({ type: 'joined', user });
      return { status: 'ok' };
    case 'leave':
      removeMember(g, user);
      g.events.push({ type: 'left', user });
      return { status: 'ok' };
    case 'members':
      return { status: 'ok', members: [...g.roles].map(([name, role]) => ({ name, role })) };
    case 'msgs':    return { status: 'ok', messages: g.messages };
    case 'states':  return { status: 'ok', events: g.events };
    case 'invite':
      g.invited.add(dest);
      g.events.push({ type: 'invited', user: dest, by: user });
      return { status: 'ok' };
    case 'kick':
      removeMember(g, dest);
      g.events.push({ type: 'kicked', user: dest });
      return { status: 'ok' };
    case 'ban':
      g.banned.add(dest);
      removeMember(g, dest);
      g.invited.delete(dest);
      g.events.push({ type: 'banned', user: dest });
      return { status: 'ok' };
    case 'unban':
      g.banned.delete(dest);                        // ne rétablit ni appartenance ni invitation
      g.events.push({ type: 'unbanned', user: dest });
      return { status: 'ok' };
    case 'promote':
      g.roles.set(dest, 'admin');                   // remplace le rôle member
      g.events.push({ type: 'promoted', user: dest });
      return { status: 'ok' };
    case 'demote':
      g.roles.set(dest, 'member');
      g.events.push({ type: 'demoted', user: dest });
      return { status: 'ok' };
    case 'mute':
      g.muted.add(dest);
      g.events.push({ type: 'muted', user: dest });
      return { status: 'ok' };
    case 'unmute':
      g.muted.delete(dest);
      g.events.push({ type: 'unmuted', user: dest });
      return { status: 'ok' };
    case 'set':
      g.settings.set(input.key, input.value);       // une seule valeur par clé
      g.events.push({ type: 'setting', by: user, key: input.key, value: input.value });
      return { status: 'ok' };
    case 'block':                                    // idempotent, hors de states
      if (!blocks.has(user)) blocks.set(user, new Set());
      blocks.get(user).add(dest);
      return { status: 'ok' };
    case 'unblock':
      blocks.get(user)?.delete(dest);
      return { status: 'ok' };
    default:
      return { status: 'invalid-request' };
  }
}

async function main() {
  const source = await readFile(join(__dirname, '../common/policy/chat.dl'), 'utf8');
  const policy = await Policy.load(DOMAIN, source);
  const server = createServer(socket => {
    socket.on('error', () => socket.destroy());
    const lines = createInterface({ input: socket, crlfDelay: Infinity });
    const reply = value => socket.write(`${JSON.stringify(value)}\n`);
    let user;
    lines.on('line', line => {
      let input;
      try { input = JSON.parse(line); } catch { reply({ status: 'invalid-json' }); return; }
      if (!user) {
        // Le banc associe à la connexion un nom parmi les comptes fictifs.
        if (input?.action !== 'client-hello' || !PARTICIPANTS.includes(input.sender)) {
          reply({ status: 'invalid-request' });
          return;
        }
        user = input.sender;
        reply({ sender: user, action: 'server-hello', msg: `Bienvenue ${user}` });
        return;
      }
      try { reply(dispatch(user, input, policy)); } catch {
        reply({ status: 'policy-error' });
      }
    });
  });
  server.on('close', () => policy.close());
  server.listen(Number(process.env.PORT ?? 7011), '127.0.0.1', () => {
    console.log(`Banc TCP local sur le port ${server.address().port}`);
  });
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });