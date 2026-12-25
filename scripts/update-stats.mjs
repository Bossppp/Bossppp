import { readFile, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('Set GITHUB_TOKEN first');

// ---------- 1. Fetch the totals ----------
const query = `{
  viewer {
    login
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
      nodes { stargazerCount }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));

const { login, repositories, contributionsCollection: c } = json.data.viewer;
const weeks = c.contributionCalendar.weeks;
const days = weeks.flatMap((w) => w.contributionDays);
const total = c.contributionCalendar.totalContributions;
const commits = c.totalCommitContributions;
const prs = c.totalPullRequestContributions;
const stars = repositories.nodes.reduce((n, r) => n + r.stargazerCount, 0);

let best = 0;
let run = 0;
for (const d of days) {
  run = d.contributionCount ? run + 1 : 0;
  best = Math.max(best, run);
}
let current = 0;
let i = days.length - 1;
if (!days[i].contributionCount) i--;
while (i >= 0 && days[i].contributionCount) { current++; i--; }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- 2. Pixel drawing helpers ----------
const FONT={A:'010 101 111 101 101',B:'110 101 110 101 110',C:'011 100 100 100 011',D:'110 101 101 101 110',E:'111 100 110 100 111',F:'111 100 110 100 100',G:'011 100 101 101 011',H:'101 101 111 101 101',I:'111 010 010 010 111',J:'001 001 001 101 010',K:'101 101 110 101 101',L:'100 100 100 100 111',M:'10001 11011 10101 10001 10001',N:'1001 1101 1011 1001 1001',O:'010 101 101 101 010',P:'110 101 110 100 100',Q:'010 101 101 110 011',R:'110 101 110 101 101',S:'011 100 010 001 110',T:'111 010 010 010 010',U:'101 101 101 101 111',Y:'101 101 010 010 010','+':'000 010 111 010 000',V:'101 101 101 101 010',' ':'00 00 00 00 00','/':'001 001 010 100 100','-':'000 000 111 000 000',0:'111 101 101 101 111',1:'110 010 010 010 111',2:'111 001 111 100 111',3:'111 001 111 001 111',4:'101 101 111 001 001',5:'111 100 111 001 111',6:'111 100 111 101 111',7:'111 001 010 010 010',8:'111 101 111 101 111',9:'111 101 111 001 111'};
const PALETTE = { r: '#ff6b4a', w: '#f4efe1', c: '#58e0c8', o: '#ff8f70', b: '#ffb648', k: '#10212b', y: '#ffd35c', g: '#8fa3a6' };

const pa = (fill, d) => (d ? `<path fill="${fill}" d="${d}"/>` : '');
const runs = (rows, x0, y0, s, on) =>
  rows.map((r, j) => [...r.matchAll(new RegExp(on + '+', 'g'))].map((m) => {
    const w = m[0].length * s;
    return `M${x0 + m.index * s} ${y0 + j * s}h${w}v${s}h-${w}z`;
  }).join('')).join('');
const text = (t, x, y, s) => {
  let d = '';
  for (const ch of String(t)) {
    const g = FONT[ch].split(' ');
    d += runs(g, x, y, s, '1');
    x += (g[0].length + 1) * s;
  }
  return [d, x - s];
};
const spr = (s, y = 0) => Object.entries(PALETTE).map(([k, col]) => pa(col, runs(s.split(' '), 0, y, 1, k))).join('');
const svg = (w, h, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">${body}</svg>`;
const box = (a, x, w, h) =>
  pa(a, `M${x + 4} 0h${w - 8}v4h4v${h - 8}h-4v4H${x + 4}v-4H${x}V4h4z`) +
  pa('#10212b', `M${x + 4} 4h${w - 8}v${h - 8}h-${w - 8}z`);
// prettier-ignore
const bot=`${spr('......r...... ......w...... ..wwwwwwwww.. ..wkkkkkkkw.. ..wkkckkckw.. ..wkkkkkkkw.. ..wwwwwwwww.. ....ggggg.... .wwwwwwwwwww. .g.wwbbbww.g. .g.wwbbbww.g. ...wwwwwww...')}<g class="a">${spr('....gg..gg... ...gg....gg.. ...rr....rrr.',12)}</g><g class="b">${spr('.....ggg..... .....ggg..... .....rrrr....',12)}</g>`;

// ---------- 3. assets/stats.svg ----------
const statsLabel = `${plural(commits, 'commit')}, ${plural(prs, 'pull request')}, ${plural(stars, 'star')}, best streak ${plural(best, 'day')}`;
const tiles = [
  [commits, 'COMMITS', '#58e0c8', '........ ..cccc.. .cc..cc. cc....cc cc....cc .cc..cc. ..cccc.. ........'],
  [prs, 'PULL REQS', '#7fc4ff', 'ww...w.. ww..wwww .w...w.w .w.....w .w.....w .w.....w ww....ww ww....ww'],
  [stars, 'STARS', '#ffd35c', '...yy... ...yy... yyyyyyyy yyyyyyyy .yyyyyy. .yyyyyy. .yy..yy. .y....y.'],
  [best, 'BEST STREAK', '#ff6b4a', '...r.... ...rr... ..rrr.r. .rrrrrr. rrryyrrr rryyyyrr rryyyyrr .rryyrr.'],
];
const stats = svg(824, 92, `GitHub activity in the last year: ${statsLabel}`,
  `<g shape-rendering="crispEdges">${tiles.map(([n, label, color, icon], q) => {
    const x = q * 208;
    const [num, end] = text(n, x + 62, 18, 7);
    const unit = q === 3 && n < 100 ? text(n === 1 ? 'DAY' : 'DAYS', end + 10, 38, 3)[0] : '';
    return box(color, x, 200, 92) +
      `<g transform="translate(${x + 16} 30) scale(4)">${spr(icon)}</g>` +
      pa('#f4efe1', num + unit) + pa(color, text(label, x + 62, 62, 3)[0]);
  }).join('')}</g>`);

// ---------- 4. assets/activity.svg ----------
const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const COLORS = ['#17393f', '#2f7d76', '#3fb3a2', '#7df0da', '#ffd35c'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const cells = ['', '', '', '', ''];
let months = '';
weeks.forEach((week, col) => week.contributionDays.forEach((d) => {
  const x = 20 + col * 12;
  cells[LEVELS.indexOf(d.contributionLevel)] += `M${x} ${38 + d.weekday * 12}h10v10h-10z`;
  if (d.date.endsWith('-01')) months += text(MONTHS[Number(d.date.slice(5, 7)) - 1], x, 20, 2)[0];
}));
const css = '.m{animation:m 24s linear infinite}.a{animation:f .4s steps(1) infinite}.b{opacity:0;animation:f .4s -.2s steps(1) infinite}@keyframes m{from{transform:translateX(8px)}to{transform:translateX(788px)}}@keyframes f{0%{opacity:1}50%{opacity:0}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
const side = [
  ['CURRENT STREAK', plural(current, 'day').toUpperCase()],
  ['BEST STREAK', plural(best, 'day').toUpperCase()],
  ['CONTRIBUTIONS', total],
];
const activity = svg(824, 176, `Contribution calendar: ${plural(total, 'contribution')} in the last year, current streak ${plural(current, 'day')}, best streak ${plural(best, 'day')}`,
  `<style>${css}</style><g shape-rendering="crispEdges">${box('#58e0c8', 0, 824, 176)}${pa('#a9bcbd', months)}` +
  cells.map((d, n) => pa(COLORS[n], d)).join('') +
  side.map(([l, v], n) => pa('#a9bcbd', text(l, 682, 20 + n * 40, 2)[0]) + pa('#f4efe1', text(v, 682, 34 + n * 40, 3)[0])).join('') +
  `${pa('#0c1a21', 'M4 164h816v8H4z')}${pa('#58e0c8', 'M4 163h816v2H4z')}` +
  `<g class="m" transform="translate(20 0)"><g transform="translate(0 133) scale(2)">${bot}</g></g></g>`);

// ---------- 5. Save ----------
const until = new Date(`${days.at(-1).date}T00:00:00Z`)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const swap = (doc, pattern, line) => {
  if (!pattern.test(doc)) throw new Error(`README.md: no line matches ${pattern}`);
  return doc.replace(pattern, () => line);
};
let readme = await readFile('README.md', 'utf8');
readme = swap(readme, /^<img src="\.\/assets\/stats\.svg".*$/m, `<img src="./assets/stats.svg" width="100%" alt="${statsLabel}" />`);
readme = swap(readme, /^<img src="\.\/assets\/activity\.svg".*$/m, `<img src="./assets/activity.svg" width="100%" alt="Contribution calendar: ${plural(total, 'contribution')} in the last year" />`);
readme = swap(readme, /^<sub>.*GitHub activity.*<\/sub>$/m, `<sub>GitHub activity, public and private, for the 12 months to ${until}.</sub>`);
await writeFile('assets/stats.svg', stats);
await writeFile('assets/activity.svg', activity);
await writeFile('README.md', readme);
console.log(`${login}: ${total} contributions, ${statsLabel}, current streak ${plural(current, 'day')}`);
