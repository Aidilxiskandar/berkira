# Methodology

Berkira follows the structure of FAIR (Factor Analysis of Information Risk), described here in our own words.

## 1. Risk is frequency times magnitude, under uncertainty

A *loss event* is something that costs the business money: a ransomware infection, a misdirected payment, a leaked customer list. For each scenario we estimate two things:

1. **How often loss events happen**: Loss Event Frequency (LEF), in events per year.
2. **How much each one costs**: Loss Magnitude, in RM.

We give neither as a single number. Each is a **range**, because honest estimates are uncertain.

## 2. Frequency

LEF can be given directly, or built from two parts:

| Input | Meaning | Example |
|---|---|---|
| Threat Event Frequency (TEF) | How many times a year a threat actor tries | 4 phishing-delivered ransomware attempts a year |
| Vulnerability | Chance that one attempt turns into a loss (0 to 1) | 8%, given current controls |

`LEF = TEF × Vulnerability`. Controls usually work by **lowering vulnerability** (MFA, filtering, training) or **lowering magnitude** (backups, an incident response plan). Phase 3 uses this split to measure control value.

In each simulated year, the actual number of events is drawn from a **Poisson distribution** with that year's LEF as its rate. Most years have zero events and a few have several, which is how rare events really behave.

## 3. Magnitude

| Input | Meaning | Examples |
|---|---|---|
| Primary loss | Direct cost to the business, in every event | Downtime, lost sales, recovery labour, replacement hardware |
| Secondary loss probability | Chance that outsiders react to an event | A breach large enough to report under PDPA |
| Secondary loss | Cost of that reaction | Regulator penalties, legal fees, customer notification, customers leaving |

## 4. Expressing estimates

| Shape | Use when | Input |
|---|---|---|
| **PERT** (default) | You can name a minimum, a most likely value and a maximum | `{ "min": 8000, "ml": 35000, "max": 180000 }` |
| **Lognormal** | Losses have a long tail (usually modest, occasionally huge) | `{ "dist": "lognormal", "p05": 10000, "p95": 400000 }`, read as "90% sure it falls between these" |

PERT is a Beta distribution rescaled to [min, max], weighted toward the most likely value (mean = (min + 4·ml + max) / 6). It never goes outside the range you give. Lognormal can, which is the point: it represents the bad tail you can't bound.

## 5. Simulation

One iteration is one simulated year:

1. Draw this year's LEF (or TEF and vulnerability, then multiply them).
2. Draw the number of events from Poisson(LEF).
3. For each event, draw the primary loss. Then decide, using a drawn probability, whether a secondary loss happens, and if so draw it.
4. Sum the costs to get this year's total loss.

After 10,000 or more iterations we report:

| Output | Meaning |
|---|---|
| Expected annual loss | Average across all simulated years; use it for budgeting |
| Chance of any loss | Share of years with at least one event |
| P90 / P95 / P99 | 1-in-10, 1-in-20 and 1-in-100 bad years; use these for risk appetite and insurance |
| Loss exceedance curve | For any amount, the chance that a year's loss is bigger than it |

## 6. Known limits

- **Garbage in, garbage out.** The model is only as good as its estimates. That's why Phase 2 cites a source for every benchmark and labels every assumption.
- Inputs are treated as **independent**. In reality frequency and cost can move together (attacks on bigger targets cost more). Correlation is a possible later extension.
- Scenarios are simulated **separately**. Adding them up for a whole-company view assumes they're independent too.
- Results are estimates for decision support, not predictions.
