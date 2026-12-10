import { describe, expect, it } from 'vitest';
import { CrazyGame, GameError, createDeck, decksForPlayers, isWild, mulberry32, secureRandom, shuffle } from '../src';
import type { Card } from '../src';

/** Every card of the decks in play is somewhere, exactly once. */
function checkConservation(g: CrazyGame, decks: number, where: string) {
  const s = g.state;
  const all = [...s.drawPile, ...s.discard, ...s.players.flatMap((p) => p.hand)];
  const ids = all.map((c) => c.id);
  const expected = createDeck(decks).map((c) => c.id);
  if (ids.length !== expected.length || new Set(ids).size !== ids.length) {
    throw new Error(`${where}: ${ids.length} cards, ${new Set(ids).size} unique, expected ${expected.length}`);
  }
  expect(new Set(ids)).toEqual(new Set(expected));
}

/** Random player: mostly legal moves, sometimes mistakes, calls and LAST!. */
function randomGame(seed: number, players: number) {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  const g = new CrazyGame(
    Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
    { rng: mulberry32(seed * 7 + 1) },
  );
  const decks = decksForPlayers(players);
  let t = 0;
  checkConservation(g, decks, 'deal');

  for (let step = 0; step < 600 && g.state.status === 'playing'; step++) {
    t += 500;
    const s = g.state;
    const ids = s.players.map((p) => p.id);
    const cur = g.current;
    const roll = rng();
    try {
      if (roll < 0.06) g.callCrazy(pick(ids), t);
      else if (roll < 0.1) g.snap(pick(ids), pick(ids), t);
      else if (roll < 0.13) {
        // someone plays out of turn
        const other = pick(s.players.filter((p) => p.id !== cur.id));
        if (other.hand.length) g.play(other.id, [pick(other.hand).id], undefined, t);
      } else if (roll < 0.135 && s.players.length > 2) g.removePlayer(pick(ids.filter((id) => id !== cur.id)));
      else if (roll < 0.25 && cur.hand.length) {
        // a random (often illegal) card, or a 7 combo
        const c = pick(cur.hand);
        const combo = c.rank === '7' ? [c, ...cur.hand.filter((x) => x !== c && x.suit === c.suit)] : [c];
        g.play(cur.id, combo.map((x) => x.id), isWild(c) ? pick(['H', 'S', 'C', 'D'] as const) : undefined, t);
      } else {
        const top = s.discard.at(-1);
        const ok = (c: Card) =>
          !top ||
          (s.pendingPenalty
            ? (c.rank === '2' && top.rank === '2') || (c.rank === 'A' && c.suit === 'S' && top.rank === '2' && top.suit === 'S')
            : isWild(c) || c.suit === s.activeSuit || c.rank === top.rank);
        const c = cur.hand.find(ok);
        if (c) g.play(cur.id, [c.id], isWild(c) ? pick(['H', 'S', 'C', 'D'] as const) : undefined, t);
        else if (s.pendingPenalty || !s.hasDrawn) g.draw(cur.id, t);
        else g.pass(cur.id, t);
      }
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
    }
    if (rng() < 0.3) g.tick(t + 6000);
    checkConservation(g, decks, `seed ${seed} step ${step}`);
  }
  return g;
}

describe('no card is ever lost, duplicated or invented', () => {
  it('1,500 random games (2–8 players) full of mistakes, calls, reshuffles and removals', () => {
    let finished = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const g = randomGame(seed, 2 + (seed % 7));
      if (g.state.status === 'finished') finished++;
    }
    expect(finished).toBeGreaterThan(500);
  });
});

describe('the shuffle and the deal are fair', () => {
  it('every card is equally likely to land in every position', () => {
    const N = 40_000;
    const deck = createDeck(1);
    // How often does each card end up as the first card dealt?
    const first = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      const d = shuffle([...deck], secureRandom);
      first.set(d[0].id, (first.get(d[0].id) ?? 0) + 1);
    }
    const expected = N / 52;
    for (const c of deck) {
      // within 15% of the fair count (≈ 6 standard deviations of slack)
      expect(Math.abs((first.get(c.id) ?? 0) - expected) / expected).toBeLessThan(0.15);
    }
  });

  it('both seats get the same share of 2s, A♠, 8s and Js', () => {
    const N = 20_000;
    const special = (c: Card) => c.rank === '2' || c.rank === '8' || c.rank === 'J' || (c.rank === 'A' && c.suit === 'S');
    const perSeat = [0, 0];
    let starts = 0;
    for (let i = 0; i < N; i++) {
      const g = new CrazyGame([
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ]);
      if (g.current.id === 'a') starts++;
      g.state.players.forEach((p, s) => {
        // per card held, so the starter's 7th card doesn't skew it
        perSeat[s] += p.hand.filter(special).length / p.hand.length;
      });
    }
    // 13 specials in 52 cards = 25% of any hand, on average
    expect(Math.abs(perSeat[0] / N - 0.25)).toBeLessThan(0.01);
    expect(Math.abs(perSeat[1] / N - 0.25)).toBeLessThan(0.01);
    // each player starts about half the time
    expect(Math.abs(starts / N - 0.5)).toBeLessThan(0.02);
  });

  it('the default randomness is the secure kind, not Math.random', () => {
    const real = Math.random;
    let calls = 0;
    Math.random = () => {
      calls++;
      return real();
    };
    try {
      new CrazyGame([
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ]);
    } finally {
      Math.random = real;
    }
    expect(calls).toBe(0);
  });
});
