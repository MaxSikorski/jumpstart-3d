// Align imported geometry in its own frame, before the body matrix is applied.
export function bottomCentre({ min, max }) {
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
}

export function bottomCentreOffset(bounds, target = [0, 0, 0]) {
  return bottomCentre(bounds).map((v, i) => target[i] - v);
}
