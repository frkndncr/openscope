# OpenScope

A live picture of the world for OSINT work: news from every country, tens of thousands of public CCTV cameras,
and natural hazards on a satellite globe. No accounts and no API keys. The interface is in English and Turkish.

![OpenScope showing news on the left, a live satellite globe in the middle, and cameras on the right](docs/screenshot.png)

## What it does

- **A satellite globe that shows now.** Weather satellites show the clouds, with the time each picture was taken
  on screen. Zoom in for high-resolution imagery down to street level. You can also switch to a daily picture of
  the whole Earth, night lights, rain radar, and 3D terrain.
- **The newest satellite photo of any place.** One button finds the latest clear Sentinel-2 pass over the map
  centre at 10 m detail, with its date and cloud cover. That is days ago in dry places and can be months ago in
  cloudy ones.
- **News from around the world.** About 50 chosen outlets and official bodies, plus the whole world press in more
  than 60 languages through GDELT, updated every 15 minutes: well over 100,000 stories a day. Stories are sorted into
  politics, military, intelligence, cyber, health, disaster, economy, and general, and pinned to the city they are
  about where it is known.
- **Keyword search.** Every word must appear, `"a quoted phrase"` must appear as written, and `-word` leaves a word
  out. Words match from their start in any language, and matches are highlighted.
- **Corroboration at a glance.** Reports of the same story in one language are grouped, so you can see how many
  outlets carry it. Known outlets are marked as independent, public, state-funded, or official.
- **About 28,500 public cameras** from 33 networks in 12 countries and territories, about 1,500 of them live video.
  Zoom in and the camera wall follows the map.
- **Hazards** from USGS, GDACS, and NASA EONET, and US State Department travel advice for each country.
- **Live flights** on the map from the OpenSky Network, with community ADS-B as a fallback. No key.
- **Host intelligence (optional).** With a Shodan API key, look up any public IP or domain — open ports,
  services, banners, location, and known vulnerabilities — and see a country's exposed-service statistics.
  The key stays on the server; the browser never sees it.

OpenScope does not fact-check. Categories, countries, and places are worked out by software and are sometimes
wrong. Several outlets carrying a story may all be relying on the same wire report. Open the original before you
rely on it.

## Run it

With Docker:

```sh
docker compose up --build
```

With Node.js 22.18 or newer:

```sh
npm ci
npm run build
npm start
```

Then open <http://localhost:8787>.

| Variable | Default     | Purpose                                             |
| -------- | ----------- | --------------------------------------------------- |
| `PORT`   | `8787`      | Port to listen on                                   |
| `HOST`   | `127.0.0.1` | Set to `0.0.0.0` to accept connections from outside |
| `DATA_DIR` | `./data`  | Where the SQLite database is kept. Safe to delete   |
| `SHODAN_API_KEY` | _(none)_ | Optional. Turns on host intelligence and exposed-service stats. See `.env.example` |

OpenScope has no login or rate limiting. Put it behind a reverse proxy before you expose it to the internet.

## Develop

Run `npm run dev:api` and `npm run dev:web` in two terminals. `npm test` runs the tests.
`npm run check:cameras` loads every camera network and tests sample pictures from each.

| To add           | Edit                                       |
| ---------------- | ------------------------------------------ |
| A news outlet    | [`server/feeds.ts`](server/feeds.ts)       |
| A camera network | [`server/cameras/networks.ts`](server/cameras/networks.ts) |
| A 511 road site  | [`server/cameras/platform511.ts`](server/cameras/platform511.ts) |
| A hazard source  | [`server/events.ts`](server/events.ts)     |
| Category words   | [`server/classify.ts`](server/classify.ts) |

## Which cameras are allowed

Only cameras that a public authority itself publishes, without going around keys or stream protection. Pull requests that add private, leaked, or
unsecured cameras, or that identify or track people, will be declined.

The server fetches still pictures on the viewer's behalf, so camera operators do not see visitors' IP addresses. It
accepts camera IDs only, never URLs, and saves no pictures. Live video, map tiles, and satellite photos go straight
from their operators to the browser, so those operators do see the visitor's IP address.

## Data credits and terms

**Cameras.** United Kingdom: Transport for London (powered by TfL Open Data). Finland: Fintraffic / digitraffic.fi
(CC BY 4.0). Norway: Statens vegvesen. Iceland: Vegagerðin. Lithuania: Via Lietuva. Spain: DGT, Servei Català de
Trànsit. Japan: MLIT river cameras. Hong Kong: Transport Department. Singapore: LTA. New Zealand: NZTA Waka Kotahi.
Canada: DriveBC, City of Toronto, and the 511 services of Ontario, Alberta, Nova Scotia, and Saskatchewan. United
States: USGS, the transport departments of Washington, Illinois, Oregon, and Delaware, the cities of Austin and
Seattle, and the 511 services of Georgia, Pennsylvania, Nevada, Arizona, Idaho, New England, Connecticut,
Louisiana, and Alaska.

The terms of most 511 sites have not been reviewed one by one. Check them before you run a public or commercial copy.

**Imagery and map.** Esri World Imagery, NASA GIBS, EUMETSAT, NOAA GOES, Copernicus Sentinel-2 through Element 84
Earth Search, RainViewer, Mapzen terrain tiles, OpenFreeMap, OpenMapTiles, OpenStreetMap contributors, and Natural
Earth. Esri's tiles work without a key, but Esri's own terms apply; get an Esri account for a public or commercial copy.

**Flights, hosts, news, and hazards.** [OpenSky Network](https://opensky-network.org) and [adsb.lol](https://adsb.lol) for aircraft; [Shodan](https://www.shodan.io) for host intelligence (optional); [The GDELT Project](https://www.gdeltproject.org), USGS, GDACS, and NASA EONET.

**Code and lists.** The Japanese and Oregon camera lists are adapted from
[gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view) (MIT).

Headlines and pictures belong to their publishers, whose own terms apply.

## License

The code is under the [MIT License](LICENSE).
