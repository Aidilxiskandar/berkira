#!/usr/bin/env python3
"""Independent cross-check of the Berkira JavaScript engine.

Re-implements the same model with numpy's own random generators (no shared
code with src/engine), runs both, and fails if the key numbers disagree by
more than the tolerances below. Monte Carlo results always wobble a little,
so the check compares statistics, not individual draws.

With --controls, numpy reads data/controls/<id>.json itself, picks the effects
for the scenario's threat class and applies them (one effectiveness draw per
simulated year, as in ADR 0003), then compares against the JS treated run.

usage: .venv/bin/python -I tools/crosscheck.py <scenario.json> [--iterations N] [--controls id,id]
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

Z95 = 1.6448536269514722
ROOT = Path(__file__).resolve().parent.parent

# Relative tolerances (JS vs numpy, both at 200k iterations by default).
TOLERANCE = {"meanAnnualLoss": 0.03, "meanEvents": 0.02, "probabilityOfAnyLoss": 0.02,
             "p90": 0.05, "p95": 0.05, "p99": 0.10}
# Absolute floors: strong controls push some values near zero, where a relative
# difference is meaningless. RM100 for money, 0.002 for rates and shares.
FLOOR = {"meanAnnualLoss": 100, "meanEvents": 0.002, "probabilityOfAnyLoss": 0.002,
         "p90": 100, "p95": 100, "p99": 100}
# A quantile that sits next to the block of zero-loss years (for example P95 when
# only 6% of years have any loss) swings a lot between runs even when the models
# agree. So a quantile also passes if numpy puts the right share of its years
# above the JS value: P95 -> 5% of years above, within +/- QUANTILE_SHARE_TOL.
QUANTILE_LEVEL = {"p90": 0.90, "p95": 0.95, "p99": 0.99}
QUANTILE_SHARE_TOL = 0.003
TARGETS = ("frequency.tef", "frequency.vulnerability", "primaryLoss", "secondary.probability", "secondary.loss")


def treatments(s: dict, control_ids: list[str]) -> list[dict]:
    """Effects of the named controls that apply to this scenario (independent of the JS code)."""
    out = []
    for cid in control_ids:
        control = json.loads((ROOT / "data/controls" / f"{cid}.json").read_text())
        for e in control["effects"]:
            if s.get("threatClass") not in e["threats"]:
                continue
            if e["target"].startswith("secondary") and "secondary" not in s:
                continue
            out.append({"target": e["target"], "reduction": e["reduction"]})
    return out


def draw(rng: np.random.Generator, est: dict, size: int) -> np.ndarray:
    if est.get("dist") == "lognormal":
        mu = (np.log(est["p05"]) + np.log(est["p95"])) / 2
        sigma = (np.log(est["p95"]) - np.log(est["p05"])) / (2 * Z95)
        return rng.lognormal(mu, sigma, size)
    lo, ml, hi = est["min"], est["ml"], est["max"]
    if hi == lo:
        return np.full(size, float(lo))
    a = 1 + 4 * (ml - lo) / (hi - lo)
    b = 1 + 4 * (hi - ml) / (hi - lo)
    return lo + rng.beta(a, b, size) * (hi - lo)


def simulate(s: dict, iterations: int, seed: int, treats: list[dict] | None = None) -> dict:
    rng = np.random.default_rng(seed)
    f = s["frequency"]
    lef = draw(rng, f["lef"], iterations) if "lef" in f else (
        draw(rng, f["tef"], iterations) * draw(rng, f["vulnerability"], iterations))
    # One (1 - reduction) multiplier per target per simulated year.
    mult = {k: np.ones(iterations) for k in TARGETS}
    for tr in treats or []:
        mult[tr["target"]] = mult[tr["target"]] * (1 - draw(rng, tr["reduction"], iterations))
    lef = lef * mult["frequency.tef"] * mult["frequency.vulnerability"]
    n = rng.poisson(lef)
    total_events = int(n.sum())
    year_of_event = np.repeat(np.arange(iterations), n)

    per_event = draw(rng, s["primaryLoss"], total_events) * mult["primaryLoss"][year_of_event]
    if "secondary" in s:
        chance = draw(rng, s["secondary"]["probability"], total_events) * mult["secondary.probability"][year_of_event]
        hit = rng.random(total_events) < chance
        loss = draw(rng, s["secondary"]["loss"], total_events) * mult["secondary.loss"][year_of_event]
        per_event = per_event + np.where(hit, loss, 0.0)

    annual = np.bincount(year_of_event, weights=per_event, minlength=iterations)
    return {
        "meanAnnualLoss": float(annual.mean()),
        "meanEvents": float(n.mean()),
        "probabilityOfAnyLoss": float((annual > 0).mean()),
        "p90": float(np.percentile(annual, 90)),
        "p95": float(np.percentile(annual, 95)),
        "p99": float(np.percentile(annual, 99)),
        "_annual": annual,
    }


def run_js(path: Path, iterations: int, controls: str) -> dict:
    cmd = ["node", str(ROOT / "tools/run.mjs"), str(path), "--iterations", str(iterations), "--json"]
    if controls:
        cmd += ["--controls", controls]
    out = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario", type=Path)
    ap.add_argument("--iterations", type=int, default=200_000)
    ap.add_argument("--controls", default="", help="comma-separated control ids from data/controls")
    args = ap.parse_args()

    scenario = json.loads(args.scenario.read_text())
    ids = [c for c in args.controls.split(",") if c]
    treats = treatments(scenario, ids)
    if ids and not treats:
        print(f"None of {ids} apply to {scenario['id']}")
        return 1
    py = simulate(scenario, args.iterations, seed=1, treats=treats)
    js = run_js(args.scenario, args.iterations, args.controls)

    label = scenario.get('name', scenario['id']) + (f"  + controls {', '.join(ids)}" if ids else "")
    print(f"Cross-check: {label}  ({args.iterations:,} years each)")
    print(f"{'metric':<22}{'JavaScript':>14}{'numpy':>14}{'diff':>9}{'limit':>8}  result")
    failed = False
    for key, tol in TOLERANCE.items():
        a, b = js[key], py[key]
        diff = abs(a - b) / abs(b) if b else abs(a - b)
        ok = diff <= tol or abs(a - b) <= FLOOR[key]
        note = ""
        if not ok and key in QUANTILE_LEVEL:
            share_above = float((py["_annual"] > a).mean())
            expected = 1 - QUANTILE_LEVEL[key]
            ok = abs(share_above - expected) <= QUANTILE_SHARE_TOL
            note = f"  (numpy years above JS value: {share_above:.2%}, expected {expected:.0%})"
        failed |= not ok
        print(f"{key:<22}{a:>14,.2f}{b:>14,.2f}{diff:>8.2%}{tol:>8.0%}  {'PASS' if ok else 'FAIL'}{note}")
    print("analytic EAL".ljust(22) + f"{js['analyticEAL']:>14,.2f}")
    print("FAILED" if failed else "All metrics agree.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
