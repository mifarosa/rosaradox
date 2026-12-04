/**
 * Thin wrapper around expo-haptics with a global on/off switch.
 * Every call is fire-and-forget; unsupported platforms fail silently.
 */
import * as Haptics from 'expo-haptics';

let enabled = true;

function run(task: () => Promise<void>): void {
  if (!enabled) return;
  try {
    task().catch(() => undefined);
  } catch {
    // Haptics are optional feedback.
  }
}

export const haptics = {
  setEnabled(value: boolean): void {
    enabled = value;
  },
  /** Every single step of the player. */
  step(): void {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
  },
  /** Paradox explosion. */
  explosion(): void {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
  },
  /** Starting a new loop. */
  rewind(): void {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  },
  /** Blocked swipe or button feedback. */
  tick(): void {
    run(() => Haptics.selectionAsync());
  },
  success(): void {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  },
  failure(): void {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
  },
};
