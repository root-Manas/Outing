module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    { files: ['share-site/api/**/*.js'], env: { node: true } },
    { files: ['share-site/public/**/*.js'], env: { browser: true } },
  ],
};
