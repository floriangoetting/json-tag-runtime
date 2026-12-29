/** WebKit exposes CompressionStream but sends compressed request bodies unreliably. */
export function isCompressionStreamSafe(): boolean {
  const userAgent = globalThis.navigator?.userAgent ?? '';
  const webKit = /AppleWebKit/i.test(userAgent)
    && !/Chrome|OPR|Edge|SamsungBrowser|Android/i.test(userAgent);
  return !webKit && typeof globalThis.CompressionStream === 'function';
}

export function base64EncodeUtf8(value: string): string {
  let binary = '';
  new TextEncoder().encode(value).forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}
