/** The badges, and what earns them. `have` of `want`: earned once it gets there. */
import { ENDGAMES } from './endgames';
import { PERSONAS } from './personas';
import { VARIANTS } from './variants';
import type { Facts } from '../lib/badges';

export type BadgeIcon = 'pawn' | 'crown' | 'bolt' | 'clock' | 'tower' | 'globe' | 'people' | 'ladder' | 'shield' | 'puzzle' | 'chart' | 'timer' | 'book' | 'flag' | 'bandage' | 'scroll' | 'star' | 'flame' | 'gem' | 'target' | 'magnifier' | 'dice';

export interface BadgeInfo {
  id: string;
  name: string;
  /** What to do for it. */
  how: string;
  icon: BadgeIcon;
  /** On the medal, for badges that come in steps. */
  mark?: string;
  want: number;
  have: (f: Facts) => number;
}
export interface BadgeGroup {
  name: string;
  badges: BadgeInfo[];
}

/** Checkmate within this many moves. */
export const QUICK_MATE = 20;
/** From this level Stockfish is a strong opponent. */
export const STRONG_LEVEL = 5;
/** A good review needs a game of at least this many of your moves. */
export const ACCURATE_MOVES = 15;
/** A puzzle rating counts after this many rated puzzles: you choose where it starts. */
export const RATED_PUZZLES = 25;

const step = (id: string, name: string, how: string, icon: BadgeIcon, want: number, have: BadgeInfo['have']): BadgeInfo => ({ id, name, how, icon, mark: String(want), want, have });

export const BADGE_GROUPS: BadgeGroup[] = [
  {
    name: 'Playing',
    badges: [
      { id: 'first-win', name: 'First win', how: 'Beat the computer.', icon: 'pawn', want: 1, have: (f) => f.wins },
      step('wins-10', 'On a roll', 'Beat the computer 10 times.', 'crown', 10, (f) => f.wins),
      step('wins-50', 'Winner', 'Beat the computer 50 times.', 'crown', 50, (f) => f.wins),
      { id: 'no-help', name: 'All by myself', how: 'Beat the computer without hints or take-backs.', icon: 'shield', want: 1, have: (f) => f.cleanWins },
      { id: 'quick-mate', name: 'Lightning', how: `Checkmate the computer in ${QUICK_MATE} moves or fewer.`, icon: 'bolt', want: 1, have: (f) => f.quickMates },
      { id: 'clock-win', name: 'Beat the clock', how: 'Beat the computer in a game with a clock.', icon: 'clock', want: 1, have: (f) => f.clockWins },
      { id: 'strong-win', name: 'Giant slayer', how: `Beat Stockfish at level ${STRONG_LEVEL} or higher.`, icon: 'tower', want: 1, have: (f) => f.strongWins },
      { id: 'online-win', name: 'Out in the world', how: 'Win a game online.', icon: 'globe', want: 1, have: (f) => f.onlineWins },
      { id: 'friend-game', name: 'Good company', how: 'Finish a game with a friend on one device.', icon: 'people', want: 1, have: (f) => f.friendGames },
    ],
  },
  {
    name: 'Characters',
    badges: [
      step('ladder-half', 'Halfway up', `Beat ${PERSONAS.length / 2} characters.`, 'ladder', PERSONAS.length / 2, (f) => f.characters),
      step('ladder-top', 'Top of the path', 'Beat every character.', 'ladder', PERSONAS.length, (f) => f.characters),
      { id: 'ladder-clean', name: 'Flawless', how: 'Beat every character without hints or take-backs.', icon: 'shield', want: PERSONAS.length, have: (f) => f.cleanCharacters },
      { id: 'rematches', name: 'Undisputed', how: 'Win every rematch.', icon: 'crown', want: PERSONAS.length, have: (f) => f.rematches },
    ],
  },
  {
    name: 'Training',
    badges: [
      step('puzzles-10', 'Warming up', 'Solve 10 puzzles.', 'puzzle', 10, (f) => f.puzzles),
      step('puzzles-100', 'Puzzler', 'Solve 100 puzzles.', 'puzzle', 100, (f) => f.puzzles),
      step('puzzles-500', 'Puzzle master', 'Solve 500 puzzles.', 'puzzle', 500, (f) => f.puzzles),
      step('rating-1500', 'Sharp eyes', `Reach a puzzle rating of 1500, with at least ${RATED_PUZZLES} puzzles played.`, 'chart', 1500, (f) => f.puzzleRating),
      step('rating-2000', 'Eagle eyes', `Reach a puzzle rating of 2000, with at least ${RATED_PUZZLES} puzzles played.`, 'chart', 2000, (f) => f.puzzleRating),
      step('rush-10', 'In a rush', 'Solve 10 puzzles in one puzzle rush.', 'timer', 10, (f) => f.rush),
      step('rush-20', 'Unstoppable', 'Solve 20 puzzles in one puzzle rush.', 'timer', 20, (f) => f.rush),
      step('openings-5', 'Well prepared', 'Play 5 opening lines without a mistake.', 'book', 5, (f) => f.lines),
      { id: 'endgames', name: 'Strong finish', how: 'Complete every endgame.', icon: 'flag', want: ENDGAMES.length, have: (f) => f.endgames },
      step('fixed-10', 'Lesson learned', 'Solve 10 of your own mistakes.', 'bandage', 10, (f) => f.fixed),
      { id: 'famous', name: 'Time traveler', how: 'Finish a famous game.', icon: 'scroll', want: 1, have: (f) => f.famous },
      { id: 'famous-perfect', name: 'Like a legend', how: 'Score 100% in a famous game.', icon: 'star', want: 100, have: (f) => f.famousBest },
    ],
  },
  {
    name: 'Daily goal',
    badges: [
      step('streak-3', 'Good habit', 'Reach your daily goal 3 days in a row.', 'flame', 3, (f) => f.streak),
      step('streak-7', 'Full week', 'Reach your daily goal 7 days in a row.', 'flame', 7, (f) => f.streak),
      step('streak-30', 'Full month', 'Reach your daily goal 30 days in a row.', 'flame', 30, (f) => f.streak),
    ],
  },
  {
    name: 'Reviews',
    badges: [
      { id: 'brilliant', name: 'Brilliant!', how: 'Play a brilliant move, and find it in a review.', icon: 'gem', want: 1, have: (f) => f.brilliants },
      { id: 'accuracy-90', name: 'Precise', how: `Get 90% accuracy in a reviewed game of ${ACCURATE_MOVES} moves or more.`, icon: 'target', mark: '90', want: 90, have: (f) => f.accuracy },
      step('reviews-10', 'Student of the game', 'Review 10 of your games.', 'magnifier', 10, (f) => f.reviews),
    ],
  },
  {
    name: 'Variants',
    badges: [
      { id: 'variant-win', name: 'Something different', how: 'Beat Stockfish in a variant.', icon: 'dice', want: 1, have: (f) => f.variants },
      step('variants-all', 'Tried it all', 'Beat Stockfish in every variant.', 'dice', VARIANTS.length, (f) => f.variants),
    ],
  },
];
export const BADGES: BadgeInfo[] = BADGE_GROUPS.flatMap((g) => g.badges);
