// Berkira homepage + dashboard. Hash router, text-only DOM (no innerHTML), everything computed in the browser.
import {
  compare, roiSummary, appliesTo, sorted, validateSourcedScenario, validateSourcedControl, validatePlan,
} from '../engine/index.js';
import {
  rm, pct, times, years, shortName, lowerFirst, inputRows, registerRow, registerTotals, headline, targetLabel, describeEstimate, parseHash,
} from './model.js';
import { lossExceedanceChart } from './chart.js';

const ITERATIONS = 20000;
const SEED = 20261130;
const $ = (sel) => document.querySelector(sel);

// h('p', { class: 'help' }, 'text', childNode, ...) - text children become text nodes, never HTML.
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) node.append(c instanceof Node ? c : String(c));
  return node;
}

const state = { data: null, error: null, company: null, picks: {}, cache: new Map() };

async function load() {
  const res = await fetch('data/bundle.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load data (${res.status})`);
  const data = await res.json();
  data.scenarios.forEach(validateSourcedScenario);
  data.controls.forEach(validateSourcedControl);
  data.plans.forEach((p) => validatePlan(p, { scenarioIds: data.scenarios.map((s) => s.id), controls: data.controls }));
  data.byScenario = Object.fromEntries(data.scenarios.map((s) => [s.id, s]));
  data.byControl = Object.fromEntries(data.controls.map((c) => [c.id, c]));
  data.planFor = Object.fromEntries(data.plans.map((p) => [p.scenario, p]));
  return data;
}

/** Paired before/after run, cached by scenario + control set. */
function analyse(scenarioId, controlIds) {
  const key = `${scenarioId}|${[...controlIds].sort().join(',')}`;
  if (!state.cache.has(key)) {
    const s = state.data.byScenario[scenarioId];
    const plan = state.data.planFor[scenarioId];
    const controls = controlIds.map((id) => state.data.byControl[id]);
    const cmp = compare(s, controls, { iterations: ITERATIONS, seed: SEED, users: plan.users });
    state.cache.set(key, { cmp, r: roiSummary(cmp) });
  }
  return state.cache.get(key);
}

const picksFor = (id) => (state.picks[id] ??= [...state.data.planFor[id].recommended]);
const controlNames = (ids) => ids.map((id) => lowerFirst(state.data.byControl[id].name));

// ---------- sidebar ----------
function renderSide(route) {
  const side = $('#side');
  side.replaceChildren();
  side.append(h('a', { class: 'brand', href: '#/', title: 'Berkira home' },
    h('img', { class: 'brand-mark', src: 'logo.svg', alt: '' }),
    h('span', {}, 'Berkira', h('small', {}, 'Cyber risk in ringgit'))));

  const select = h('select', { id: 'company', 'aria-label': 'Company', onchange: (e) => {
    state.company = e.target.value;
    const view = route.view === 'overview' || route.view === 'about' ? 'scenario' : route.view;
    location.hash = `#/${view}/${state.company}`;
  } }, state.data.scenarios.map((s) => h('option', { value: s.id, selected: s.id === state.company }, shortName(s.company))));
  side.append(h('div', { class: 'bar' }, h('label', { class: 'bar-label' }, 'Company', select)));

  const link = (view, label, withCompany = true) => h('a', {
    href: withCompany ? `#/${view}/${state.company}` : `#/${view}`,
    class: route.view === view ? 'active' : undefined, 'aria-current': route.view === view ? 'page' : undefined,
  }, label);
  side.append(h('nav', { 'aria-label': 'Main' },
    h('div', { class: 'nav-group' }, h('span', { class: 'nav-label' }, 'Overview'), link('overview', 'Risk register', false)),
    h('div', { class: 'nav-group' }, h('span', { class: 'nav-label' }, 'This company'),
      link('scenario', 'Scenario & curve'), link('controls', 'Controls & ROI'), link('report', 'Executive report')),
    h('div', { class: 'nav-group' }, h('span', { class: 'nav-label' }, 'Method'), link('about', 'How it works', false))));
  side.append(h('p', { class: 'side-foot' }, 'Fictional companies. Computed in your browser. Not financial advice.'));
}

// ---------- views ----------
function statTile(value, label, cls) {
  return h('div', { class: `stat${cls ? ` ${cls}` : ''}` }, h('span', { class: 'stat-value' }, value), h('span', { class: 'stat-label' }, label));
}

function viewOverview() {
  const rows = state.data.scenarios.map((s) => registerRow(s, state.data.planFor[s.id], analyse(s.id, state.data.planFor[s.id].recommended).r));
  rows.sort((a, b) => b.eal - a.eal);
  const t = registerTotals(rows);
  return [
    h('h2', {}, 'Risk register'),
    h('p', { class: 'help' }, `Five fictional Malaysian small businesses, one main cyber threat each, with the recommended controls applied. ${ITERATIONS.toLocaleString()} simulated years per company, seed ${SEED}.`),
    h('div', { class: 'stats' },
      statTile(rm(t.eal), 'Expected loss a year, today'),
      statTile(rm(t.ealAfter), 'With recommended controls'),
      statTile(rm(t.cost), 'Cost of those controls a year'),
      statTile(times(t.rosi), 'Return on that spend')),
    h('div', { class: 'card' }, h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Company', 'Threat', 'Expected loss', '1-in-20 year', 'Controls', 'Cost / yr', 'After', 'Return'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', { 'data-label': 'Company' }, h('a', { href: `#/scenario/${r.scenarioId}` }, r.company)),
        h('td', { 'data-label': 'Threat' }, r.threat),
        h('td', { 'data-label': 'Expected loss' }, rm(r.eal)),
        h('td', { 'data-label': '1-in-20 year' }, rm(r.p95)),
        h('td', { 'data-label': 'Controls' }, r.controls.map((id) => state.data.byControl[id].name).join(' + ')),
        h('td', { 'data-label': 'Cost / yr' }, rm(r.cost)),
        h('td', { 'data-label': 'After' }, rm(r.ealAfter)),
        h('td', { 'data-label': 'Return' }, h('span', { class: `pill ${r.rosi >= 1 ? 'pill-ok' : r.rosi >= 0 ? 'pill-warn' : 'pill-bad'}` }, times(r.rosi))))))))),
    h('p', { class: 'source' }, 'Totals add the five companies together, which assumes the threats are independent. Return = (loss avoided − cost) ÷ cost.'),
  ];
}

