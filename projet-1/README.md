# Projet 1 : faire décider le serveur avec Datalog

Messagerie TCP dont les droits d'accès sont décidés par un moteur Datalog ([Maelys Datalog](https://datalog.maelys.dev)) plutôt que par des `if` dans le code.

Cycle 2 · Projet 1 · Rôles, règles d'accès et destinataires d'une messagerie TCP.

## Principe

Le serveur ne contient aucune règle de droit. Pour chaque commande reçue, il :

1. **valide le format** (`invalid-json`, `invalid-request`) avant d'interroger le moteur ;
2. **décrit l'état** du groupe sous forme de faits (`factsFor`) ;
3. **interroge le moteur une seule fois** (`policy.decide`) ;
4. **applique l'effet** seulement si la politique autorise ; sinon il répond `{"status":"denied","code":"not-allowed"}` et ne change rien.

Les règles vivent dans `src/common/policy/chat.dl`. Sans règle qui autorise, la commande est refusée (refus par défaut). `allow` décide qui peut publier ; `deliver` décide qui reçoit le message.

## Structure

```
droits-datalog/
├── src/
│   ├── client.js                     # client d'essai (mode interactif -i)
│   ├── server/server.js              # serveur TCP : validation, faits, effets
│   └── common/policy/
│       ├── chat.dl                   # les règles Datalog (decide)
│       ├── domain.js                 # vocabulaire : prédicats et atomes
│       └── policy.js                 # lien avec le moteur (fourni)
└── test/unit/
    ├── commands.test.js              # règles, commande par commande
    ├── group.test.js                 # factsFor
    └── policy.test.js                # tests de départ
```

## Installation et lancement

Prérequis : Node.js 22 ou plus récent.

```bash
npm ci            # installe @maelys-dev/datalog
npm test          # tests unitaires (Mocha)
npm run serve     # serveur sur 127.0.0.1:7011
```

Un terminal par compte (comptes du banc : `alice`, `bob`, `carol`, `dave`). Gardez l'espace après `--` :

```bash
npm run client -- alice -i
npm run client -- bob -i
```

Le serveur garde son état en mémoire : redémarrez-le (Ctrl+C puis `npm run serve`) entre deux scénarios.

## Groupes au démarrage

| Groupe | Rôles | Réglages |
|---|---|---|
| `atelier` | alice owner, bob member, carol member | `join=invite`, `send=all`, `invite=all` |
| `projet` | alice owner, bob admin | `join=invite`, `send=all`, `invite=all` |

## Commandes

Chaque ligne est un objet JSON terminé par `\n`. `sender` doit être le compte de la connexion.

| Commande | Exemple | Qui peut |
|---|---|---|
| `cgroupe` | `{"sender":"bob","action":"cgroupe","group":"demo"}` | tout compte, nom libre |
| `join` | `{"sender":"carol","action":"join","group":"atelier"}` | selon `join` (invitation en mode `invite`), s'il reste une place |
| `leave` | `{"sender":"bob","action":"leave","group":"atelier"}` | un membre, sauf le propriétaire |
| `members`, `msgs`, `states` | `{"sender":"bob","action":"members","group":"atelier"}` | un membre |
| `gbroadcast` | `{"sender":"alice","action":"gbroadcast","group":"atelier","msg":"Bonjour"}` | membre non muet (si `send=all`), propriétaire et admins toujours |
| `invite` | `{"sender":"bob","action":"invite","group":"atelier","dest":"carol"}` | selon `invite` |
| `kick` | `{"sender":"alice","action":"kick","group":"atelier","dest":"bob","reason":"Hors sujet"}` | rang strictement supérieur à la cible |
| `ban` | `{"sender":"alice","action":"ban","group":"atelier","dest":"bob","reason":"..."}` | propriétaire ; cible ni owner, ni admin, ni déjà bannie |
| `unban` | `{"sender":"alice","action":"unban","group":"atelier","dest":"bob"}` | propriétaire ou admin |
| `promote` / `demote` | `{"sender":"alice","action":"promote","group":"atelier","dest":"bob"}` | propriétaire |
| `mute` / `unmute` | `{"sender":"bob","action":"mute","group":"atelier","dest":"carol"}` | rang supérieur / owner ou admin |
| `set` | `{"sender":"alice","action":"set","group":"atelier","key":"send","value":"admins"}` | propriétaire ou admin |
| `block` / `unblock` | `{"sender":"bob","action":"block","dest":"alice"}` | tout compte, sur un autre compte (sans champ `group`) |

Réglages : `join` = `open` \| `invite`, `send` = `all` \| `admins`, `invite` = `all` \| `admins`. Capacité d'un groupe : 3 membres.

### Réponses

| Réponse | Sens |
|---|---|
| `{"status":"ok"}` | commande appliquée |
| `{"status":"delivered"}` | message publié (le nombre de destinataires n'est volontairement pas communiqué) |
| `{"status":"denied","code":"not-allowed"}` | refusée par la politique, aucun effet |
| `{"status":"invalid-request"}` | commande inconnue ou incomplète, `sender` incohérent, réglage invalide |
| `{"status":"invalid-json"}` | ligne illisible |

## La politique (`chat.dl`)

- **Rangs** : `member` (1) < `admin` (2) < `owner` (3), faits de politique. `above(G, S, T)` est vrai si S a un rang strictement supérieur à T dans G ; à rangs égaux, personne ne l'emporte.
- **`group_admin(G, U)`** : propriétaire ou administrateur.
- **Capacité** : `size(G, N)` compte les membres avec `count`, `room(G)` vérifie `N < capacity`.
- **Blocages** : `deliver` exclut les destinataires qui ont bloqué l'expéditeur (`blocked(destinataire, expéditeur)`) ; l'expéditeur reçoit toujours `delivered`.

### Sortes de prédicats (`domain.js`)

| Sorte | Fournie par | Exemples |
|---|---|---|
| `edb` | le serveur, à chaque décision | `member`, `role`, `muted`, `setting`, `blocked` |
| `policy-fact` | `chat.dl` | `consult`, `rank`, `capacity` |
| `idb` | les règles | `above`, `group_admin`, `size`, `room`, `can_invite` |
| `query` | les règles, lues par le serveur | `allow`, `deliver` |

Tout texte entre guillemets dans `chat.dl` doit figurer dans `atoms` de `domain.js`, sinon le chargement échoue avec `unknown atom`.

## Avancement

| Étape | Contenu | État |
|---|---|---|
| 1 | Faits de plusieurs groupes (`factsFor`) | fait |
| 2 | Règles commande par commande | fait |
| 3 | Branchement sur le serveur TCP | fait |
| 4 | Rôles, rangs, sourdine | fait |
| 5 | Réglages, capacité, blocages | fait |
| 6 | Motifs de refus, commande `can`, empreinte de la politique | à faire |

## Remarques

- Carol est membre d'`atelier` au démarrage (étape 4). Pour les scénarios où elle doit être extérieure, faire d'abord un `kick`.
- Un rapport détaillé (fichiers, fonctions et notions par étape) accompagne le projet.
