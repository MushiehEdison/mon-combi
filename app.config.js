const { resolveExpoUpdatesChannel } = require('./scripts/ci/expo-updates-channel.cjs');

module.exports = ({ config }) => {
  const projectId = config.extra?.eas?.projectId;
  if (!projectId) throw new Error('Expo projectId is required to configure Expo Updates.');

  const channel = resolveExpoUpdatesChannel();
  const version = process.env.APP_VERSION || config.version;
  const versionCode = Number(process.env.ANDROID_VERSION_CODE);
  const baseUrl = process.env.EXPO_BASE_URL?.trim().replace(/\/+$/, '');

  return {
    ...config,
    version,
    android: {
      ...config.android,
      ...(Number.isSafeInteger(versionCode) && versionCode > 0 ? { versionCode } : {}),
    },
    web: {
      ...config.web,
    },
    experiments: {
      ...config.experiments,
      ...(baseUrl ? { baseUrl } : {}),
    },
    updates: {
      ...config.updates,
      url: `https://u.expo.dev/${projectId}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 4000,
      requestHeaders: {
        ...config.updates?.requestHeaders,
        'expo-channel-name': channel,
      },
    },
    runtimeVersion: { policy: 'appVersion' },
  };
};
