# ARCHANGEL: Most Wanted Intelligence Platform

## Introduction

**ARCHANGEL** is an intelligence-style web application for exploring and analyzing global most wanted and crime/security data.

The app combines:

- Live API intelligence (FBI, Interpol, World Bank, HDX HAPI, Worldfactbook.io)
- Cached bulk datasets (OpenSanctions, selected API snapshots)
- Curated static UNODC datasets converted into local JSON caches

It is designed for fast country-level exploration, subject search, dossier workflows, and broader geopolitical/security context analysis.

## UI

Main screenshots from the app:

![Ghost View](./imgs/ghost-view.png)
![Sentinel View](./imgs/sentinel-view.png)
![Wraith View](./imgs/wraith-view.png)
![Oracle View](./imgs/oracle-view.png)

#### Mobile Views

![Mobile Ghost View](./imgs/mobile-views.png)

#### Walkthrough

Walkthough of the app is available [here](https://youtu.be/ucXj0FG8iSY).

## Views

### Ghost

Home intelligence dashboard with:

- Global surveillance map with latest subject markers
- Live source count cards
- Latest Intelligence feed
- Data Stream panel

### Sentinel

Search and filtering interface for subjects across integrated sources.

Includes:

- Source toggles
- Text and attribute filters
- Result status messaging for partial/limited API windows
- Navigation to **Wraith** dossiers

### Wraith

Subject dossier view with:

- Identity and case-level details
- Source-specific detail rendering
- Country Context with National Intelligence metrics
- Open in **Oracle** transition with selected country state

### Oracle

Country-level analytics and intelligence exploration view.

Includes:

- Dual-map intelligence panel
- Indicators and Security Situation
- Most Wanted Intelligence (cards/charts/tables)
- Intentional Homicide analytics
- Drug Use and Crimes
- Sexual and Violent Crimes
- Corruption and Other Crimes
- Access to Justice
- Trafficking

## Technologies Used

- Node.js
- Express
- Vite
- Vanilla JavaScript (ES Modules)
- CSS (responsive layout, mobile and tablet tuning)
- MapLibre ecosystem with geogrid-maplibre-gl
- CSV processing with csv-parse
- HTML parsing with Cheerio

## Installation

1. Install Node.js (recommended current LTS).
2. Clone this repository.
3. Install dependencies from the project root:

```bash
   npm install
```

Optional:

- Add a .env file if you want to override defaults such as PORT or client origin settings.

## Running the App

Development mode (server + client):

```bash
npm run dev
```

Notes:

- predev starts the data orchestrator in the background.
- Server runs on port 3001 by default.
- Client runs through Vite (default 5173).

Production-style local run:

```bash
npm run build
npm run start
```

## Updating the Data

ARCHANGEL uses a mixed strategy: automated non-static cache refresh plus static CSV conversions.

### 1) Automated non-static refresh (orchestrator)

Run standard refresh:

```bash
npm run fetch-data
```

Force refresh all non-static sources:

```bash
npm run fetch-data:force
```

Current orchestrator coverage and target frequencies:

- fbi: every 24h
- interpol: every 24h
- worldbank: every 30d
- cpi: every 30d
- opensanctions: every 7d
- scraped (Europol/USSS): every 48h

Refresh stamps are tracked in:

- src/server/data/last-update.json

### 2) Individual non-static refresh scripts

You can also run source-specific refreshes:

```bash
npm run fetch-fbi
npm run fetch-interpol
npm run fetch-worldbank
npm run fetch-cpi
npm run fetch-opensanctions
npm run fetch-scraped
```

### 3) Static UNODC and derived cache builds

Crime stats:

```bash
npm run convert-crime-data
```

Drug stats:

```bash
npm run convert-drug-data
```

Drug prevalence national-level data:

```bash
npm run convert-drug-prevalence-national
```

Trafficking stats:

```bash
npm run convert-trafficking-data
```

### 4) Data location

Cache and converted data files are stored centrally in:

- src/server/data

Static CSV source files are stored in:

- static-data/crime-data
- static-data/crime-data/prevalence
- static-data/countries

## Folder Structure

High-level project structure:

- src
  - client
    - views (Ghost, Sentinel, Wraith, Oracle)
    - components, services, styles, assets
  - server
    - routes (API proxy and data endpoints)
    - data (cache and converted JSON files)
- scripts
  - API/bulk fetch scripts
  - CSV-to-JSON conversion scripts
  - orchestrator (update-data.mjs)
- static-data
  - crime-data (UNODC and related source CSV files)
  - countries (country mapping tables)
- imgs
  - README and UI screenshots
- notes
  - supplementary working notes, examples, references
- freezer
  - archived/supporting experiments and data projects

## Relevant Data Source Links

### FBI Most Wanted API

- [FBI Most Wanted](https://www.fbi.gov/wanted)
- [FBI Most Wanted API](https://api.fbi.gov/docs#/)

### Interpol Notices API

- [Interpol Notices](https://www.interpol.int/How-we-work/Notices)
- [Interpol Notices API](https://interpol.api.bund.dev/)

### Europol Most Wanted

- [Europol Most Wanted](https://eumostwanted.eu/)

### US Secret Service Most Wanted

- [US Secret Service Most Wanted](https://www.secretservice.gov/investigations/mostwanted)

### UNODC (UN Office on Drugs and Crime) Static Data

- [UNODC](https://www.unodc.org/)
- [UNODC Data Portal](https://data.unodc.org/)

### World Bank and Related Endpoints

- [World Bank](https://www.worldbank.org/ext/en/home)
- [World Bank WDI API](https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures)
- [World Bank Data360 API](https://data360.worldbank.org/en/api#/)
- [UCDP API](https://ucdp.uu.se/apidocs/)
- [ACLED API](https://acleddata.com/acled-api-documentation)

### Our World in Data (Transparency International CPI)

- [Our World in Data](https://ourworldindata.org/)
- [CPI Data](https://ourworldindata.org/grapher/ti-corruption-perception-index)
- [Transparency International](https://www.transparency.org/en/)

### HDX HAPI

- [Centre for Humanitarian Data](https://centre.humdata.org/)
- [HDX](https://data.humdata.org/)
- [HDX HAPI Docs](https://hapi.humdata.org/docs)
- [UN-OCHA GitHub](https://github.com/OCHA-DAP)

### Worldfactbook.io API

- [World Factbook](https://worldfactbook.io/)
- [Worldfactbook.io API Docs](https://worldfactbook.io/api-docs/)
- [CIA Factbook Archive API](https://worldfactbookarchive.org/api)

### OpenSanctions Bulk Data

- [Warrants and Criminal Entities](https://www.opensanctions.org/datasets/crime/)
- [Europe Most Wanted Fugitives](https://www.opensanctions.org/datasets/eu_europol_wanted/)
- [US Secret Service Most Wanted Fugitives](https://www.opensanctions.org/datasets/us_ss_wanted/)

### Other Relevant Links

- [FBI Crime Data Explorer](https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/home)
- [US DEA Most Wanted Fugitives](https://www.dea.gov/fugitives/all)
- [US Marshals Most Wanted](https://www.usmarshals.gov/what-we-do/fugitive-investigations/15-most-wanted-fugitive#main)
- [ICC Warrants](https://www.icc-cpi.int/taxonomy/term/672)
- [Follow The Money](https://followthemoney.tech)
- [Criminality Score](https://ocindex.net/)
- [InSight Crime](https://insightcrime.org/)
- [The Marshall Project](https://www.themarshallproject.org/)
- [Crimeometer API](https://www.crimeometer.com/)
- [Geogrid MapLibre plugin](https://github.com/falseinput/geogrid-maplibre-gl)

## Future Improvements

- Add durable external cache storage for serverless deployment (MongoDB, Postgres, Redis, or object-storage-backed strategy).
- Introduce cache observability (freshness dashboard, source-level health, refresh metrics).
- Expand enriched analytics for Interpol and other sources where API limitations exist.
- Add more source adapters with failure-isolated modules.
- Add end-to-end smoke tests for key UI workflows and data regressions.
- Improve mobile chart ergonomics and advanced drilldowns for long-tail datasets.
- Add deployment documentation and environment presets for cloud/serverless targets.

## Notes

- Current cache strategy is file-based and local-first.
- For deployment, a managed external cache/persistence layer is recommended as a next step.

## License

Private project.

Not licensed for public use or distribution.
