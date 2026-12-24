'use strict';
/* Gloamhold: static game data. Everything tunable lives here. */

// ---- Tiles ----
const T = { BED: 0, EARTH: 1, AMBER: 2, GEODE: 3, FLOOR: 4, WATER: 5, LAVA: 6, PASSAGE: 7, STAIR: 8 };
const isSolid = t => t <= T.GEODE;
const TILE_NAME = ['Bedrock', 'Earth', 'Amber vein', 'Geode', 'Bare floor', 'Shallow water', 'Magma', 'Deep passage', 'Surface stair'];
const TILE_HELP = [
  'Too hard for any creature to dig.', 'Mark it with the Dig tool and delvers will clear it.',
  'Dig it for amber, which pays for everything.', 'Slow to work, but it never runs out of amber.',
  'Delvers claim it once it touches your territory.', 'Creatures wade through slowly.', 'Nothing crosses it.',
  'Claim it and wild creatures will come to live with you.', 'Expeditions from the surface come down here.'];

// ---- Factions ----
const ME = 1, SURFACE = 4;
const FACTIONS = {
  1: { name: 'Your hold', col: '#45c9ae', dark: '#1d5d55', flame: ['#fff0c9', '#ff9b63', '#ff4f3d'] },
  2: { name: 'The Pale Taper', col: '#a98bff', dark: '#46357e', flame: ['#ffffff', '#c7b4ff', '#7a5cff'] },
  3: { name: 'Mother Tallow', col: '#d9d24e', dark: '#66601c', flame: ['#ffffe0', '#e8f26a', '#8fbf2d'] },
  4: { name: 'The Survey', col: '#f0a5b4', dark: '#7c3f50', flame: ['#ffffff', '#ffe9c2', '#ffc3b0'] }
};

// ---- Rooms ----
const R = { NONE: 0, VAULT: 1, NEST: 2, GARDEN: 3, PIT: 4, LORE: 5, FORGE: 6, POOL: 7, COCOON: 8 };
const ROOMS = {
  1: { key: 'vault', name: 'Vault', cost: 30, desc: 'Each tile holds 250 more amber.' },
  2: { key: 'nest', name: 'Nests', cost: 40, desc: 'One creature sleeps on each tile. More nests let more creatures join.' },
  3: { key: 'garden', name: 'Cap garden', cost: 50, desc: 'Grows mushrooms. Hungry creatures lose heart and leave.' },
  4: { key: 'pit', name: 'Sparring pit', cost: 80, desc: 'Fighters train here up to level 6. Attracts lanternjaws.' },
  5: { key: 'lore', name: 'Lorehall', cost: 90, desc: 'Creatures study here to unlock rooms and powers. Attracts sporelings.' },
  6: { key: 'forge', name: 'Forge', cost: 90, desc: 'Turns amber into parts, which defences are built from. Attracts rustmites.' },
  7: { key: 'pool', name: 'Moonpool', cost: 100, desc: 'Wounded creatures heal quickly here. Attracts gloomsnails.' },
  8: { key: 'cocoon', name: 'Cocoon hall', cost: 110, desc: 'Fallen enemies are wrapped here and wake up as your creatures.' }
};

