# ADR 0003: Controls as uncertain multipliers, drawn once a year, compared on paired years

- Status: Accepted
- Date: 2026-11-30

## Context

Phase 3 puts a value on security controls: how much expected loss a control removes each year, and whether that's worth its cost. Three questions had to be settled.

1. **How a control changes a scenario.** Controls work in different places. MFA makes an attempt less likely to succeed, backups make an incident cheaper, and insurance pays back part of the loss.
2. **How to show that nobody knows exactly how well a control works.** "MFA cuts the risk by 30% to 50%" is a range, not a fact.
3. **How to compare before and after fairly.** Two separate Monte Carlo runs each have their own noise. If that noise is about as big as the control's effect, the comparison means nothing.

## Decision

**Effects are multiplicative reductions on five targets.** These are `frequency.tef`, `frequency.vulnerability`, `primaryLoss`, `secondary.probability` and `secondary.loss`. An effect with reduction *r* multiplies its target by (1 − *r*). Two controls on the same target multiply: (1 − *r₁*)(1 − *r₂*). Each effect also lists the threat classes it works against, so MFA has no effect on a cafe's power cut.

**Effectiveness is sampled, once per simulated year.** Each reduction is a PERT range. In every simulated year we draw one value per effect and apply it to all of that year's events. We considered folding effectiveness into the scenario's own ranges, but rejected it: that would lose the separation between "how bad is the threat" and "how good is the control", and Phase 4 needs that separation to show control uncertainty on its own. Drawing once a year rather than once per event treats a control as either having a good year or a bad one, which is closer to reality: a badly set-up backup is bad every time.

**Before and after share the same simulated years.** Using the same seed isn't enough on its own. As soon as the control removes an event, the two runs use up random numbers at different rates and drift apart. So `compare()` simulates both in one pass and shares every draw:

- this year's TEF, vulnerability and control effects;
- **one uniform number per year for the event count**, turned into a count by the inverse Poisson CDF. A lower rate with the same uniform can only give the same count or fewer, so the treated year has a subset of the baseline year's events;
- each event's primary loss, secondary-loss chance, coin flip and secondary loss.

So the treated loss is never higher than the baseline loss in any year, and the difference comes from the control, not from noise. Control costs come from a separate random stream, so drawing them never shifts the loss draws.

**The plain simulator honours controls too.** `applyControls()` returns a copy of the scenario with a `treatments` list. `simulate()` applies it with the same once-a-year rule. That gives the numpy cross-check an unpaired treated run to reproduce independently: numpy reads the control files itself and applies the effects with its own code.

## Consequences

- ROI numbers are stable at 100,000 paired years, and a control with zero effect gives a difference of exactly zero.
- The inverse-Poisson step needs `exp(−LEF)` to be representable, so paired comparisons are limited to 700 loss events a year. That is far above any small-business scenario, and the code raises an error beyond it.
- Paired and unpaired runs use different sampling methods, so their baseline numbers differ slightly (Monte Carlo noise). Both agree with the analytic expected loss within the tested tolerance.
- Reductions are independent of each other and of the threat. In reality one good IT provider makes several controls work better together. Correlated effectiveness is a possible later extension.
- When few treated years have any loss, P95 sits next to the block of zero-loss years and is very sensitive. The cross-check therefore also accepts a quantile if numpy puts the right share of its years above the JS value (5% ± 0.3 points for P95).
