// Source ② film time in seconds. The offline sheet and the live model
// share the same lid position, rotation and orthographic camera.
export function dialPose(t) {
  function step(a, b) {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  }
  const spread = step(.85, 1.52) * (1 - step(1.74, 2.68));
  const sink = step(2.86, 5.48);
  const zoom = step(5.68, 6.78);
  const lift = step(8.25, 9.52);
  // The cap separates first. The sleeve follows it on a shorter cam,
  // then seats at its shoulder before the spindle sinks below the deck.
  const sleeve = step(1.02,1.63) * (1-step(1.78,2.54));
  const release = Math.max(0,t-9.06);
  const rebound = .086 * Math.sin(7.8*release) * Math.exp(-2.8*release)
    * (1-step(9.54,9.73));
  const headY = .835 + .79 * spread - .817 * sink + .615 * lift + rebound;
  return {
    spread, sleeve, sink, zoom, lift, headY,
    rotation: -.19 - .12 * spread - .26 * zoom + .16 * lift,
    half: 2.49 + .115 * spread - .83 * zoom + .055 * lift,
    altitude: .418 + .20 * sink + .037 * zoom,
    aim: .51 + .34 * spread - .30 * zoom + .05 * lift,
  };
}

// Replay the mechanical separation quickly and reserve more screen time for
// the contact wave and the engraved result. Each segment joins without a cut.
export const PRESS_MS = 1880;
const keys = [[0,.78],[430,2.68],[916,5.48],[1150,6.78],[1260,7.49],[1720,9.12],[PRESS_MS,9.73]];
export function filmTime(ms) {
  for (let i = 1; i < keys.length; i++) {
    const [a,t] = keys[i - 1], [b,u] = keys[i];
    if (ms <= b) return t + (u-t) * Math.max(0,(ms-a)/(b-a));
  }
  return keys.at(-1)[1];
}

// The orthographic view flattens the front-to-back axis. Unproject the
// pointer onto the lid and undo the lid rotation to retain the material point.
export function lidContact(x, y, aspect, pose) {
  const {half,aim,headY,altitude,rotation} = pose;
  const dx = (x-.5)*2*half;
  const dz = ((y-.5)*2*half/aspect + (headY+.006-aim)*Math.cos(altitude))/Math.sin(altitude);
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const factor = .68 / Math.max(.68, Math.hypot(dx,dz));
  return [(dx*c-dz*s)*factor,(dx*s+dz*c)*factor];
}

// A count of zero is a measurement. Missing results do not have a marker.
export function resultFraction(count, total) {
  if (!Number.isInteger(count) || count < 0 || !(total > 0)) return null;
  return Math.min(1, count / total);
}

// Closed-form step response keeps the bearing stable if frames are dropped.
export function bearingLoad(ms, origin, target) {
  const t = Math.max(0, ms) / 1000;
  const residual = Math.exp(-31*t) * (Math.cos(32*t) + 31/32*Math.sin(32*t));
  return t >= .24 ? target : target + (origin - target) * residual;
}
