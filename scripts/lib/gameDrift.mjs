// Compares the game manifest with a pak01 listing (GameTracking's pak01_dir.txt, or the install's directory) and
// describes what went stale: the status file the page reads, the drift issue the watcher posts, and the replay.
// Only pak01 members are checked. Loose files and the mods repo are not in GameTracking; update:game checks those.
import { triageLines } from './gameDriftClassify.mjs';

const SECTION_USE = {
  data: "The Shop's item data",
  presets: 'The Shop presets (upstream: a new GameBanana batch)'
};

// path -> { crc, size, uses: [{ section, role, units }] } for every pak01 input of the manifest.
export function manifestPins(manifest) {
  const pins = new Map();
  for (const [section, { inputs }] of Object.entries(manifest.sections || {})) {
    for (const input of inputs) {
      if (input.kind !== 'pak') continue;
      const pin = pins.get(input.path) || { crc: input.crc, size: input.size, uses: [] };
      pin.uses.push({ section, role: input.role, units: input.units || [] });
      pins.set(input.path, pin);
    }
  }
  return pins;
}

// Every pinned path whose entry in `directory` (Map path -> { crc, size }) differs. A pin with crc null is a file
// that did not exist when pinned. -> [{ path, change: 'modified' | 'added' | 'removed', was, now, uses }]
export function compareDirectory(pins, directory) {
  const changes = [];
  for (const [path, pin] of pins) {
    const entry = directory.get(path);
    const now = entry ? { crc: entry.crc, size: entry.size } : null;
    const was = pin.crc === null ? null : { crc: pin.crc, size: pin.size };
    if (!was && !now) continue;
    if (was && now && was.crc === now.crc && was.size === now.size) continue;
    changes.push({ path, change: !was ? 'added' : !now ? 'removed' : 'modified', was, now, uses: pin.uses });
  }
  return changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)); // code-point order, the same on every machine
}

// The Removal cards a change makes unsafe to build. Page images and fonts (role 'asset') block nothing; a shared
// Removal input without units (the null particle every override points at) blocks every card.
export function cardsForChange(change, cards) {
  const ids = new Set();
  for (const use of change.uses) {
    if (use.section !== 'removal' || use.role === 'asset') continue;
    for (const card of cards) {
      if (use.units.length === 0 || use.units.includes(card.unit)) ids.add(card.id);
    }
  }
  return [...ids];
}

function usedBy(change, cards) {
  const parts = [];
  for (const use of change.uses) {
    if (use.role === 'asset') parts.push(use.section === 'removal' ? 'An image or font on the Removal page' : 'An image or font in the Shop');
    else if (use.section !== 'removal') parts.push(SECTION_USE[use.section] || use.section);
    else if (use.units.length === 0) parts.push('Every Removal card');
    else parts.push(cards.filter((card) => use.units.includes(card.unit)).map((card) => card.title).join(', ') || use.units.join(', '));
  }
  return [...new Set(parts)].join('; ');
}

// The status file (`game-status.json` on the status branch). `cards`: [{ id, unit, title }] from REMOVAL_EDITS.
// `seasonal`: the seasonal note lines (seasonalNotes), shown even when nothing is stale.
export function driftStatus({ manifest, directory, cards, gt = {}, checkedAt = new Date().toISOString(), seasonal = [] }) {
  const changes = compareDirectory(manifestPins(manifest), directory).map((change) => ({
    ...change,
    cards: cardsForChange(change, cards),
    usedBy: usedBy(change, cards)
  }));
  const shopChanges = changes.filter((change) => change.uses.some((use) => use.section !== 'removal' && use.role !== 'asset'));
  return {
    format: 1,
    checkedAt,
    gt: { commit: gt.commit || null, time: gt.time || null, build: gt.build ?? null },
    builtFor: Object.fromEntries(Object.entries(manifest.sections || {}).map(([section, value]) => [section, value.clientVersion ?? null])),
    state: changes.length ? 'stale' : 'current',
    staleCards: [...new Set(changes.flatMap((change) => change.cards))].sort(),
    shop: {
      state: shopChanges.length ? 'stale' : 'current',
      upstream: shopChanges.some((change) => change.uses.some((use) => use.section === 'presets'))
    },
    changes: changes.map(({ path, change, was, now, cards: ids, usedBy: by }) => ({ path, change, was, now, cards: ids, usedBy: by })),
    seasonal,
    disabledCards: []
  };
}

