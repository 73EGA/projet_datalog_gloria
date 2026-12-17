// src/client/policy-check.js
// Étape 1 : vérifier la politique reçue (policy-ok) par rapport à celle annoncée (server-hello)
'use strict';
const { createHash } = require('node:crypto');
const { Policy } = require('../common/policy/policy');

function sha256(texte) {
  return createHash('sha256').update(texte, 'utf8').digest('hex');
}

function refus(raison) {
  return { ok: false, raison };
}

// hello = message server-hello, ok = message policy-ok
// retourne { ok: true, policy } ou { ok: false, raison }
// Si ok, l'appelant doit faire policy.close() quand il n'utilise plus la politique.
async function verifierPolitique(hello, ok) {
  const annonce = hello.policy;

  // 1. Même version que celle annoncée ?
  if (ok.id !== annonce.id) return refus("l'identifiant ne correspond pas à l'annonce");
  if (ok.fingerprint !== annonce.fingerprint) return refus("l'empreinte ne correspond pas à l'annonce");

  // 2. Le texte reçu est-il intact ?
  if (sha256(ok.source) !== ok.sha256) return refus('le SHA-256 du texte est incorrect');

  // 3. Le moteur accepte-t-il le texte et le vocabulaire ?
  let policy;
  try {
    policy = await Policy.load(ok.domain, ok.source, ok.id);
  } catch (e) {
    return refus('chargement impossible : ' + e.message);
  }

  // 4. L'empreinte calculée par le moteur est-elle celle annoncée ?
  if (policy.fingerprint !== annonce.fingerprint) {
    policy.close();
    return refus("l'empreinte calculée ne correspond pas à l'annonce");
  }

  return { ok: true, policy };
}

module.exports = { verifierPolitique, sha256 };
