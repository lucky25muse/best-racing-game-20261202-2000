// The two circuits. Each definition carries its centreline control
// points, the theme the renderer paints it in, and the character the
// driver feels: the Serpent is a fast daylight sweep-and-hairpin lap;
// Luna Bay is a tighter night coastal loop where two slow corners
// punish late braking and the headlights do the talking. track.js
// splines whichever points it is handed; nothing else hard-codes a
// circuit shape.

/** Apex Serpent: the original daylight circuit (world ~2600x1900). */
export const SERPENT_POINTS = [
  [1050, 1580], // start/finish line (bottom straight, heading east)
  [1600, 1580],
  [2000, 1500],
  [2350, 1250], // fast right-hand sweep up
  [2450, 900],
  [2320, 580],
  [2000, 400], // crest, bending left
  [1600, 340],
  [1250, 400], // into the chicane
  [1090, 510], // chicane left
  [1210, 640], // chicane right
  [1050, 670],
  [750, 575], // westbound toward the hairpin
  [555, 520],
  [400, 530], // hairpin north leg
  [325, 620], // the hairpin apex (west)
  [415, 730], // hairpin south leg, heading east
  [640, 780],
  [910, 800],
  [995, 935], // esses descent
  [845, 1125],
  [960, 1300],
  [830, 1430], // final corner, opening onto the straight
  [830, 1580],
];

/**
 * Luna Bay: a crescent around a dark bay. A short start straight on
 * the south shore, a fast coastal sweep up the east side, a tight
 * lighthouse hairpin at the north point, a double-apex left across
 * the top, a slow marina chicane, and a downhill run home. Tighter
 * and more stop-start than the Serpent: braking early pays twice.
 */
export const LUNA_POINTS = [
  [900, 1620], // start/finish (south shore straight, heading east)
  [1400, 1640],
  [1850, 1560],
  [2220, 1340], // coastal sweep climbing north-east
  [2400, 1020],
  [2340, 700],
  [2140, 470], // toward the lighthouse point
  [1860, 350],
  [1600, 330], // lighthouse hairpin, north leg
  [1430, 430], // hairpin apex — the slowest corner on either track
  [1520, 560], // hairpin exit, heading south-east briefly
  [1720, 640],
  [1680, 800], // double-apex left begins
  [1420, 830],
  [1180, 760],
  [1010, 860], // marina chicane entry
  [1120, 990], // chicane flick right
  [960, 1080], // chicane flick left
  [760, 1010],
  [560, 1080], // west shore, bending south
  [470, 1280],
  [560, 1480], // final left onto the shore straight
  [720, 1580],
];

export const TRACK_DEFS = [
  {
    id: 'serpent',
    name: 'APEX SERPENT',
    tagline: 'Daylight · fast sweepers, one hairpin',
    points: SERPENT_POINTS,
    night: false,
    theme: {
      groundA: '#3f7d33',
      groundB: '#37702d',
      apron: '#8a8f96',
      asphalt: '#3a3f47',
      asphaltEdge: '#2c3038',
      tree: '#2c5a24',
      treeTop: '#4c9440',
      water: null,
    },
  },
  {
    id: 'luna',
    name: 'LUNA BAY',
    tagline: 'Night · tight corners, headlights on',
    points: LUNA_POINTS,
    night: true,
    theme: {
      groundA: '#16283c',
      groundB: '#122233',
      apron: '#5d6b7a',
      asphalt: '#46536a',
      asphaltEdge: '#333f55',
      tree: '#0d2b2e',
      treeTop: '#1d5a55',
      water: '#0a2f52',
    },
  },
];

/** Look a track definition up by id; unknown ids fall back to Serpent. */
export function trackById(id) {
  return TRACK_DEFS.find((t) => t.id === id) || TRACK_DEFS[0];
}

/** The track at a selection index, wrapping both ways. */
export function trackAt(index) {
  const n = TRACK_DEFS.length;
  return TRACK_DEFS[((index % n) + n) % n];
}
