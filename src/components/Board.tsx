/**
 * Renders the grid, tiles, laser beams, move trails, actors and effects.
 */
import { memo, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { actorTrail, cellX, cellY, currentWorld, DIR_DELTA, echoNextMove } from '../engine/gameEngine';
import { Beam, GameState, ParsedLevel } from '../types';
import { COLORS, channelColor, echoColor, glow, withAlpha } from '../theme';
import { ActorSprite, BumpSignal } from './ActorSprite';
import { BoardEffect, ExplosionEffect, RewindSweep, ZapEffect } from './Effects';
import { CrackTile, DoorTile, ExitTile, PlateTile, StartTile, TurretTile, WallTile } from './Tiles';

interface BoardProps {
  game: GameState;
  cell: number;
  effects: readonly BoardEffect[];
  onEffectDone: (id: number) => void;
  rewindToken: number;
  bump: BumpSignal | null;
}

function placed(level: ParsedLevel, cellIndex: number, cell: number) {
  return {
    position: 'absolute' as const,
    left: cellX(level, cellIndex) * cell,
    top: cellY(level, cellIndex) * cell,
    width: cell,
    height: cell,
  };
}

/** Grid lines, walls, start gate and exit never change during a level. */
const StaticLayer = memo(function StaticLayer({ level, cell }: { level: ParsedLevel; cell: number }) {
  const width = cell * level.width;
  const height = cell * level.height;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: level.width - 1 }, (_, i) => (
        <View
          key={`v${i}`}
          style={[styles.gridLine, { left: (i + 1) * cell, top: 0, width: 1, height }]}
        />
      ))}
      {Array.from({ length: level.height - 1 }, (_, i) => (
        <View
          key={`h${i}`}
          style={[styles.gridLine, { top: (i + 1) * cell, left: 0, height: 1, width }]}
        />
      ))}
      {level.solid.map((isSolid, index) =>
        isSolid ? (
          <View key={`w${index}`} style={placed(level, index, cell)}>
            <WallTile size={cell} />
          </View>
        ) : null,
      )}
      <View style={placed(level, level.start, cell)}>
        <StartTile size={cell} />
      </View>
      <View style={placed(level, level.exit, cell)}>
        <ExitTile size={cell} />
      </View>
    </View>
  );
});

function BeamView({ level, beam, cell }: { level: ParsedLevel; beam: Beam; cell: number }) {
  if (beam.cells.length === 0) return null;
  const origin = level.turretCells[beam.turret];
  const last = beam.cells[beam.cells.length - 1];
  const delta = DIR_DELTA[beam.dir];
  const startX = (cellX(level, origin) + 0.5 + delta.dx * 0.3) * cell;
  const startY = (cellY(level, origin) + 0.5 + delta.dy * 0.3) * cell;
  const endOffset = beam.hitCell !== null ? 0 : 0.5;
  const endX = (cellX(level, last) + 0.5 + delta.dx * endOffset) * cell;
  const endY = (cellY(level, last) + 0.5 + delta.dy * endOffset) * cell;
  const horizontal = delta.dy === 0;

  const layer = (thickness: number, color: string, extra?: object) => {
    const left = Math.min(startX, endX) - (horizontal ? 0 : thickness / 2);
    const top = Math.min(startY, endY) - (horizontal ? thickness / 2 : 0);
    return (
      <View
        style={{
          position: 'absolute',
          left,
          top,
          width: horizontal ? Math.abs(endX - startX) : thickness,
          height: horizontal ? thickness : Math.abs(endY - startY),
          borderRadius: thickness,
          backgroundColor: color,
          ...extra,
        }}
      />
    );
  };

  return (
    <>
      {layer(cell * 0.24, withAlpha(COLORS.laser, 0.18))}
      {layer(Math.max(3, cell * 0.1), COLORS.laser, { boxShadow: glow(withAlpha(COLORS.laser, 0.8), 8) })}
      {layer(Math.max(1.5, cell * 0.035), COLORS.laserCore)}
      {beam.hitCell !== null ? (
        <View
          style={{
            position: 'absolute',
            left: endX - cell * 0.18,
            top: endY - cell * 0.18,
            width: cell * 0.36,
            height: cell * 0.36,
            borderRadius: cell,
            backgroundColor: COLORS.laserCore,
            boxShadow: glow(COLORS.laser, 14, 3),
          }}
        />
      ) : null}
    </>
  );
}

