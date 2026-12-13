'use strict';
// Rooms are 40 x 23 tiles (8px tiles -> 320 x 184 pixels).
// Each room is a list of rectangles: [char, x, y, w, h] in tiles.
//   #  rock        =  crumbling block     S  spring       *  dash crystal
//   ^ v < >  spikes (pointing up / down / left / right)
//   -  plank you can jump up through     R / Q  wall spring pushing right / left
//   D  cracked block (dash to break)     F  falling block     ~  phase block (dash through it)
//   O  thorn     B  bubble     %  pink crystal (two dashes)     L  lumen (optional collectible)
// rails: [x, y, w, h, toX, toY] moving blocks.  wind: [x, y, w, h, pushX, pushY] in pixels per second.
// gems: the three spots where the word crystals float. spawn: where the climber appears (feet on that tile's bottom).

const ROOM_W = 40, ROOM_H = 23, TILE = 8;

const ROOMS = [
  {
    name: 'Trailhead', hint: 'Run and jump. Hold GRAB against rock to climb it. The smooth outer walls are too slick to grab.',
    spawn: [6, 19], gap: 24, gems: [[9, 10], [17, 7], [29, 8]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['#', 3, 17, 3, 1], ['#', 6, 14, 3, 1], ['#', 10, 17, 5, 3], ['#', 15, 14, 5, 6], ['#', 23, 11, 11, 2], ['L', 32, 6, 1, 1], ['-', 22, 8, 4, 1], ['-', 24, 5, 4, 1], ['-', 23, 3, 4, 1]],
  },
  {
    name: 'The Gap', hint: 'DASH in any of 8 directions. Landing gives the dash back.',
    spawn: [5, 18], gap: 36, gems: [[20, 9], [32, 9], [6, 8]],
    rects: [['#', 0, 19, 12, 4], ['#', 28, 19, 12, 4], ['X', 0, 0, 2, 19], ['X', 38, 0, 2, 19],
            ['#', 18, 16, 4, 2], ['#', 30, 11, 6, 1], ['#', 4, 10, 5, 1], ['L', 24, 13, 1, 1], ['-', 35, 8, 3, 1], ['-', 34, 5, 4, 1], ['-', 35, 3, 3, 1]],
  },
  {
    name: 'Spring Meadow', hint: 'Springs throw you high and give your dash back.',
    spawn: [3, 19], gap: 29, gems: [[25, 3], [35, 16], [2, 7]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['^', 8, 19, 24, 1], ['S', 6, 19, 1, 1],
            ['#', 11, 12, 8, 2], ['S', 18, 11, 1, 1], ['#', 22, 5, 6, 1], ['#', 26, 14, 3, 1], ['#', 2, 9, 2, 1], ['-', 28, 3, 3, 1]],
  },
  {
    name: 'Brittle Bridge', hint: 'Cracked blocks fall soon after you touch them. Keep moving.',
    spawn: [4, 17], gap: 36, gems: [[17, 6], [34, 8], [5, 7]],
    rects: [['#', 0, 18, 8, 5], ['#', 32, 18, 8, 5], ['X', 0, 0, 2, 18], ['X', 38, 0, 2, 18],
            ['=', 10, 16, 3, 1], ['=', 16, 14, 3, 1], ['=', 22, 16, 3, 1], ['=', 27, 13, 3, 1],
            ['*', 19, 9, 1, 1], ['#', 33, 10, 3, 1], ['#', 3, 9, 5, 1], ['L', 25, 12, 1, 1], ['-', 36, 7, 2, 1], ['-', 35, 5, 3, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Thorn Pillar', hint: 'Spikes only hurt when you move into them. Look before you climb.',
    spawn: [4, 19], gap: 23, gems: [[19, 4], [7, 9], [30, 12]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['#', 18, 6, 4, 11], ['<', 17, 10, 1, 4],
            ['#', 6, 17, 4, 1], ['#', 11, 14, 3, 1], ['#', 6, 11, 3, 1], ['^', 25, 19, 6, 1], ['#', 33, 17, 3, 1], ['#', 28, 14, 5, 1], ['-', 21, 3, 4, 1]],
  },
  {
    name: 'Updraft', hint: 'Green crystals refill your dash in mid-air. Chain them.',
    spawn: [4, 19], gap: 17, gems: [[15, 2], [34, 8], [22, 17]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['^', 7, 19, 28, 1],
            ['*', 10, 15, 1, 1], ['*', 16, 10, 1, 1], ['*', 26, 14, 1, 1], ['#', 14, 4, 4, 1], ['#', 33, 10, 4, 1], ['L', 35, 6, 1, 1]],
  },
  {
    name: 'Ceiling of Teeth', hint: 'Mind the ceiling. A short dash is sometimes the right dash.',
    spawn: [3, 18], gap: 29, gems: [[34, 10], [19, 5], [35, 16]],
    rects: [['#', 0, 19, 10, 4], ['#', 30, 19, 10, 4], ['X', 0, 0, 2, 19], ['X', 38, 0, 2, 19], ['S', 8, 18, 1, 1],
            ['=', 14, 13, 4, 1], ['=', 22, 13, 4, 1], ['#', 12, 0, 16, 2], ['v', 12, 2, 16, 1], ['*', 19, 8, 1, 1], ['#', 32, 12, 4, 1], ['-', 29, 9, 3, 1], ['-', 29, 6, 3, 1], ['-', 29, 3, 3, 1]],
  },
  {
    name: 'The Spire', hint: 'Jump off one wall to reach the other. Walls do not tire you if you just bounce.',
    spawn: [4, 19], gap: 24, gems: [[18, 3], [8, 15], [32, 8]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['#', 12, 5, 3, 12], ['#', 22, 5, 3, 12],
            ['>', 15, 8, 1, 4], ['<', 21, 13, 1, 4], ['#', 30, 10, 5, 1], ['L', 18, 10, 1, 1], ['-', 23, 3, 3, 1]],
  },

  // ---------- Chapter 2: Old Quarry ----------
  {
    name: 'Plank Stairs', hint: 'Jump up through wooden planks. Dash into cracked walls to break them.',
    spawn: [5, 19], gap: 36, gems: [[11, 6], [34, 18], [33, 4]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20],
            ['-', 3, 17, 6, 1], ['-', 9, 14, 6, 1], ['-', 3, 11, 6, 1], ['-', 9, 8, 6, 1],
            ['#', 29, 14, 9, 1], ['D', 29, 15, 1, 5], ['-', 21, 17, 5, 1], ['#', 30, 6, 6, 1], ['L', 17, 4, 1, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Rockfall', hint: 'Hold DOWN to crouch. Dash diagonally into the ground to slide under low gaps.',
    spawn: [3, 18], gap: 36, gems: [[19, 6], [36, 18], [4, 7]],
    rects: [['#', 0, 19, 8, 4], ['#', 32, 19, 8, 4], ['X', 0, 0, 2, 19], ['X', 38, 0, 2, 19],
            ['F', 10, 16, 4, 2], ['F', 17, 13, 4, 2], ['F', 24, 16, 4, 2], ['#', 34, 17, 4, 1], ['-', 3, 16, 3, 1], ['-', 6, 13, 3, 1], ['-', 3, 10, 3, 1], ['L', 33, 12, 1, 1], ['-', 35, 14, 3, 1], ['-', 36, 11, 2, 1], ['-', 35, 8, 3, 1], ['-', 36, 5, 2, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Rail Yard', hint: 'Moving blocks start when you stand on them. Jump just before they stop to be flung.',
    spawn: [3, 19], gap: 36, gems: [[34, 6], [34, 18], [26, 2]],
    rects: [['#', 0, 20, 10, 3], ['#', 30, 20, 10, 3], ['#', 10, 22, 20, 1], ['^', 10, 21, 20, 1], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20],
            ['#', 30, 8, 8, 1], ['L', 36, 14, 1, 1]],
    rails: [[8, 17, 4, 2, 24, 9], ['-', 36, 5, 2, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Ricochet', hint: 'Run into a wall spring and hold the way it throws you.',
    spawn: [5, 18], gap: 36, gems: [[35, 17], [18, 10], [5, 10]],
    rects: [['#', 0, 19, 8, 4], ['X', 0, 0, 2, 19], ['X', 38, 0, 2, 19], ['R', 2, 18, 1, 1],
            ['#', 8, 22, 19, 1], ['^', 8, 21, 19, 1], ['#', 15, 19, 6, 4], ['#', 27, 19, 13, 4],
            ['D', 28, 12, 2, 7], ['-', 3, 12, 4, 1], ['L', 34, 15, 1, 1], ['-', 31, 16, 3, 1], ['-', 34, 13, 3, 1], ['-', 35, 10, 3, 1], ['-', 34, 7, 3, 1], ['-', 35, 4, 3, 1]],
  },
  // ---------- Chapter 3: Gale Ridge ----------
  {
    name: 'Gale Gate', hint: 'Wind pushes you around. Rising air will carry you up.',
    spawn: [4, 19], gap: 36, gems: [[33, 7], [22, 12], [4, 4]],
    rects: [['#', 0, 20, 10, 3], ['#', 30, 20, 10, 3], ['#', 10, 22, 20, 1], ['^', 10, 21, 20, 1], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20],
            ['#', 29, 9, 9, 1], ['#', 20, 14, 4, 1], ['#', 2, 6, 5, 1], ['L', 36, 5, 1, 1]],
    wind: [[12, 3, 5, 18, 0, -110], [17, 2, 21, 5, 70, 0], ['-', 36, 6, 2, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Bubble Line', hint: 'Bubbles catch you, then launch you the way you hold. Thorns hurt.',
    spawn: [3, 19], gap: 36, gems: [[35, 18], [15, 5], [10, 10]],
    rects: [['#', 0, 20, 8, 3], ['#', 32, 20, 8, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20],
            ['B', 10, 16, 1, 1], ['B', 15, 12, 1, 1], ['B', 22, 13, 1, 1],
            ['O', 20, 8, 1, 3], ['O', 19, 17, 3, 1], ['O', 13, 5, 1, 1], ['O', 17, 5, 1, 1], ['L', 22, 7, 1, 1], ['-', 34, 17, 3, 1], ['-', 36, 14, 2, 1], ['-', 34, 11, 3, 1], ['-', 36, 8, 2, 1], ['-', 34, 5, 3, 1], ['-', 36, 3, 2, 1]],
  },
  {
    name: 'Pink Ascent', hint: 'Pink crystals give you two dashes. Use both.',
    spawn: [3, 19], gap: 24, gems: [[20, 7], [35, 12], [12, 6]],
    rects: [['#', 0, 20, 40, 3], ['X', 0, 0, 2, 20], ['X', 38, 0, 2, 20], ['^', 6, 19, 28, 1],
            ['%', 8, 15, 1, 1], ['#', 17, 10, 6, 1], ['*', 30, 12, 1, 1], ['#', 33, 14, 5, 1], ['L', 21, 2, 1, 1], ['-', 23, 7, 3, 1], ['-', 24, 5, 3, 1], ['-', 23, 3, 3, 1]],
  },
  {
    name: 'The Veil', hint: 'Dash into a phase block to glide through it. Hitting rock inside is fatal.',
    spawn: [3, 18], gap: 31, gems: [[20, 18], [35, 7], [4, 3]],
    rects: [['#', 0, 19, 8, 4], ['#', 32, 19, 8, 4], ['X', 0, 0, 2, 19], ['X', 38, 0, 2, 19],
            ['~', 3, 6, 3, 8], ['~', 10, 11, 20, 5], ['#', 18, 19, 4, 4], ['-', 34, 16, 3, 1], ['-', 32, 13, 3, 1], ['#', 33, 10, 4, 1], ['L', 9, 4, 1, 1], ['-', 31, 7, 3, 1], ['-', 30, 5, 3, 1], ['-', 31, 3, 3, 1]],
  },
];

// Turn a room's rectangles into a grid of characters, then cut the entrance shaft:
// you enter a room from below, through a hole in the floor at the spawn point that is covered by a
// one-way plank (you rise through it and can never fall back in). The way out is the gap in the
// ceiling at column room.gap (2 tiles wide), which stays shut until the right word is found.
function buildGrid(room) {
  const g = [];
  for (let y = 0; y < ROOM_H; y++) g.push(new Array(ROOM_W).fill('.'));
  for (const [ch, x, y, w, h] of room.rects)
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
      if (j >= 0 && j < ROOM_H && i >= 0 && i < ROOM_W) g[j][i] = ch;
  const floor = room.spawn[1] + 1;
  for (let c = room.spawn[0]; c < room.spawn[0] + 2; c++) {
    for (let r = floor + 1; r < ROOM_H; r++) g[r][c] = '.';
    g[floor][c] = '-';
  }
  return g;
}

// Chapters group rooms. Oru, a snow owl who has watched the mountain for a long time, talks at the start and end of each.
const CHAPTERS = [
  { name: 'Foothills', first: 0, count: 8,
    intro: ["Hoo. A climber, this early in the season?", "I'm Oru. I keep an eye on this mountain.",
            "Up here the paths are marked with words. Find the word that fits, and the way opens.",
            "Pick wrong and... well. You'll learn something. Off you go."],
    outro: ["Not bad at all. Your feet are learning, and so is your head.", "The old quarry is next. Mind the planks."] },
  { name: 'Old Quarry', first: 8, count: 4,
    intro: ["They cut stone here once. Most of it is still here, and much of it moves.",
            "Crouch low, break what's cracked, and ride what rolls."],
    outro: ["The wind picks up from here on. Hold on to your hat."] },
  { name: 'Gale Ridge', first: 12, count: 4,
    intro: ["Gale Ridge. The air itself has opinions.", "Bubbles, thorns, and the Veil. Dash with purpose."],
    outro: ["You've seen the whole mountain now.", "But words fade if you leave them alone. Climb it again, and they'll stick."] },
];
const TOTAL_ROOMS = ROOMS.length;
const chapterOf = i => CHAPTERS.find(c => (i % TOTAL_ROOMS) >= c.first && (i % TOTAL_ROOMS) < c.first + c.count);
