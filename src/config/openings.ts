import type { Color } from '../lib/types';

/** Opening lines to learn by heart. Every line is checked by the tests (legal) and was checked with Stockfish (sound). */
export interface OpeningLine {
  name: string;
  /** Moves in plain notation, both sides, from the starting position. */
  san: string;
}
export interface OpeningCourse {
  id: string;
  name: string;
  /** The side you play. */
  color: Color;
  /** What you are aiming for. */
  idea: string;
  lines: OpeningLine[];
}

export const OPENINGS: OpeningCourse[] = [
  {
    id: 'italian', name: 'Italian Game', color: 'w',
    idea: 'Aim the bishop at f7, castle quickly, then build up with c3 and d3 or strike with d4.',
    lines: [
      { name: 'Quiet Italian', san: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3' },
      { name: 'Center Attack', san: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 Qb3' },
      { name: 'Two Knights, quiet', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 a4' },
      { name: 'Fried Liver Attack', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3' },
      { name: 'Knight Attack, main line', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5' },
    ],
  },
  {
    id: 'ruy', name: 'Ruy Lopez', color: 'w',
    idea: 'Press the knight that guards e5, castle, and prepare c3 and d4 for a big center.',
    lines: [
      { name: 'Closed', san: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3' },
      { name: 'Berlin Defense', san: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Be7 Bf1 Nxe5 Rxe5 O-O d4' },
      { name: 'Open', san: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6 c3' },
      { name: 'Old Steinitz', san: 'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 exd4 Nxd4' },
    ],
  },
  {
    id: 'scotch', name: 'Scotch Game', color: 'w',
    idea: 'Open the center at once with d4 and use the free space for your pieces.',
    lines: [
      { name: 'Classical', san: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4' },
      { name: 'Mieses', san: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4' },
      { name: 'Early queen, Qh4', san: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Qh4 Nc3 Bb4 Be2 Qxe4 Nb5' },
      { name: 'Scotch Gambit', san: 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5 d5 Bb5 Ne4 Nxd4' },
    ],
  },
  {
    id: 'vienna', name: 'Vienna Game', color: 'w',
    idea: 'Develop the knight first, then hit the center with f4.',
    lines: [
      { name: 'Vienna Gambit, main line', san: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4' },
      { name: 'Gambit accepted', san: 'e4 e5 Nc3 Nf6 f4 exf4 e5 Ng8 Nf3 d6 d4 dxe5 Qe2' },
      { name: 'Gambit declined', san: 'e4 e5 Nc3 Nf6 f4 d6 Nf3 Nc6 Bb5' },
      { name: 'Against Nc6', san: 'e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Na5 Nge2 Nxc4 dxc4' },
    ],
  },
  {
    id: 'alapin', name: 'Anti-Sicilian: Alapin', color: 'w',
    idea: 'Prepare d4 with c3, so you get a full center and skip most Sicilian theory.',
    lines: [
      { name: 'Black plays d5', san: 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Bd3' },
      { name: 'Black plays Nf6', san: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4' },
      { name: 'Black plays e6', san: 'e4 c5 c3 e6 d4 d5 e5 Nc6 Nf3 Qb6 a3' },
      { name: 'Black plays d6', san: 'e4 c5 c3 d6 d4 Nf6 Bd3' },
    ],
  },
  {
    id: 'london', name: 'London System', color: 'w',
    idea: 'The same solid setup against almost everything: Bf4, e3, c3, Nd2 and Bd3.',
    lines: [
      { name: 'Main setup', san: 'd4 d5 Bf4 Nf6 e3 e6 Nd2 c5 c3 Nc6 Ngf3 Bd6 Bg3 O-O Bd3' },
      { name: 'Black attacks b2', san: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 Qb6 Qb3 c4 Qc2' },
      { name: 'Against the King’s Indian setup', san: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3' },
      { name: 'Black copies with Bf5', san: 'd4 d5 Bf4 Bf5 e3 e6 c4 Nf6 Nc3 c6 Qb3' },
    ],
  },
  {
    id: 'queens-gambit', name: 'Queen’s Gambit', color: 'w',
    idea: 'Offer the c-pawn to pull Black’s d-pawn away and own the center.',
    lines: [
      { name: 'Declined, main line', san: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4' },
      { name: 'Exchange', san: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 O-O Qc2' },
      { name: 'Accepted', san: 'd4 d5 c4 dxc4 e3 Nf6 Bxc4 e6 Nf3 c5 O-O a6 Bb3' },
      { name: 'Accepted, Black clings to the pawn', san: 'd4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5 Qf3' },
      { name: 'Slav', san: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O' },
    ],
  },
  {
    id: 'e5', name: 'Answering 1. e4 with e5', color: 'b',
    idea: 'Take your share of the center and develop fast. Know the traps White likes to set.',
    lines: [
      { name: 'Against the four-move checkmate', san: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Ne2 Bg7' },
      { name: 'Against the Italian', san: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O' },
      { name: 'Against the Fried Liver', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6' },
      { name: 'Against the Ruy Lopez', san: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O' },
      { name: 'Against the Scotch', san: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5' },
      { name: 'Against the King’s Gambit', san: 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6' },
    ],
  },
  {
    id: 'sicilian', name: 'Sicilian: Najdorf', color: 'b',
    idea: 'Trade the c-pawn for White’s d-pawn, then use the open c-file and play for a win.',
    lines: [
      { name: 'English Attack', san: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7' },
      { name: 'Main line, Bg5', san: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7' },
      { name: 'Against Be2', san: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O' },
      { name: 'Against the Alapin', san: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 cxd4 d6 Nf3 Nc6' },
      { name: 'Against the Smith-Morra Gambit', san: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6' },
      { name: 'Closed Sicilian', san: 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6' },
    ],
  },
  {
    id: 'caro', name: 'Caro-Kann', color: 'b',
    idea: 'Support d5 with the c-pawn and get your light-squared bishop out. Solid and hard to break.',
    lines: [
      { name: 'Classical', san: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7' },
      { name: 'Advance', san: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O Ne7' },
      { name: 'Exchange', san: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7' },
      { name: 'Panov Attack', san: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7' },
      { name: 'Two Knights', san: 'e4 c6 Nf3 d5 Nc3 Bg4 h3 Bxf3 Qxf3 e6' },
    ],
  },
  {
    id: 'french', name: 'French Defense', color: 'b',
    idea: 'Let White have space, then attack the pawn chain at its base with c5.',
    lines: [
      { name: 'Advance', san: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4' },
      { name: 'Winawer', san: 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7' },
      { name: 'Tarrasch', san: 'e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6 Bb5 Bd6' },
      { name: 'Exchange', san: 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O' },
    ],
  },
  {
    id: 'scandinavian', name: 'Scandinavian', color: 'b',
    idea: 'Challenge e4 on move one. Easy to learn, with the same plan every game.',
    lines: [
      { name: 'Main line, Qa5', san: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6' },
      { name: 'Modern, Nf6', san: 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 c4 Nb6' },
      { name: 'White pushes e5', san: 'e4 d5 e5 c5 c3 Nc6 d4 Bf5' },
    ],
  },
  {
    id: 'qgd', name: 'Queen’s Gambit Declined', color: 'b',
    idea: 'Hold d5 with e6, finish developing, and free your game later with c5.',
    lines: [
      { name: 'Main line', san: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6' },
      { name: 'Exchange', san: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Be7 Qc2 O-O Bd3 Nbd7' },
      { name: 'Catalan', san: 'd4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O O-O dxc4 Qc2 a6' },
      { name: 'Against the London', san: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6' },
    ],
  },
  {
    id: 'kings-indian', name: 'King’s Indian', color: 'b',
    idea: 'Give White the center, castle, then strike with e5 or c5 and attack the king.',
    lines: [
      { name: 'Classical', san: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7' },
      { name: 'Sämisch', san: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 c5 dxc5 dxc5 Qxd8 Rxd8 Bxc5 Nc6' },
      { name: 'Four Pawns Attack', san: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 d5 e6' },
      { name: 'Fianchetto', san: 'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5' },
    ],
  },
];
