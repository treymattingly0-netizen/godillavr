const { PeerServer } = require('peer');
PeerServer({ port: 9000, path: '/', host: '127.0.0.1' }, (s) => console.log('listening', s.address()));
