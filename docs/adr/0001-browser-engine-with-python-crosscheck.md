# ADR 0001: JavaScript engine in the browser, independent Python cross-check

- Status: Accepted
- Date: 2026-11-30

## Context

Berkira needs to (a) run as a live, free, public demo that recruiters can open, and (b) be numerically trustworthy. Python with numpy is the usual tool for quantitative risk work, but a Python web app needs a server, and free hosting for one is unreliable. A browser-only app can be served as static files (Cloudflare Workers static assets, GitHub Pages), as the SME Compliance Toolkit already is.

## Decision

- Write the simulation engine in **plain JavaScript (ES modules) with no runtime dependencies**, so it runs in the browser and in Node.
- Keep a **separate Python/numpy implementation** (`tools/crosscheck.py`) that shares no code with the engine and uses numpy's own random generators. It must agree with the engine on key statistics within stated tolerances.
- Use a **seeded PRNG** (mulberry32) so results are reproducible.

## Consequences

- A live demo with no server, no logins and no data leaving the user's browser.
- Two independent implementations make a whole class of bugs visible (wrong distribution parameters, off-by-one aggregation).
- We write our own samplers (Gamma via Marsaglia–Tsang, Beta from two Gammas, Poisson by chunked Knuth). Each has unit tests against its textbook moments.
- mulberry32 isn't cryptographically secure. It doesn't need to be: this is simulation, not security.
