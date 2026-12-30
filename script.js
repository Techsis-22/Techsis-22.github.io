// Work page: filter by what I do and by tool. The address keeps the choice, so a filtered view can be shared.
const chips = [...document.querySelectorAll('.chips button')];
if (chips.length) {
  const tool = document.getElementById('tool'), count = document.getElementById('count'), none = document.querySelector('.none');
  const cards = [...document.querySelectorAll('.wall > li')];
  const ROWS = [[7, 5], [4, 4, 4], [5, 7], [6, 6]];  // twelve columns wide
  let kind = '';
  // Large and small pictures take turns. No row is ever left with a gap, except when only one project is showing.
  const arrange = list => {
    for (let at = 0, r = 0; at < list.length; r++) {
      const left = list.length - at;
      let row = ROWS[r % ROWS.length];
      if (left === 1) row = [7];
      else if (left === 2 || left === 4) row = row.length === 2 ? row : [6, 6];
      else if (left === 3) row = [4, 4, 4];
      row.forEach((w, n) => { const c = list[at + n]; c.style.setProperty('--w', w); c.classList.toggle('small', row.length === 3); });
      at += row.length;
    }
  };
  const show = (save = true) => {
    const want = tool.value.replaceAll(' ', '');
    const seen = cards.filter(c => {
      const ok = (!kind || c.dataset.kind.split(' ').includes(kind)) && (!want || c.dataset.tools.split(' ').includes(want));
      c.hidden = !ok;
      return ok;
    });
    arrange(seen);
    chips.forEach(c => c.setAttribute('aria-pressed', c.dataset.kind === kind));
    none.hidden = seen.length > 0;
    count.textContent = kind || want ? `Showing ${seen.length} ${seen.length === 1 ? 'project' : 'projects'}` : count.dataset.all;
    if (save) history.replaceState(null, '', location.pathname + (tool.value ? '?tool=' + encodeURIComponent(tool.value) : '') + (kind ? '#' + kind : ''));
  };
  const read = () => {
    const h = location.hash.slice(1);
    kind = chips.some(c => c.dataset.kind === h) ? h : '';
    const t = new URLSearchParams(location.search).get('tool');
    tool.value = [...tool.options].some(o => o.value === t) ? t : '';
    show(false);
  };
  chips.forEach(c => c.addEventListener('click', () => { kind = c.dataset.kind; show(); }));
  tool.addEventListener('change', () => show());
  document.getElementById('clear').addEventListener('click', () => { kind = ''; tool.value = ''; show(); });
  addEventListener('hashchange', () => { if (location.hash !== '#contact') read(); });
  read();
}

// Front page: the crossings-out are drawn when they come into view.
const claims = document.querySelector('.audit');
if (claims && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const marks = [...claims.querySelectorAll('del')];
  marks.forEach(m => m.classList.add('waiting'));
  const eye = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('waiting'); eye.unobserve(e.target); } }), { threshold: 1, rootMargin: '0px 0px -12% 0px' });
  marks.forEach(m => eye.observe(m));
}

