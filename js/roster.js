// Who you are and who you fight: looks, style and temperament.
const ink = [.016, .015, .017];
export const ROSTER = [
  { name: 'You', skin: [.62, .58, .50], sash: [.42, .012, .010], wrap: [.42, .012, .010], band: .62, tails: .50 },
  { name: 'Wen', title: 'the gatekeeper', skin: [.10, .075, .05], sash: [.55, .26, .03], hat: true, tails: .45,
    stance: 'gate', hp: 105, power: .70, speed: .92, wind: .62, walk: .85, combos: [['jab'], ['jab', 'cross'], ['front'], ['cross']], rest: [1.3, 2.4], guardP: .22, dodgeP: .04, parryP: 0, say: 'The gate does not open for the timid.' },
  { name: 'Lan', title: 'the crane', skin: [.03, .13, .15], sash: [.62, .55, .42], hairCol: ink, buns: true, tails: .62, scarf: .70, girth: .9, scale: .96,
    stance: 'crane', hp: 130, power: .78, speed: 1.0, wind: .72, walk: 1.15, combos: [['front', 'round'], ['round'], ['jab', 'round', 'heel'], ['leap'], ['front']], rest: [1.0, 2.0], guardP: .24, dodgeP: .26, parryP: .03, say: 'Watch my feet. You will still be late.' },
  { name: 'Tie Niu', title: 'the iron ox', skin: [.17, .045, .022], sash: [.05, .035, .025], beads: true, belly: true, tails: .4, girth: 1.42, fist: 1.5, scale: 1.12,
    stance: 'ox', hp: 200, power: .78, speed: .92, wind: .66, walk: .8, armor: true, combos: [['hammer'], ['shoulder'], ['cross', 'hook'], ['palm'], ['hook', 'hammer']], rest: [1.1, 2.2], guardP: .16, dodgeP: 0, parryP: 0, say: 'I have broken mountains. You are smaller.' },
  { name: 'Shen', title: 'the serpent', skin: [.018, .024, .020], sash: [.10, .42, .12], hairCol: ink, braid: .62, scarf: .85, tails: .5, girth: .94,
    stance: 'snake', hp: 165, power: .72, speed: 1.12, wind: .84, walk: 1.2, combos: [['jab', 'cross', 'hook'], ['sweep'], ['jab', 'elbow'], ['cross', 'heel'], ['jab', 'jab', 'palm']], rest: [.7, 1.6], guardP: .34, dodgeP: .26, parryP: .10, say: 'By the time you see it, it is over.' },
  { name: 'Bai', title: 'the grandmaster', skin: [.30, .20, .055], sash: [.70, .68, .62], hairCol: [.72, .71, .68], knot: true, beard: .36, tails: .62, scarf: .5,
    stance: 'master', hp: 205, power: .74, speed: 1.1, wind: .86, walk: 1.05, combos: [['jab', 'cross', 'palm'], ['round', 'heel'], ['leap'], ['sweep', 'elbow'], ['palm'], ['jab', 'elbow', 'palm'], ['dragon']], rest: [.6, 1.5], guardP: .42, dodgeP: .22, parryP: .18, say: 'Four lanterns burn. Come and light the last.' },
];