function basisList(basis) {
  return h('ul', { class: 'basis' }, basis.map((b) => (b.type === 'source'
    ? h('li', { class: 'basis-source' }, h('a', { href: b.url, rel: 'noopener noreferrer', target: '_blank' }, `${b.publisher}, ${b.title} (${b.year})`), ` — ${b.note}`)
    : h('li', { class: 'basis-assumption' }, h('strong', {}, 'Assumption: '), b.reason))));
}

function viewScenario(id) {
  const s = state.data.byScenario[id];
  const picks = picksFor(id);
  const { cmp, r } = analyse(id, picks);
  const chart = lossExceedanceChart([
    { label: 'Today', sorted: sorted(cmp.baseline), cls: 'lec-before' },
    { label: 'With controls', sorted: sorted(cmp.treated), cls: 'lec-after' },
  ], { title: `Loss exceedance for ${shortName(s.company)}, before and after controls` });
  return [
    h('h2', {}, shortName(s.company)),
    h('p', { class: 'help' }, `${s.company.sector}, ${s.company.location}. ${s.company.staff} staff. Threat: ${s.threat}.`),
    h('div', { class: 'stats' },
      statTile(rm(r.ealBefore), 'Expected loss a year'),
      statTile(pct(cmp.baseline.filter((v) => v > 0).length / cmp.iterations, 1), 'Chance of any loss in a year'),
      statTile(rm(r.p95Before), '1-in-20 bad year'),
      statTile(rm(r.ealAfter), `After: ${picks.length ? picks.length : 'no'} control${picks.length === 1 ? '' : 's'}`)),
    h('div', { class: 'card' },
      h('h3', {}, 'How bad can a year get?'),
      h('p', { class: 'help' }, 'For any amount on the bottom axis, the curve shows the chance that a whole year\'s loss is bigger. Higher and further right is worse.'),
      chart,
      h('p', { class: 'legend' }, h('span', { class: 'key key-before' }, 'Today'), h('span', { class: 'key key-after' }, `With ${picks.length ? picks.map((c) => state.data.byControl[c].name).join(' + ') : 'no controls'}`)),
      h('p', {}, h('a', { class: 'button', href: `#/controls/${id}` }, 'Change controls'))),
    h('div', { class: 'card' },
      h('h3', {}, 'Inputs and where they come from'),
      h('p', { class: 'help' }, 'Every number is either cited or labelled an assumption with its reason.'),
      ...inputRows(s).map((row) => h('details', { class: 'input-row' },
        h('summary', {}, h('strong', {}, row.label), ` — ${row.range}`),
        basisList(row.basis)))),
  ];
}

