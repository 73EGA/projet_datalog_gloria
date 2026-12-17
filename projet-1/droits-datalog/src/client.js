'use strict';
const { createConnection } = require('node:net');
const { createInterface } = require('node:readline');

const [sender, arg = 'Bonjour le groupe'] = process.argv.slice(2);
const interactive = arg === '-i';                      // mode manuel : on tape les commandes
const msg = interactive ? 'Bonjour le groupe' : arg;

if (!sender?.trim() || sender.startsWith('-')) {
  console.error('Indiquez le nom du compte après un espace : npm run client -- carol');
  process.exit(1);
}

const socket = createConnection(Number(process.env.PORT ?? 7011), '127.0.0.1');
const replies = createInterface({ input: socket });
let welcomed = false;

socket.on('connect', () => {
  socket.write(`${JSON.stringify({ sender, action: 'client-hello' })}\n`);
});
socket.on('error', error => { console.error(error.message); process.exitCode = 1; });
replies.on('line', line => {
  console.log(line);
  if (welcomed) return;
  try {
    const response = JSON.parse(line);
    if (response?.action !== 'server-hello' || response.sender !== sender) {
      throw new Error('Le serveur n’a pas confirmé le nom présenté.');
    }
    welcomed = true;
    if (interactive) {
      // chaque ligne collée est envoyée telle quelle ; Ctrl+D ferme la connexion
      const keyboard = createInterface({ input: process.stdin });
      keyboard.on('line', text => { if (text.trim()) socket.write(`${text.trim()}\n`); });
      keyboard.on('close', () => socket.end());
    } else {
      socket.end(`${JSON.stringify({ sender, action: 'gbroadcast', group: 'atelier', msg })}\n`);
    }
  } catch (error) {
    socket.destroy(error);
  }
});