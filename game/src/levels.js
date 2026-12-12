// The five depths of Lantern Deep. Each level is harder for a stated reason:
// a bigger maze, a dimmer lantern, then keys, cracked tiles and wraiths.

export const LEVELS = [
  {
    name: 'The Shallow Halls',
    cols: 15, rows: 11, seed: 12071,
    lantern: 5.6, oilSeconds: 150,
    fireflies: 6, keys: 0, traps: 0, wraiths: 0, compass: 3,
    parSeconds: 45, blurb: 'Learn the dark. The gate glows green.',
  },
  {
    name: 'The Brass Door',
    cols: 19, rows: 13, seed: 88413,
    lantern: 5.0, oilSeconds: 170,
    fireflies: 8, keys: 1, traps: 4, wraiths: 0, compass: 3,
    parSeconds: 75, blurb: 'A locked door bars the way. Find the brass key.',
  },
  {
    name: 'Wraithwater',
    cols: 23, rows: 15, seed: 40217,
    lantern: 4.5, oilSeconds: 190,
    fireflies: 10, keys: 1, traps: 7, wraiths: 1, compass: 3,
    parSeconds: 110, blurb: 'Something pale patrols these halls.',
  },
  {
    name: 'The Dimming',
    cols: 27, rows: 17, seed: 63902,
    lantern: 3.9, oilSeconds: 200,
    fireflies: 12, keys: 1, traps: 10, wraiths: 2, compass: 2,
    parSeconds: 150, blurb: 'Your light shrinks. Fireflies are life.',
  },
  {
    name: 'Heart of the Deep',
    cols: 31, rows: 19, seed: 97531,
    lantern: 3.5, oilSeconds: 220,
    fireflies: 14, keys: 1, traps: 14, wraiths: 3, compass: 2,
    parSeconds: 200, blurb: 'The last gate, and everything guards it.',
  },
];
