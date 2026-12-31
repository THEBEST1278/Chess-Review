import type { Color } from '../lib/types';

/** Endgames everyone should know, played out against Stockfish. Checked with a deep search: each goal can be reached. */
export interface Endgame {
  id: string;
  group: string;
  name: string;
  fen: string;
  /** The side you play. */
  color: Color;
  goal: 'win' | 'draw';
  tip: string;
}

/** Hold on this many moves in a drawn position and it counts as a draw. */
export const HOLD_MOVES = 20;

export const ENDGAMES: Endgame[] = [
  { id: 'two-rooks', group: 'Checkmates', name: 'Two rooks', fen: '8/8/8/4k3/8/8/8/RR2K3 w - - 0 1', color: 'w', goal: 'win', tip: 'Climb like a ladder: one rook guards a row, the other gives check on the next one.' },
  { id: 'queen', group: 'Checkmates', name: 'Queen', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', color: 'w', goal: 'win', tip: 'Shrink the king’s box with the queen, a knight’s move away. Then bring your king. Beware of stalemate!' },
  { id: 'rook', group: 'Checkmates', name: 'One rook', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', color: 'w', goal: 'win', tip: 'Cut the king off with the rook, walk your king opposite his, then check to push him back.' },
  { id: 'two-bishops', group: 'Checkmates', name: 'Two bishops', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', color: 'w', goal: 'win', tip: 'Side by side, the bishops build a wall. Drive the king to a corner with your king’s help.' },
  { id: 'bishop-knight', group: 'Checkmates', name: 'Bishop and knight', fen: '8/8/8/4k3/8/8/8/2B1K1N1 w - - 0 1', color: 'w', goal: 'win', tip: 'The hard one. Mate only works in a corner of your bishop’s color, so chase the king there.' },
  { id: 'king-in-front', group: 'Pawns', name: 'King in front of the pawn', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', color: 'w', goal: 'win', tip: 'Your king leads and the pawn follows. Step aside, then take the squares in front of the pawn.' },
  { id: 'opposition', group: 'Pawns', name: 'Hold the draw with the opposition', fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', color: 'b', goal: 'draw', tip: 'Face the white king with one square between you. Only one move here keeps the draw.' },
  { id: 'breakthrough', group: 'Pawns', name: 'Pawn breakthrough', fen: '8/ppp5/8/PPP5/6k1/8/8/6K1 w - - 0 1', color: 'w', goal: 'win', tip: 'Three against three, and yours are further. Give up two pawns so that one gets through.' },
  { id: 'wrong-bishop', group: 'Pawns', name: 'The wrong bishop', fen: '7k/8/5K2/8/7P/8/8/5B2 b - - 0 1', color: 'b', goal: 'draw', tip: 'White’s bishop can’t control the corner where the pawn promotes. Stay in it.' },
  { id: 'lucena', group: 'Rooks', name: 'Build a bridge (Lucena)', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', color: 'w', goal: 'win', tip: 'Chase the king away with a check, then put your rook on the fourth row to block the checks.' },
  { id: 'philidor', group: 'Rooks', name: 'Hold the draw (Philidor)', fen: '4k3/7R/8/3KP3/8/8/r7/8 b - - 0 1', color: 'b', goal: 'draw', tip: 'Keep your rook on the third row from your side. When the pawn steps there, go check from far behind.' },
  { id: 'queen-pawn', group: 'Queens', name: 'Queen against a pawn', fen: '8/8/8/8/8/8/K2pk3/7Q w - - 0 1', color: 'w', goal: 'win', tip: 'Check until the king must step in front of his pawn. Use that moment to bring your king closer.' },
  { id: 'queen-rook', group: 'Queens', name: 'Queen against rook', fen: '8/8/2k5/2r5/8/3K4/4Q3/8 w - - 0 1', color: 'w', goal: 'win', tip: 'Push the king to the edge, then look for a move that forces the rook away and fork it.' },
];
