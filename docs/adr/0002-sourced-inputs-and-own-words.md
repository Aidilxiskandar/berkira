# ADR 0002: Every number is sourced or labelled; FAIR in our own words

- Status: Accepted
- Date: 2026-11-30

## Context

Risk quantification fails when inputs are made up and presented as fact. FAIR is an open standard, but its official documents are copyrighted by The Open Group.

## Decision

- Every benchmark input in a scenario carries a **source** (publisher, title, year, URL) and the date it was checked. Figures without a source are labelled **assumption**, with a reason.
- Scenario companies are **fictional** and shared with the SME Compliance Toolkit case studies. No real businesses.
- FAIR concepts are explained **in our own words**. No standard text is copied. The project claims no affiliation or certification.
- Legal and regulatory figures (for example PDPA penalties) are verified against official sources at the time of writing, never quoted from memory.

## Consequences

- Scenario files are a little more verbose (source and assumption fields). Phase 2 will add schema checks to enforce this.
- Reviewers can trace any number in a report back to where it came from.
