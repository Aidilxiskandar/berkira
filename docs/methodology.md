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

## 6. Controls and return on investment

A **control** is something the business does or buys to lower risk, such as MFA, offline backups or a call-back rule for new bank details. Each control has:

| Part | Meaning | Example |
|---|---|---|
| Upfront cost | One-off setup, written off over a few years | RM1,000 for an IT helper to turn on MFA, over 3 years |
| Running cost | Yearly cost, fixed or per user | Endpoint protection at about RM148 per user per year |
| Effects | Which part of a scenario it reduces, against which threats, and by how much | Vulnerability to ransomware × (1 − 30% to 50%) |

Effects are ranges, because nobody knows exactly how well a control works at a given business. Every simulated year draws its own effectiveness. The control has good years and bad years, and that uncertainty shows up in the results.

**Fair comparison.** We simulate each year twice, without and with the controls, using the same random draws for the threat. If the control removes an event, the other events in that year stay exactly the same. The difference between the two runs is the control's effect, not luck. (See [ADR 0003](adr/0003-controls-and-paired-comparison.md).)

**What we report:**

| Output | Meaning |
|---|---|
| Risk reduction | Expected annual loss before, minus after |
| P95 before and after | How much better the 1-in-20 bad year gets |
| ROSI | Return on security investment: (risk reduction − annual cost) ÷ annual cost. 3× means each RM1 spent avoids RM4 of expected loss |
| Payback | Upfront cost ÷ (risk reduction − running cost), in years |
| Pays for itself in a year | Share of simulated years where the loss avoided that year is at least that year's cost |
| Avoided loss P10 / P50 / P90 | The spread of the yearly benefit |

Read the last two carefully. In most years nothing happens, so the median benefit is often RM0 and the control "pays for itself" in only a minority of years. That isn't a flaw. Security spending works like insurance, and its value comes from the bad years. ROSI averages over all years, and P95 shows the bad year.

**Transfer versus reduction.** Cyber insurance doesn't make an attack less likely. It is modelled as reducing primary and secondary loss, the share the insurer pays after the excess. Fines that may not be insurable are why the reduction stays well below 100%.

## 7. Known limits

- **Garbage in, garbage out.** The model is only as good as its estimates. That's why Phase 2 cites a source for every benchmark and labels every assumption.
- Inputs are treated as **independent**. In reality frequency and cost can move together (attacks on bigger targets cost more). Correlation is a possible later extension.
- Scenarios are simulated **separately**. Adding them up for a whole-company view assumes they're independent too.
- Control effects are independent of each other. In practice, controls set up by the same careful IT provider tend to work better together.
- Most control effect sizes are assumptions. Few studies measure them for small businesses (see `data/controls/`). Where a study exists it is cited, and it sometimes points down: annual phishing training showed no measurable effect in a large randomised study.
- Results are estimates for decision support, not predictions.
