// The bead stays in world space. Project it once per frame, then use the
// projected centre for both the camera and the label outside the zoom layer.
export const FLIGHT_MS = 1480;
export const LOCK_MS = 180;

export function smoothProgress(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// At the end of the pull-back the light is already travelling. Keep the
// emission point on the moving rim, even when the destination card is fixed.
export const launchTime = compact => compact ? 1340 : 1220;
export const dockScale = compact => compact ? 2.25 : 2.85;

export function projectStar(ms, node, center, dock, compact = false) {
  const approach = smoothProgress((ms - LOCK_MS) / 710);
  const slide = smoothProgress((ms - 900) / (FLIGHT_MS - 900));
  const axis = k => node[k] + (center[k] - node[k]) * approach + (dock[k] - center[k]) * slide;
  const peak = compact ? 3.28 : 4.18;
  const scale = 1 + (peak - 1) * approach - (peak - dockScale(compact)) * slide;
  return {x:axis('x'), y:axis('y'), scale, radius:node.radius * scale,
    label:smoothProgress((approach - .28) / .63)};
}

// All compact cards share ONE travelling pulse to the left of the column.
// Each short tap starts when the pulse reaches its measured junction.
// Use CSS pixels for the tail so long paths never turn it into a second wire.
export function lightPlan(lengths, compact) {
  if (compact) {
    const [trunk, ...taps] = lengths;
    const speed = .54;
    return [{start:0, travel:trunk.length / speed}, ...taps.map(tap => ({
      start:tap.junction / speed, travel:tap.length / .32,
    }))];
  }
  return lengths.map((_, i) => ({start:i * 114, travel:610}));
}

export function pulse(elapsed, travel, length) {
  const t = Math.max(0, Math.min(1, elapsed / travel));
  return {
    distance:t,
    tail:Math.min(t, 24 / length),
    tip:Math.min(t, 4 / length),
    opacity:smoothProgress(elapsed / 42) * (1 - smoothProgress((elapsed - travel) / 120)),
    arrived:elapsed >= travel,
  };
}
