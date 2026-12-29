const DEFAULT_ACCENT_HEX = '#E06C88';
const DEFAULT_ACCENT_SOFT = '#4B2233';

export function getActiveAccentHex(): string {
  return DEFAULT_ACCENT_HEX;
}

export function getActiveAccentSoft(): string {
  return DEFAULT_ACCENT_SOFT;
}

export function hasCustomAccentOverride(): boolean {
  return false;
}

export function subscribeAccentChange(_listener: (hex: string) => void): () => void {
  return () => {};
}

export function setAccentHex(_hex: string): void {
  // Locked Velvet Coven plum-charcoal & muted rose theme
}

export function pickRandomVibrantHex(): string {
  return DEFAULT_ACCENT_HEX;
}

export function startDiscoCycle(): void {
  // Dance mode stays locked to Velvet Coven rose/ember/plum palette
}

export function stopDiscoCycleToRandomVibrant(): string {
  return DEFAULT_ACCENT_HEX;
}