// ---- Creatures and people ----
// role: work = delver, fight = melee, shot = ranged
const KINDS = {
  delver:   { name: 'Delver', hp: 60, dmg: 4, range: 1, rate: 1, speed: 2.7, role: 'work', size: .8, desc: 'Digs, hauls, claims floor and braces walls.' },
  shellback:{ name: 'Shellback', hp: 150, dmg: 13, range: 1.1, rate: 1.1, speed: 1.9, role: 'fight', work: R.PIT, size: 1, need: { 2: 1, 3: 1 }, desc: 'Sturdy beetle that holds the line.' },
  cindermoth:{ name: 'Cindermoth', hp: 75, dmg: 11, range: 4.2, rate: 1.0, speed: 3.2, role: 'shot', work: R.LORE, size: 1, need: { 2: 1, 3: 1, 1: 4 }, shot: '#ff9b63', desc: 'Quick flier that spits sparks. Likes a full vault.' },
  sporeling:{ name: 'Sporeling', hp: 85, dmg: 15, range: 5, rate: 1.5, speed: 1.8, role: 'shot', work: R.LORE, size: .95, need: { 5: 4 }, shot: '#c6ff7a', desc: 'Studious mushroom. The best scholar you can have.' },
  rustmite: { name: 'Rustmite', hp: 105, dmg: 9, range: 1.1, rate: .8, speed: 2.3, role: 'fight', work: R.FORGE, size: .85, need: { 6: 4 }, desc: 'Tinkerer that forges parts for traps and gates.' },
  gloomsnail:{ name: 'Gloomsnail', hp: 260, dmg: 9, range: 1.2, rate: 1.6, speed: 1.15, role: 'fight', work: R.GARDEN, size: 1.1, need: { 7: 4 }, aura: 3, desc: 'Slow and tough. Heals friends nearby.' },
  lanternjaw:{ name: 'Lanternjaw', hp: 210, dmg: 27, range: 1.3, rate: 1.4, speed: 2.1, role: 'fight', work: R.PIT, size: 1.3, need: { 4: 9 }, desc: 'All teeth. Hits harder than anything else down here.' },

  torchhand:{ name: 'Torchhand', hp: 70, dmg: 8, range: 1.1, rate: 1, speed: 1.9, role: 'fight', size: 1, pts: 1, desc: 'Hired help with a lamp and a cudgel.' },
  pikeward: { name: 'Pikeward', hp: 150, dmg: 13, range: 1.7, rate: 1.3, speed: 1.6, role: 'fight', size: 1.05, pts: 2, desc: 'Armoured, with a long reach.' },
  boltsman: { name: 'Boltsman', hp: 70, dmg: 14, range: 5.2, rate: 1.5, speed: 1.8, role: 'shot', size: 1, pts: 2, shot: '#f7ead0', desc: 'Shoots from behind the front line.' },
  sapper:   { name: 'Sapper', hp: 95, dmg: 9, range: 1.1, rate: .9, speed: 2.1, role: 'fight', size: 1, pts: 2, digger: 3, desc: 'Tunnels fast and wrecks gates.' },
  lampwarden:{ name: 'Lampwarden', hp: 90, dmg: 7, range: 4, rate: 1.3, speed: 1.7, role: 'shot', size: 1, pts: 3, aura: 5, shot: '#fff3b0', desc: 'Heals the rest of the expedition.' },
  captain:  { name: 'Captain Orsolya Venn', hp: 900, dmg: 34, range: 1.6, rate: 1.2, speed: 1.7, role: 'fight', size: 1.5, pts: 12, boss: true, desc: 'Leader of the Survey.' }
};
const DEEP = ['shellback', 'cindermoth', 'sporeling', 'rustmite', 'gloomsnail', 'lanternjaw'];
const NAMES = 'Pim,Odda,Bristle,Mosk,Tarn,Wum,Kettle,Fenn,Grub,Sorrel,Dab,Ilk,Nettle,Burr,Quill,Hob,Tansy,Murk,Pebble,Umber,Crook,Lull,Vetch,Moth,Skerry,Drizzle,Onk,Thimble,Rusk,Bramble'.split(',');

// ---- Powers (cost glow) ----
const POWERS = {
  spark: { name: 'Spark', cost: 25, desc: 'Strike enemies at a point for 45 damage.', area: 1.6 },
  hatch: { name: 'Hatch delver', cost: 60, desc: 'Call a new delver onto your territory. Costs more as you own more.', area: .6 },
  rally: { name: 'Rally banner', cost: 10, desc: 'Fighters gather here and take over enemy floor nearby. Tap the banner to lift it.', area: 2.5 },
  mend: { name: 'Mend', cost: 40, desc: 'Heal your creatures in the area.', area: 2.6 },
  farsight: { name: 'Farsight', cost: 35, desc: 'Reveal any part of the map for 20 seconds.', area: 7 },
  frenzy: { name: 'Frenzy', cost: 50, desc: 'Creatures in the area move and strike faster for 15 seconds.', area: 3 },
  veil: { name: 'Veil', cost: 55, desc: 'Creatures go unseen for 25 seconds, or until they strike. Made for infiltration.', area: 3 },
  cavein: { name: 'Cave-in', cost: 80, desc: 'Bring the ceiling down: hurts enemies and fills empty floor with earth.', area: 1.5 }
};

// ---- Defences (cost parts) ----
const TRAPS = {
  snare: { name: 'Thorn snare', parts: 2, hp: 80, desc: 'Cuts and slows whoever walks over it.' },
  gate: { name: 'Stone gate', parts: 3, hp: 420, desc: 'Lets your creatures through. Everyone else must break it.' },
  vent: { name: 'Ember vent', parts: 4, hp: 100, desc: 'Bursts into flame when enemies come close.' },
  prism: { name: 'Prism', parts: 6, hp: 160, desc: 'Fires beams at enemies up to 5 tiles away.' }
};

// ---- Research ----
const LORE = {
  forge: { name: 'Forge and defences', cost: 120, desc: ROOMS[6].desc },
  mend: { name: 'Mend', cost: 100, desc: POWERS.mend.desc },
  pool: { name: 'Moonpool', cost: 160, desc: ROOMS[7].desc },
  farsight: { name: 'Farsight', cost: 120, desc: POWERS.farsight.desc },
  picks: { name: 'Sharper claws', cost: 180, desc: 'Delvers dig half again as fast.' },
  veil: { name: 'Veil', cost: 220, desc: POWERS.veil.desc },
  frenzy: { name: 'Frenzy', cost: 220, desc: POWERS.frenzy.desc },
  cocoon: { name: 'Cocoon hall', cost: 280, desc: ROOMS[8].desc },
  roots: { name: 'Deep wick', cost: 300, desc: 'Glow returns half again as fast.' },
  cavein: { name: 'Cave-in', cost: 340, desc: POWERS.cavein.desc }
};

