// Shore of the METU NCC pond: distance in metres from the local origin, every 2 degrees, clockwise
// from east. Traced from the outline in Figure 2.1 of the second progress report (satellite image
// with a 20 m scale bar): about 97 x 103 m and 6,300 m2. An estimate, not a survey.
const RADII = [
  44.9, 44.6, 43.9, 43.3, 42.9, 42.6, 42.5, 42.2, 41.8, 40.9, 40.5, 40.3, 40.0, 39.7, 39.4,
  39.3, 39.3, 39.7, 39.8, 39.8, 40.0, 40.4, 41.0, 40.6, 40.4, 40.3, 39.9, 38.9, 37.8, 37.2,
  36.7, 35.3, 33.3, 32.6, 32.8, 32.7, 32.2, 31.8, 31.5, 31.4, 31.7, 32.1, 32.8, 34.9, 35.6,
  36.0, 36.5, 37.5, 39.1, 41.6, 43.4, 46.7, 48.4, 49.5, 49.4, 49.1, 48.9, 48.8, 48.6, 48.3,
  48.2, 48.3, 48.6, 48.8, 48.7, 48.4, 48.9, 49.8, 50.1, 50.5, 51.1, 51.8, 52.6, 53.1, 53.9,
  54.9, 55.4, 56.0, 56.4, 56.6, 56.0, 53.9, 52.0, 50.9, 49.7, 47.5, 45.4, 44.5, 43.9, 43.5,
  43.6, 44.0, 44.3, 44.7, 45.6, 48.0, 48.8, 51.4, 53.2, 54.1, 54.8, 54.8, 54.1, 52.6, 50.7,
  48.5, 46.7, 44.1, 39.9, 37.8, 37.2, 36.8, 36.3, 35.9, 35.7, 35.5, 35.6, 35.8, 36.0, 36.3,
  36.7, 36.9, 37.2, 37.7, 39.2, 43.0, 45.1, 46.3, 47.6, 49.1, 50.2, 50.9, 51.8, 52.7, 53.1,
  53.5, 54.2, 54.8, 55.5, 55.9, 56.0, 55.6, 54.9, 53.9, 52.8, 51.9, 51.4, 50.9, 50.0, 49.1,
  48.1, 47.2, 46.4, 45.8, 45.0, 44.3, 43.8, 43.2, 42.8, 42.6, 42.3, 41.9, 41.5, 41.2, 40.9,
  40.7, 40.7, 40.7, 40.8, 40.8, 40.8, 41.1, 41.5, 41.9, 42.1, 42.4, 42.8, 43.4, 44.1, 44.8,
];
export const SHORE_POINTS = RADII.length;

// `angle` runs clockwise from east (east 0, south PI / 2).
export function shoreRadius(angle) {
  const place = ((((angle / (Math.PI * 2)) % 1) + 1) % 1) * SHORE_POINTS,
    i = Math.floor(place) % SHORE_POINTS,
    t = place - Math.floor(place);
  return RADII[i] * (1 - t) + RADII[(i + 1) % SHORE_POINTS] * t;
}

// 0 at the origin, 1 on the shore, above 1 on land.
export function shoreFactor(east, north) {
  return Math.hypot(east, north) / shoreRadius(Math.atan2(-north, east));
}
