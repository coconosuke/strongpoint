import { step as advance } from '../../src/engine/engine.js';
import { countSteps } from './t.mjs';
export * from '../../src/engine/engine.js';

export function step(game, ...args) {
  const before = game.S.t;
  const events = advance(game, ...args);
  countSteps(game.S.t - before);
  return events;
}
