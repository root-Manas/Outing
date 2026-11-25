const path = require('node:path');

module.exports = {
  dependencies: {
    'outing-chat-documents': { root: path.join(__dirname, 'native/chat-documents') },
  },
  project: {
    ios: {},
    android: {},
  },
  assets: ['./assets/fonts/'],
};