function TrailSegment({
  level,
  from,
  to,
  cell,
  color,
  thickness,
  opacity,
}: {
  level: ParsedLevel;
  from: number;
  to: number;
  cell: number;
  color: string;
  thickness: number;
  opacity: number;
}) {
  const x1 = (cellX(level, from) + 0.5) * cell;
  const y1 = (cellY(level, from) + 0.5) * cell;
  const x2 = (cellX(level, to) + 0.5) * cell;
  const y2 = (cellY(level, to) + 0.5) * cell;
  return (
    <View
      style={{
        position: 'absolute',
        left: Math.min(x1, x2) - thickness / 2,
        top: Math.min(y1, y2) - thickness / 2,
        width: Math.abs(x2 - x1) + thickness,
        height: Math.abs(y2 - y1) + thickness,
        borderRadius: thickness,
        backgroundColor: color,
        opacity,
      }}
    />
  );
}

export function Board({ game, cell, effects, onEffectDone, rewindToken, bump }: BoardProps) {
  const level = game.level;
  const world = currentWorld(game);
  const width = cell * level.width;
  const height = cell * level.height;
  const playerIndex = world.actors.length - 1;

  const flicker = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flicker, { toValue: 0.72, duration: 140, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(flicker, { toValue: 1, duration: 220, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [flicker]);

  return (
    <View style={[styles.board, { width: width + 2, height: height + 2 }]}>
      <View style={{ width, height }}>
        <StaticLayer level={level} cell={cell} />

        {level.crackCells.map((cellIndex, i) => (
          <View key={`c${cellIndex}`} pointerEvents="none" style={placed(level, cellIndex, cell)}>
            <CrackTile size={cell} intact={world.crackIntact[i]} seed={cellIndex + 1} />
          </View>
        ))}
        {level.plateCells.map((cellIndex, i) => (
          <View key={`p${cellIndex}`} pointerEvents="none" style={placed(level, cellIndex, cell)}>
            <PlateTile size={cell} color={channelColor(level.plateChannels[i])} pressed={world.platePressed[i]} />
          </View>
        ))}
        {level.doorCells.map((cellIndex, i) => (
          <View key={`d${cellIndex}`} pointerEvents="none" style={placed(level, cellIndex, cell)}>
            <DoorTile size={cell} color={channelColor(level.doorChannels[i])} open={world.doorOpen[i]} />
          </View>
        ))}

        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: flicker }]}>
          {world.beams.map((beam) => (
            <BeamView key={`b${beam.turret}`} level={level} beam={beam} cell={cell} />
          ))}
        </Animated.View>

        {level.turretCells.map((cellIndex, i) => (
          <View key={`t${cellIndex}`} pointerEvents="none" style={placed(level, cellIndex, cell)}>
            <TurretTile size={cell} dir={level.turretDirs[i]} alive={world.turretAlive[i]} />
          </View>
        ))}

        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {world.actors.map((actor) => {
            const trail = actorTrail(game, actor.id);
            const isPlayer = actor.id === playerIndex;
            const color = isPlayer ? COLORS.player : echoColor(actor.id);
            return trail.slice(1).map((to, k) => {
              const from = trail[k];
              if (from === to) return null;
              const age = (k + 1) / trail.length;
              return (
                <TrailSegment
                  key={`tr${actor.id}-${k}`}
                  level={level}
                  from={from}
                  to={to}
                  cell={cell}
                  color={color}
                  thickness={isPlayer ? Math.max(3, cell * 0.08) : Math.max(2, cell * 0.05)}
                  opacity={isPlayer ? 0.12 + 0.5 * age : 0.1 + 0.18 * age}
                />
              );
            });
          })}
        </View>

        {world.actors.map((actor) => {
          const isPlayer = actor.id === playerIndex;
          return (
            <ActorSprite
              key={`a${game.echoes.length}-${actor.id}`}
              cell={cell}
              x={cellX(level, actor.pos)}
              y={cellY(level, actor.pos)}
              color={isPlayer ? COLORS.player : echoColor(actor.id)}
              isPlayer={isPlayer}
              alive={actor.alive}
              label={isPlayer ? undefined : String(actor.id + 1)}
              nextDir={isPlayer ? null : echoNextMove(game, actor.id)}
              parked={!isPlayer && world.tick >= (game.echoes[actor.id]?.length ?? 0)}
              bump={isPlayer ? bump : null}
            />
          );
        })}

        {effects.map((effect) =>
          effect.kind === 'explosion' ? (
            <ExplosionEffect
              key={effect.id}
              cell={cell}
              x={effect.x}
              y={effect.y}
              cols={level.width}
              rows={level.height}
              onDone={() => onEffectDone(effect.id)}
            />
          ) : (
            <ZapEffect key={effect.id} cell={cell} x={effect.x} y={effect.y} onDone={() => onEffectDone(effect.id)} />
          ),
        )}

        <RewindSweep width={width} height={height} token={rewindToken} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    backgroundColor: COLORS.board,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 6,
    overflow: 'hidden',
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: COLORS.grid,
  },
});
