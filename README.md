# Berkira: cyber risk in ringgit

> *Berkira* (Malay): to calculate, to count the cost.

**Live demo:** https://berkira.sme-compliance-toolkit.workers.dev (runs entirely in your browser, no data leaves the page)

Berkira turns cyber risk into money. Instead of a red/amber/green heatmap, it answers the questions a business owner or board actually asks:

- *How much could ransomware cost us this year?*
- *How bad is a 1-in-20 bad year?*
- *If we spend RM15,000 on backups, how much risk do we buy down?*

It uses a FAIR-style model (Factor Analysis of Information Risk) with Monte Carlo simulation. It simulates thousands of possible years and reports the full spread of losses, not one guessed number.

```
$ npm run run:example
Ransomware on the main office PC (illustrative)  (10,000 simulated years, seed 20261130)
  Expected annual loss   RM 43,017   (analytic RM 43,831)
  Chance of any loss     34.6% of years
  Median year            RM 0
  1-in-10 bad year (P90) RM 129,970
  1-in-20 bad year (P95) RM 210,989
  1-in-100 year (P99)    RM 471,707
```
*(The numbers above are illustrative test inputs, not benchmarks.)*

## Why trust the numbers

| Check | How |
|---|---|
| Distributions are correct | Unit tests compare PERT, lognormal, Beta, Poisson and normal draws against their textbook means and variances |
| Simulation matches the maths | The simulated mean is tested against the expected annual loss worked out directly from the formula |
| Independent second implementation | `tools/crosscheck.py` rebuilds the model in numpy with no shared code and checks that both agree on the mean, P90, P95 and P99 |
| Reproducible | Every run is seeded, so the same inputs and seed always give the same report |

## Quick start

```bash
npm test                    # 55 tests (engine, sourcing, controls, ROI, dashboard), no dependencies
npm run dev                 # build the dashboard into dist/ and open http://localhost:8787
npm run run:example         # simulate the illustrative example
npm run run:all             # summary table of the five sourced scenarios
npm run roi                 # before/after and ROSI for each company's recommended controls
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
npm run crosscheck          # JS vs numpy agreement report (example)
npm run crosscheck:all      # cross-check every scenario, before and after controls
```

Requires Node 20+ (Python 3.10+ for the cross-check only).

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1. Engine | FAIR model, distributions, Monte Carlo, stats, tests, numpy cross-check | ✅ Done |
| 2. Scenarios | Five Malaysian SME scenarios (ransomware, BEC, PDPA breach, POS outage, lost laptop), every number sourced or labelled an assumption, enforced by tests | ✅ Done |
| 3. Controls & ROI | 11 controls with sourced costs and effects, paired before/after simulation, ROSI and payback per company, numpy cross-check of treated runs | ✅ Done |
| 4. Dashboard | Browser app: risk register, loss exceedance curve before/after, live control picker with ROSI, printable executive report. No server, strict CSP | ✅ Done ([live](https://berkira.sme-compliance-toolkit.workers.dev)) |
| 5. Integrations | Inputs from PhishGuard (click rates), SME Compliance Toolkit (gaps), Home SOC Lab (incidents) | ⏳ |

## Scenarios

Five fictional businesses from the SME Compliance Toolkit case studies, one threat each (10,000 simulated years, seed 20261130):

| Scenario | Company | Expected annual loss | 1-in-20 bad year (P95) |
|---|---|---|---|
| Ransomware on the office NAS | Accounting firm, 12 staff | RM 37,134 | RM 249,935 |
| Patient data breach under the PDPA | GP clinic, 9 staff | RM 21,058 | RM 104,447 |
| Lost or stolen laptop with student data | Tuition centre, 8 staff | RM 4,540 | RM 37,122 |
| Fake supplier invoice (BEC) | Online shop, 4 staff | RM 4,222 | RM 29,916 |
| POS and payments outage | Cafe, 6 staff | RM 3,047 | RM 8,306 |

Each input has a `basis`: a cited source (publisher, title, year, URL, date checked) or an assumption with its reason. PDPA penalties are taken from JPDP's official reprint of Act 709. See [data/sources.md](data/sources.md) for every source and the weak spots.

## Dashboard

`npm run dev` builds a static site into `dist/` and serves it locally. It opens on a homepage that explains in plain language what Berkira is, how to use it in four steps and what it is for, with an "Explore the dashboard" button. Dashboard deep links (`#/overview`, `#/scenario/<id>`, ...) skip the homepage. The pages:

- **Risk register:** all five companies, their expected loss and 1-in-20 year, the recommended controls and the return on them
- **Scenario & curve:** a loss exceedance curve before and after controls, plus every input with its source or assumption
- **Controls & ROI:** tick controls on and off and the numbers update in the browser, with each control's return on its own
- **Executive report:** a one-page summary in plain sentences, ready to print or save as PDF

It runs the same tested engine in the browser (20,000 paired years per view). There is no server or tracking, and nothing leaves the page. The content security policy allows only the site's own scripts and styles, and the DOM is built from text nodes only (no `innerHTML`).

## What the controls are worth

The recommended control set for each company, from `npm run roi` (100,000 paired years, seed 20261130). All figures in RM a year.

| Company | Controls | Cost | Expected loss before → after | 1-in-20 year before → after | ROSI |
|---|---|---|---|---|---|
| Accounting firm | MFA + close exposed services + offline backups | 3,672 | 38,325 → 8,538 | 254,716 → 29,344 | 7.1× |
| GP clinic | MFA + close exposed services + network hygiene | 2,509 | 23,964 → 5,770 | 114,031 → 0 | 6.3× |
| Tuition centre | Full-disk encryption | 517 | 4,572 → 1,227 | 36,943 → 2,881 | 5.5× |
| Online shop | Payment call-back rule + MFA | 1,400 | 4,074 → 626 | 29,275 → 0 | 1.5× |
| Cafe | Backup internet/UPS + network hygiene | 1,086 | 2,991 → 650 | 8,131 → 2,631 | 1.2× |

ROSI = (risk reduction − cost) ÷ cost. A P95 of 0 after means that, with the controls, fewer than 1 year in 20 has any loss at all. The "before" figures differ slightly from the Scenarios table above, because this table uses a paired sampler and more simulated years (see [ADR 0003](docs/adr/0003-controls-and-paired-comparison.md)). Ranked on their own, MFA, closing exposed services and backups come out on top. Annual phishing training and cyber insurance rank near the bottom, because the evidence for training is weak and the insurance premium is an unverified placeholder.

## Docs

- [Methodology](docs/methodology.md): the model in plain language
- [Sources](data/sources.md): every public source and what it was used for
- [Controls](data/controls/) and [plans](data/plans/): costs, effects and the recommended set per company
- [Architecture decisions](docs/adr/)

## Scope and honesty

- The companies are fictional. Benchmark figures will always carry a source, and assumptions are labelled as assumptions.
- FAIR is an open standard maintained by The Open Group. This project describes the approach in its own words and is not affiliated with or certified by The Open Group or the FAIR Institute.
- The output is decision support, not a guarantee, and not financial or legal advice.

## Licence

MIT
