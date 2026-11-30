// Strict checks for scenario data files (ADR 0002).
//
// validateScenario() in fair.js checks that a scenario can be simulated.
// validateSourcedScenario() adds the honesty rule on top: every object that
// holds a number must say where that number came from, through a `basis`
// field. A basis is one entry, or a list of entries, of two kinds:
//
//   { "type": "source", "publisher", "title", "year", "url", "checked", "note" }
//   { "type": "assumption", "reason" }
//
// A figure taken from a source and then scaled down for a small business
// should list both: the source, and the assumption that did the scaling.

import { validateScenario } from './fair.js';
import { validateControl, THREATS } from './controls.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_REASON = 20; // characters; "guess" is not a reason

function checkBasisEntry(path, b, errors) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    errors.push(`${path}: each basis entry must be an object`);
    return;
  }
  const text = (k) => typeof b[k] === 'string' && b[k].trim().length > 0;
  if (b.type === 'source') {
    for (const k of ['publisher', 'title', 'note']) {
      if (!text(k)) errors.push(`${path}: source needs a "${k}"`);
    }
    if (!Number.isInteger(b.year) || b.year < 1990 || b.year > 2100) {
      errors.push(`${path}: source needs a four-digit "year"`);
    }
    let url;
    try { url = new URL(b.url); } catch { /* handled below */ }
    if (!url || url.protocol !== 'https:') errors.push(`${path}: source needs an https "url"`);
    if (!(text('checked') && ISO_DATE.test(b.checked) && !Number.isNaN(Date.parse(b.checked)))) {
      errors.push(`${path}: source needs a "checked" date as YYYY-MM-DD`);
    }
  } else if (b.type === 'assumption') {
    if (!(text('reason') && b.reason.trim().length >= MIN_REASON)) {
      errors.push(`${path}: assumption needs a "reason" of at least ${MIN_REASON} characters`);
    }
  } else {
    errors.push(`${path}: basis type must be "source" or "assumption"`);
  }
}

function checkBasis(path, basis, errors) {
  if (basis === undefined) {
    errors.push(`${path}: has numbers but no "basis" (cite a source or label it an assumption)`);
    return;
  }
  const list = Array.isArray(basis) ? basis : [basis];
  if (list.length === 0) errors.push(`${path}: basis list is empty`);
  list.forEach((b, i) => checkBasisEntry(Array.isArray(basis) ? `${path}.basis[${i}]` : `${path}.basis`, b, errors));
}

// Walk every object. Any object with a numeric property of its own needs a basis.
function walk(path, node, errors) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => walk(`${path}[${i}]`, v, errors));
    return;
  }
  if (!node || typeof node !== 'object') return;
  const hasNumber = Object.entries(node).some(([k, v]) => k !== 'basis' && typeof v === 'number');
  if (hasNumber) checkBasis(path || '(root)', node.basis, errors);
  for (const [k, v] of Object.entries(node)) {
    if (k === 'basis') continue;
    walk(path ? `${path}.${k}` : k, v, errors);
  }
}

/** Simulation checks plus the sourcing rule. Throws with every problem listed. */
export function validateSourcedScenario(s) {
  validateScenario(s);
  const errors = [];
  if (s.currency !== 'MYR') errors.push('currency must be "MYR"');
  if (!s.company || typeof s.company !== 'object' || !s.company.name) errors.push('company.name is required');
  if (!THREATS.includes(s.threatClass)) errors.push(`threatClass must be one of ${THREATS.join(', ')}`);
  if (!s.frequency?.tef || !s.frequency?.vulnerability) {
    errors.push('frequency: sourced scenarios must use tef + vulnerability (so controls can act on vulnerability)');
  }
  walk('', s, errors);
  if (errors.length) {
    const err = new Error(`Unsourced scenario "${s.id}":\n - ${errors.join('\n - ')}`);
    err.details = errors;
    throw err;
  }
  return s;
}

function fail(kind, id, errors) {
  if (!errors.length) return;
  const err = new Error(`${kind} "${id ?? '?'}":\n - ${errors.join('\n - ')}`);
  err.details = errors;
  throw err;
}

/** Control shape checks plus the sourcing rule (every cost and effect needs a basis). */
export function validateSourcedControl(c) {
  validateControl(c);
  const errors = [];
  if (!c.description) errors.push('description is required');
  walk('', c, errors);
  fail('Unsourced control', c.id, errors);
  return c;
}

/**
 * A plan: the recommended control set for one scenario.
 * { id, scenario, users, recommended: [controlId...], basis }
 */
export function validatePlan(plan, { scenarioIds, controls }) {
  const errors = [];
  if (!plan.id) errors.push('id is required');
  if (!scenarioIds.includes(plan.scenario)) errors.push(`scenario "${plan.scenario}" does not exist`);
  if (!(Number.isInteger(plan.users) && plan.users >= 1)) errors.push('users must be a whole number, at least 1');
  if (!Array.isArray(plan.recommended) || !plan.recommended.length) errors.push('recommended must list control ids');
  const known = new Set(controls.map((c) => c.id));
  for (const id of plan.recommended ?? []) if (!known.has(id)) errors.push(`unknown control "${id}"`);
  walk('', plan, errors);
  fail('Invalid plan', plan.id, errors);
  return plan;
}

/** Every source entry in a scenario, de-duplicated by URL. */
export function listSources(s) {
  const out = new Map();
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'source' && node.url) out.set(node.url, node);
    Object.values(node).forEach(visit);
  };
  visit(s);
  return [...out.values()];
}
