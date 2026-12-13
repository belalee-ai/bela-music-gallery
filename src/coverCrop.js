// Offsets are percentages of the physical disc diameter, shared by the
// editor, saved catalogue and gift links. The hub never moves with the photo.
export const MIN_ZOOM = 40;
export const MAX_ZOOM = 250;

export function normalizeCoverFrame(frame) {
  if (!Array.isArray(frame) || frame.length !== 3 || !frame.every(Number.isFinite)) return null;
  const zoom = Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, frame[2])));
  const reach = Math.max(40, zoom / 2 - 10);
  const clamp = value => Math.round(Math.max(-reach, Math.min(reach, value)));
  const x = clamp(frame[0]);
  const y = clamp(frame[1]);
  return x || y || zoom !== 100 ? [x, y, zoom] : null;
}

// Earlier gift links still refer to the PNG. Both files use the same framing.
export function isGroupPortrait(cover) {
  return /(?:^|\/)covers\/02-full\.(?:png|webp)$/.test(cover);
}
