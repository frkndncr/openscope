/** Transverse Mercator on the GRS80/WGS84 ellipsoid (Snyder, 1987). Good to about a metre. */
export interface Projection { lng0: number; falseEasting: number; falseNorthing: number; scale: number }

export const LKS94: Projection = { lng0: 24, falseEasting: 500_000, falseNorthing: 0, scale: 0.9998 };

/** WGS84 UTM zone from an EPSG code: 326xx north, 327xx south. */
export function utm(epsg: number): Projection {
  return { lng0: (epsg % 100) * 6 - 183, falseEasting: 500_000, falseNorthing: Math.floor(epsg / 100) === 327 ? 10_000_000 : 0, scale: 0.9996 };
}

const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
const RAD = Math.PI / 180;

function meridianArc(lat: number): number {
  return A * ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * lat
    - ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * lat)
    + ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * lat)
    - ((35 * E2 ** 3) / 3072) * Math.sin(6 * lat));
}

export function project(lng: number, lat: number, p: Projection): [number, number] {
  const phi = lat * RAD;
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = EP2 * Math.cos(phi) ** 2;
  const a = (lng - p.lng0) * RAD * Math.cos(phi);
  const x = n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5) / 120);
  const y = meridianArc(phi) + n * Math.tan(phi) * (a ** 2 / 2 + ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6) / 720);
  return [p.falseEasting + p.scale * x, p.falseNorthing + p.scale * y];
}

export function unproject(x: number, y: number, p: Projection): [number, number] {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const mu = (y - p.falseNorthing) / p.scale / (A * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256));
  const phi = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const r = (A * (1 - E2)) / (1 - E2 * Math.sin(phi) ** 2) ** 1.5;
  const t = Math.tan(phi) ** 2;
  const c = EP2 * Math.cos(phi) ** 2;
  const d = (x - p.falseEasting) / (n * p.scale);
  const lat = phi - ((n * Math.tan(phi)) / r) * (d ** 2 / 2 - ((5 + 3 * t + 10 * c - 4 * c * c - 9 * EP2) * d ** 4) / 24 + ((61 + 90 * t + 298 * c + 45 * t * t - 252 * EP2 - 3 * c * c) * d ** 6) / 720);
  const lng = (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c * c + 8 * EP2 + 24 * t * t) * d ** 5) / 120) / Math.cos(phi);
  return [p.lng0 + lng / RAD, lat / RAD];
}

/** Web Mercator metres to longitude and latitude. */
export const unmercator = (x: number, y: number): [number, number] => [x / A / RAD, (2 * Math.atan(Math.exp(y / A)) - Math.PI / 2) / RAD];