// ---- Campaign ----
// positions are fractions of the map
const LEVELS = [
  { id: 'first', name: 'First light', w: 44, h: 38, seed: 11, me: [.5, .52], passages: [[.72, .4]], stairs: [[.08, .2]], amber: 1800,
    intro: 'You wake as a small flame in a stone bowl, with four delvers and a great deal of earth. Make a home, and be ready when the surface comes to look.',
    raid: { first: 270, every: 150, base: 2, grow: 1 }, known: [],
    goals: [{ t: 'dig', n: 12, s: 'Dig out 12 tiles', tip: 'Choose Dig, then drag across the earth beside your floor.' }, { t: 'room', r: 2, n: 6, s: 'Build 6 nest tiles', tip: 'Open Rooms, pick Nests, and drag over claimed floor.' }, { t: 'room', r: 3, n: 6, s: 'Grow 6 garden tiles', tip: 'Creatures need food. Pick Cap garden in Rooms.' }, { t: 'passage', n: 1, s: 'Claim the deep passage', tip: 'Dig towards the swirling passage to the north-east.' }, { t: 'pop', n: 4, s: 'House 4 fighters', tip: 'They arrive through the passage while nests are free.' }, { t: 'raids', n: 2, s: 'Repel 2 raids', tip: 'Drag creatures to the fight, or drop a rally banner.' }] },
  { id: 'seam', name: 'The amber seam', w: 52, h: 42, seed: 27, me: [.3, .6], passages: [[.45, .35]], stairs: [[.93, .15]], amber: 1500, veins: 1.6,
    intro: 'The seam here runs thick. Fill a vault, open a lorehall, and learn what the old flames knew.',
    raid: { first: 240, every: 150, base: 3, grow: 1.4 }, known: [],
    goals: [{ t: 'earned', n: 4000, s: 'Bring home 4,000 amber' }, { t: 'lore', n: 3, s: 'Finish 3 studies' }, { t: 'raids', n: 3, s: 'Repel 3 raids' }] },
  { id: 'neighbour', name: 'A quiet neighbour', w: 58, h: 44, seed: 5, me: [.2, .55], passages: [[.3, .25]], stairs: [[.5, .06]], amber: 2000,
    intro: 'Another flame burns to the east. The Pale Taper keeps a tidy hold and a small guard. Put it out, and everything it owns is yours.',
    raid: { first: 300, every: 180, base: 3, grow: 1.2 }, known: ['forge', 'mend', 'veil'], rivals: [{ f: 2, at: [.8, .5], cap: 7, lv: 2, start: 4 }],
    goals: [{ t: 'take', n: 1, s: 'Take over the Pale Taper’s hold' }] },
  { id: 'stair', name: 'The long stair', w: 56, h: 48, seed: 41, me: [.5, .5], passages: [[.35, .7]], stairs: [[.07, .1], [.93, .9]], amber: 2600,
    intro: 'Two stairs, one flame between them. The Survey has sent its captain. Build gates and prisms, and let the corridors do the work.',
    raid: { first: 240, every: 130, base: 5, grow: 2.2, boss: 5 }, known: ['forge', 'mend', 'pool', 'farsight'],
    goals: [{ t: 'raids', n: 4, s: 'Repel 4 raids' }, { t: 'boss', n: 1, s: 'Defeat Captain Orsolya Venn', tip: 'She leads the fifth raid.' }] },
  { id: 'between', name: 'Between two flames', w: 68, h: 52, seed: 63, me: [.5, .78], passages: [[.38, .62], [.64, .6]], stairs: [[.5, .05]], amber: 2600,
    intro: 'Two rival holds, and you in the middle. Take them one at a time, before they decide to do the same.',
    raid: { first: 300, every: 170, base: 5, grow: 1.6 }, known: ['forge', 'mend', 'pool', 'veil', 'farsight', 'picks'], rivals: [{ f: 2, at: [.16, .3], cap: 10, lv: 3, start: 5 }, { f: 3, at: [.85, .3], cap: 11, lv: 3, start: 5 }],
    goals: [{ t: 'take', n: 2, s: 'Take over both rival holds' }] },
  { id: 'daystone', name: 'The daystone', w: 70, h: 54, seed: 88, me: [.16, .75], passages: [[.28, .55]], stairs: [[.6, .06]], amber: 3000,
    intro: 'The Survey has dug in and lit a daystone, a cold white light that never sleeps. Mother Tallow holds the ground between. End it.',
    raid: { first: 280, every: 150, base: 7, grow: 2.2, boss: 6 }, known: ['forge', 'mend', 'pool', 'veil', 'farsight', 'picks', 'frenzy', 'cocoon'], rivals: [{ f: 3, at: [.5, .55], cap: 11, lv: 4, start: 6 }, { f: 4, at: [.84, .22], cap: 14, lv: 4, start: 8 }],
    goals: [{ t: 'take', n: 1, f: 4, s: 'Put out the daystone' }] }
];
