import type { Color } from '../lib/types';

/** A famous game to play through, guessing the winner's moves. */
export interface FamousGame {
  id: string;
  title: string;
  white: string;
  black: string;
  /** The side whose moves you guess. It won every one of these games. */
  you: Color;
  year: number;
  place: string;
  story: string;
  /** The first and last move to guess; before that the game plays itself. */
  from: number;
  to: number;
  /** In SAN, without move numbers. */
  moves: string;
  /** Something to know about a move, shown once it has been played: '10.Nxb5', or '17...Qxf3' for Black. */
  notes: Record<string, string>;
}

/** Points for a guess, and what counts as one. Centipawns are Stockfish's, for the side you play. */
export const GUESS = {
  points: { same: 3, better: 3, equal: 3, good: 1, miss: 0 },
  /** This close to the move of the game is just as good. */
  equalCp: 30,
  /** This much more is better than the move of the game... */
  betterCp: 80,
  /** ...if it also raises the chance to win by so many points. */
  betterWin: 5,
  /** Losing no more than this many points of the chance to win is still a good move. */
  goodWin: 8,
  /** Beyond this many centipawns a win is a win; only mate counts for more. */
  wonCp: 1200,
};

/** From this share of the points on, in percent. */
export const GUESS_GRADES: [percent: number, text: string][] = [
  [90, 'Just like the real thing!'],
  [70, 'You think like a master.'],
  [50, 'Strong work.'],
  [30, 'You found some good ones.'],
  [0, 'These are hard. Try it again!'],
];

