/**
 * Opponents with a style. Stockfish rates every move; the persona then adds its own taste, in win% points
 * (see src/lib/persona.ts), and picks among the moves that give up no more than `maxLoss`.
 */
export type Style = 'queen' | 'copy' | 'greedy' | 'pawns' | 'attack' | 'solid' | 'trade' | 'boss';

export interface Persona {
  id: string;
  /** For a rematch: whose. */
  of?: string;
  name: string;
  /** Under the name. */
  title: string;
  blurb: string;
  /** How to beat it. */
  tip: string;
  style: Style;
  /** 1 to 5, for show. */
  stars: number;
  /** Behind the face. */
  color: string;
  depth: number;
  multiPv: number;
  /** The most win% it gives up for a move it likes. */
  maxLoss: number;
  /** In win% points: how loosely it follows its own taste. */
  temperature: number;
  /** Chance of forgetting `maxLoss` for a move: the blunders of the easier ones. */
  slip: number;
  says: { hello: string; took: string; lost: string; check: string; won: string; beaten: string; draw: string };
}

export const PERSONAS: Persona[] = [
  {
    id: 'dottie', name: 'Dottie', title: 'Queen first', style: 'queen', stars: 1, color: '#e0679b',
    blurb: 'Brings the queen out right away and never puts her back.', tip: 'Attack her queen while you bring out your pieces.',
    depth: 3, multiPv: 40, maxLoss: 26, temperature: 6, slip: 0.16,
    says: { hello: 'My queen can’t wait!', took: 'Mine now!', lost: 'Oh! I needed that.', check: 'Check! Queen power!', won: 'My queen did that. All of it.', beaten: 'Next time I bring two queens.', draw: 'Even? But I had a queen!' },
  },
  {
    id: 'echo', name: 'Echo', title: 'Copycat', style: 'copy', stars: 1, color: '#3f9f5a',
    blurb: 'Plays your own moves back at you whenever it can.', tip: 'Mirrors break: give a check or take something it can’t copy.',
    depth: 4, multiPv: 40, maxLoss: 24, temperature: 5, slip: 0.1,
    says: { hello: 'Good luck! Good luck!', took: 'Took it! Took it!', lost: 'Hey! Hey!', check: 'Check! Check!', won: 'I won! I won! You won? No, I won!', beaten: 'Well played! Well played!', draw: 'Same! Same!' },
  },
  {
    id: 'gobbles', name: 'Gobbles', title: 'Takes everything', style: 'greedy', stars: 2, color: '#c98a4b',
    blurb: 'Sees a pawn, eats a pawn. King safety comes later.', tip: 'Offer a pawn and use the time to go for the king.',
    depth: 5, multiPv: 40, maxLoss: 18, temperature: 4, slip: 0.05,
    says: { hello: 'Is that pawn free?', took: 'Nom nom.', lost: 'I was saving that!', check: 'Check. Any snacks near the king?', won: 'So full.', beaten: 'Worth it. Great snacks.', draw: 'Nothing left to eat.' },
  },
  {
    id: 'pip', name: 'Pip', title: 'Pawns, pawns, pawns', style: 'pawns', stars: 2, color: '#e3b341',
    blurb: 'Marches the whole pawn army up the board.', tip: 'Pawns can’t go back. Settle on the squares they leave behind.',
    depth: 6, multiPv: 40, maxLoss: 14, temperature: 3.5, slip: 0.04,
    says: { hello: 'Small steps! Forward!', took: 'Little one, big bite.', lost: 'We march on.', check: 'Tiny check!', won: 'Never laugh at a pawn.', beaten: 'We’ll grow back.', draw: 'Nobody gets through.' },
  },
  {
    id: 'blaze', name: 'Blaze', title: 'Goes for your king', style: 'attack', stars: 3, color: '#e2572f',
    blurb: 'Every piece points at your king, whatever it costs.', tip: 'Castle early and trade pieces: the fire goes out.',
    depth: 8, multiPv: 14, maxLoss: 8, temperature: 1.5, slip: 0.01,
    says: { hello: 'Where’s your king hiding?', took: 'One less guard.', lost: 'Didn’t need it.', check: 'Feel that? Check.', won: 'Burned.', beaten: 'You put me out. Respect.', draw: 'Just smoke, this time.' },
  },
  {
    id: 'rocky', name: 'Rocky', title: 'Waits for your mistake', style: 'solid', stars: 3, color: '#5b8f7b',
    blurb: 'Castles, builds a wall, and is in no hurry at all.', tip: 'Don’t rush. Take space and only open the game when you’re ready.',
    depth: 9, multiPv: 12, maxLoss: 4.5, temperature: 1.2, slip: 0,
    says: { hello: 'Take your time. I will.', took: 'You left that there.', lost: 'Hm.', check: 'Slowly… check.', won: 'Patience wins.', beaten: 'You found a crack.', draw: 'A wall is a wall.' },
  },
  {
    id: 'sam', name: 'Slick Sam', title: 'Always up for a trade', style: 'trade', stars: 4, color: '#d9762b',
    blurb: 'Swaps everything off, then grinds out the endgame.', tip: 'Avoid the trades he wants, and practice your endgames.',
    depth: 10, multiPv: 8, maxLoss: 3, temperature: 0.7, slip: 0,
    says: { hello: 'Let’s make a deal.', took: 'Fair trade.', lost: 'You’ll pay for that.', check: 'Check. Special price.', won: 'Pleasure doing business.', beaten: 'You drive a hard bargain.', draw: 'We both walk away happy.' },
  },
  {
    id: 'baroness', name: 'The Baroness', title: 'The final boss', style: 'boss', stars: 5, color: '#7d5bd0',
    blurb: 'Sharp, patient and nearly perfect. Beat the others first.', tip: 'Take a draw if you can get one. Honestly.',
    depth: 14, multiPv: 3, maxLoss: 1, temperature: 0.25, slip: 0,
    says: { hello: 'How brave of you to come.', took: 'As expected.', lost: 'Interesting.', check: 'Check. Do try to keep up.', won: 'You may leave.', beaten: 'Impossible… Take the crown. You earned it.', draw: 'A draw. I will remember your name.' },
  },
];

