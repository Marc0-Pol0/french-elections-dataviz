# French Elections Visualization

Interactive D3.js visualization of French presidential and legislative elections from 2002 to 2022, from the national level down to each of France's ~35,000 communes.

**[Live demo](https://marc0-pol0.github.io/french-elections-dataviz/)**

![Presidential elections page: ratio map, department drill-down and margin map](docs/demo-presidential.gif)

*The demo GIFs were recorded in 2023 with the original French interface. The live demo is in English.*

## Context

- **Course:** INF552 Data Visualization, École Polytechnique, fall 2023 (final project).
- **Team:** two-person project with Thomas Batique. We worked jointly on both pages and on the data preprocessing.
- **What is ours:** the visualizations, the interaction design, the data preprocessing and the hemicycle layout generator. The page skeleton (a `ctx` state object and a `createViz()` entry point) follows the course's lab template.
- **Libraries and data:** [D3.js v7](https://d3js.org/) (vendored in `js/vendor/`). Election results come from data.gouv.fr's [aggregated election data](https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/) (Licence Ouverte). Department and commune boundaries come from [france-geojson](https://github.com/gregoiredavid/france-geojson) (Grégoire David, Philippe Carle, Jean-Marie Leroux), built from IGN Admin Express and INSEE data. Party and parliamentary-group information was collected from Wikipedia (scraping plus manual extraction). Party colors come from the Assemblée nationale and the Ministère de l'Intérieur, and from Wikipedia for the two parties that no longer exist (MPF, MNR). Candidate photos come from Wikimedia Commons and are credited in [`img/candidates/CREDITS.md`](img/candidates/CREDITS.md).
- **Added for publication (2026):** the original preprocessing scripts were lost, so [`scripts/build_data.py`](scripts/build_data.py) rebuilds the data from the current data.gouv.fr release. The site now loads one election at a time and is deployed to GitHub Pages, and the interface was translated from French to English.
- The full write-up is in [`docs/report.pdf`](docs/report.pdf).

## What it does

A landing page leads to two linked pages.

**Presidential elections (2002–2022, both rounds).** You choose an election and a turnout ratio (for example abstentions / registered voters, or invalid votes / voters). Six coordinated views update together:

1. **Ratio map by department.** A choropleth of the selected ratio, with a legend and hover values.
2. **Commune drill-down.** Clicking a department redraws it with its own projection, showing every commune.
3. **Second-round margin map.** A diverging scale between the two round-2 finalists. Hovering a department shows a small bar tooltip with each candidate's share.
4. **Candidate bar chart.** National totals by default. It re-aggregates to the department or commune you click.
5. **Candidate card.** Clicking a bar shows the candidate's photo, party, political position and ideologies.
6. **Candidate vote map.** The selected candidate's votes in each department.

**Legislative elections (12th to 16th legislatures, 2002–2024).** A ratio map by department for each round, next to a 577-seat hemicycle of the National Assembly. Seats are colored by parliamentary group and ordered from left to right. Hovering a seat shows the group's name, seat count, position and ideologies.

Blank votes were counted together with invalid votes before 2014, so the blank-vote ratios are available from 2014 onwards.

![Legislative elections page: hemicycle transition between legislatures](docs/demo-legislative.gif)

## Technical highlights

- **Scaling the data down for the browser.** The source records results per polling station: 64,000 to 70,000 of them per election, and 2.4 GB of CSV for the candidate results alone. [`scripts/build_data.py`](scripts/build_data.py) aggregates them to commune level with DuckDB and writes one JSON file per presidential election, keyed by commune code. The page fetches only the election being viewed and aggregates any department, or the whole country, on the fly.
- **Adaptive per-department projection.** Each drill-down builds a dedicated Albers projection. Its center is the department's centroid, and its scale is derived from the department's geographic bounding box, with manual adjustments for special cases such as Corsica. Departments of very different sizes therefore all fill the panel.
- **Linked, multi-scale views.** One shared state (selected election, ratio, department and commune) drives all six presidential views. Every click or dropdown change re-renders the affected views consistently.
- **Generated hemicycle layout.** [`scripts/seats.py`](scripts/seats.py) places 577 seats on 10 concentric arcs with near-constant spacing. It then sorts them by angle, so that groups fill the chamber from left to right as in the real Assembly. When you switch legislatures, the color transition is staggered seat by seat along the arc.
- **Consistent party colors.** Candidates keep their party's color in the bar chart, the margin map and the candidate map, so the same political family keeps the same color across views and elections.
- **Reproducible deployment.** A GitHub Actions workflow ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) rebuilds the data from data.gouv.fr on every push and deploys the site to GitHub Pages, so the generated data (about 190 MB) never enters the repository.

## Getting started

The quickest way is the [live demo](https://marc0-pol0.github.io/french-elections-dataviz/).

To run it locally, build the election data (this downloads about 230 MB from data.gouv.fr and takes about a minute), then serve the repository root with any HTTP server:

```bash
pip install -r requirements.txt
python3 scripts/build_data.py
python3 -m http.server 8000
# then open http://localhost:8000
```

`build_data.py` only needs `duckdb`; `numpy` and `matplotlib` are for regenerating the hemicycle seat positions with `python3 scripts/seats.py`.

## Results

These screenshots from the report show the original French interface and the 2023 release of the data.

**Ratio map and commune drill-down.** Ratio of invalid votes to registered voters, 2022 presidential election round 2, with the Marne department broken down by commune.

![Ratio map and department drill-down](docs/figures/ratio-map-and-department.png)

| Margin map (2007, round 2) | Legislative ratio map (2022, round 2) |
| --- | --- |
| ![Margin map](docs/figures/margin-map.png) | ![Legislative ratio map](docs/figures/legislative-ratio-map.png) |

**Candidate bar chart.** National vote totals, 2007 presidential election round 1.

![Bar chart](docs/figures/bar-chart.png)

**Candidate card and vote map.** Clicking a candidate shows their party information and their votes by department.

![Candidate card and vote map](docs/figures/candidate-card.png)

**National Assembly hemicycle.** The 16th legislature (2022), with the details of a hovered group.

![Hemicycle](docs/figures/hemicycle.png)

![Bar chart and candidate drill-down](docs/demo-candidate.gif)

## Repository structure

```
├── index.html                 Landing page (choose an election type)
├── presidential.html          Presidential elections page
├── legislative.html           Legislative elections page
├── js/
│   ├── presidential.js        Six linked views for presidential elections
│   ├── legislative.js         Ratio map and hemicycle for legislative elections
│   └── vendor/d3.v7.min.js    D3.js v7
├── data/
│   ├── contour-des-departements.geojson, contour-des-communes.geojson
│   ├── parties.json, candidate_parties.json        Party info and candidate → party mapping
│   ├── parliamentary_groups.json, legislatures.json  Group info and seats per legislature
│   ├── seats.json             Hemicycle seat positions (generated by scripts/seats.py)
│   └── presidential/, legi_communes.json            Election results (generated by scripts/build_data.py)
├── img/candidates/            Candidate photos and their credits
├── scripts/
│   ├── build_data.py          Downloads and aggregates the election results
│   └── seats.py               Hemicycle layout generator
├── .github/workflows/pages.yml  Builds the data and deploys to GitHub Pages
└── docs/                      Report, figures and demo GIFs
```
