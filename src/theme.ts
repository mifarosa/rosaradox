/**
 * Visual constants. Everything is drawn with plain Views, so colors and glow
 * helpers live here instead of in image assets.
 */
import { Platform } from 'react-native';

export const COLORS = {
  bg: '#07080B',
  panel: '#0D1117',
  panelBorder: '#1A212C',
  board: '#0A0D12',
  grid: '#151B24',
  text: '#E6F1FF',
  textDim: '#7C8798',
  textFaint: '#465161',
  player: '#00F0FF',
  laser: '#FF2E55',
  laserCore: '#FFD6DE',
  portal: '#C77DFF',
  blast: '#FF9F43',
  blastCore: '#FFF3C4',
  wall: '#19202A',
  wallTop: '#2A3344',
  wallSide: '#121820',
  crack: '#3A2F28',
  crackEdge: '#56463A',
  crackLine: '#B0927A',
  rubble: '#4B3E35',
  turretBase: '#2A1219',
  success: '#3DFFA8',
} as const;

/** Faded neon tones for echoes (oldest first). */
export const ECHO_COLORS = ['#FF4FD8', '#B6FF3B', '#FFA94D', '#9D8CFF'] as const;

/** Plate/door channel colors (a, b, c). */
export const CHANNEL_COLORS = ['#FFD23F', '#5AB0FF', '#F4F4F8'] as const;

export const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export function echoColor(index: number): string {
  return ECHO_COLORS[index % ECHO_COLORS.length];
}

export function channelColor(channel: number): string {
  return CHANNEL_COLORS[channel % CHANNEL_COLORS.length];
}

/** Converts #RRGGBB to an rgba() string. */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Neon glow as a cross-platform boxShadow value (New Architecture). */
export function glow(color: string, blur = 10, spread = 0): string {
  return `0px 0px ${blur}px ${spread}px ${color}`;
}
