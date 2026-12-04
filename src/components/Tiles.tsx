/**
 * Map tiles drawn purely with Views. Each tile renders inside a `size` x `size`
 * box; the board positions the boxes.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Direction } from '../types';
import { COLORS, glow, withAlpha } from '../theme';

interface SizeProps {
  size: number;
}

export function WallTile({ size }: SizeProps) {
  const inset = Math.max(1, Math.round(size * 0.04));
  return (
    <View style={{ width: size, height: size, padding: inset }}>
      <View
        style={{
          flex: 1,
          backgroundColor: COLORS.wall,
          borderRadius: size * 0.1,
          borderTopWidth: 2,
          borderTopColor: COLORS.wallTop,
          borderBottomWidth: 2,
          borderBottomColor: COLORS.wallSide,
        }}
      />
    </View>
  );
}

/** Pseudo-random but stable per cell, used for crack and rubble layouts. */
function seeded(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function CrackTile({ size, intact, seed }: SizeProps & { intact: boolean; seed: number }) {
  const inset = Math.max(1, Math.round(size * 0.05));
  if (!intact) {
    // Rubble left behind by a paradox blast.
    return (
      <View style={{ width: size, height: size }}>
        <View
          style={[
            styles.centerFill,
            {
              margin: size * 0.18,
              borderRadius: size,
              backgroundColor: withAlpha(COLORS.blast, 0.06),
            },
          ]}
        />
        {[0, 1, 2, 3].map((i) => {
          const chunk = size * (0.1 + seeded(seed, i) * 0.08);
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: size * (0.15 + seeded(seed, i + 10) * 0.6),
                top: size * (0.15 + seeded(seed, i + 20) * 0.6),
                width: chunk,
                height: chunk,
                borderRadius: 2,
                backgroundColor: COLORS.rubble,
                transform: [{ rotate: `${Math.round(seeded(seed, i + 30) * 90)}deg` }],
              }}
            />
          );
        })}
      </View>
    );
  }
  const lines = [
    { angle: 35 + seeded(seed, 1) * 20, length: 0.62, dx: -0.06, dy: -0.08 },
    { angle: -40 - seeded(seed, 2) * 25, length: 0.42, dx: 0.12, dy: 0.1 },
    { angle: 95 + seeded(seed, 3) * 30, length: 0.3, dx: -0.14, dy: 0.14 },
  ];
  return (
    <View style={{ width: size, height: size, padding: inset }}>
      <View
        style={{
          flex: 1,
          backgroundColor: COLORS.crack,
          borderRadius: size * 0.08,
          borderWidth: 1,
          borderColor: COLORS.crackEdge,
          overflow: 'hidden',
        }}
      >
        {lines.map((line, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: size * (0.5 + line.dx) - (size * line.length) / 2 - inset,
              top: size * (0.5 + line.dy) - inset,
              width: size * line.length,
              height: Math.max(1.5, size * 0.035),
              borderRadius: 1,
              backgroundColor: COLORS.crackLine,
              opacity: 0.85,
              transform: [{ rotate: `${line.angle}deg` }],
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function PlateTile({ size, color, pressed }: SizeProps & { color: string; pressed: boolean }) {
  const outer = size * 0.72;
  const inner = outer * 0.3;
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <View
        style={[
          styles.center,
          {
            width: outer,
            height: outer,
            borderRadius: size * 0.1,
            borderWidth: 2,
            borderColor: pressed ? color : withAlpha(color, 0.75),
            backgroundColor: withAlpha(color, pressed ? 0.42 : 0.07),
            boxShadow: pressed ? glow(withAlpha(color, 0.85), 14, 1) : undefined,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          },
        ]}
      >
        <View
          style={{
            width: inner,
            height: inner,
            borderRadius: size * 0.05,
            backgroundColor: color,
            opacity: pressed ? 1 : 0.45,
          }}
        />
      </View>
    </View>
  );
}

export function DoorTile({ size, color, open }: SizeProps & { color: string; open: boolean }) {
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [open, progress]);

  const inset = Math.max(1, Math.round(size * 0.06));
  const barScale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.08] });
  const barOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] });
  return (
    <View style={{ width: size, height: size, padding: inset }}>
      <View
        style={[
          styles.center,
          {
            flex: 1,
            flexDirection: 'row',
            justifyContent: 'space-evenly',
            borderRadius: size * 0.08,
            borderWidth: 2,
            borderStyle: open ? 'dashed' : 'solid',
            borderColor: open ? withAlpha(color, 0.45) : color,
            backgroundColor: open ? 'transparent' : withAlpha(color, 0.14),
            boxShadow: open ? undefined : glow(withAlpha(color, 0.5), 8),
          },
        ]}
      >
        {[0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={{
              width: Math.max(2, size * 0.08),
              height: size * 0.66,
              borderRadius: 2,
              backgroundColor: color,
              opacity: barOpacity,
              transform: [{ scaleY: barScale }],
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function TurretTile({ size, dir, alive }: SizeProps & { dir: Direction; alive: boolean }) {
  const base = size * 0.64;
  const barrelLength = size * 0.44;
  const barrelThickness = Math.max(3, size * 0.16);
  if (!alive) {
    return (
      <View style={[styles.center, { width: size, height: size }]}>
        <View
          style={{
            width: base * 0.8,
            height: base * 0.8,
            borderRadius: base,
            backgroundColor: '#1A1214',
            borderWidth: 1,
            borderColor: '#3A2228',
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: base * 0.9,
            height: 2,
            backgroundColor: '#3A2228',
            transform: [{ rotate: '35deg' }],
          }}
        />
      </View>
    );
  }
  const center = size / 2;
  const barrelStyle =
    dir === 'R' || dir === 'L'
      ? {
          left: dir === 'R' ? center : center - barrelLength,
          top: center - barrelThickness / 2,
          width: barrelLength,
          height: barrelThickness,
        }
      : {
          left: center - barrelThickness / 2,
          top: dir === 'D' ? center : center - barrelLength,
          width: barrelThickness,
          height: barrelLength,
        };
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          borderRadius: 3,
          backgroundColor: COLORS.laser,
          ...barrelStyle,
        }}
      />
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <View
          style={[
            styles.center,
            {
              width: base,
              height: base,
              borderRadius: base,
              backgroundColor: COLORS.turretBase,
              borderWidth: 2,
              borderColor: COLORS.laser,
              boxShadow: glow(withAlpha(COLORS.laser, 0.55), 10),
            },
          ]}
        >
          <View
            style={{
              width: base * 0.36,
              height: base * 0.36,
              borderRadius: base,
              backgroundColor: COLORS.laserCore,
              boxShadow: glow(COLORS.laser, 8, 1),
            }}
          />
        </View>
      </View>
    </View>
  );
}

export function ExitTile({ size }: SizeProps) {
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 5200, easing: Easing.linear, useNativeDriver: true }),
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    spinLoop.start();
    pulseLoop.start();
    return () => {
      spinLoop.stop();
      pulseLoop.stop();
    };
  }, [spin, pulse]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['45deg', '405deg'] });
  const counter = spin.interpolate({ inputRange: [0, 1], outputRange: ['45deg', '-315deg'] });
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.06] });
  const outer = size * 0.6;
  const inner = size * 0.3;
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          position: 'absolute',
          width: outer,
          height: outer,
          borderRadius: size * 0.08,
          borderWidth: 2,
          borderColor: COLORS.portal,
          backgroundColor: withAlpha(COLORS.portal, 0.12),
          boxShadow: glow(withAlpha(COLORS.portal, 0.8), 14, 1),
          transform: [{ rotate }],
        }}
      />
      <Animated.View
        style={{
          width: inner,
          height: inner,
          borderRadius: size * 0.04,
          backgroundColor: COLORS.portal,
          transform: [{ rotate: counter }, { scale }],
        }}
      />
    </View>
  );
}

export function StartTile({ size }: SizeProps) {
  const ring = size * 0.74;
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring,
          borderWidth: 1.5,
          borderColor: withAlpha(COLORS.player, 0.35),
          borderStyle: 'dashed',
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: size * 0.12,
          height: size * 0.12,
          borderRadius: size,
          backgroundColor: withAlpha(COLORS.player, 0.3),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerFill: {
    ...StyleSheet.absoluteFill,
  },
});
