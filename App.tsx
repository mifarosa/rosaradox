/**
 * ROSARADOX root: loads progress, wires settings and switches between screens.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CHAPTERS, LEVELS, PARSED_LEVELS, levelIndexById } from './src/data/levels';
import { GameScreen } from './src/screens/GameScreen';
import { LevelSelectScreen } from './src/screens/LevelSelectScreen';
import { LevelRecord, Progress } from './src/types';
import { COLORS } from './src/theme';
import { haptics } from './src/utils/haptics';
import { initSounds, setSoundEnabled } from './src/utils/sound';
import { DEFAULT_PROGRESS, clearProgress, loadProgress, saveProgress, withCompletion } from './src/utils/storage';

type Route = { name: 'select' } | { name: 'game'; levelId: number };

export default function App() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [route, setRoute] = useState<Route>({ name: 'select' });
  const loaded = useRef(false);

  // Initial load: progress from storage, synthesized sounds, root background.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(COLORS.bg).catch(() => undefined);
    initSounds().catch(() => undefined);
    let cancelled = false;
    loadProgress().then((stored) => {
      if (cancelled) return;
      loaded.current = true;
      setProgress(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist every change after the initial load and apply settings globally.
  useEffect(() => {
    if (!progress) return;
    setSoundEnabled(progress.settings.sound);
    haptics.setEnabled(progress.settings.haptics);
    if (loaded.current) saveProgress(progress);
  }, [progress]);

  // Android hardware back returns from a level to the level list.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route.name === 'game') {
        setRoute({ name: 'select' });
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [route]);

  const handleComplete = useCallback((levelId: number, record: LevelRecord) => {
    setProgress((current) => withCompletion(current ?? DEFAULT_PROGRESS, levelId, record, LEVELS.length));
  }, []);

  const toggleSound = useCallback((value: boolean) => {
    setProgress((current) => {
      const base = current ?? DEFAULT_PROGRESS;
      return { ...base, settings: { ...base.settings, sound: value } };
    });
  }, []);

  const toggleHaptics = useCallback((value: boolean) => {
    setProgress((current) => {
      const base = current ?? DEFAULT_PROGRESS;
      return { ...base, settings: { ...base.settings, haptics: value } };
    });
  }, []);

  const resetProgress = useCallback(() => {
    clearProgress();
    setProgress((current) => ({ ...DEFAULT_PROGRESS, settings: current?.settings ?? DEFAULT_PROGRESS.settings }));
  }, []);

  let content: React.ReactNode;
  if (!progress) {
    content = (
      <View style={styles.loading}>
        <ActivityIndicator color={COLORS.player} />
      </View>
    );
  } else if (route.name === 'game') {
    const index = levelIndexById(route.levelId);
    const level = PARSED_LEVELS[index];
    const chapter = CHAPTERS.find((item) => item.id === level.def.chapter) ?? CHAPTERS[0];
    const next = LEVELS[index + 1];
    content = (
      <GameScreen
        key={level.def.id}
        level={level}
        chapter={chapter}
        best={progress.completed[String(level.def.id)]}
        hasNext={Boolean(next)}
        onBack={() => setRoute({ name: 'select' })}
        onNext={() => (next ? setRoute({ name: 'game', levelId: next.id }) : setRoute({ name: 'select' }))}
        onComplete={(record) => handleComplete(level.def.id, record)}
      />
    );
  } else {
    content = (
      <LevelSelectScreen
        progress={progress}
        onSelect={(levelId) => setRoute({ name: 'game', levelId })}
        onToggleSound={toggleSound}
        onToggleHaptics={toggleHaptics}
        onResetProgress={resetProgress}
      />
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={styles.root}>{content}</View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
