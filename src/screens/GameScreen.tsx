/**
 * Gameplay screen: swipe controls, HUD, board, feedback and the win overlay.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Board } from '../components/Board';
import { BumpSignal } from '../components/ActorSprite';
import { BoardEffect } from '../components/Effects';
import {
  applyMove,
  canMove,
  canResetLoop,
  canRewind,
  canUndo,
  cellX,
  cellY,
  currentWorld,
  isFinalLoop,
  loopNumber,
  movesLeft,
  newGame,
  playerActor,
  resetLoop,
  rewind,
  totalMoves,
  undo,
} from '../engine/gameEngine';
import { ChapterDef, Direction, GameState, LevelRecord, ParsedLevel, WorldState } from '../types';
import { COLORS, MONO, echoColor, glow, withAlpha } from '../theme';
import { haptics } from '../utils/haptics';
import { playSound } from '../utils/sound';

interface GameScreenProps {
  level: ParsedLevel;
  chapter: ChapterDef;
  best: LevelRecord | undefined;
  hasNext: boolean;
  onBack: () => void;
  onNext: () => void;
  onComplete: (record: LevelRecord) => void;
}

const SWIPE_THRESHOLD = 24;
const AUTO_REWIND_DELAY = 650;
const WIN_OVERLAY_DELAY = 520;

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'U',
  ArrowDown: 'D',
  ArrowLeft: 'L',
  ArrowRight: 'R',
  w: 'U',
  s: 'D',
  a: 'L',
  d: 'R',
};

function statusMessage(game: GameState): { text: string; tone: 'info' | 'warn' | 'danger' | 'success' } {
  const world = currentWorld(game);
  const final = isFinalLoop(game);
  switch (world.status) {
    case 'won':
      return { text: 'ÇIKIŞA ULAŞTIN', tone: 'success' };
    case 'dead': {
      const death = playerActor(world).death;
      const reason = death?.cause === 'paradox' ? 'PARADOKS! Yankınla çakıştın.' : 'Lazer seni vurdu.';
      return {
        text: final
          ? `${reason} Geri Al ya da turu yenile.`
          : `${reason} Geri Al ya da bu kaydı yankıya çevir.`,
        tone: 'danger',
      };
    }
    case 'exhausted':
      return final
        ? { text: 'Son döngüde hamle bitti. Geri Al ya da turu yenile.', tone: 'warn' }
        : { text: 'Hamle bitti — yeni döngü başlıyor…', tone: 'warn' };
    default:
      if (final && game.echoes.length > 0) {
        return { text: 'SON DÖNGÜ · yankılarınla çıkışa ulaş', tone: 'warn' };
      }
      if (game.moves.length === 0 && game.echoes.length > 0) {
        return { text: `${game.echoes.length} yankı hazır · kaydırarak başla`, tone: 'info' };
      }
      return { text: `● KAYIT · DÖNGÜ ${loopNumber(game)}`, tone: 'info' };
  }
}

const TONE_COLOR = {
  info: COLORS.textDim,
  warn: COLORS.blast,
  danger: COLORS.laser,
  success: COLORS.success,
} as const;

export function GameScreen({ level, chapter, best, hasNext, onBack, onNext, onComplete }: GameScreenProps) {
  const insets = useSafeAreaInsets();
  const [game, setGame] = useState<GameState>(() => newGame(level));
  const [effects, setEffects] = useState<BoardEffect[]>([]);
  const [rewindToken, setRewindToken] = useState(0);
  const [bump, setBump] = useState<BumpSignal | null>(null);
  const [showWin, setShowWin] = useState(false);
  const [area, setArea] = useState({ width: 0, height: 0 });

  const gameRef = useRef(game);
  gameRef.current = game;
  const effectId = useRef(1);
  const shake = useRef(new Animated.Value(0)).current;
  const winFade = useRef(new Animated.Value(0)).current;

  const world = currentWorld(game);
  const final = isFinalLoop(game);
  const def = level.def;

  // ---------------------------------------------------------------- feedback

  const shakeBoard = useCallback(() => {
    shake.stopAnimation();
    shake.setValue(0);
    Animated.sequence(
      [10, -9, 7, -6, 4, -2, 0].map((toValue) =>
        Animated.timing(shake, { toValue, duration: 45, easing: Easing.linear, useNativeDriver: true }),
      ),
    ).start();
  }, [shake]);

  const pushEffects = useCallback((items: Omit<BoardEffect, 'id'>[]) => {
    if (items.length === 0) return;
    setEffects((current) => [
      ...current,
      ...items.map((item) => ({ ...item, id: effectId.current++ }) as BoardEffect),
    ]);
  }, []);

  const removeEffect = useCallback((id: number) => {
    setEffects((current) => current.filter((effect) => effect.id !== id));
  }, []);

  /** Turns the events of one tick into sounds, haptics and board effects. */
  const playEvents = useCallback(
    (next: WorldState) => {
      const playerId = next.actors.length - 1;
      const newEffects: Omit<BoardEffect, 'id'>[] = [];
      let exploded = false;
      let zapped = false;
      let plate = false;
      let door = false;
      let playerDied = false;
      let won = false;

      for (const event of next.events) {
        switch (event.kind) {
          case 'paradox':
            exploded = true;
            for (const center of event.centers) {
              newEffects.push({ kind: 'explosion', x: cellX(level, center), y: cellY(level, center) });
            }
            break;
          case 'zap':
            zapped = true;
            newEffects.push({ kind: 'zap', x: cellX(level, event.cell), y: cellY(level, event.cell) });
            break;
          case 'death':
            if (event.actor === playerId) playerDied = true;
            break;
          case 'plate':
            if (event.pressed) plate = true;
            break;
          case 'door':
            door = true;
            break;
          case 'win':
            won = true;
            break;
          default:
            break;
        }
      }

      pushEffects(newEffects);
      playSound('step');
      haptics.step();
      if (exploded) {
        playSound('explosion');
        haptics.explosion();
        shakeBoard();
      }
      if (zapped) playSound('laser');
      if (plate) playSound('plate');
      if (door) playSound('door');
      if (playerDied) {
        playSound('death');
        if (!exploded) haptics.failure();
      }
      if (won) {
        playSound('win');
        haptics.success();
      }
    },
    [level, pushEffects, shakeBoard],
  );

  // ----------------------------------------------------------------- actions

  const move = useCallback(
    (dir: Direction) => {
      const current = gameRef.current;
      const status = currentWorld(current).status;
      if (status !== 'playing') {
        if (status !== 'won') haptics.tick();
        return;
      }
      if (!canMove(current, dir)) {
        setBump({ id: Date.now(), dir });
        playSound('bump');
        haptics.tick();
        return;
      }
      const next = applyMove(current, dir);
      if (!next) return;
      gameRef.current = next;
      setGame(next);
      playEvents(currentWorld(next));
    },
    [playEvents],
  );

  const doUndo = useCallback(() => {
    const current = gameRef.current;
    const next = undo(current);
    if (!next) {
      haptics.tick();
      return;
    }
    if (next.echoes.length < current.echoes.length) setRewindToken((t) => t + 1);
    gameRef.current = next;
    setGame(next);
    setEffects([]);
    playSound('undo');
    haptics.tick();
  }, []);

  const doRewind = useCallback(() => {
    const current = gameRef.current;
    if (isFinalLoop(current)) {
      if (!canResetLoop(current)) {
        haptics.tick();
        return;
      }
      const next = resetLoop(current);
      gameRef.current = next;
      setGame(next);
    } else {
      const next = rewind(current);
      if (!next) {
        haptics.tick();
        return;
      }
      gameRef.current = next;
      setGame(next);
    }
    setEffects([]);
    setRewindToken((t) => t + 1);
    playSound('rewind');
    haptics.rewind();
  }, []);

  const restartLevel = useCallback(() => {
    const fresh = newGame(level);
    gameRef.current = fresh;
    setGame(fresh);
    setEffects([]);
    setShowWin(false);
    setRewindToken((t) => t + 1);
    playSound('rewind');
    haptics.rewind();
  }, [level]);

  const confirmRestart = useCallback(() => {
    playSound('tap');
    const current = gameRef.current;
    if (current.echoes.length === 0 && current.moves.length === 0) return;
    if (Platform.OS === 'web') {
      restartLevel();
      return;
    }
    Alert.alert('Bölümü yeniden başlat', 'Tüm yankılar silinecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Yeniden Başlat', style: 'destructive', onPress: restartLevel },
    ]);
  }, [restartLevel]);

  // ------------------------------------------------------- automatic flows

  // Running out of moves starts the next loop automatically while loops remain.
  useEffect(() => {
    if (world.status !== 'exhausted' || final) return undefined;
    const timer = setTimeout(() => {
      if (gameRef.current === game && canRewind(game)) doRewind();
    }, AUTO_REWIND_DELAY);
    return () => clearTimeout(timer);
  }, [game, world.status, final, doRewind]);

  // Victory: persist the record, then reveal the overlay.
  const reported = useRef(false);
  useEffect(() => {
    if (world.status !== 'won') {
      reported.current = false;
      return undefined;
    }
    if (!reported.current) {
      reported.current = true;
      onComplete({ loops: loopNumber(game), moves: totalMoves(game) });
    }
    const timer = setTimeout(() => {
      setShowWin(true);
      winFade.setValue(0);
      Animated.timing(winFade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    }, WIN_OVERLAY_DELAY);
    return () => clearTimeout(timer);
  }, [world.status, game, onComplete, winFade]);

  // ----------------------------------------------------------------- input

  const moveRef = useRef(move);
  moveRef.current = move;

  const panResponder = useMemo(() => {
    let fired = false;
    const claim = (_: unknown, g: { dx: number; dy: number }) =>
      Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8;
    const track = (_: unknown, g: { dx: number; dy: number }) => {
      if (fired) return;
      const ax = Math.abs(g.dx);
      const ay = Math.abs(g.dy);
      if (Math.max(ax, ay) < SWIPE_THRESHOLD) return;
      fired = true;
      const dir: Direction = ax > ay ? (g.dx > 0 ? 'R' : 'L') : g.dy > 0 ? 'D' : 'U';
      moveRef.current(dir);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: claim,
      onMoveShouldSetPanResponderCapture: claim,
      onPanResponderGrant: () => {
        fired = false;
      },
      onPanResponderMove: track,
      onPanResponderRelease: (e, g) => {
        track(e, g);
        fired = false;
      },
      onPanResponderTerminate: () => {
        fired = false;
      },
      onPanResponderTerminationRequest: () => false,
    });
  }, []);

  // Keyboard support for the web build (arrows / WASD, Z = undo, Space = rewind).
  const undoRef = useRef(doUndo);
  undoRef.current = doUndo;
  const rewindRef = useRef(doRewind);
  rewindRef.current = doRewind;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const dir = KEY_DIRECTIONS[event.key];
      if (dir) {
        event.preventDefault();
        moveRef.current(dir);
      } else if (event.key === 'z' || event.key === 'Backspace') {
        event.preventDefault();
        undoRef.current();
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        rewindRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // ---------------------------------------------------------------- layout

  const onBoardArea = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setArea((current) =>
      Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1 ? current : { width, height },
    );
  }, []);

  const cell = Math.floor(
    Math.min(64, (area.width - 2) / level.width, (area.height - 2) / level.height),
  );

  const message = statusMessage(game);
  const left = movesLeft(game);
  const rewindLabel = final ? 'TURU YENİLE' : 'DÖNGÜYÜ BAŞLAT';
  const rewindEnabled = final ? canResetLoop(game) : canRewind(game);
  const undoEnabled = canUndo(game);
  const record: LevelRecord = { loops: loopNumber(game), moves: totalMoves(game) };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} {...panResponder.panHandlers}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            playSound('tap');
            onBack();
          }}
          hitSlop={12}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={styles.iconText}>‹</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.chapterLabel, { color: chapter.accent }]}>
            {chapter.numeral} · {chapter.title}
          </Text>
          <Text style={styles.levelTitle} numberOfLines={1}>
            {String(def.id).padStart(2, '0')} {def.name.toLocaleUpperCase('tr-TR')}
          </Text>
        </View>
        <Pressable
          onPress={confirmRestart}
          hitSlop={12}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Text style={[styles.iconText, { fontSize: 22 }]}>↺</Text>
        </Pressable>
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        <View style={styles.statBlock}>
          <Text style={styles.statLabel}>HAMLE</Text>
          <View style={styles.pipRow}>
            {Array.from({ length: def.moveLimit }, (_, i) => {
              const used = i < game.moves.length;
              return (
                <View
                  key={i}
                  style={[
                    styles.movePip,
                    used
                      ? { backgroundColor: withAlpha(COLORS.player, 0.18), borderColor: withAlpha(COLORS.player, 0.25) }
                      : { backgroundColor: COLORS.player, borderColor: COLORS.player, boxShadow: glow(withAlpha(COLORS.player, 0.6), 6) },
                  ]}
                />
              );
            })}
          </View>
          <Text style={[styles.statValue, left <= 2 && world.status === 'playing' && { color: COLORS.blast }]}>
            {left}/{def.moveLimit}
          </Text>
        </View>
        <View style={[styles.statBlock, { alignItems: 'flex-end' }]}>
          <Text style={styles.statLabel}>DÖNGÜ</Text>
          <View style={styles.pipRow}>
            {Array.from({ length: def.maxLoops }, (_, i) => {
              const isEcho = i < game.echoes.length;
              const isCurrent = i === game.echoes.length;
              const color = isEcho ? echoColor(i) : isCurrent ? COLORS.player : COLORS.textFaint;
              return (
                <View
                  key={i}
                  style={[
                    styles.loopPip,
                    {
                      borderColor: color,
                      backgroundColor: isEcho ? withAlpha(color, 0.35) : isCurrent ? color : 'transparent',
                      boxShadow: isCurrent ? glow(withAlpha(color, 0.7), 8) : undefined,
                    },
                  ]}
                />
              );
            })}
          </View>
          <Text style={styles.statValue}>
            {loopNumber(game)}/{def.maxLoops}
          </Text>
        </View>
      </View>

      {/* Hint */}
      <View style={styles.hintBox}>
        <Text style={styles.hintText}>{def.hint}</Text>
      </View>

      {/* Board */}
      <View style={styles.boardArea} onLayout={onBoardArea}>
        {cell > 0 ? (
          <Animated.View style={{ transform: [{ translateX: shake }, { translateY: Animated.multiply(shake, 0.35) }] }}>
            <Board
              game={game}
              cell={cell}
              effects={effects}
              onEffectDone={removeEffect}
              rewindToken={rewindToken}
              bump={bump}
            />
          </Animated.View>
        ) : null}
      </View>

      {/* Status line */}
      <View style={styles.statusLine}>
        <Text style={[styles.statusText, { color: TONE_COLOR[message.tone] }]} numberOfLines={2}>
          {message.text}
        </Text>
      </View>

      {/* One-hand controls */}
      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <Pressable
          onPress={doUndo}
          disabled={!undoEnabled}
          style={({ pressed }) => [
            styles.button,
            styles.undoButton,
            !undoEnabled && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.buttonIcon}>⤺</Text>
          <Text style={styles.undoText}>GERİ AL</Text>
        </Pressable>
        <Pressable
          onPress={doRewind}
          disabled={!rewindEnabled}
          style={({ pressed }) => [
            styles.button,
            styles.rewindButton,
            final && styles.resetButton,
            rewindEnabled && { boxShadow: glow(withAlpha(final ? COLORS.blast : COLORS.player, 0.45), 14) },
            !rewindEnabled && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.buttonIcon, { color: final ? COLORS.blast : COLORS.bg }]}>⟲</Text>
          <Text style={[styles.rewindText, final && { color: COLORS.blast }]}>{rewindLabel}</Text>
        </Pressable>
      </View>

      {/* Win overlay */}
      {showWin && world.status === 'won' ? (
        <Animated.View style={[styles.overlay, { opacity: winFade }]}>
          <View style={styles.winCard}>
            <Text style={styles.winKicker}>BÖLÜM {String(def.id).padStart(2, '0')}</Text>
            <Text style={styles.winTitle}>ZAMAN ÇÖZÜLDÜ</Text>
            <View style={styles.winStats}>
              <View style={styles.winStat}>
                <Text style={styles.winStatValue}>{record.loops}</Text>
                <Text style={styles.winStatLabel}>DÖNGÜ</Text>
              </View>
              <View style={styles.winDivider} />
              <View style={styles.winStat}>
                <Text style={styles.winStatValue}>{record.moves}</Text>
                <Text style={styles.winStatLabel}>TOPLAM HAMLE</Text>
              </View>
            </View>
            {best ? (
              <Text style={styles.winBest}>
                En iyi: {best.loops} döngü · {best.moves} hamle
              </Text>
            ) : null}
            {hasNext ? (
              <Pressable
                onPress={() => {
                  playSound('tap');
                  onNext();
                }}
                style={({ pressed }) => [styles.winPrimary, pressed && styles.pressed]}
              >
                <Text style={styles.winPrimaryText}>SONRAKİ BÖLÜM ›</Text>
              </Pressable>
            ) : (
              <Text style={styles.winFinale}>Tüm paradokslar çözüldü. Zaman artık senin.</Text>
            )}
            <View style={styles.winRow}>
              <Pressable
                onPress={restartLevel}
                style={({ pressed }) => [styles.winSecondary, pressed && styles.pressed]}
              >
                <Text style={styles.winSecondaryText}>TEKRAR</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  playSound('tap');
                  onBack();
                }}
                style={({ pressed }) => [styles.winSecondary, pressed && styles.pressed]}
              >
                <Text style={styles.winSecondaryText}>BÖLÜMLER</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 52,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    backgroundColor: COLORS.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    color: COLORS.text,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '300',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  chapterLabel: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },
  levelTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 2,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  statBlock: {
    gap: 5,
  },
  statLabel: {
    color: COLORS.textFaint,
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },
  statValue: {
    color: COLORS.text,
    fontFamily: MONO,
    fontSize: 12,
    fontWeight: '700',
  },
  pipRow: {
    flexDirection: 'row',
    gap: 4,
  },
  movePip: {
    width: 9,
    height: 14,
    borderRadius: 2,
    borderWidth: 1,
  },
  loopPip: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
  },
  hintBox: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.panel,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.portal,
  },
  hintText: {
    color: COLORS.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  boardArea: {
    flex: 1,
    marginHorizontal: 14,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusLine: {
    minHeight: 40,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    fontFamily: MONO,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  controls: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 4,
  },
  button: {
    height: 64,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  undoButton: {
    flex: 2,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
  },
  rewindButton: {
    flex: 3,
    backgroundColor: COLORS.player,
  },
  resetButton: {
    backgroundColor: withAlpha(COLORS.blast, 0.12),
    borderWidth: 1.5,
    borderColor: COLORS.blast,
  },
  buttonIcon: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
  },
  undoText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  rewindText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  disabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.97 }],
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(4, 5, 8, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  winCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    padding: 24,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: withAlpha(COLORS.portal, 0.6),
    boxShadow: glow(withAlpha(COLORS.portal, 0.35), 30),
    alignItems: 'center',
  },
  winKicker: {
    color: COLORS.portal,
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: 3,
    fontWeight: '700',
  },
  winTitle: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 3,
    marginTop: 6,
    textShadowColor: COLORS.portal,
    textShadowRadius: 14,
  },
  winStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 8,
  },
  winStat: {
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  winStatValue: {
    color: COLORS.player,
    fontFamily: MONO,
    fontSize: 30,
    fontWeight: '800',
  },
  winStatLabel: {
    color: COLORS.textDim,
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 2,
    marginTop: 2,
  },
  winDivider: {
    width: 1,
    height: 40,
    backgroundColor: COLORS.panelBorder,
  },
  winBest: {
    color: COLORS.textDim,
    fontSize: 12,
    marginBottom: 6,
  },
  winFinale: {
    color: COLORS.success,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 20,
  },
  winPrimary: {
    marginTop: 18,
    alignSelf: 'stretch',
    height: 54,
    borderRadius: 14,
    backgroundColor: COLORS.player,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: glow(withAlpha(COLORS.player, 0.5), 14),
  },
  winPrimaryText: {
    color: COLORS.bg,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: 2,
  },
  winRow: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
    marginTop: 10,
  },
  winSecondary: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  winSecondaryText: {
    color: COLORS.text,
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 1.5,
  },
});
