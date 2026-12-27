const DEFAULT_ACCENT_HEX = '#E34855';
const DEFAULT_ACCENT_SOFT = '#761B2B';

export function getActiveAccentHex(): string {
  return DEFAULT_ACCENT_HEX;
}

export function hasCustomAccentOverride(): boolean {
  return false;
}

export function subscribeAccentChange(_listener: (hex: string) => void): () => void {
  return () => {};
}

export function setAccentHex(_hex: string): void {
  // Locked theme: no-op
}

export function pickRandomVibrantHex(): string {
  return DEFAULT_ACCENT_HEX;
}

export function startDiscoCycle(): void {
  // Locked theme: no global color changes
}

export function stopDiscoCycleToRandomVibrant(): string {
  return DEFAULT_ACCENT_HEX;
}
