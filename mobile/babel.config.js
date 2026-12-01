module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Must stay last. Reanimated 4 moved its Babel transform into
      // react-native-worklets, which is now the required plugin.
      'react-native-worklets/plugin',
    ],
  };
};
