/**
 * Animated player / echo token. Position changes glide between cells, deaths
 * shatter outwards, parked echoes pulse softly.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { Direction } from '../types';
import { COLORS, MONO, glow, withAlpha } from '../theme';

export interface BumpSignal {
  id: number;
  dir: Direction;
}

interface ActorSpriteProps {
  cell: number;
  x: number;
  y: number;
  color: string;
  isPlayer: boolean;
  alive: boolean;
  label?: string;
  nextDir?: Direction | null;
  parked?: boolean;
  bump?: BumpSignal | null;
}

const DIR_VECTOR: Record<Direction, { x: number; y: number }> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

export function ActorSprite({
  cell,
  x,
  y,
  color,
  isPlayer,
  alive,
  label,
  nextDir = null,
  parked = false,
  bump = null,
}: ActorSpriteProps) {
  const position = useRef(new Animated.ValueXY({ x: x * cell, y: y * cell })).current;
  const death = useRef(new Animated.Value(alive ? 0 : 1)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const nudge = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  useEffect(() => {
    Animated.timing(position, {
      toValue: { x: x * cell, y: y * cell },
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [x, y, cell, position]);

  useEffect(() => {
    if (alive) {
      death.stopAnimation();
      death.setValue(0);
      return;
    }
    Animated.sequence([
      Animated.delay(80),
      Animated.timing(death, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [alive, death]);

  useEffect(() => {
    if (!parked || isPlayer) {
      pulse.stopAnimation();
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.6, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [parked, isPlayer, pulse]);

  useEffect(() => {
    if (!bump) return;
    const vector = DIR_VECTOR[bump.dir];
    const distance = cell * 0.16;
    Animated.sequence([
      Animated.timing(nudge, {
        toValue: { x: vector.x * distance, y: vector.y * distance },
        duration: 55,
        useNativeDriver: true,
      }),
      Animated.spring(nudge, { toValue: { x: 0, y: 0 }, friction: 4, tension: 180, useNativeDriver: true }),
    ]).start();
  }, [bump, cell, nudge]);

  const bodySize = cell * (isPlayer ? 0.62 : 0.56);
  const scale = death.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
  const opacity = death.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.wrapper,
        {
          width: cell,
          height: cell,
          opacity,
          transform: [
            { translateX: Animated.add(position.x, nudge.x) },
            { translateY: Animated.add(position.y, nudge.y) },
          ],
        },
      ]}
    >
      <Animated.View style={[styles.center, { transform: [{ scale }] }]}>
        {isPlayer ? (
          <View
            style={[
              styles.center,
              {
                width: bodySize,
                height: bodySize,
                borderRadius: bodySize,
                backgroundColor: COLORS.player,
                boxShadow: glow(withAlpha(COLORS.player, 0.9), 16, 2),
              },
            ]}
          >
            <View
              style={{
                width: bodySize * 0.42,
                height: bodySize * 0.42,
                borderRadius: bodySize,
                backgroundColor: '#E9FEFF',
              }}
            />
          </View>
        ) : (
          // Opaque base keeps the translucent echo readable on top of plates and trails.
          <View
            style={{
              width: bodySize,
              height: bodySize,
              borderRadius: bodySize,
              backgroundColor: withAlpha(COLORS.board, 0.9),
            }}
          >
            <Animated.View
              style={[
                styles.center,
                {
                  flex: 1,
                  borderRadius: bodySize,
                  borderWidth: 2,
                  borderColor: color,
                  backgroundColor: withAlpha(color, 0.24),
                  boxShadow: glow(withAlpha(color, 0.55), 10),
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
                },
              ]}
            >
              {label ? (
                <Text style={[styles.label, { color, fontSize: Math.max(9, cell * 0.22) }]}>{label}</Text>
              ) : null}
            </Animated.View>
          </View>
        )}
      </Animated.View>
      {!isPlayer && alive && nextDir ? (
        <View
          style={{
            position: 'absolute',
            left: cell / 2 + DIR_VECTOR[nextDir].x * cell * 0.38 - cell * 0.06,
            top: cell / 2 + DIR_VECTOR[nextDir].y * cell * 0.38 - cell * 0.06,
            width: cell * 0.12,
            height: cell * 0.12,
            backgroundColor: color,
            opacity: 0.9,
            transform: [{ rotate: '45deg' }],
          }}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: MONO,
    fontWeight: '700',
  },
});
