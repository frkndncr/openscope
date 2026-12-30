import type { ExpressionSpecification, LayerSpecification, RasterSourceSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import type { Imagery, Lang } from '../../server/types.ts';
import { CATEGORY_COLORS } from '../lib';

export const BASEMAPS = ['live', 'satellite', 'daily', 'night'] as const;
export type Basemap = (typeof BASEMAPS)[number];

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const NASA = '<a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>';
const EUMETSAT = '<a href="https://view.eumetsat.int" target="_blank" rel="noopener">EUMETSAT</a>';
const wms = (layer: string, time: string) => `https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=512&height=512&bbox={bbox-epsg-3857}&time=${time}`;
const goes = (side: string, time: string) => `${GIBS}/GOES-${side}_ABI_GeoColor/default/${time}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`;

/** Yesterday in UTC: the newest day with every orbit finished. */
export const dailyDate = (now = Date.now()) => new Date(now - 24 * 3600_000).toISOString().slice(0, 10);

const raster = (tiles: string, maxzoom: number, attribution: string, extra: object = {}): SourceSpecification =>
  ({ type: 'raster', tiles: [tiles], tileSize: 256, maxzoom, attribution, ...extra }) as SourceSpecification;

/** Which raster layers each basemap shows, bottom to top. */
export const BASEMAP_LAYERS: Record<Basemap, string[]> = {
  satellite: ['esri'],
  live: ['esri', 'clouds-ir', 'goes-west', 'goes-east', 'meteosat'],
  daily: ['viirs'],
  night: ['black-marble'],
};
/** Weather satellites are sharp to about 1 km, so they give way to the detailed picture on the way in. */
const fadeOut = (strength: number) => ['interpolate', ['linear'], ['zoom'], 5.5, strength, 8, 0] as unknown as ExpressionSpecification;

export interface CloudLayer { id: string; key: keyof Imagery; tiles: (time: string) => string; source: Omit<RasterSourceSpecification, 'type' | 'tiles'>; opacity: ExpressionSpecification }

/** Bottom to top. Tiles always name a time; see server/imagery.ts for why. */
export const CLOUD_LAYERS: CloudLayer[] = [
  { id: 'clouds-ir', key: 'clouds', tiles: (time) => wms('mumi:worldcloudmap_ir108', time), source: { tileSize: 512, maxzoom: 6, attribution: EUMETSAT }, opacity: fadeOut(0.6) },
  { id: 'goes-west', key: 'goesWest', tiles: (time) => goes('West', time), source: { tileSize: 256, maxzoom: 7, attribution: NASA, bounds: [-180, -70, -120, 70] }, opacity: fadeOut(1) },
  { id: 'goes-east', key: 'goesEast', tiles: (time) => goes('East', time), source: { tileSize: 256, maxzoom: 7, attribution: NASA, bounds: [-135, -70, -40, 70] }, opacity: fadeOut(1) },
  { id: 'meteosat', key: 'meteosat', tiles: (time) => wms('mtg_fd:rgb_geocolour', time), source: { tileSize: 512, maxzoom: 8, attribution: EUMETSAT, bounds: [-62, -72, 68, 72] }, opacity: fadeOut(1) },
];

const RASTERS = ['esri', 'viirs', 'black-marble'];

export const nameIn = (lang: Lang): ExpressionSpecification => ['coalesce', ['get', `name:${lang}`], ['get', 'name_en'], ['get', 'name']];

const label = (id: string, filter: unknown, extra: { layout?: object; paint?: object; minzoom?: number; maxzoom?: number }, lang: Lang, sourceLayer = 'place'): LayerSpecification => ({
  id, type: 'symbol', source: 'omt', 'source-layer': sourceLayer, filter,
  ...(extra.minzoom !== undefined && { minzoom: extra.minzoom }), ...(extra.maxzoom !== undefined && { maxzoom: extra.maxzoom }),
  layout: { 'text-field': nameIn(lang), 'text-font': ['Noto Sans Regular'], 'text-max-width': 8, ...extra.layout },
  paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(4,12,18,0.85)', 'text-halo-width': 1.3, ...extra.paint },
}) as LayerSpecification;

export const LABEL_LAYERS = ['label-road', 'label-town', 'label-city', 'label-country'];

const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as SourceSpecification;
const byCategory = ['match', ['get', 'category'], ...Object.entries(CATEGORY_COLORS).flat(), '#ffffff'] as unknown as ExpressionSpecification;

export function buildStyle(lang: Lang): StyleSpecification {
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] },
    sources: {
      esri: raster('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 18, 'Imagery: Esri, Vantor, Earthstar Geographics, and the GIS User Community'),
      viirs: raster(`${GIBS}/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${dailyDate()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, 9, NASA),
      'black-marble': raster(`${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`, 8, NASA),
      terrain: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13, encoding: 'terrarium', attribution: 'Terrain: Mapzen, USGS, and others' },
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      countries: { type: 'geojson', data: '/world.json' },
      cameras: empty, news: empty, hazards: empty, flights: empty, recon: empty,
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': '#07131c' } },
      ...RASTERS.map((id) => ({
        id, type: 'raster', source: id, layout: { visibility: BASEMAP_LAYERS.live.includes(id) ? 'visible' : 'none' },
        paint: { 'raster-fade-duration': 200 },
      }) as LayerSpecification),
      { id: 'country-hit', type: 'fill', source: 'countries', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0 } },
      { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11, filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false], paint: { 'line-color': 'rgba(255,255,255,0.45)', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 3] } },
      { id: 'region-line', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 4, filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': 'rgba(255,255,255,0.28)', 'line-width': 0.7 } },
      { id: 'country-line', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': 'rgba(255,255,255,0.62)', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.5] } },
      { id: 'country-selected', type: 'line', source: 'countries', maxzoom: 7, filter: ['==', ['get', 'code'], ''], paint: { 'line-color': '#4cc9dd', 'line-width': 2 } },
      // Cameras: a soft glow under a small core, like street lamps from orbit.
      { id: 'camera-glow', type: 'circle', source: 'cameras', paint: { 'circle-color': '#ffb23e', 'circle-blur': 1, 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.05, 4, 0.12, 9, 0.5], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3.5, 6, 7, 12, 17] } },
      { id: 'camera', type: 'circle', source: 'cameras', paint: { 'circle-color': ['case', ['get', 'live'], '#fff3d0', '#ffcf70'], 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.45, 5, 0.8, 8, 1], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.8, 10, 4.5, 14, 8], 'circle-stroke-color': '#4d2f00', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 1.2] } },
      { id: 'hazard', type: 'circle', source: 'hazards', paint: { 'circle-color': 'rgba(255,92,40,0.25)', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 7, 8, 16], 'circle-stroke-color': '#ff6a35', 'circle-stroke-width': 2 } },
      // From far away only widely reported stories show; the rest appear on the way in.
      ...(['news-far', 'news-near'] as const).map((id) => ({
        id, type: 'circle', source: 'news', ...(id === 'news-far' ? { maxzoom: 3.5, filter: ['>=', ['get', 'outlets'], 4] } : { minzoom: 3.5 }),
        layout: { 'circle-sort-key': ['get', 'outlets'] },
        paint: {
          'circle-color': byCategory, 'circle-stroke-color': 'rgba(4,12,18,0.9)', 'circle-stroke-width': 1.3,
          'circle-radius': ['interpolate', ['linear'], ['ln', ['get', 'outlets']], 0, 3.6, 5, 11],
        },
      }) as unknown as LayerSpecification),
      // Aircraft: a plane pointed along its track; the callsign appears close in.
      { id: 'flight', type: 'symbol', source: 'flights', layout: { 'icon-image': ['case', ['get', 'ground'], 'plane-ground', 'plane'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 9, 0.85, 13, 1.1], 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'altitude'] } },
      { id: 'flight-label', type: 'symbol', source: 'flights', minzoom: 7.5, layout: { 'text-field': ['get', 'callsign'], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#bfeef6', 'text-halo-color': 'rgba(4,8,12,0.9)', 'text-halo-width': 1.2 } },
      // The host from the last lookup.
      { id: 'recon-ring', type: 'circle', source: 'recon', paint: { 'circle-color': 'rgba(76,201,221,0.12)', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 10, 12, 26], 'circle-stroke-color': '#4cc9dd', 'circle-stroke-width': 1.5 } },
      { id: 'recon-dot', type: 'circle', source: 'recon', paint: { 'circle-color': '#4cc9dd', 'circle-radius': 4, 'circle-stroke-color': '#04080c', 'circle-stroke-width': 1.5 } },
      { id: 'recon-label', type: 'symbol', source: 'recon', layout: { 'text-field': ['get', 'ip'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.6], 'text-anchor': 'top' }, paint: { 'text-color': '#e4edf1', 'text-halo-color': 'rgba(4,8,12,0.95)', 'text-halo-width': 1.4 } },
      label('label-road', ['has', 'name'], { minzoom: 13, layout: { 'symbol-placement': 'line', 'text-size': 11 } }, lang, 'transportation_name'),
      label('label-town', ['match', ['get', 'class'], ['town', 'village', 'suburb'], true, false], { minzoom: 9, layout: { 'text-size': 12 } }, lang),
      label('label-city', ['==', ['get', 'class'], 'city'], { minzoom: 3.6, layout: { 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 10, 16], 'symbol-sort-key': ['get', 'rank'] } }, lang),
      label('label-country', ['==', ['get', 'class'], 'country'], { maxzoom: 8, layout: { 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, ['case', ['<=', ['get', 'rank'], 2], 12, 10], 6, 17], 'symbol-sort-key': ['get', 'rank'], 'text-padding': 6 } }, lang),
    ],
  };
}
