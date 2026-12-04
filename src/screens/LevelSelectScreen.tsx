/**
 * Title + level select screen with chapters, progress, legend and settings.
 */
import React, { useEffect, useRef } from 'react';
import { Alert, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CrackTile, DoorTile, ExitTile, PlateTile, TurretTile } from '../components/Tiles';
import { CHAPTERS, LEVELS } from '../data/levels';
import { LevelDef, Progress } from '../types';
import { CHANNEL_COLORS, COLORS, ECHO_COLORS, MONO, glow, withAlpha } from '../theme';
import { playSound } from '../utils/sound';

interface LevelSelectScreenProps {
  progress: Progress;
  onSelect: (levelId: number) => void;
  onToggleSound: (value: boolean) => void;
  onToggleHaptics: (value: boolean) => void;
  onResetProgress: () => void;
}

function Title() {
  const glowAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [glowAnim]);

  return (
    <View style={styles.titleWrap}>
      <View style={styles.titleStack}>
        {/* Offset "echo" copies of the logo behind the main title. */}
        <Text style={[styles.title, styles.titleEcho, { color: withAlpha(ECHO_COLORS[0], 0.35), left: -5, top: 3 }]}>
          ROSARADOX
        </Text>
        <Text style={[styles.title, styles.titleEcho, { color: withAlpha(ECHO_COLORS[1], 0.25), left: 5, top: -3 }]}>
          ROSARADOX
        </Text>
        <Animated.Text
          style={[styles.title, { opacity: glowAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }]}
        >
          ROSARADOX
        </Animated.Text>
      </View>
      <Text style={styles.tagline}>GEÇMİŞİN SENİNLE YÜRÜR</Text>
    </View>
  );
}

