const DEFAULT_ACCENT_HEX = '#e34855';

type AccentListener = (hex: string) => void;

let currentAccentHex = DEFAULT_ACCENT_HEX;
let customAccentActive = false;
let discoIntervalId: number | null = null;
let discoHue = 355;
const listeners = new Set<AccentListener>();

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function darkenHex(hex: string, factor = 0.52): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#761b2b';
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return '#761b2b';
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

function applyAccentToRoot(hex: string) {
  currentAccentHex = hex;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--accent-color', hex);
    root.style.setProperty('--accent-soft', darkenHex(hex, 0.54));
  }
  listeners.forEach((cb) => cb(hex));
}

export function getActiveAccentHex(): string {
  return currentAccentHex;
}

export function hasCustomAccentOverride(): boolean {
  return customAccentActive;
}

export function subscribeAccentChange(listener: AccentListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setAccentHex(hex: string): void {
  customAccentActive = true;
  applyAccentToRoot(hex);
}

export function pickRandomVibrantHex(): string {
  const hue = Math.floor(Math.random() * 360);
  const saturation = 78 + Math.round(Math.random() * 14);
  const lightness = 56 + Math.round(Math.random() * 8);
  return hslToHex(hue, saturation, lightness);
}

export function startDiscoCycle(): void {
  if (typeof window === 'undefined') return;
  if (discoIntervalId !== null) return;
  customAccentActive = true;
  discoIntervalId = window.setInterval(() => {
    discoHue = (discoHue + 9) % 360;
    applyAccentToRoot(hslToHex(discoHue, 86, 60));
  }, 75);
}

export function stopDiscoCycleToRandomVibrant(): string {
  if (typeof window !== 'undefined' && discoIntervalId !== null) {
    window.clearInterval(discoIntervalId);
    discoIntervalId = null;
  }
  customAccentActive = true;
  const chosen = pickRandomVibrantHex();
  applyAccentToRoot(chosen);
  return chosen;
}
