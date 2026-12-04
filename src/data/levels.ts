/**
 * ROSARADOX level data.
 *
 * Every level below is verified by `npm run verify-levels`, which replays the
 * intended solution through the real engine and exhaustively proves that the
 * level cannot be solved with fewer echoes (see scripts/verifyLevels.ts).
 *
 * Map legend:
 *   .  floor          #  wall            %  cracked wall
 *   S  start gate     E  exit portal
 *   a b c  plates     A B C  doors (same letter = linked)
 *   > < ^ v  laser turrets (facing direction)
 */
import { parseLevel } from '../engine/gameEngine';
import { ChapterDef, LevelDef, ParsedLevel } from '../types';

export const CHAPTERS: readonly ChapterDef[] = [
  {
    id: 1,
    numeral: 'I',
    title: 'İŞBİRLİĞİ',
    subtitle: 'Plakalar ve kapılar',
    accent: '#FFD23F',
  },
  {
    id: 2,
    numeral: 'II',
    title: 'IŞIN KALKANI',
    subtitle: 'Lazerleri yankılarla blokla',
    accent: '#FF2E55',
  },
  {
    id: 3,
    numeral: 'III',
    title: 'PARADOKS',
    subtitle: 'Bilerek patlat, duvarı yık',
    accent: '#FF9F43',
  },
];

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    chapter: 1,
    name: 'İlk Yankı',
    hint: 'Sarı plakaya yürü ve DÖNGÜYÜ BAŞLAT. Yankın plakayı tutarken sen kapıdan geç.',
    moveLimit: 9,
    maxLoops: 2,
    map: [
      '......',
      '.a.S..',
      '......',
      '####A#',
      '......',
      '..E...',
    ],
  },
  {
    id: 2,
    chapter: 1,
    name: 'Çifte Kilit',
    hint: 'İki kapı, iki plaka. Dikkat: bir yankıyla aynı anda aynı kareye basarsan PARADOKS olur!',
    moveLimit: 9,
    maxLoops: 3,
    map: [
      'ab..#E',
      '....#B',
      'S...A.',
      '.....#',
      '.....#',
      '.....#',
    ],
  },
  {
    id: 3,
    chapter: 1,
    name: 'Röle',
    hint: 'Yankılar da kapıları kullanır. Biri ilk kapıyı tutsun, diğeri açılan yoldan ikinci plakaya koşsun.',
    moveLimit: 6,
    maxLoops: 3,
    map: [
      '#######',
      '#.b.###',
      '##A####',
      '...Sa..',
      '.......',
      '#####B#',
      '#####E#',
    ],
  },
  {
    id: 4,
    chapter: 2,
    name: 'Kalkan',
    hint: 'Lazer ilk vurduğu kopyayı siler. Önce bilerek ışına yürü; sonra yankın ışına girdiği AN sen de onun arkasından geç.',
    moveLimit: 8,
    maxLoops: 2,
    map: [
      '.......',
      '.......',
      '...S...',
      '>......',
      '.......',
      '.......',
      '...E...',
    ],
  },
  {
    id: 5,
    chapter: 2,
    name: 'Kıskaç',
    hint: 'İki taret karşılıklı ateş ediyor. Işını geçerken iki yanında birer kalkan yankı olmalı.',
    moveLimit: 7,
    maxLoops: 3,
    map: [
      '.......',
      '...S...',
      '.......',
      '>.....<',
      '.......',
      '.......',
      '...E...',
    ],
  },
  {
    id: 6,
    chapter: 2,
    name: 'Konvoy',
    hint: 'Tek kalkan, arkasındaki herkesi aynı anda korur. Plakayı tutacak yankı da ışını seninle aynı anda geçmeli.',
    moveLimit: 9,
    maxLoops: 3,
    map: [
      '.......',
      '...S...',
      '.......',
      '>......',
      '.......',
      '#A###.a',
      '#E#####',
    ],
  },
  {
    id: 7,
    chapter: 3,
    name: 'Paradoks',
    hint: 'Yankına bilerek çarp: patlama çatlak duvarı yıkar ama seni de siler. Döngüyü başlat; çarpışmayı artık yankıların yaşar.',
    moveLimit: 6,
    maxLoops: 3,
    map: [
      '.......',
      '.......',
      '...S...',
      '.......',
      '###%###',
      '.......',
      '...E...',
    ],
  },
  {
    id: 8,
    chapter: 3,
    name: 'Çifte Hedef',
    hint: 'Patlama 3x3 alanı vurur. Çatlak duvarı ve tareti AYNI ANDA vuracak tek noktayı bul.',
    moveLimit: 9,
    maxLoops: 3,
    map: [
      '.......',
      '.......',
      '...S...',
      '.......',
      '##%.###',
      '##.<###',
      '##E####',
    ],
  },
  {
    id: 9,
    chapter: 3,
    name: 'Mühürlü Plaka',
    hint: 'Plaka çatlak duvarlarla mühürlü. Mührü paradoksla kır, sonra bir yankı plakaya otursun.',
    moveLimit: 10,
    maxLoops: 4,
    map: [
      '%a%.#EA',
      '%%%..#.',
      '.......',
      '.......',
      '...S...',
      '.......',
      '.......',
    ],
  },
  {
    id: 10,
    chapter: 3,
    name: 'Rosaradox',
    hint: 'Hepsini birleştir: iki yankı çatlak duvarı patlatır, üçüncüsü ışında kalkan olur.',
    moveLimit: 8,
    maxLoops: 4,
    map: [
      '.......',
      '.......',
      '...S...',
      '.......',
      '%%%%%%%',
      '>......',
      '...E...',
    ],
  },
];

/** Parsed once at startup; parseLevel throws on malformed maps. */
export const PARSED_LEVELS: readonly ParsedLevel[] = LEVELS.map(parseLevel);

export function levelIndexById(id: number): number {
  return LEVELS.findIndex((level) => level.id === id);
}
