const DEFAULT_EXPO_UPDATES_CHANNEL = 'production';

function resolveExpoUpdatesChannel(environment = process.env) {
  const channel = environment.EXPO_UPDATES_CHANNEL?.trim() || DEFAULT_EXPO_UPDATES_CHANNEL;
  if (!/^[A-Za-z0-9._-]+$/.test(channel)) {
    throw new Error(`Invalid EXPO_UPDATES_CHANNEL value: ${channel}`);
  }
  return channel;
}

if (require.main === module) {
  process.stdout.write(`EXPO_UPDATES_CHANNEL=${resolveExpoUpdatesChannel()}\n`);
}

module.exports = {
  DEFAULT_EXPO_UPDATES_CHANNEL,
  resolveExpoUpdatesChannel,
};
