// Who you can play, who you fight, and how the ten levels climb.
const ink = [.016, .015, .017], lerp = (a, b, t) => a + (b - a) * t;
/* Your five. hp, power, speed, walk as they sound. special: focus art. jumps: leaps before landing. airMax: air moves in a row. */
export const HEROES = [
  { id: 'kai', name: 'Kai', title: 'the wanderer', about: 'Balanced and steady. A good first pick.', art: 'Dragon palm: one blow that breaks any stance.', bars: [3, 3, 3], hp: 110, power: 1, speed: 1.05, special: 'dragon',
    skin: [.62, .58, .50], sash: [.42, .012, .010], wrap: [.42, .012, .010], band: .62, tails: .50 },
  { id: 'mei', name: 'Mei', title: 'the swallow', about: 'Lives in the air. Jumps twice and strings longer air combos.', art: 'Phoenix dance: eight flying kicks and a falling axe.', bars: [2, 5, 2], hp: 102, power: 1.04, speed: 1.16, walk: 1.18, special: 'phoenix', jumps: 2, airMax: 4,
    skin: [.10, .42, .40], sash: [.72, .60, .42], hairCol: ink, buns: true, tails: .62, scarf: .70, girth: .9, scale: .96, stance: 'crane' },
  { id: 'bolo', name: 'Bolo', title: 'the mountain', about: 'Slow and heavy. Light hits do not stop his attacks.', art: 'Falling mountain: a somersault slam that throws everyone near.', bars: [5, 1, 5], hp: 146, power: 1.18, speed: .95, walk: .88, special: 'quake', armor: true,
    skin: [.46, .13, .05], sash: [.05, .035, .025], beads: true, belly: true, tails: .4, girth: 1.42, fist: 1.5, scale: 1.12, stance: 'ox' },
  { id: 'jin', name: 'Jin', title: 'the viper', about: 'The fastest hands. Overwhelms with chain punches.', art: 'Hundred fangs: eleven strikes, then a rising dragon.', bars: [2, 4, 3], hp: 104, power: 1.08, speed: 1.24, walk: 1.2, special: 'venom',
    skin: [.05, .13, .48], sash: [.75, .72, .66], hairCol: ink, braid: .62, scarf: .85, tails: .5, girth: .94, stance: 'snake' },
  { id: 'po', name: 'Old Po', title: 'the drunken sage', about: 'Reads every attack. His perfect block is easier to time.', art: 'Eight-wind typhoon: six spinning kicks in one breath.', bars: [3, 3, 4], hp: 108, power: 1.08, speed: 1.08, walk: 1.05, special: 'typhoon', parry: .30,
    skin: [.66, .42, .10], sash: [.30, .05, .32], hairCol: [.72, .71, .68], knot: true, beard: .36, tails: .62, scarf: .5, stance: 'master' },
];
/* The five schools the enemies come from */
export const FOES = [
  { skin: [.10, .075, .05], sash: [.55, .26, .03], hat: true, tails: .45, stance: 'gate', hp: 100, power: .72, speed: .95, wind: .70, walk: .9, guard: .24, dodge: .05, parry: .02,
    combos: [['jab'], ['jab', 'cross'], ['front'], ['cross', 'hook']], more: [['jab', 'cross', 'rise', 'tornado'], ['chain'], ['front', 'flash'], ['chain', 'upper', 'axe']] },
  { skin: [.03, .13, .15], sash: [.62, .55, .42], hairCol: ink, buns: true, tails: .62, scarf: .70, girth: .9, scale: .96, stance: 'crane', hp: 105, power: .74, speed: 1.0, wind: .76, walk: 1.15, guard: .22, dodge: .22, parry: .03,
    combos: [['front', 'round'], ['round'], ['jab', 'round', 'heel'], ['flykick'], ['front']], more: [['rise', 'tornado', 'axe'], ['whirl'], ['tornado', 'shadow'], ['front', 'flash', 'shadow']] },
  { skin: [.17, .045, .022], sash: [.05, .035, .025], beads: true, belly: true, tails: .4, girth: 1.42, fist: 1.5, scale: 1.12, stance: 'ox', hp: 140, power: .76, speed: .92, wind: .70, walk: .85, guard: .18, dodge: .02, parry: 0, armor: true,
    combos: [['hammer'], ['shoulder'], ['cross', 'hook'], ['palm'], ['hook', 'hammer']], more: [['palm', 'shoulder'], ['upper', 'axe'], ['quake'], ['hook', 'upper', 'axe']] },
  { skin: [.018, .024, .020], sash: [.10, .42, .12], hairCol: ink, braid: .62, scarf: .85, tails: .5, girth: .94, stance: 'snake', hp: 115, power: .74, speed: 1.1, wind: .84, walk: 1.2, guard: .30, dodge: .22, parry: .08,
    combos: [['jab', 'cross', 'hook'], ['sweep'], ['jab', 'elbow'], ['cross', 'heel'], ['chain']], more: [['chain', 'upper', 'hail'], ['sweep', 'rise', 'shadow'], ['jab', 'chain', 'palm'], ['venom']] },
  { skin: [.30, .20, .055], sash: [.70, .68, .62], hairCol: [.72, .71, .68], knot: true, beard: .36, tails: .62, scarf: .5, stance: 'master', hp: 150, power: .82, speed: 1.08, wind: .86, walk: 1.05, guard: .34, dodge: .20, parry: .14,
    combos: [['jab', 'cross', 'palm'], ['round', 'heel'], ['flykick'], ['sweep', 'elbow'], ['whirl'], ['jab', 'elbow', 'palm']], more: [['rise', 'tornado', 'shadow', 'axe'], ['dragon'], ['chain', 'upper', 'shadow'], ['typhoon'], ['phoenix']] },
];
/* name, the colour of the bodies, lantern light, moonlight, then five fighters: [name, what they say] */
export const LEVELS = [
  { name: 'The outer gate', skin: null, lamp: [1, .43, .13], moon: [.42, .60, 1], foes: [['Wen', 'The gate does not open for the timid.'], ['Lan', 'Watch my feet. You will still be late.'], ['Tie Niu', 'I have broken mountains. You are smaller.'], ['Shen', 'By the time you see it, it is over.'], ['Bai', 'Four lanterns burn. Come and light the last.']] },
  { name: 'Bamboo court', skin: [.05, .16, .05], lamp: [.62, 1, .22], moon: [.45, .75, .72], foes: [['Zhu', 'Bamboo bends. Then it snaps back.'], ['Qing', 'The wind carries me. What carries you?'], ['Old Root', 'You cannot push what does not move.'], ['Ivy', 'I am already behind you.'], ['Master Lu', 'The forest has watched you fight. It is not impressed.']] },
  { name: 'Hall of iron', skin: [.13, .14, .16], lamp: [1, .60, .30], moon: [.60, .68, .82], foes: [['Anvil', 'Hit me. Go on. I will wait.'], ['Needle', 'Small holes let out all the blood.'], ['Ironside', 'My bones were forged. Yours only grew.'], ['Wire', 'One pull and you come apart.'], ['Smith Guo', 'I have ruined better steel than you.']] },
  { name: 'Lotus pond', skin: [.34, .07, .17], lamp: [1, .28, .50], moon: [.62, .52, 1], foes: [['Petal', 'So pretty. So sharp.'], ['Heron', 'I only strike once. I never need more.'], ['Mud King', 'Everyone sinks in the end.'], ['Leech', 'You look delicious.'], ['Lady Lian', 'Bleed quietly. The flowers are asleep.']] },
  { name: 'Storm terrace', skin: [.05, .10, .24], lamp: [.30, .62, 1], moon: [.40, .62, 1.15], foes: [['Spark', 'Too slow. Too slow. Too slow.'], ['Gale', 'You will not touch the ground again.'], ['Thunder', 'Count the seconds. I am close.'], ['Eel', 'One touch and your heart stops.'], ['Lei Gong', 'The sky fights for me.']] },
  { name: 'Court of ashes', skin: [.10, .09, .085], lamp: [1, .26, .06], moon: [.72, .55, .50], foes: [['Cinder', 'I remember burning. Do you want to?'], ['Smoke', 'Hit me if you can find me.'], ['Kiln', 'Come closer. It is warm.'], ['Soot', 'Nobody sees me twice.'], ['Abbot Hui', 'This temple has burned nine times. I lit it.']] },
  { name: 'Bone garden', skin: [.44, .41, .33], lamp: [.55, 1, .75], moon: [.55, .85, .80], foes: [['Rib', 'I collect these. Yours are nice.'], ['Magpie', 'Shiny. Mine.'], ['Tombstone', 'I have your name already.'], ['Marrow', 'Everything breaks. I know where.'], ['The Digger', 'Your bed is ready.']] },
  { name: 'Jade throne', skin: [.03, .30, .17], lamp: [.20, 1, .62], moon: [.40, .85, .75], foes: [['Left Hand', 'The throne sends its regards.'], ['Silk', 'Kneel. It hurts less.'], ['The Wall', 'Nobody has passed. Ever.'], ['Whisper', 'You were dead when you walked in.'], ['The Regent', 'I have killed kings. You are a guest.']] },
  { name: 'Night of knives', skin: [.012, .010, .016], lamp: [.66, .30, 1], moon: [.50, .40, .95], foes: [['Third Shadow', 'Do not blink.'], ['Moth', 'I love the light. I put it out.'], ['Eclipse', 'Say goodbye to the moon.'], ['Second Shadow', 'He was only the third.'], ['First Shadow', 'I am what your own shadow fears.']] },
  { name: 'The red moon', skin: [.34, .012, .010], lamp: [1, .10, .05], moon: [1.1, .22, .16], foes: [['Wen returned', 'You left me in the rain.'], ['Lan returned', 'I practised every night. Only for you.'], ['Tie Niu returned', 'Now I am the mountain.'], ['Shen returned', 'You will not even feel it.'], ['The Lantern King', 'Fifty lanterns. And I will blow out every one.']] },
];
export const TOTAL = LEVELS.length * 5;
/** The opponent for fight n (0..49), tuned to how deep you are */
export function opponent(n) {
  const L = n / 5 | 0, i = n % 5, b = FOES[i], v = LEVELS[L], d = n / (TOTAL - 1), boss = i === 4, more = b.more.slice(0, Math.floor(L * .62 + (boss && L ? 1 : 0)));
  return { ...b, body: i, name: v.foes[i][0], say: v.foes[i][1], glow: d, boss,
    hp: b.hp * lerp(1.05, 2.8, d) * (boss ? 1.12 : 1), power: b.power * lerp(1.18, 2.75, d ** 1.25), speed: b.speed * lerp(1, 1.24, d), wind: b.wind * lerp(.92, 1.42, d), walk: b.walk * lerp(1, 1.3, d), size: (b.scale || 1) * (boss ? 1.05 + L * .006 : 1),
    rest: [lerp(.62, .06, d ** .6), lerp(1.2, .36, d ** .6)], guardP: Math.min(.55, b.guard + d * .22), dodgeP: Math.min(.52, .10 + b.dodge * .8 + d * .32), parryP: Math.min(.32, b.parry + d * .18),
    wit: lerp(.28, .98, d), nerve: lerp(5.6, 2.7, d ** .45), feint: lerp(.04, .5, d), escape: Math.round(lerp(11, 5, d)), juggle: L < 2 ? 0 : 1 + (L / 3 | 0), kip: L > 2, quick: lerp(.85, .35, d), combos: L > 5 ? [...b.combos.slice(1), ...more, ...more] : [...b.combos, ...more] };
}
/** You grow a little with every level you clear */
export const growth = L => ({ hp: 1 + L * .07, power: 1 + L * .075 });