/** The rematches: the same taste, but looking further ahead and giving less away for it. */
const STRONGER: Record<string, Pick<Persona, 'stars' | 'depth' | 'multiPv' | 'maxLoss' | 'temperature'> & { hello: string }> = {
  dottie: { stars: 3, depth: 8, multiPv: 20, maxLoss: 9, temperature: 2, hello: 'She’s back. And she practiced.' },
  echo: { stars: 3, depth: 8, multiPv: 20, maxLoss: 8, temperature: 1.8, hello: 'Again! Again! Better! Better!' },
  gobbles: { stars: 3, depth: 9, multiPv: 20, maxLoss: 6.5, temperature: 1.5, hello: 'I skipped lunch for this.' },
  pip: { stars: 3, depth: 9, multiPv: 20, maxLoss: 5.5, temperature: 1.4, hello: 'Bigger steps this time!' },
  blaze: { stars: 4, depth: 11, multiPv: 12, maxLoss: 3.5, temperature: 0.9, hello: 'You left some embers.' },
  rocky: { stars: 4, depth: 12, multiPv: 8, maxLoss: 2.2, temperature: 0.7, hello: 'I fixed that crack.' },
  sam: { stars: 5, depth: 13, multiPv: 6, maxLoss: 1.5, temperature: 0.4, hello: 'New deal. Worse terms.' },
  baroness: { stars: 5, depth: 16, multiPv: 2, maxLoss: 0.4, temperature: 0.12, hello: 'I have come for my crown.' },
};
export const REMATCHES: Persona[] = PERSONAS.map((p) => {
  const { hello, ...stronger } = STRONGER[p.id];
  return { ...p, ...stronger, id: `${p.id}2`, of: p.id, name: `${p.name} II`, slip: 0, says: { ...p.says, hello } };
});

export const personaById = (id: string | undefined): Persona | undefined => PERSONAS.find((p) => p.id === id) ?? REMATCHES.find((p) => p.id === id);