// The status with a triage (classifyDrift) folded in: each change gets its class and why, and `triage` holds the
// overall class and the lines the issue prints under it (the pin difference, stop and candidates). A null triage
// (nothing changed) leaves the status as it is.
export function withTriage(status, triage) {
  if (!triage) return status;
  const byPath = new Map(triage.changes.map((item) => [item.path, item]));
  return {
    ...status,
    changes: status.changes.map((change) => ({ ...change, class: byPath.get(change.path)?.class ?? null, why: byPath.get(change.path)?.why ?? null })),
    triage: { class: triage.class, lines: triageLines(triage, { files: false }) }
  };
}

// What each triage class tells the reader to expect (scripts/lib/gameDriftClassify.mjs has the rules).
const TRIAGE_MEANING = {
  regen: 'The Removal rules, run on GameTracking\'s text for this build, give the records, fields and counts the site was built from. Expect `update:game` to regenerate cleanly.',
  review: 'Something here needs a person: a pin difference, a clip, material or the empty particle, or a file that came or went. Expect `update:game` to stop with exit 10 or to list in-game checks; the table says why per file.',
  stop: 'Game data now names a particle a Removal card blanks, so the card would change more than it says. Do not regenerate until the owner has reviewed it.'
};

const STOP_STEPS = [
  'Do not run `update:game`. Post the `stop` lines above as a comment, ask the owner to review them and stop.',
  '',
  'The owner runs `node scripts/particle-review.mjs referrers` on the machine with Deadlock installed at this build. If every new referrer is fine, `node scripts/particle-review.mjs referrers --accept` records them, and once that is merged the next watcher run triages again. If not, the override comes out of the card.'
];

function triageSection(triage) {
  if (!triage) return [];
  return ['', `## Triage: ${triage.class}`, '', TRIAGE_MEANING[triage.class], ...(triage.lines.length ? ['', ...triage.lines.map((line) => `- ${line}`)] : [])];
}

function describeEntry(entry) {
  return entry ? `CRC \`${entry.crc}\`, ${entry.size} bytes` : 'absent';
}

