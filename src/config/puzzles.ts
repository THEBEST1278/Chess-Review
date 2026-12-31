/** Puzzle themes to practice, with Lichess's names for them. */
export const PUZZLE_THEMES: [id: string, label: string][] = [
  ['mateIn1', 'Mate in 1'],
  ['mateIn2', 'Mate in 2'],
  ['mateIn3', 'Mate in 3'],
  ['fork', 'Fork'],
  ['pin', 'Pin'],
  ['skewer', 'Skewer'],
  ['discoveredAttack', 'Discovered attack'],
  ['doubleCheck', 'Double check'],
  ['hangingPiece', 'Hanging piece'],
  ['trappedPiece', 'Trapped piece'],
  ['backRankMate', 'Back rank mate'],
  ['sacrifice', 'Sacrifice'],
  ['deflection', 'Deflection'],
  ['attraction', 'Attraction'],
  ['defensiveMove', 'Defense'],
  ['quietMove', 'Quiet move'],
  ['promotion', 'Promotion'],
  ['zugzwang', 'Zugzwang'],
  ['opening', 'Opening'],
  ['middlegame', 'Middlegame'],
  ['endgame', 'Endgame'],
];

/** Where your puzzle rating starts. */
export const START_RATINGS: [rating: number, label: string][] = [
  [700, 'New to chess'],
  [1100, 'Beginner'],
  [1500, 'Intermediate'],
  [1900, 'Advanced'],
];