// Front page: a small SQL engine over the project list. SELECT, WHERE, GROUP BY, ORDER BY, LIMIT or TOP.
function runSql(text, data) {
  const cols = ['name', 'subject', 'tools', 'finding', 'live'];
  const fail = m => { throw new Error(m); };
  const t = text.replace(/--.*$/gm, '').match(/'(?:[^']|'')*'|<>|!=|[(),*=;]|\w+|\S/g) || [];
  let p = 0;
  const up = () => (t[p] || '').toUpperCase(), eat = w => up() === w && !!++p;
  const need = (w, m) => eat(w) || fail(m || `I expected ${w}${t[p] ? ` before "${t[p]}"` : ' at the end'}.`);
  const col = () => { const c = (t[p] || '').toLowerCase(); cols.includes(c) || fail(`There is no column called "${t[p] || ''}". Try ${cols.join(', ')}.`); p++; return c; };
  const str = () => /^'/.test(t[p] || '') ? t[p++].slice(1, -1).replace(/''/g, "'").toLowerCase() : fail("Put text inside single quotes, like 'Python'.");
  const num = () => /^\d+$/.test(t[p] || '') ? +t[p++] : fail('I expected a number there.');
  const count = () => { if (up() !== 'COUNT') return false; p++; need('('); need('*'); need(')'); return true; };
  need('SELECT', 'Start your query with SELECT.');
  let max = eat('TOP') ? num() : Infinity, items = [];
  do {
    if (eat('*')) cols.forEach(c => items.push({ c, as: c }));
    else { const n = count(), c = n ? null : col(); let as = n ? 'count' : c; if (eat('AS')) as = (t[p++] || fail('Give the column a name after AS.')).toLowerCase(); items.push({ c, as }); }
  } while (eat(','));
  need('FROM'); need('PROJECTS', 'The table is called projects.');
  const or = () => { let a = and(); while (eat('OR')) { const l = a, r = and(); a = x => l(x) || r(x); } return a; };
  const and = () => { let a = one(); while (eat('AND')) { const l = a, r = one(); a = x => l(x) && r(x); } return a; };
  const one = () => {
    if (eat('NOT')) { const f = one(); return x => !f(x); }
    if (eat('(')) { const f = or(); need(')'); return f; }
    const c = col(), not = eat('NOT'), v = x => x[c].toLowerCase();
    if (eat('LIKE')) { const r = new RegExp('^' + str().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$'); return x => r.test(v(x)) !== not; }
    if (eat('IN')) { need('('); const l = [str()]; while (eat(',')) l.push(str()); need(')'); return x => l.includes(v(x)) !== not; }
    if (eat('=')) { const s = str(); return x => v(x) === s; }
    if (eat('<>') || eat('!=')) { const s = str(); return x => v(x) !== s; }
    return fail(`After ${c}, use =, <>, LIKE or IN.`);
  };
  let rows = eat('WHERE') ? data.filter(or()) : data.slice(), group = null;
  if (eat('GROUP')) { need('BY'); group = col(); }
  const counted = items.some(i => !i.c);
  if (group || counted) {
    const odd = items.find(i => i.c && i.c !== group);
    if (odd) fail(`Add GROUP BY ${odd.c}, or take ${odd.c} out of SELECT.`);
    const m = new Map(group ? [] : [['', []]]);
    rows.forEach(r => { const k = group ? r[group] : ''; m.has(k) || m.set(k, []); m.get(k).push(r); });
    rows = [...m].map(([k, l]) => ({ [group]: k, '#': l.length }));
  }
  if (eat('ORDER')) {
    need('BY'); const by = [];
    do {
      const alias = items.find(i => i.as === (t[p] || '').toLowerCase());
      const k = alias ? (p++, alias.c || '#') : count() ? '#' : col();
      if (group ? k !== group && k !== '#' : k === '#' && !counted) fail('Order by something you selected.');
      by.push([k, eat('DESC') ? -1 : (eat('ASC'), 1)]);
    } while (eat(','));
    rows.sort((a, b) => { for (const [k, d] of by) { const c = k === '#' ? a[k] - b[k] : a[k].localeCompare(b[k]); if (c) return c * d; } return 0; });
  }
  if (eat('LIMIT')) max = num();
  eat(';');
  if (p < t.length) fail(`I did not understand "${t[p]}".`);
  return { heads: items.map(i => i.as), rows: rows.slice(0, max).map(r => ({ slug: r.slug, cells: items.map(i => ({ name: i.c === 'name', v: r[i.c || '#'] })) })) };
}
const ask = document.getElementById('ask');
if (ask) {
  ask.hidden = false;
  const data = JSON.parse(document.getElementById('data').textContent), box = document.getElementById('sql'), said = document.getElementById('said');
  const out = ask.querySelector('.rowsout'), picks = [...ask.querySelectorAll('.picks button')];
  const el = (tag, text) => { const x = document.createElement(tag); if (text !== undefined) x.textContent = text; return x; };
  const run = (first) => {
    out.classList.toggle('go', first !== true);
    picks.forEach(b => b.setAttribute('aria-pressed', b.dataset.sql === box.value.trim()));
    out.replaceChildren(); out.scrollTop = 0;
    try {
      const r = runSql(box.value, data), n = r.rows.length;
      said.className = ''; said.textContent = n ? `${n} ${n === 1 ? 'row' : 'rows'}` : 'No rows match. Try a different word in the WHERE line.';
      if (!n) return;
      const table = el('table'), head = el('tr');
      r.heads.forEach(h => { const th = el('th', h); th.scope = 'col'; head.append(th); });
      table.append(el('thead')); table.tHead.append(head);
      const body = table.createTBody();
      r.rows.forEach((row, i) => {
        const tr = el('tr'); tr.style.setProperty('--i', Math.min(i, 14));
        row.cells.forEach(c => { const td = el('td'); if (c.name) { const a = el('a', c.v); a.href = `work/${row.slug}.html`; td.append(a); } else td.textContent = c.v; tr.append(td); });
        body.append(tr);
      });
      out.append(table);
    } catch (e) { said.className = 'bad'; said.textContent = e.message; }
  };
  picks.forEach(b => b.addEventListener('click', () => { box.value = b.dataset.sql; run(); }));
  document.getElementById('run').addEventListener('click', run);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  box.value = picks[0].dataset.sql; run(true);
}

// First screen: figures from the audit project sit behind the picture. Passing over a wrong one shows the corrected figure.
const field = document.querySelector('.field');
if (field) {
  const hero = field.parentElement, hunt = hero.querySelector('.hunt'), note = hunt.firstElementChild, g = field.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const WRONG = [['Profit', '₦16,617,270', '₦14,590,425'], ['Abuja profit', '₦3,218,285', '₦1,698,100'], ['Revenue', '₦47,500,870', '₦46,679,725'], ['Return rate', '8.8%', '8.6%']];
  const RIGHT = [['Lagos profit', '₦4,579,900'], ['May revenue', '₦7,008,500'], ['In-store returns', '6.4%'], ['Electronics', '₦29,346,500'], ['Kano profit', '₦3,243,600'], ['January revenue', '₦6,722,250'], ['Online returns', '9.7%'], ['Ibadan profit', '₦2,730,325'], ['Home', '₦13,206,300'], ['June revenue', '₦5,397,250'], ['WhatsApp returns', '11.9%'], ['Accessories', '₦4,126,925'], ['Port Harcourt profit', '₦2,338,500'], ['August revenue', '₦3,167,425'], ['Average discount', '8.0%'], ['March revenue', '₦6,298,725'], ['July revenue', '₦6,378,275']];
  const H = 64, found = new Set();
  let W = 172, cells = [], w = 0, h = 0, mx = -999, my = -999, sweep = calm ? 2 : 0, seen = true, going = false, last = 0;
  const lay = () => {
    const r = hero.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    w = r.width; h = r.height; field.width = w * d; field.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
    if (!field.offsetWidth) { hunt.hidden = true; cells = []; return; }
    hunt.hidden = false; W = w < 1500 ? 152 : 172;
    const pad = parseFloat(getComputedStyle(hero).paddingLeft);
    const boxes = [...hero.querySelectorAll('.intro p, .hero h1 span')].concat([...document.querySelectorAll('.top')]).map(e => {
      const s = document.createRange(); s.selectNodeContents(e); const b = s.getBoundingClientRect();
      return [b.left - r.left - 14, b.top - r.top - 6, b.right - r.left + 14, b.bottom - r.top + 6];
    });
    const me = hero.querySelector('.me').getBoundingClientRect(), left = me.left - r.left, wide = me.width, edge = left + wide * .12;
    cells = []; let k = 0;
    for (let y = 84; y < h - 40; y += H) for (let x = pad; x < w - W + 24; x += W) {
      if (boxes.some(b => x < b[2] && x + W - 24 > b[0] && y < b[3] && y + 44 > b[1])) continue;
      if (y > h * .4 && x + W - 40 > left + wide * .1 && x < left + wide * .9) continue;   // not over the suit
      cells.push({ x, y, free: x + W - 30 < edge, a: 0, f: RIGHT[k++ % RIGHT.length] });
    }
    const free = cells.filter(c => c.free), n = free.length < WRONG.length ? 0 : WRONG.length;
    for (let i = 0; i < n; i++) { const c = free[Math.floor((i + .5) * free.length / n)]; c.f = WRONG[i]; c.i = i; }
    hunt.hidden = !n;
  };
  const tell = () => {
    const n = found.size;
    if (n < WRONG.length) note.textContent = `${n} of 4 found. ${WRONG.length - n} still hiding.`;
    else { note.textContent = 'All four found. '; const a = document.createElement('a'); a.href = 'work/audit.html'; a.textContent = 'See how I checked them'; note.append(a); }
  };
  const paint = dt => {
    if (sweep < 1.4) sweep += dt * .75;
    g.clearRect(0, 0, w, h);
    let busy = sweep < 1.4;
    for (const c of cells) {
      const cx = c.x + 62, cy = c.y + 22, near = Math.max(0, 1 - Math.hypot(cx - mx, (cy - my) * 1.25) / 210);
      const beam = Math.max(0, 1 - Math.abs(cx / w - sweep) * 7), hit = c.i !== undefined && found.has(c.i);
      const to = hit ? 1 : Math.max(near, beam * .75);
      c.a += (to - c.a) * (calm ? 1 : Math.min(1, dt * 9)); if (Math.abs(to - c.a) > .01) busy = true;
      g.globalAlpha = .26 + c.a * .74;
      g.font = '400 13px Sometype, Consolas, monospace'; g.fillStyle = '#c9bcc1'; g.fillText(c.f[0], c.x, c.y + 12);
      g.font = '500 17px Sometype, Consolas, monospace'; g.fillStyle = '#f3edef';
      if (!hit) { g.fillText(c.f[1], c.x, c.y + 33); continue; }
      const wide = g.measureText(c.f[1]).width; c.s = Math.min(1, (c.s || 0) + (calm ? 1 : dt * 3)); if (c.s < 1) busy = true;
      g.globalAlpha = .62; g.fillText(c.f[1], c.x, c.y + 33);
      g.globalAlpha = 1; g.fillStyle = '#e4587c'; g.fillRect(c.x - 2, c.y + 27, (wide + 4) * c.s, 2);
      g.globalAlpha = c.s; g.fillStyle = '#ff9db4'; g.fillText(c.f[2], c.x, c.y + 53);
    }
    g.globalAlpha = 1; return busy;
  };
  const draw = now => {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    going = paint(dt) && seen; if (going) requestAnimationFrame(draw);
  };
  const wake = () => { if (!going && seen) { going = true; last = performance.now(); requestAnimationFrame(draw); } };
  const point = e => {
    const r = hero.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top;
    for (const c of cells) if (c.i !== undefined && !found.has(c.i) && mx > c.x - 12 && mx < c.x + 130 && my > c.y - 8 && my < c.y + 48) { found.add(c.i); tell(); }
    wake();
  };
  hero.addEventListener('pointermove', point); hero.addEventListener('pointerdown', point);
  hero.addEventListener('pointerleave', () => { mx = my = -999; wake(); });
  new ResizeObserver(() => { const r = hero.getBoundingClientRect(); if (r.width !== w || r.height !== h) { lay(); paint(0); wake(); } }).observe(hero);
  if ('IntersectionObserver' in window) new IntersectionObserver(l => { seen = l[0].isIntersecting; wake(); }).observe(hero);
  document.fonts.load('500 17px Sometype', '₦0').then(() => { lay(); paint(0); wake(); });
}

// video page: starting one video pauses the others
document.addEventListener("play", e => document.querySelectorAll("video").forEach(v => v !== e.target && v.pause()), true);