/** The moves were checked against the PGN Mentor collection. Oldest first. */
export const FAMOUS_GAMES: FamousGame[] = [
  {
    id: 'immortal',
    title: 'The Immortal Game',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    you: 'w',
    year: 1851,
    place: 'London',
    story: 'A friendly game that became the most famous of all. Anderssen gives up a bishop, both rooks and his queen, and still mates.',
    from: 11,
    to: 23,
    moves: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
    notes: {
      '18.Bd6': 'He lets both rooks go. All that counts is the king on e8.',
      '22.Qf6+': 'Now the queen as well. The knight that takes her no longer guards e7.',
    },
  },
  {
    id: 'evergreen',
    title: 'The Evergreen Game',
    white: 'Adolf Anderssen',
    black: 'Jean Dufresne',
    you: 'w',
    year: 1852,
    place: 'Berlin',
    story: 'At the end Black is one move away from mate, so every move has to be a check. Anderssen finds a beautiful way.',
    from: 13,
    to: 24,
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
    notes: {
      '19.Rad1': 'A quiet move that leaves the knight hanging, and gets the last piece into the attack.',
      '21.Qxd7+': 'The queen drags the king out for a double check by rook and bishop.',
    },
  },
  {
    id: 'paulsen',
    title: 'Morphy’s Queen Sacrifice',
    white: 'Louis Paulsen',
    black: 'Paul Morphy',
    you: 'b',
    year: 1857,
    place: 'New York',
    story: 'From the first American Chess Congress, which Morphy won at the age of 20.',
    from: 12,
    to: 28,
    moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bc5 O-O O-O Nxe5 Re8 Nxc6 dxc6 Bc4 b5 Be2 Nxe4 Nxe4 Rxe4 Bf3 Re6 c3 Qd3 b4 Bb6 a4 bxa4 Qxa4 Bd7 Ra2 Rae8 Qa6 Qxf3 gxf3 Rg6+ Kh1 Bh3 Rd1 Bg2+ Kg1 Bxf3+ Kf1 Bg2+ Kg1 Bh3+ Kh1 Bxf2 Qf1 Bxf1 Rxf1 Re2 Ra1 Rh6 d4 Be3',
    notes: {
      '17...Qxf3': 'A queen for a bishop! With the pawn gone from g2, the white king has nowhere to hide.',
    },
  },
  {
    id: 'opera',
    title: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke Karl & Count Isouard',
    you: 'w',
    year: 1858,
    place: 'Paris',
    story: 'Played in a box at the Paris opera, against two noblemen who teamed up. Morphy brings out every piece and finishes with a queen sacrifice.',
    from: 7,
    to: 17,
    moves: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
    notes: {
      '10.Nxb5': 'A knight for two pawns, and the black king never gets to castle.',
      '16.Qb8+': 'The queen goes, so that the rook can mate on d8.',
    },
  },
  {
    id: 'steinitz',
    title: 'The Battle of Hastings',
    white: 'Wilhelm Steinitz',
    black: 'Curt von Bardeleben',
    you: 'w',
    year: 1895,
    place: 'Hastings',
    story: 'A rook marches up to the king, and Black can’t ever take it. Von Bardeleben saw what was coming, and simply walked out of the room.',
    from: 12,
    to: 25,
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5 Nxd5 O-O Be6 Bg5 Be7 Bxd5 Bxd5 Nxd5 Qxd5 Bxe7 Nxe7 Re1 f6 Qe2 Qd7 Rac1 c6 d5 cxd5 Nd4 Kf7 Ne6 Rhc8 Qg4 g6 Ng5+ Ke8 Rxe7+ Kf8 Rf7+ Kg8 Rg7+ Kh8 Rxh7+',
    notes: {
      '17.d5': 'A pawn, just to free d4 for the knight.',
      '22.Rxe7+': 'If the king takes, it gets hunted down. If the queen takes, the rook on c8 falls.',
    },
  },
  {
    id: 'rubinstein',
    title: 'Rubinstein’s Immortal',
    white: 'Georg Rotlewi',
    black: 'Akiba Rubinstein',
    you: 'b',
    year: 1907,
    place: 'Łódź',
    story: 'Both sides start out almost the same. A few slow moves by White are enough for Rubinstein to throw in everything he has.',
    from: 12,
    to: 25,
    moves: 'd4 d5 Nf3 e6 e3 c5 c4 Nc6 Nc3 Nf6 dxc5 Bxc5 a3 a6 b4 Bd6 Bb2 O-O Qd2 Qe7 Bd3 dxc4 Bxc4 b5 Bd3 Rd8 Qe2 Bb7 O-O Ne5 Nxe5 Bxe5 f4 Bc7 e4 Rac8 e5 Bb6+ Kh1 Ng4 Be4 Qh4 g3 Rxc3 gxh4 Rd2 Qxd2 Bxe4+ Qg2 Rh3',
    notes: {
      '22...Rxc3': 'His queen is hanging, and he takes a knight instead.',
      '23...Rd2': 'And now a rook as well. If the white queen takes it, she stops guarding the bishop on e4.',
    },
  },
  {
    id: 'reti',
    title: 'Mate in 11',
    white: 'Richard Réti',
    black: 'Savielly Tartakower',
    you: 'w',
    year: 1910,
    place: 'Vienna',
    story: 'A quick one. Eleven moves are enough when the king is still in the middle.',
    from: 5,
    to: 11,
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qd3 e5 dxe5 Qa5+ Bd2 Qxe5 O-O-O Nxe4 Qd8+ Kxd8 Bg5+ Kc7 Bd8#',
    notes: {
      '9.Qd8+': 'The queen pulls the king onto d8, right into a double check.',
    },
  },
  {
    id: 'marshall',
    title: 'The Gold Coins Game',
    white: 'Stepan Levitsky',
    black: 'Frank Marshall',
    you: 'b',
    year: 1912,
    place: 'Breslau',
    story: 'The story goes that people threw gold coins on the board after the last move.',
    from: 12,
    to: 23,
    moves: 'e4 e6 d4 d5 Nc3 c5 Nf3 Nc6 exd5 exd5 Be2 Nf6 O-O Be7 Bg5 O-O dxc5 Be6 Nd4 Bxc5 Nxe6 fxe6 Bg4 Qd6 Bh3 Rae8 Qd2 Bb4 Bxf6 Rxf6 Rad1 Qc5 Qe2 Bxc3 bxc3 Qxc3 Rxd5 Nd4 Qh5 Ref8 Re5 Rh6 Qg5 Rxh3 Rc5 Qg3',
    notes: {
      '23...Qg3': 'The queen can be taken in three ways, and all three lose.',
    },
  },
  {
    id: 'capablanca',
    title: 'Walking into the Trap',
    white: 'José Raúl Capablanca',
    black: 'Frank Marshall',
    you: 'w',
    year: 1918,
    place: 'New York',
    story: 'Marshall surprised Capablanca with a brand-new attack. Capablanca took the pawn anyway, and worked it all out at the board.',
    from: 16,
    to: 36,
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 Nf6 Re1 Bd6 h3 Ng4 Qf3 Qh4 d4 Nxf2 Re2 Bg4 hxg4 Bh2+ Kf1 Bg3 Rxf2 Qh1+ Ke2 Bxf2 Bd2 Bh4 Qh3 Rae8+ Kd3 Qf1+ Kc2 Bf2 Qf3 Qg1 Bd5 c5 dxc5 Bxc5 b4 Bd6 a4 a5 axb5 axb4 Ra6 bxc3 Nxc3 Bb4 b6 Bxc3 Bxc3 h6 b7 Re3 Bxf7+',
    notes: {},
  },
  {
    id: 'botvinnik',
    title: 'Botvinnik’s Masterpiece',
    white: 'Mikhail Botvinnik',
    black: 'José Raúl Capablanca',
    you: 'w',
    year: 1938,
    place: 'Netherlands',
    story: 'A passed pawn on e6 against an extra pawn on the other side. Botvinnik finds a way to clear its path.',
    from: 22,
    to: 36,
    moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 d5 a3 Bxc3+ bxc3 c5 cxd5 exd5 Bd3 O-O Ne2 b6 O-O Ba6 Bxa6 Nxa6 Bb2 Qd7 a4 Rfe8 Qd3 c4 Qc2 Nb8 Rae1 Nc6 Ng3 Na5 f3 Nb3 e4 Qxa4 e5 Nd7 Qf2 g6 f4 f5 exf6 Nxf6 f5 Rxe1 Rxe1 Re8 Re6 Rxe6 fxe6 Kg7 Qf4 Qe8 Qe5 Qe7 Ba3 Qxa3 Nh5+ gxh5 Qg5+ Kf8 Qxf6+ Kg8 e7 Qc1+ Kf2 Qc2+ Kg3 Qd3+ Kh4 Qe4+ Kxh5 Qe2+ Kh4 Qe4+ g4 Qe1+ Kh5',
    notes: {
      '30.Ba3': 'The queen has to stop guarding: the pawn on e6 is worth more than the bishop.',
    },
  },
  {
    id: 'fischer13',
    title: 'The Game of the Century',
    white: 'Donald Byrne',
    black: 'Bobby Fischer',
    you: 'b',
    year: 1956,
    place: 'New York',
    story: 'Fischer was 13 years old. He gives up his queen, and gets a rook, two bishops and a pawn for it.',
    from: 11,
    to: 25,
    moves: 'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6 Bxb6 Bxc4+ Kg1 Ne2+ Kf1 Nxd4+ Kg1 Ne2+ Kf1 Nc3+ Kg1 axb6 Qb4 Ra4 Qxb6 Nxd1 h3 Rxa2 Kh2 Nxf2 Re1 Rxe1 Qd8+ Bf8 Nxe1 Bd5 Nf3 Ne4 Qb8 b5 h4 h5 Ne5 Kg7 Kg1 Bc5+ Kf1 Ng3+ Ke1 Bb4+ Kd1 Bb3+ Kc1 Ne2+ Kb1 Nc3+ Kc1 Rc2#',
    notes: {
      '11...Na4': 'If White takes the knight, Black wins it back on e4, with a big attack down the open file.',
      '17...Be6': 'The queen is hanging, and he leaves it there.',
    },
  },
  {
    id: 'tal',
    title: 'The Magician from Riga',
    white: 'Mikhail Tal',
    black: 'Vasily Smyslov',
    you: 'w',
    year: 1959,
    place: 'Yugoslavia',
    story: 'Smyslov had been world champion a year earlier. Tal leaves a bishop hanging and goes for the king.',
    from: 10,
    to: 24,
    moves: 'e4 c6 d3 d5 Nd2 e5 Ngf3 Nd7 d4 dxe4 Nxe4 exd4 Qxd4 Ngf6 Bg5 Be7 O-O-O O-O Nd6 Qa5 Bc4 b5 Bd2 Qa6 Nf5 Bd8 Qh4 bxc4 Qg5 Nh5 Nh6+ Kh8 Qxh5 Qxa2 Bc3 Nf6 Qxf7 Qa1+ Kd2 Rxf7 Nxf7+ Kg8 Rxa1 Kxf7 Ne5+ Ke6 Nxc6 Ne4+ Ke3 Bb6+ Bd4',
    notes: {
      '19.Qxf7': 'If the rook takes the queen, White takes on d8 with check and soon mates.',
    },
  },
  {
    id: 'fischer6',
    title: 'The One Spassky Clapped For',
    white: 'Bobby Fischer',
    black: 'Boris Spassky',
    you: 'w',
    year: 1972,
    place: 'Reykjavik',
    story: 'Game 6 of the match for the world title. When it was over, Spassky joined in the applause.',
    from: 20,
    to: 38,
    moves: 'c4 e6 Nf3 d5 d4 Nf6 Nc3 Be7 Bg5 O-O e3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6 Qa4 c5 Qa3 Rc8 Bb5 a6 dxc5 bxc5 O-O Ra7 Be2 Nd7 Nd4 Qf8 Nxe6 fxe6 e4 d4 f4 Qe7 e5 Rb8 Bc4 Kh8 Qh3 Nf8 b3 a5 f5 exf5 Rxf5 Nh7 Rcf1 Qd8 Qg3 Re7 h4 Rbb7 e6 Rbc7 Qe5 Qe8 a4 Qd8 R1f2 Qe8 R2f3 Qd8 Bd3 Qe8 Qe4 Nf6 Rxf6 gxf6 Rxf6 Kg8 Bc4 Kh8 Qf4',
    notes: {},
  },
  {
    id: 'short',
    title: 'The King Walk',
    white: 'Nigel Short',
    black: 'Jan Timman',
    you: 'w',
    year: 1991,
    place: 'Tilburg',
    story: 'Black is so tied up that Short’s own king can walk across the board and help with the mate.',
    from: 19,
    to: 34,
    moves: 'e4 Nf6 e5 Nd5 d4 d6 Nf3 g6 Bc4 Nb6 Bb3 Bg7 Qe2 Nc6 O-O O-O h3 a5 a4 dxe5 dxe5 Nd4 Nxd4 Qxd4 Re1 e6 Nd2 Nd5 Nf3 Qc5 Qe4 Qb4 Bc4 Nb6 b3 Nxc4 bxc4 Re8 Rd1 Qc5 Qh4 b6 Be3 Qc6 Bh6 Bh8 Rd8 Bb7 Rad1 Bg7 R8d7 Rf8 Bxg7 Kxg7 R1d4 Rae8 Qf6+ Kg8 h4 h5 Kh2 Rc8 Kg3 Rce8 Kf4 Bc8 Kg5',
    notes: {
      '31.Kh2': 'And off he goes.',
      '34.Kg5': 'Next comes Kh6 and mate on g7, and Black can’t do a thing about it.',
    },
  },
  {
    id: 'kasparov',
    title: 'Kasparov’s Immortal',
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    you: 'w',
    year: 1999,
    place: 'Wijk aan Zee',
    story: 'Two rook sacrifices drive the king from one end of the board to the other.',
    from: 20,
    to: 37,
    moves: 'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6 f3 b5 Nge2 Nbd7 Bh6 Bxh6 Qxh6 Bb7 a3 e5 O-O-O Qe7 Kb1 a6 Nc1 O-O-O Nb3 exd4 Rxd4 c5 Rd1 Nb6 g3 Kb8 Na5 Ba8 Bh3 d5 Qf4+ Ka7 Rhe1 d4 Nd5 Nbxd5 exd5 Qd6 Rxd4 cxd4 Re7+ Kb6 Qxd4+ Kxa5 b4+ Ka4 Qc3 Qxd5 Ra7 Bb7 Rxb7 Qc4 Qxf6 Kxa3 Qxa6+ Kxb4 c3+ Kxc3 Qa1+ Kd2 Qb2+ Kd1 Bf1 Rd2 Rd7 Rxd7 Bxc4 bxc4 Qxh8 Rd3 Qa8 c3 Qa4+ Ke1 f4 f5 Kc1 Rd2 Qa7',
    notes: {
      '24.Rxd4': 'The first rook. Taking it lets the king get chased all the way to d1.',
      '36.Bf1': 'The bishop on f1 is the last piece to join, and it ends the fight.',
    },
  },
  {
    id: 'polgar',
    title: 'A Knight for the Attack',
    white: 'Judit Polgár',
    black: 'Viswanathan Anand',
    you: 'w',
    year: 1999,
    place: 'Dos Hermanas',
    story: 'Polgár gives up a knight in the opening against the number two in the world, and never lets him breathe.',
    from: 12,
    to: 30,
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e6 g4 e5 Nf5 g6 g5 gxf5 exf5 d5 Qf3 d4 O-O-O Nbd7 Bd2 dxc3 Bxc3 Bg7 Rg1 O-O gxf6 Qxf6 Qe3 Kh8 f4 Qb6 Qg3 Qh6 Rd6 f6 Bd2 e4 Bc4 b5 Be6 Ra7 Rc6 a5 Be3 Rb7 Bd5 Rb8 Rc7 b4 b3 Rb5 Bc6 Rxf5 Rxc8 Rxc8 Bxd7 Rcc5 Bxf5 Rxf5 Rd1 Kg8 Qg2',
    notes: {},
  },
  {
    id: 'carlsen',
    title: 'Magnus at 13',
    white: 'Magnus Carlsen',
    black: 'Sipke Ernst',
    you: 'w',
    year: 2004,
    place: 'Wijk aan Zee',
    story: 'The game that made the chess world look up. Carlsen was 13.',
    from: 14,
    to: 29,
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bf4 Ngf6 O-O-O Be7 Ne4 Qa5 Kb1 O-O Nxf6+ Nxf6 Ne5 Rad8 Qe2 c5 Ng6 fxg6 Qxe6+ Kh8 hxg6 Ng8 Bxh6 gxh6 Rxh6+ Nxh6 Qxe7 Nf7 gxf7 Kg7 Rd3 Rd6 Rg3+ Rg6 Qe5+ Kxf7 Qf5+ Rf6 Qd7#',
    notes: {
      '18.Ng6': 'A knight, for an open h-file.',
      '21.Bxh6': 'And the bishop too: every pawn in front of the king has to go.',
    },
  },
];
