let channelInstance = 0;

export function createRealtimeTopic(prefix: string) {
  return `${prefix}-${Date.now()}-${++channelInstance}`;
}