// The drift issue body: a task an agent can finish with no other context (docs/game-update.md has the rest).
export function driftIssue(status, cards) {
  const built = [...new Set(Object.values(status.builtFor).filter((build) => build !== null))].sort((a, b) => a - b);
  const titleOf = new Map(cards.map((card) => [card.id, card.title]));
  const lines = [
    `# Game update: Deadlock build ${status.gt.build ?? '?'} (site was built for ${built.join(', ') || '?'})`,
    '',
    'Deadlock changed files this site ships copies of. Until they are rebuilt, the cards listed below are blocked for visitors. This issue is the whole task; you need no other context. The full guide is `docs/game-update.md`.',
    '',
    '## What changed',
    '',
    `GameTracking commit \`${(status.gt.commit || '?').slice(0, 7)}\`${status.gt.time ? `, ${status.gt.time.slice(0, 10)}` : ''}.`,
    '',
    ...(status.triage
      ? ['| File | Before | After | Used by | Triage |', '|---|---|---|---|---|',
        ...status.changes.map((change) => `| \`${change.path}\` | ${describeEntry(change.was)} | ${describeEntry(change.now)} | ${change.usedBy} | ${change.class}: ${change.why} |`)]
      : ['| File | Before | After | Used by |', '|---|---|---|---|',
        ...status.changes.map((change) => `| \`${change.path}\` | ${describeEntry(change.was)} | ${describeEntry(change.now)} | ${change.usedBy} |`)]),
    '',
    status.staleCards.length
      ? `Blocked for visitors now: ${status.staleCards.map((id) => titleOf.get(id) || id).join(', ')}.`
      : 'No Removal card is blocked: the changed files are images, fonts or Shop inputs.',
    ...(status.shop.state === 'stale' ? ['', `The Shop shows a notice that its data is older than the game${status.shop.upstream ? '. Its presets also need a new GameBanana batch' : ''}.`] : []),
    ...triageSection(status.triage),
    ...(status.seasonal?.length ? ['', '## Seasonal', '', 'A note, not a task: these cards only do something while a season is on (docs/game-update.md, Seasonal cards).', '', ...status.seasonal.map((line) => `- ${line}`)] : []),
    '',
    '## Do this',
    '',
    ...(status.triage?.class === 'stop' ? STOP_STEPS : [
    'On the Windows machine with Deadlock installed, from the repo root, on a clean tree:',
    '',
    '```',
    'npm run doctor',
    'npm run update:game',
    '```',
    '',
    'Then follow the exit code:',
    '',
    '- **Exit 0:** run `npm run update:game -- --open-pr` and post the PR link here.',
    '- **Exit 10:** read `.tmp/update-summary.md`. If every `Review` line says `explained: true`, run `npm run update:game -- --accept-pins` (it regenerates and checks everything again) and follow its exit code. If any line says `explained: false`, paste the summary here and stop; the owner decides.',
    '- **Exit 20:** the machine is not ready. Paste the failing `doctor` line here and stop. Do not work around it.',
    '- **Exit 1:** paste the name of the failing step and the last 20 lines of its log (`.tmp/update/<step>.log`) here and stop.',
    ]),
    '',
    '## Not part of this task',
    '',
    ...(status.shop.upstream ? ['- The Shop presets come from the GameBanana batch, which is built in the mods repo. A new batch is needed; that is the owner\'s work. Do not touch the mods repo.'] : ['- Do not touch the mods repo.']),
    '- Do not edit `*.generated.*` files, `public/templates/`, `scripts/removalPins.json` or `e2e/__screenshots__/` by hand.',
    '- Do not commit any file the report does not list.',
    '',
    '## Done when',
    '',
    ...(status.triage?.class === 'stop'
      ? ['- The `stop` lines are posted here and the owner is asked to review them. The update itself waits for the next triage.']
      : [`- A PR from \`game-update/${status.gt.build ?? '<build>'}\` is open and CI is green.`, '- The PR body lists any in-game checks still owed.']),
    '- After the merge, the watcher closes this issue on its next run, when every file above matches the manifest.',
    ''
  ];
  return lines.join('\n');
}

// Replays GameTracking history: `steps` ascending [{ build, commit, time, directory }]. The manifest's pak01 paths
// are pinned at the first step (absent files pinned as absent) and re-pinned after each report, as if the owner
// updated at once, so every reported step is a build that changed something the site uses.
export function replayDrift(manifest, steps) {
  const pins = new Map();
  for (const [path, pin] of manifestPins(manifest)) {
    const entry = steps[0]?.directory.get(path);
    pins.set(path, { crc: entry ? entry.crc : null, size: entry ? entry.size : null, uses: pin.uses });
  }
  const events = [];
  for (const step of steps.slice(1)) {
    const changes = compareDirectory(pins, step.directory);
    if (!changes.length) continue;
    events.push({ build: step.build, commit: step.commit, time: step.time, changes });
    for (const change of changes) {
      const pin = pins.get(change.path);
      pins.set(change.path, { crc: change.now ? change.now.crc : null, size: change.now ? change.now.size : null, uses: pin.uses });
    }
  }
  return events;
}