function viewControls(id) {
  const s = state.data.byScenario[id];
  const picks = picksFor(id);
  const applicable = state.data.controls.filter((c) => appliesTo(s, c));
  const { r } = analyse(id, picks);
  const solo = applicable.map((c) => ({ c, r: analyse(id, [c.id]).r })).sort((a, b) => b.r.rosi - a.r.rosi);
  const toggle = (cid) => (e) => {
    const list = picksFor(id);
    state.picks[id] = e.target.checked ? [...list, cid] : list.filter((x) => x !== cid);
    render();
  };
  return [
    h('h2', {}, `Controls: ${shortName(s.company)}`),
    h('p', { class: 'help' }, 'Tick controls to see what they are worth. Before and after use the same simulated years, so the difference is the control, not luck.'),
    h('div', { class: 'stats' },
      statTile(rm(r.annualCost), 'Cost a year'),
      statTile(`${rm(r.ealBefore)} → ${rm(r.ealAfter)}`, 'Expected loss a year'),
      statTile(`${rm(r.p95Before)} → ${rm(r.p95After)}`, '1-in-20 bad year'),
      statTile(picks.length ? times(r.rosi) : '—', picks.length ? `Return; payback ${years(r.paybackYears)}` : 'Pick a control', picks.length && r.rosi < 0 ? 'stat-alert' : undefined)),
    h('div', { class: 'card' }, h('h3', {}, 'Controls that work against this threat'),
      h('ul', { class: 'ctl-list' }, solo.map(({ c, r: one }) => h('li', { class: 'ctl-item' },
        h('label', {}, h('input', { type: 'checkbox', checked: picks.includes(c.id), onchange: toggle(c.id) }),
          h('span', { class: 'ctl-name' }, c.name),
          h('span', { class: `pill ${one.rosi >= 1 ? 'pill-ok' : one.rosi >= 0 ? 'pill-warn' : 'pill-bad'}` }, `alone ${times(one.rosi)}`)),
        h('p', { class: 'help' }, c.description),
        h('details', {}, h('summary', {}, `Cost about ${rm(one.annualCost)} a year · avoids about ${rm(one.riskReduction)} a year`),
          ...c.effects.filter((e) => e.threats.includes(s.threatClass)).map((e) => h('div', { class: 'effect' },
            h('p', {}, h('strong', {}, `${targetLabel(e.target)}: `), `reduced by ${describeEstimate('frequency.vulnerability', e.reduction)}`),
            basisList(Array.isArray(e.reduction.basis) ? e.reduction.basis : [e.reduction.basis])))))))),
    h('p', { class: 'source' }, `“Alone” is each control's return on its own. Per-user prices use ${state.data.planFor[id].users} users. In ${pct(r.chancePaysForItself)} of years the loss avoided covers that year's cost; the value sits in the bad years.`),
    h('p', {}, h('button', { class: 'primary', onclick: () => { state.picks[id] = [...state.data.planFor[id].recommended]; render(); } }, 'Reset to recommended')),
  ];
}

