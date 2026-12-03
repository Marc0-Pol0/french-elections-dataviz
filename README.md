# French Elections Visualization

Interactive D3.js visualization of French presidential and legislative elections from 2002 to 2022, from the national level down to each of France's ~35,000 communes.

![Presidential elections page: ratio map, department drill-down and margin map](docs/demo-presidential.gif)

## Context

- **Course:** INF552 Data Visualization, École Polytechnique, fall 2023 (final project).
- **Team:** two-person project with Thomas Batique. We worked jointly on both pages and on the data preprocessing.
- **What is ours:** the visualizations, the interaction design, the data preprocessing and the hemicycle layout generator. The page skeleton (a `ctx` state object and a `createViz()` entry point) follows the course's lab template.
- **Libraries and data:** [D3.js v7](https://d3js.org/) (vendored in `js/vendor/`). Election results come from data.gouv.fr's aggregated election data, department and commune boundaries from [france-geojson](https://github.com/gregoiredavid/france-geojson) (Grégoire David, Philippe Carle, Jean-Marie Leroux). Party and parliamentary-group information was collected from Wikipedia (scraping plus manual extraction), and party colors from the Assemblée nationale and the Ministère de l'Intérieur.
- The full write-up is in [`docs/report.pdf`](docs/report.pdf). The interface was translated from French to English when the project was published. The screenshots and GIFs show the original French interface.

## What it does

A landing page leads to two linked pages.

**Presidential elections (2002–2022, both rounds).** You choose an election and a turnout ratio (for example abstentions / registered voters, or invalid votes / voters). Six coordinated views update together:

1. **Ratio map by department.** A choropleth of the selected ratio, with a legend and hover values.
2. **Commune drill-down.** Clicking a department redraws it with its own projection, showing every commune.
3. **Second-round margin map.** A diverging scale between the two round-2 finalists. Hovering a department shows a small bar tooltip with each candidate's share.
4. **Candidate bar chart.** National totals by default. It re-aggregates to the department or commune you click.
5. **Candidate card.** Clicking a bar shows the candidate's photo, party, political position and ideologies.
6. **Candidate vote map.** The selected candidate's votes in each department.

**Legislative elections (12th to 16th legislatures, 2002–2027).** A ratio map by department for each round, next to a 577-seat hemicycle of the National Assembly. Seats are colored by parliamentary group and ordered from left to right. Hovering a seat shows the group's name, seat count, position and ideologies.

Blank votes were counted together with invalid votes before 2014, so blank-vote ratios are only meaningful for elections from 2014 onwards.

![Legislative elections page: hemicycle transition between legislatures](docs/demo-legislative.gif)

## Technical highlights

- **Scaling the data down for the browser.** The raw data.gouv.fr files record results per polling station: 1.9 GB for candidate results and 300 MB for general results. We aggregated them to commune level in Python, cutting them to 450 MB and 140 MB. We then converted them to JSON keyed by commune code, so the browser can aggregate any department or the whole country on the fly.
- **Adaptive per-department projection.** Each drill-down builds a dedicated Albers projection. Its center is the department's centroid, and its scale is derived from the department's geographic bounding box, with manual adjustments for special cases such as Corsica. Departments of very different sizes therefore all fill the panel.
- **Linked, multi-scale views.** One shared state (selected election, ratio, department and commune) drives all six presidential views. Every click or dropdown change re-renders the affected views consistently.
- **Generated hemicycle layout.** [`scripts/seats.py`](scripts/seats.py) places 577 seats on 10 concentric arcs with near-constant spacing. It then sorts them by angle, so that groups fill the chamber from left to right as in the real Assembly. When you switch legislatures, the color transition is staggered seat by seat along the arc.
- **Consistent party colors.** Candidates use the Ministère de l'Intérieur party colors in the bar chart, the margin map and the candidate map, so the same political family keeps the same color across views and elections.

## Getting started

The site is static. Serve the repository root with any HTTP server and open it in a browser:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

**Missing processed data.** The pages need three processed election files that are not included in this repository. The original files and the preprocessing scripts that built them from data.gouv.fr's aggregated results are no longer available. Without these files the pages load but draw nothing. To run the site, place the files in `data/` with this structure:

| File | Used by | Structure |
| --- | --- | --- |
| `general_infos_par_communes.json` | presidential | `{commune_code: {"elections": {"2022_pres_t2": {"inscrits", "abstentions", "votants", "blancs", "nuls", "exprimes"}, ...}}}` |
| `listes_candidats_par_communes.json` | presidential | `{commune_code: {"elections": {"2022_pres_t2": [{"nom", "prenom", "voix"}, ...], ...}}}` |
| `legi_communes.json` | legislative | Same structure as the first file, with keys such as `"2022_legi_t1"` |

Election keys follow the pattern `<year>_pres_t<round>` or `<year>_legi_t<round>`. The French field names are registered voters, abstentions, voters, blank, invalid and valid votes, and candidate last name, first name and votes.

To regenerate the hemicycle seat positions (requires `numpy` and `matplotlib`), run `python3 scripts/seats.py`.

## Results

These screenshots from the report show the original French interface.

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
│   └── seats.json             Hemicycle seat positions (generated by scripts/seats.py)
├── img/candidates/            Candidate photos used in the candidate card
├── scripts/seats.py           Hemicycle layout generator
└── docs/                      Report, figures and demo GIFs
```
