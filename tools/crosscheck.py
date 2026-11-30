#!/usr/bin/env python3
"""Independent cross-check of the Berkira JavaScript engine.

Re-implements the same model with numpy's own random generators (no shared
code with src/engine), runs both, and fails if the key numbers disagree by
more than the tolerances below. Monte Carlo results always wobble a little,
so the check compares statistics, not individual draws.

usage: .venv/bin/python -I tools/crosscheck.py <scenario.json> [--iterations N]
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


def simulate(s: dict, iterations: int, seed: int) -> dict:
    rng = np.random.default_rng(seed)
    f = s["frequency"]
    lef = draw(rng, f["lef"], iterations) if "lef" in f else (
        draw(rng, f["tef"], iterations) * draw(rng, f["vulnerability"], iterations))
    n = rng.poisson(lef)
    total_events = int(n.sum())
    year_of_event = np.repeat(np.arange(iterations), n)

    per_event = draw(rng, s["primaryLoss"], total_events)
    if "secondary" in s:
        chance = draw(rng, s["secondary"]["probability"], total_events)
        hit = rng.random(total_events) < chance
        per_event = per_event + np.where(hit, draw(rng, s["secondary"]["loss"], total_events), 0.0)

    annual = np.bincount(year_of_event, weights=per_event, minlength=iterations)
    return {
        "meanAnnualLoss": float(annual.mean()),
        "meanEvents": float(n.mean()),
        "probabilityOfAnyLoss": float((annual > 0).mean()),
        "p90": float(np.percentile(annual, 90)),
        "p95": float(np.percentile(annual, 95)),
        "p99": float(np.percentile(annual, 99)),
    }


def run_js(path: Path, iterations: int) -> dict:
    out = subprocess.run(["node", str(ROOT / "tools/run.mjs"), str(path), "--iterations", str(iterations), "--json"],
                         check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario", type=Path)
    ap.add_argument("--iterations", type=int, default=200_000)
    args = ap.parse_args()

    scenario = json.loads(args.scenario.read_text())
    py = simulate(scenario, args.iterations, seed=1)
    js = run_js(args.scenario, args.iterations)

    print(f"Cross-check: {scenario.get('name', scenario['id'])}  ({args.iterations:,} years each)")
    print(f"{'metric':<22}{'JavaScript':>14}{'numpy':>14}{'diff':>9}{'limit':>8}  result")
    failed = False
    for key, tol in TOLERANCE.items():
        a, b = js[key], py[key]
        diff = abs(a - b) / abs(b) if b else abs(a - b)
        ok = diff <= tol
        failed |= not ok
        print(f"{key:<22}{a:>14,.2f}{b:>14,.2f}{diff:>8.2%}{tol:>8.0%}  {'PASS' if ok else 'FAIL'}")
    print("analytic EAL".ljust(22) + f"{js['analyticEAL']:>14,.2f}")
    print("FAILED" if failed else "All metrics agree.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
