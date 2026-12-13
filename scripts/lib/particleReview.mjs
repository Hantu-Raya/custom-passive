// scripts/particleReview.json: the reviewed particle overrides of the Removal cards (each with the files that
// reference it), the particle names each card watches for new candidates, and the candidates already declined.
// Pure functions; scripts/particle-review.mjs does the searching and writing.

export const REVIEW_PATH = 'scripts/particleReview.json';

// Every overridden particle from the generated Removal data -> [{ path, card, unit, effect }].
export function overriddenParticles(meta, cards) {
  const cardByUnit = new Map(cards.map((card) => [card.unit, card.id]));
  return Object.entries(meta.particleOverrides).flatMap(([unit, effects]) => Object.entries(effects)
    .flatMap(([effect, paths]) => paths.map((path) => ({ path, card: cardByUnit.get(unit) || unit, unit, effect }))))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

// Review items for referrer sets that moved: [{ kind: 'referrers', path, card, added, removed }].
// A new referrer may play the particle somewhere the card does not mean to change; a lost one may mean the
// override no longer does anything. Either way a person looks.
export function referrerChanges(review, current) {
  const items = [];
  for (const [path, now] of Object.entries(current)) {
    const was = new Set(review.overrides[path]?.referencedBy || []);
    const is = new Set(now);
    const added = [...is].filter((file) => !was.has(file)).sort();
    const removed = [...was].filter((file) => !is.has(file)).sort();
    if (added.length || removed.length) items.push({ kind: 'referrers', path, card: review.overrides[path]?.card ?? null, added, removed });
  }
  return items;
}

// Particles in the game that match a card's watch pattern and have no decision yet: [{ kind: 'candidate', path, card }].
export function candidates(review, particlePaths) {
  const decided = new Set([...Object.keys(review.overrides), ...Object.keys(review.declined)]);
  const watches = Object.entries(review.watch).map(([card, source]) => [card, new RegExp(source)]);
  const items = [];
  for (const path of [...particlePaths].sort()) {
    if (decided.has(path)) continue;
    const match = watches.find(([, pattern]) => pattern.test(path));
    if (match) items.push({ kind: 'candidate', path, card: match[0] });
  }
  return items;
}

// What `npm test` holds the file to: every override in the generator has an entry and is no gameplay signal, every
// entry is still an override, and no path is both overridden and declined. -> [problem]
export function reviewProblems(review, overrides) {
  const problems = [];
  const paths = new Set(overrides.map((override) => override.path));
  for (const { path, card } of overrides) {
    const entry = review.overrides[path];
    if (!entry) problems.push(`${path} (${card}) has no entry in ${REVIEW_PATH}; run \`node scripts/particle-review.mjs accept ${path} --card ${card} --reason "..."\``);
    else if (entry.gameplaySignal !== false) problems.push(`${path} is marked as a gameplay signal; it must not be overridden`);
    else if (entry.card !== card) problems.push(`${path} is reviewed for ${entry.card} but overridden by ${card}`);
  }
  for (const path of Object.keys(review.overrides)) {
    if (!paths.has(path)) problems.push(`${path} is accepted in ${REVIEW_PATH} but not in PARTICLE_OVERRIDES; add it there or decline it`);
    if (path in review.declined) problems.push(`${path} is both accepted and declined`);
  }
  for (const [card, source] of Object.entries(review.watch)) {
    try {
      new RegExp(source);
    } catch {
      problems.push(`watch pattern for ${card} is not a valid regular expression`);
    }
  }
  return problems;
}