function viewReport(id) {
  const s = state.data.byScenario[id];
  const picks = picksFor(id);
  const { r } = analyse(id, picks);
  const weak = inputRows(s).filter((row) => row.basis.every((b) => b.type === 'assumption')).map((row) => row.label);
  const sources = [...new Map(inputRows(s).flatMap((row) => row.basis).filter((b) => b.type === 'source').map((b) => [b.url, b])).values()];
  return [h('article', { class: 'doc report' },
    h('p', { class: 'no-print' }, h('button', { class: 'primary', onclick: () => window.print() }, 'Print or save as PDF')),
    h('h2', {}, `Cyber risk summary: ${shortName(s.company)}`),
    h('p', { class: 'source' }, `Prepared with Berkira on ${new Date().toISOString().slice(0, 10)}. Fictional company. Decision support, not a guarantee.`),
    h('div', { class: 'card' }, h('h3', {}, 'In one paragraph'), ...headline(s, r, controlNames(picks)).map((line) => h('p', {}, line))),
    h('div', { class: 'card' }, h('h3', {}, 'Key numbers'), h('table', {},
      h('thead', {}, h('tr', {}, ['', 'Today', 'With controls'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {},
        h('tr', {}, h('th', { scope: 'row' }, 'Expected loss a year'), h('td', {}, rm(r.ealBefore)), h('td', {}, rm(r.ealAfter))),
        h('tr', {}, h('th', { scope: 'row' }, '1-in-20 bad year'), h('td', {}, rm(r.p95Before)), h('td', {}, rm(r.p95After))),
        h('tr', {}, h('th', { scope: 'row' }, 'Control cost a year'), h('td', {}, '—'), h('td', {}, rm(r.annualCost))),
        h('tr', {}, h('th', { scope: 'row' }, 'Return on that spend'), h('td', {}, '—'), h('td', {}, picks.length ? times(r.rosi) : '—'))))),
    h('div', { class: 'card' }, h('h3', {}, 'Recommended actions'),
      h('ol', {}, picks.map((cid) => h('li', {}, h('strong', {}, state.data.byControl[cid].name), ` — ${state.data.byControl[cid].description}`)))),
    h('div', { class: 'card' }, h('h3', {}, 'How sure are we?'),
      h('p', {}, `The model simulated ${ITERATIONS.toLocaleString()} possible years. The ranges come from public sources where they exist and are labelled assumptions where they don't.`),
      weak.length ? h('p', {}, `Based on assumptions only: ${weak.join('; ')}.`) : null,
      h('p', {}, 'Control effects are mostly assumptions. MFA and phishing training are the only ones backed by studies.')),
    h('div', { class: 'card' }, h('h3', {}, 'Sources'),
      h('ul', {}, sources.map((b) => h('li', {}, `${b.publisher}, ${b.title} (${b.year}). `, h('a', { href: b.url, rel: 'noopener noreferrer', target: '_blank' }, b.url))))))];
}

function viewAbout() {
  return [h('article', { class: 'doc prose' },
    h('h2', {}, 'How it works'),
    h('p', {}, 'Berkira turns cyber risk into ringgit. For each threat it estimates how often a loss happens and how much each one costs, as ranges rather than single guesses, then simulates thousands of possible years.'),
    h('h3', {}, 'The model'),
    h('p', {}, 'Losses a year = attempts × chance an attempt succeeds, drawn as a Poisson count. Each event has a direct cost and sometimes a second cost from outsiders reacting (regulator, customers, legal). This follows the structure of FAIR, an open standard, described in our own words. Berkira is not affiliated with The Open Group or the FAIR Institute.'),
    h('h3', {}, 'Controls'),
    h('p', {}, 'A control reduces one or more parts of the model by an uncertain percentage. Before and after are simulated on the same years, so the difference is the control. Return = (loss avoided − cost) ÷ cost.'),
    h('h3', {}, 'Honesty rules'),
    h('ul', {}, h('li', {}, 'Every number is cited or labelled an assumption; tests fail otherwise.'),
      h('li', {}, 'PDPA penalties are taken from the official Act 709 reprint.'),
      h('li', {}, 'The companies are fictional.'),
      h('li', {}, 'An independent numpy implementation cross-checks the JavaScript engine, before and after controls.')),
    h('p', { class: 'source' }, 'Nothing you do here leaves your browser.'))];
}

// ---------- homepage ----------
// Plain-language landing page: hero → what it is → how to use it → goal → CTA.
// No benchmark numbers here on purpose (ADR 0002): figures live in the dashboard next to their sources.
function viewHome() {
  const step = (n, title, text, href, linkText) => h('li', { class: 'step card' },
    h('span', { class: 'step-num', 'aria-hidden': 'true' }, String(n)),
    h('h3', {}, title), h('p', {}, text),
    href ? h('a', { href }, linkText) : null);
  return [h('div', { class: 'home' },
    h('section', { class: 'home-hero', 'aria-labelledby': 'home-title' },
      h('img', { class: 'home-logo', src: 'logo.svg', alt: '' }),
      h('p', { class: 'eyebrow' }, 'Berkira · cyber risk in ringgit'),
      h('h1', { id: 'home-title' }, 'What could a cyber attack really cost your business?'),
      h('p', { class: 'lead' }, 'Berkira turns “cyber risk” into ringgit amounts a Malaysian small business can plan around: how much you could lose in a typical year, how bad a bad year gets, and which fixes are worth paying for.'),
      h('p', { class: 'home-actions' },
        h('a', { class: 'button primary big', href: '#/overview' }, 'Explore the dashboard'),
        h('a', { class: 'button big', href: '#/about' }, 'How it works'))),

    h('section', { class: 'card home-section', 'aria-labelledby': 'what-title' },
      h('h2', { id: 'what-title' }, 'What it is'),
      h('p', {}, 'Most cyber advice says a risk is “high” or “medium”. That doesn\'t tell an owner or manager how much to spend. Berkira answers in money instead.'),
      h('ul', { class: 'home-list' },
        h('li', {}, h('strong', {}, 'Ranges, not guesses. '), 'For each threat, such as ransomware or a fake invoice, it uses a range for how often an attack might succeed and what each one could cost: downtime, recovery, fines, lost customers.'),
        h('li', {}, h('strong', {}, 'Thousands of possible years. '), 'It plays those ranges out over thousands of simulated years (a Monte Carlo simulation) to show the spread of outcomes, from quiet years to the rare very bad one.'),
        h('li', {}, h('strong', {}, 'A recognised way of thinking. '), 'The structure follows FAIR, an open approach to measuring information risk in money, explained in our own words. Berkira is not affiliated with The Open Group or the FAIR Institute.'),
        h('li', {}, h('strong', {}, 'Built for small businesses. '), 'Made for Malaysian SMEs, with amounts in RM and Malaysian rules such as the PDPA in mind.'))),

    h('section', { class: 'home-section', 'aria-labelledby': 'how-title' },
      h('h2', { id: 'how-title' }, 'How to use it'),
      h('ol', { class: 'steps' },
        step(1, 'Pick a business', 'Start at the risk register and choose one of five example businesses, each facing one main cyber threat.', '#/overview', 'Open the risk register'),
        step(2, 'See the loss range', 'Read the expected loss a year and the 1-in-20 bad year, and the loss curve that shows the chance of losing more than any amount.', '#/scenario', 'See a loss curve'),
        step(3, 'Compare controls', 'Tick fixes like MFA or offline backups on and off. The numbers update straight away, with each fix\'s cost and return.', '#/controls', 'Try the controls'),
        step(4, 'Read the result', 'Get a one-page summary in plain sentences that you can print or save as a PDF for a budget discussion.', '#/report', 'Open a report'))),

    h('section', { class: 'card home-section home-goal', 'aria-labelledby': 'goal-title' },
      h('h2', { id: 'goal-title' }, 'The goal'),
      h('p', {}, 'To put cyber risk in the same terms as every other business decision: ringgit. With an amount in hand, a small business can decide which risk to fix first, see whether a fix costs less than the loss it avoids, and justify the budget to a partner, a boss or a bank.'),
      h('div', { class: 'honest' },
        h('h3', {}, 'An honest note'),
        h('p', {}, 'Berkira is a portfolio and learning project, not a commercial product or professional advice. The five businesses are fictional. Every input is either cited to a public source or labelled an assumption with its reason, and you can check each one in the dashboard. Where no Malaysian data exists, the range is an assumption.'))),

    h('section', { class: 'home-cta', 'aria-labelledby': 'cta-title' },
      h('h2', { id: 'cta-title' }, 'See it in ringgit'),
      h('p', {}, 'Everything runs in your browser. No sign-up, no tracking, and nothing you do leaves the page.'),
      h('a', { class: 'button primary big', href: '#/overview' }, 'Explore the dashboard')))];
}

// ---------- router ----------
function parseRoute() {
  return parseHash(location.hash);
}

function render() {
  const route = parseRoute();
  const isHome = route.view === 'home';
  document.body.classList.toggle('is-home', isHome);
  const main = $('#main');
  if (isHome) {
    $('#side').replaceChildren();
    main.replaceChildren(...viewHome());
    document.title = 'Berkira · Cyber risk in ringgit';
    return;
  }
  if (!state.data) {
    main.replaceChildren(state.error
      ? h('div', { class: 'card' }, h('h2', {}, 'Could not start'), h('p', {}, state.error.message))
      : h('p', { class: 'help' }, 'Loading the simulation…'));
    return;
  }
  // Deep links without a company (#/scenario) use the current one.
  if (route.id && state.data.byScenario[route.id]) state.company = route.id;
  renderSide(route);
  const id = state.company;
  const views = { overview: viewOverview, scenario: () => viewScenario(id), controls: () => viewControls(id), report: () => viewReport(id), about: viewAbout };
  main.replaceChildren(...views[route.view]());
  document.title = `Berkira · ${route.view === 'overview' ? 'Risk register' : route.view === 'about' ? 'How it works' : shortName(state.data.byScenario[id].company)}`;
}

// The homepage needs no data, so it shows at once; the dashboard renders when the data has loaded.
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
render();
load().then((data) => {
  state.data = data;
  state.company = data.scenarios[0].id;
  render();
}).catch((err) => {
  state.error = err;
  render();
});
