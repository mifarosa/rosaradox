/**
 * Progress persistence with @react-native-async-storage/async-storage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { LevelRecord, Progress } from '../types';

const STORAGE_KEY = 'rosaradox.progress.v1';

export const DEFAULT_PROGRESS: Progress = {
  unlocked: 1,
  completed: {},
  settings: { sound: true, haptics: true },
};

function sanitize(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') return DEFAULT_PROGRESS;
  const data = raw as Partial<Progress>;
  const completed: Record<string, LevelRecord> = {};
  if (data.completed && typeof data.completed === 'object') {
    for (const [key, value] of Object.entries(data.completed)) {
      if (value && typeof value.loops === 'number' && typeof value.moves === 'number') {
        completed[key] = { loops: value.loops, moves: value.moves };
      }
    }
  }
  return {
    unlocked: typeof data.unlocked === 'number' && data.unlocked >= 1 ? Math.floor(data.unlocked) : 1,
    completed,
    settings: {
      sound: data.settings?.sound !== false,
      haptics: data.settings?.haptics !== false,
    },
  };
}

export async function loadProgress(): Promise<Progress> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? sanitize(JSON.parse(stored)) : DEFAULT_PROGRESS;
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export async function saveProgress(progress: Progress): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage failures only cost progress persistence, never gameplay.
  }
}

export async function clearProgress(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do.
  }
}

/** True when `candidate` beats `best` (fewer loops first, then fewer moves). */
function isBetter(candidate: LevelRecord, best: LevelRecord | undefined): boolean {
  if (!best) return true;
  if (candidate.loops !== best.loops) return candidate.loops < best.loops;
  return candidate.moves < best.moves;
}

/** Returns the progress after completing a level (pure, does not save). */
export function withCompletion(
  progress: Progress,
  levelId: number,
  record: LevelRecord,
  levelCount: number,
): Progress {
  const key = String(levelId);
  const best = progress.completed[key];
  return {
    ...progress,
    unlocked: Math.min(levelCount, Math.max(progress.unlocked, levelId + 1)),
    completed: { ...progress.completed, [key]: isBetter(record, best) ? record : best },
  };
}
