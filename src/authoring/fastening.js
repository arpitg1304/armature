// Ideal right-hand, single-start screw pairs. Dimensions in millimetres.
// Captive at both stops. No stored overtravel when the drive reverses.
export const fasteners = Object.freeze({
  bolt: Object.freeze({
    label: "Hex bolt · M10",
    diameter: 10,
    pitch: 1.5,
    travel: 9,
  }),
  screw: Object.freeze({
    label: "Socket screw · M6",
    diameter: 6,
    pitch: 1,
    travel: 4,
  }),
});

export function evaluateFastening(type, degrees) {
  if (!Object.hasOwn(fasteners, type) || !Array.isArray(degrees))
    throw Error("Choose bolt or screw and supply signed degree increments.");
  const { pitch, travel } = fasteners[type];
  const stop = (360 * travel) / pitch;
  let angle = 0;
  for (const delta of degrees) {
    if (!Number.isFinite(delta))
      throw Error("Expected a finite rotation in degrees.");
    angle = Math.min(stop, Math.max(0, angle + delta));
  }
  const turns = angle / 360;
  return {
    angle,
    turns,
    depth: turns * pitch,
    gap: travel - turns * pitch,
    seated: angle === stop,
  };
}
