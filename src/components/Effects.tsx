/**
 * One-shot visual effects: paradox explosions, laser hits and the rewind sweep.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { COLORS, glow, withAlpha } from '../theme';

export type BoardEffect =
  | { id: number; kind: 'explosion'; x: number; y: number }
  | { id: number; kind: 'zap'; x: number; y: number };

interface EffectProps {
  cell: number;
  x: number;
  y: number;
  onDone: () => void;
}

const SPARK_COUNT = 10;

export function ExplosionEffect({ cell, x, y, cols, rows, onDone }: EffectProps & { cols: number; rows: number }) {
  const t = useRef(new Animated.Value(0)).current;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    Animated.timing(t, {
      toValue: 1,
      duration: 760,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => doneRef.current());
  }, [t]);

  const x0 = Math.max(0, x - 1);
  const x1 = Math.min(cols - 1, x + 1);
  const y0 = Math.max(0, y - 1);
  const y1 = Math.min(rows - 1, y + 1);
  const cx = (x + 0.5) * cell;
  const cy = (y + 0.5) * cell;
  const ring = cell * 3;
  const core = cell * 1.3;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={{
          position: 'absolute',
          left: x0 * cell,
          top: y0 * cell,
          width: (x1 - x0 + 1) * cell,
          height: (y1 - y0 + 1) * cell,
          borderRadius: cell * 0.25,
          borderWidth: 2,
          borderColor: COLORS.blast,
          backgroundColor: withAlpha(COLORS.blast, 0.45),
          opacity: t.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 0] }),
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          left: cx - ring / 2,
          top: cy - ring / 2,
          width: ring,
          height: ring,
          borderRadius: ring,
          borderWidth: 3,
          borderColor: COLORS.blastCore,
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1.35] }) }],
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          left: cx - core / 2,
          top: cy - core / 2,
          width: core,
          height: core,
          borderRadius: core,
          backgroundColor: COLORS.blastCore,
          boxShadow: glow(COLORS.blast, 24, 6),
          opacity: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.2, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.1] }) }],
        }}
      />
      {Array.from({ length: SPARK_COUNT }, (_, i) => {
        const angle = (i / SPARK_COUNT) * Math.PI * 2 + 0.3;
        const distance = cell * (1.3 + (i % 3) * 0.25);
        const spark = Math.max(3, cell * 0.1);
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: cx - spark / 2,
              top: cy - spark / 2,
              width: spark,
              height: spark,
              borderRadius: 1,
              backgroundColor: i % 2 === 0 ? COLORS.blastCore : COLORS.blast,
              opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.8, 0] }),
              transform: [
                { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * distance] }) },
                { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * distance] }) },
                { rotate: `${i * 37}deg` },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

export function ZapEffect({ cell, x, y, onDone }: EffectProps) {
  const t = useRef(new Animated.Value(0)).current;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    Animated.timing(t, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => doneRef.current());
  }, [t]);

  const size = cell * 0.9;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (x + 0.5) * cell - size / 2,
        top: (y + 0.5) * cell - size / 2,
        width: size,
        height: size,
        borderRadius: size,
        borderWidth: 3,
        borderColor: COLORS.laser,
        backgroundColor: withAlpha(COLORS.laserCore, 0.75),
        boxShadow: glow(COLORS.laser, 16, 2),
        opacity: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.7] }) }],
      }}
    />
  );
}

/** Cyan scan line that sweeps the board whenever a new loop starts. */
export function RewindSweep({ width, height, token }: { width: number; height: number; token: number }) {
  const t = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (token === 0) return;
    t.stopAnimation();
    t.setValue(0);
    Animated.timing(t, {
      toValue: 1,
      duration: 560,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [token, t]);

  const bar = 28;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: COLORS.player,
            opacity: t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.18, 0] }),
          },
        ]}
      />
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width,
          height: bar,
          backgroundColor: withAlpha(COLORS.player, 0.32),
          borderTopWidth: 2,
          borderTopColor: COLORS.player,
          opacity: t.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [height, -bar] }) }],
        }}
      />
    </View>
  );
}
