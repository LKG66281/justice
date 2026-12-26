import type { EqPresetId, Track } from '../types/music';

export const EDITORIAL_IMAGES = {
  heroVinyl: '/src/assets/images/hero_studio_vinyl_1798211882630.jpg',
  lateNight: '/src/assets/images/mood_late_night_1798211882657.jpg',
  acousticWarmth: '/src/assets/images/mood_acoustic_warmth_1798211884035.jpg',
  electronicHorizon: '/src/assets/images/mood_electronic_horizon_1798211884472.jpg',
  classicalDawn: '/src/assets/images/mood_classical_dawn_1798211883407.jpg',
} as const;

export const MOOD_COLLECTIONS = [
  {
    id: 'late-night',
    title: 'Late Night Rain',
    subtitle: 'Quiet indie & slow evening moods',
    accentColor: '#c97b4a',
    imageUrl: EDITORIAL_IMAGES.lateNight,
    searchQuery: 'peaceful late night indie acoustic',
  },
  {
    id: 'acoustic-warmth',
    title: 'Acoustic Sessions',
    subtitle: 'Unplugged strings & intimate vocals',
    accentColor: '#b56e35',
    imageUrl: EDITORIAL_IMAGES.acousticWarmth,
    searchQuery: 'unplugged acoustic guitar vocal warm',
  },
  {
    id: 'electronic-horizon',
    title: 'Ambient Horizons',
    subtitle: 'Atmospheric textures & deep pulse',
    accentColor: '#e85d3f',
    imageUrl: EDITORIAL_IMAGES.electronicHorizon,
    searchQuery: 'ambient electronic downtempo minimal',
  },
  {
    id: 'classical-dawn',
    title: 'Morning Focus',
    subtitle: 'Soft piano & calm instrumentals',
    accentColor: '#7e8694',
    imageUrl: EDITORIAL_IMAGES.classicalDawn,
    searchQuery: 'calm piano instrumental morning focus',
  },
] as const;

/**
 * Built-in Web Audio synthesizer soundscapes strictly for verifying
 * the local AudioEngine controls (play/pause, seek, queue, EQ, volume,
 * speed, visualizer, sleep timer) before Phase 3 connects a real
 * licensed music streaming provider.
 */
export const AUDIO_ENGINE_DEMO_TRACKS: Track[] = [
  {
    id: 'synth-demo-amber-rain',
    providerId: 'local_audio_engine',
    providerTrackId: 'demo-amber-rain',
    title: 'Amber Rain Chord Pad',
    artist: 'Audio Engine Test Signal',
    album: 'Local Web Audio Calibration',
    artworkUrl: EDITORIAL_IMAGES.lateNight,
    durationSec: 120,
    genre: 'Test Tone',
    mood: 'Calm',
    availability: 'local_synth_demo',
    licenseInfo: 'Synthesized locally in browser via Web Audio API',
    attribution: 'Built-in engine demo (not a catalogue track)',
    accentColor: '#c97b4a',
    isDemoSynth: true,
    synthFrequency: 174.61, // F3 warm harmonic
  },
  {
    id: 'synth-demo-cedar-pulse',
    providerId: 'local_audio_engine',
    providerTrackId: 'demo-cedar-pulse',
    title: 'Cedar Warmth Harmonic',
    artist: 'Audio Engine Test Signal',
    album: 'Local Web Audio Calibration',
    artworkUrl: EDITORIAL_IMAGES.acousticWarmth,
    durationSec: 120,
    genre: 'Test Tone',
    mood: 'Warm',
    availability: 'local_synth_demo',
    licenseInfo: 'Synthesized locally in browser via Web Audio API',
    attribution: 'Built-in engine demo (not a catalogue track)',
    accentColor: '#b56e35',
    isDemoSynth: true,
    synthFrequency: 196.0, // G3
  },
  {
    id: 'synth-demo-obsidian-sweep',
    providerId: 'local_audio_engine',
    providerTrackId: 'demo-obsidian-sweep',
    title: 'Obsidian Horizon Drone',
    artist: 'Audio Engine Test Signal',
    album: 'Local Web Audio Calibration',
    artworkUrl: EDITORIAL_IMAGES.electronicHorizon,
    durationSec: 120,
    genre: 'Test Tone',
    mood: 'Atmospheric',
    availability: 'local_synth_demo',
    licenseInfo: 'Synthesized locally in browser via Web Audio API',
    attribution: 'Built-in engine demo (not a catalogue track)',
    accentColor: '#e85d3f',
    isDemoSynth: true,
    synthFrequency: 146.83, // D3
  },
  {
    id: 'synth-demo-ivory-drift',
    providerId: 'local_audio_engine',
    providerTrackId: 'demo-ivory-drift',
    title: 'Ivory Dawn Resonance',
    artist: 'Audio Engine Test Signal',
    album: 'Local Web Audio Calibration',
    artworkUrl: EDITORIAL_IMAGES.classicalDawn,
    durationSec: 120,
    genre: 'Test Tone',
    mood: 'Focused',
    availability: 'local_synth_demo',
    licenseInfo: 'Synthesized locally in browser via Web Audio API',
    attribution: 'Built-in engine demo (not a catalogue track)',
    accentColor: '#7e8694',
    isDemoSynth: true,
    synthFrequency: 220.0, // A3
  },
];

export const EQ_PRESETS: Record<EqPresetId, { label: string; bassDb: number; midDb: number; trebleDb: number }> = {
  flat: { label: 'Flat', bassDb: 0, midDb: 0, trebleDb: 0 },
  warm: { label: 'Warm', bassDb: 4, midDb: 1, trebleDb: -2 },
  bass_boost: { label: 'Bass Boost', bassDb: 7, midDb: -1, trebleDb: 0 },
  vocal: { label: 'Vocal', bassDb: -2, midDb: 5, trebleDb: 2 },
  late_night: { label: 'Late Night', bassDb: -3, midDb: 0, trebleDb: -4 },
  bright: { label: 'Bright', bassDb: 0, midDb: 2, trebleDb: 6 },
};