function LevelCard({
  level,
  accent,
  locked,
  completed,
  current,
  onPress,
}: {
  level: LevelDef;
  accent: string;
  locked: boolean;
  completed: { loops: number; moves: number } | undefined;
  current: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={locked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        locked && styles.cardLocked,
        completed && { borderColor: withAlpha(accent, 0.55) },
        current && { borderColor: COLORS.player, boxShadow: glow(withAlpha(COLORS.player, 0.35), 12) },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.cardNumber, { color: locked ? COLORS.textFaint : current ? COLORS.player : accent }]}>
        {String(level.id).padStart(2, '0')}
      </Text>
      <View style={styles.cardBody}>
        <Text style={[styles.cardName, locked && { color: COLORS.textFaint }]} numberOfLines={1}>
          {locked ? '— — —' : level.name}
        </Text>
        <Text style={styles.cardMeta}>
          {locked
            ? 'KİLİTLİ'
            : completed
              ? `✓ ${completed.loops} döngü · ${completed.moves} hamle`
              : `${level.maxLoops} döngü · ${level.moveLimit} hamle`}
        </Text>
      </View>
      <View style={styles.loopDots}>
        {Array.from({ length: level.maxLoops }, (_, i) => (
          <View
            key={i}
            style={[
              styles.loopDot,
              {
                backgroundColor: locked
                  ? COLORS.panelBorder
                  : i === level.maxLoops - 1
                    ? COLORS.player
                    : withAlpha(ECHO_COLORS[i % ECHO_COLORS.length], 0.7),
              },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.cardArrow, { color: locked ? COLORS.textFaint : COLORS.textDim }]}>
        {locked ? '◇' : '›'}
      </Text>
    </Pressable>
  );
}

function LegendRow({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={styles.legendIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.legendTitle}>{title}</Text>
        <Text style={styles.legendText}>{text}</Text>
      </View>
    </View>
  );
}

const ICON = 34;

export function LevelSelectScreen({
  progress,
  onSelect,
  onToggleSound,
  onToggleHaptics,
  onResetProgress,
}: LevelSelectScreenProps) {
  const insets = useSafeAreaInsets();
  const completedCount = Object.keys(progress.completed).filter((key) =>
    LEVELS.some((level) => String(level.id) === key),
  ).length;
  const nextLevel = LEVELS.find((level) => level.id <= progress.unlocked && !progress.completed[String(level.id)]);

  const confirmReset = () => {
    playSound('tap');
    if (Platform.OS === 'web') {
      onResetProgress();
      return;
    }
    Alert.alert('İlerlemeyi sıfırla', 'Tüm bölüm kayıtları silinecek.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sıfırla', style: 'destructive', onPress: onResetProgress },
    ]);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + 32 }}
    >
      <Title />

      <View style={styles.progressBox}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressLabel}>ZAMAN ÇİZGİSİ</Text>
          <Text style={styles.progressValue}>
            {completedCount}/{LEVELS.length}
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${(completedCount / LEVELS.length) * 100}%` },
            ]}
          />
        </View>
        {nextLevel ? (
          <Pressable
            onPress={() => {
              playSound('tap');
              onSelect(nextLevel.id);
            }}
            style={({ pressed }) => [styles.continueButton, pressed && styles.pressed]}
          >
            <Text style={styles.continueText}>
              {completedCount === 0 ? 'BAŞLA' : 'DEVAM ET'} · {String(nextLevel.id).padStart(2, '0')} {nextLevel.name.toLocaleUpperCase('tr-TR')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {CHAPTERS.map((chapter) => (
        <View key={chapter.id} style={styles.chapter}>
          <View style={styles.chapterHeader}>
            <Text style={[styles.chapterNumeral, { color: chapter.accent }]}>{chapter.numeral}</Text>
            <View>
              <Text style={styles.chapterTitle}>{chapter.title}</Text>
              <Text style={styles.chapterSubtitle}>{chapter.subtitle}</Text>
            </View>
          </View>
          {LEVELS.filter((level) => level.chapter === chapter.id).map((level) => (
            <LevelCard
              key={level.id}
              level={level}
              accent={chapter.accent}
              locked={level.id > progress.unlocked}
              completed={progress.completed[String(level.id)]}
              current={nextLevel?.id === level.id}
              onPress={() => {
                playSound('tap');
                onSelect(level.id);
              }}
            />
          ))}
        </View>
      ))}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>NASIL OYNANIR</Text>
        <Text style={styles.howTo}>
          Ekranın herhangi bir yerinde kaydırarak hareket et. Her döngü kaydedilir; DÖNGÜYÜ BAŞLAT dediğinde
          geçmişin bir Yankı olarak seninle aynı anda yeniden oynar. İki gövde aynı kareye girerse PARADOKS
          patlar: 3x3 alanı yok eder.
        </Text>
        <LegendRow
          icon={
            <View style={styles.legendActor}>
              <View style={[styles.legendPlayer, { boxShadow: glow(withAlpha(COLORS.player, 0.8), 10) }]} />
            </View>
          }
          title="Sen"
          text="Çıkış portalına yalnızca sen girebilirsin."
        />
        <LegendRow
          icon={
            <View style={styles.legendActor}>
              <View style={[styles.legendEcho, { borderColor: ECHO_COLORS[0], backgroundColor: withAlpha(ECHO_COLORS[0], 0.22) }]} />
            </View>
          }
          title="Yankı"
          text="Önceki döngün. Kaydettiğin hamleleri senkron tekrarlar."
        />
        <LegendRow
          icon={
<PlateTile size={ICON} color={CHANNEL_COLORS[0]} pressed={false} />
          }
          title="Basınç Plakası"
          text="Üstünde biri durdukça aynı renkteki kapıyı açık tutar."
        />
        <LegendRow
          icon={<DoorTile size={ICON} color={CHANNEL_COLORS[0]} open={false} />}
          title="Kapı"
          text="Plaka bırakılınca kapanır; eşikte duran gövde kapıyı tutar."
        />
        <LegendRow
          icon={<TurretTile size={ICON} dir="R" alive />}
          title="Lazer Tareti"
          text="Işın yolundaki ilk gövdeyi yok eder. Bir yankı sana kalkan olabilir."
        />
        <LegendRow
          icon={<CrackTile size={ICON} intact seed={7} />}
          title="Çatlak Duvar"
          text="Yalnızca paradoks patlaması yıkabilir."
        />
        <LegendRow
          icon={
            <View style={styles.legendBlast}>
              <View style={styles.legendBlastCore} />
            </View>
          }
          title="Paradoks"
          text="Çarpışan gövdeler silinir; patlama çatlakları ve taretleri yok eder. Sen içindeysen döngü çöker."
        />
        <LegendRow icon={<ExitTile size={ICON} />} title="Çıkış Portalı" text="Döngü bitmeden ulaş." />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>AYARLAR</Text>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Ses</Text>
          <Switch
            value={progress.settings.sound}
            onValueChange={onToggleSound}
            trackColor={{ false: COLORS.panelBorder, true: withAlpha(COLORS.player, 0.5) }}
            thumbColor={progress.settings.sound ? COLORS.player : COLORS.textDim}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Titreşim</Text>
          <Switch
            value={progress.settings.haptics}
            onValueChange={onToggleHaptics}
            trackColor={{ false: COLORS.panelBorder, true: withAlpha(COLORS.player, 0.5) }}
            thumbColor={progress.settings.haptics ? COLORS.player : COLORS.textDim}
          />
        </View>
        <Pressable onPress={confirmReset} style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}>
          <Text style={styles.resetText}>İLERLEMEYİ SIFIRLA</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  titleWrap: {
    alignItems: 'center',
    marginBottom: 22,
  },
  titleStack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: COLORS.player,
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: 6,
    textShadowColor: COLORS.player,
    textShadowRadius: 18,
  },
  titleEcho: {
    position: 'absolute',
    textShadowRadius: 0,
  },
  tagline: {
    color: COLORS.textDim,
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: 4,
    marginTop: 8,
  },
  progressBox: {
    marginHorizontal: 18,
    padding: 16,
    borderRadius: 16,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  progressLabel: {
    color: COLORS.textDim,
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: '700',
  },
  progressValue: {
    color: COLORS.text,
    fontFamily: MONO,
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.board,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.player,
  },
  continueButton: {
    marginTop: 14,
    height: 50,
    borderRadius: 12,
    backgroundColor: COLORS.player,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: glow(withAlpha(COLORS.player, 0.45), 14),
  },
  continueText: {
    color: COLORS.bg,
    fontWeight: '900',
    fontSize: 13,
    letterSpacing: 1.5,
  },
  chapter: {
    marginTop: 26,
    marginHorizontal: 18,
  },
  chapterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  chapterNumeral: {
    fontFamily: MONO,
    fontSize: 26,
    fontWeight: '900',
    minWidth: 34,
  },
  chapterTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 2.5,
  },
  chapterSubtitle: {
    color: COLORS.textDim,
    fontSize: 12,
    marginTop: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    height: 62,
    marginBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    backgroundColor: COLORS.panel,
  },
  cardLocked: {
    backgroundColor: COLORS.bg,
  },
  cardNumber: {
    fontFamily: MONO,
    fontSize: 20,
    fontWeight: '900',
    width: 30,
  },
  cardBody: {
    flex: 1,
  },
  cardName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  cardMeta: {
    color: COLORS.textDim,
    fontFamily: MONO,
    fontSize: 11,
    marginTop: 3,
  },
  loopDots: {
    flexDirection: 'row',
    gap: 3,
  },
  loopDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardArrow: {
    fontSize: 22,
    width: 14,
    textAlign: 'center',
  },
  section: {
    marginTop: 30,
    marginHorizontal: 18,
    padding: 16,
    borderRadius: 16,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
  },
  sectionTitle: {
    color: COLORS.textDim,
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '700',
    marginBottom: 12,
  },
  howTo: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: COLORS.panelBorder,
  },
  legendIcon: {
    width: ICON,
    height: ICON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  legendText: {
    color: COLORS.textDim,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
  },
  legendActor: {
    width: ICON,
    height: ICON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendPlayer: {
    width: ICON * 0.6,
    height: ICON * 0.6,
    borderRadius: ICON,
    backgroundColor: COLORS.player,
  },
  legendEcho: {
    width: ICON * 0.56,
    height: ICON * 0.56,
    borderRadius: ICON,
    borderWidth: 2,
  },
  legendBlast: {
    width: ICON * 0.9,
    height: ICON * 0.9,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.blast,
    backgroundColor: withAlpha(COLORS.blast, 0.25),
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendBlastCore: {
    width: ICON * 0.36,
    height: ICON * 0.36,
    borderRadius: ICON,
    backgroundColor: COLORS.blastCore,
    boxShadow: glow(COLORS.blast, 8, 2),
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  settingLabel: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
  },
  resetButton: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: withAlpha(COLORS.laser, 0.5),
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    color: COLORS.laser,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 2,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.98 }],
  },
});
