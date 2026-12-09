export function isDevBypassEnabled(dev: boolean, envValue: string | undefined): boolean {
  return dev && envValue === 'true';
}
