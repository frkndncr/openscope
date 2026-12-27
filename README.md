# OpenScope

A live picture of the world for OSINT work: news by country, public CCTV networks, and natural hazards on a
3D globe. No accounts and no API keys. The interface is in English and Turkish.

![OpenScope showing news on the left, the globe in the middle, and live cameras on the right](docs/screenshot.png)

## What it does

- **News** from about 25 outlets and official bodies, sorted into politics, military, intelligence, cyber,
  health, disaster, and economy, and linked to the countries each story names.
- **Corroboration at a glance.** Reports of the same story are grouped, so you can see how many outlets carry
  it. Every outlet is marked as independent, public, state-funded, or official.
- **More than 3,000 public cameras** in London, Finland, Hong Kong, Iceland, New Zealand, and Singapore. Each one
  is a light on the globe. Click a light to watch it.
- **Hazards** from USGS, GDACS, and NASA EONET.

OpenScope does not fact-check. Categories and countries come from keyword rules and are sometimes wrong. Several
outlets carrying a story may all be relying on the same wire report. Open the original before you rely on it.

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

OpenScope has no login or rate limiting. Put it behind a reverse proxy before you expose it to the internet.

## Develop

Run `npm run dev:api` and `npm run dev:web` in two terminals. `npm test` runs the tests.

| To add           | Edit                                       |
| ---------------- | ------------------------------------------ |
| A news outlet    | [`server/feeds.ts`](server/feeds.ts)       |
| A camera network | [`server/cameras.ts`](server/cameras.ts)   |
| A hazard source  | [`server/events.ts`](server/events.ts)     |
| Category words   | [`server/classify.ts`](server/classify.ts) |

## Which cameras are allowed

Only cameras that a public authority itself publishes for reuse. Pull requests that add private, leaked, or
unsecured cameras, or that identify or track people, will be declined.

The server fetches pictures on the viewer's behalf, so camera operators do not see visitors' IP addresses. It
accepts camera IDs only, never URLs, and records nothing.

## Data credits

Cameras: [Transport for London](https://tfl.gov.uk/info-for/open-data-users/) (powered by TfL Open Data),
[Fintraffic / digitraffic.fi](https://www.digitraffic.fi/en/) (CC BY 4.0),
[Hong Kong Transport Department](https://data.gov.hk), [NZ Transport Agency Waka Kotahi](https://www.nzta.govt.nz),
[Vegagerðin](https://www.vegagerdin.is), and [Singapore LTA](https://data.gov.sg).
Hazards: USGS, GDACS, and NASA EONET. Map: Natural Earth.
Headlines and pictures belong to their publishers, whose own terms apply.

## License

The code is under the [MIT License](LICENSE).
