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
// Same layout and components as the SME Compliance Toolkit homepage (index.html + home.css):
// top bar → hero → what it is → how to use it → the goal → CTA band → footer.
// No benchmark or RM numbers here on purpose (ADR 0002): figures live in the dashboard next to their sources.
// In-page jumps use scrollIntoView, not '#id' links, because the hash belongs to the router.
function jumpTo(id) {
  return (e) => {
    e.preventDefault();
    const el = document.getElementById(id);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    el.focus({ preventScroll: true });
  };
}

function viewHome() {
  const card = (title, text) => h('article', { class: 'card' }, h('h3', {}, title), h('p', {}, text));
  const step = (n, title, text, href, linkText) => h('li', { class: 'card step' },
    h('span', { class: 'step-num', 'aria-hidden': 'true' }, String(n)),
    h('div', {}, h('h3', {}, title), h('p', {}, ...text), h('a', { class: 'step-link', href }, `${linkText} →`)));
  return [h('div', { class: 'home' },
    h('a', { class: 'skip', href: '#/', onclick: jumpTo('home-main') }, 'Skip to content'),
    h('header', { class: 'top' },
      h('a', { class: 'brand', href: '#/' },
        h('img', { class: 'brand-mark', src: 'logo.svg', alt: '', width: 40, height: 40 }),
        h('span', {}, 'Berkira', h('small', {}, 'Cyber risk in ringgit'))),
      h('a', { class: 'pill-link', href: '#/overview' }, 'Open the dashboard')),

    h('div', { class: 'home-main', id: 'home-main', tabindex: '-1' },
      h('section', { class: 'hero', 'aria-labelledby': 'hero-title' },
        h('div', { class: 'hero-text' },
          h('p', { class: 'eyebrow' }, 'For Malaysian small businesses'),
          h('h1', { id: 'hero-title' }, 'What could a cyber attack really cost your business?'),
          h('p', { class: 'lead' }, 'Berkira turns “cyber risk” into ringgit amounts you can plan around: how much you could lose in a typical year, how bad a bad year gets, and which fixes are worth paying for. You don\'t need to be technical.'),
          h('div', { class: 'hero-actions' },
            h('a', { class: 'btn primary', href: '#/overview' }, 'Explore the dashboard'),
            h('a', { class: 'btn', href: '#/', onclick: jumpTo('how') }, 'How it works')),
          h('p', { class: 'privacy' }, 'Runs in your browser. Nothing you do here is sent to a server.')),
        h('div', { class: 'hero-art', 'aria-hidden': 'true' }, h('img', { src: 'logo.svg', alt: '', width: 220, height: 220 }))),

      h('section', { id: 'what', class: 'block', 'aria-labelledby': 'what-title', tabindex: '-1' },
        h('h2', { id: 'what-title' }, 'What it is'),
        h('p', { class: 'intro' }, 'Most cyber advice rates a risk “high” or “medium”, which doesn\'t tell an owner how much to spend. Berkira answers in money. For each threat it takes a range for how often an attack might succeed and what each one could cost, then plays those ranges out over thousands of simulated years (a Monte Carlo simulation). The structure follows FAIR, an open approach to measuring information risk, explained in our own words. Berkira is not affiliated with The Open Group or the FAIR Institute.'),
        h('div', { class: 'cards three' },
          card('Who it\'s for', 'Owners and managers of Malaysian small businesses who have to decide what to spend on security, and need to explain that decision to a partner, a boss or a bank.'),
          card('What it covers', 'Five common threats to small businesses: ransomware, a fake invoice, a personal data breach under the PDPA, a POS outage and a lost laptop, plus the controls that work against each one.'),
          card('What you get', 'The expected loss a year, the 1-in-20 bad year, a loss curve before and after controls, the return on each control, and a one-page report to print.'))),

      h('section', { id: 'how', class: 'block', 'aria-labelledby': 'how-title', tabindex: '-1' },
        h('h2', { id: 'how-title' }, 'How to use it'),
        h('p', { class: 'intro' }, 'No set-up and no sign-up. Five fictional example businesses are already loaded, so you can start straight away.'),
        h('ol', { class: 'steps' },
          step(1, 'Pick a business', ['Open the ', h('strong', {}, 'risk register'), ' to see all five example businesses side by side, then choose one to look at closely.'], '#/overview', 'Open the risk register'),
          step(2, 'See the loss range', ['Read the expected loss a year and the 1-in-20 bad year. The loss curve shows the chance that a year\'s loss is bigger than any amount.'], '#/scenario', 'See a loss curve'),
          step(3, 'Compare controls', ['Tick fixes such as MFA or offline backups on and off. The numbers update straight away, with each fix\'s cost and return.'], '#/controls', 'Try the controls'),
          step(4, 'Read the result', ['Get a one-page summary in plain sentences, with every source listed. Print it or save it as a PDF for a budget discussion.'], '#/report', 'Open a report'))),

      h('section', { id: 'goal', class: 'block', 'aria-labelledby': 'goal-title' },
        h('h2', { id: 'goal-title' }, 'The goal'),
        h('div', { class: 'goal' },
          h('div', { class: 'card' },
            h('h3', {}, 'By the end, you will know'),
            h('ul', { class: 'ticks' },
              h('li', {}, 'what a cyber incident could cost a business like yours, in ringgit, in a normal year and in a bad one'),
              h('li', {}, 'which risk to deal with first'),
              h('li', {}, 'whether a fix costs less than the loss it avoids, and how long it takes to pay for itself'),
              h('li', {}, 'how to put the case for a security budget in plain numbers'))),
          h('aside', { class: 'card notice', 'aria-labelledby': 'note-title' },
            h('h3', { id: 'note-title' }, 'An honest note'),
            h('p', {}, 'This is a free portfolio and learning project. It is ', h('strong', {}, 'not financial or legal advice'), ', and the results are estimates, not guarantees.'),
            h('p', {}, 'The five example businesses are fictional. Every input is either cited to a public source or labelled an assumption with its reason, and you can check each one in the dashboard. Where no Malaysian data exists, the range is an assumption.')))),

      h('section', { class: 'cta card', 'aria-labelledby': 'cta-title' },
        h('h2', { id: 'cta-title' }, 'Ready to see your risk in ringgit?'),
        h('p', {}, 'Free, no sign-up, and nothing you do leaves your browser.'),
        h('a', { class: 'btn primary big', href: '#/overview' }, 'Explore the dashboard'))),

    h('footer', { class: 'foot' },
      h('p', {}, 'Computed in your browser. Fictional companies. Not financial or legal advice. ', h('a', { href: '#/about' }, 'How it works'))))];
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
