// Decisions the hourly watcher makes, kept free of network calls so they can be tested.

export const DRIFT_LABEL = 'game-drift';
export const KILL_LABEL = 'kill-switch';
const SIX_HOURS = 6 * 60 * 60 * 1000;

// Open issues labelled kill-switch titled `disable: <card id>` (or `disable: *`) -> disabledCards. The reason is the
// first non-empty line of the body. Titles naming no known card are returned in `ignored` so the run can say so.
export function disabledFromIssues(issues, cardIds) {
  const known = new Set(cardIds);
  const disabled = [];
  const ignored = [];
  for (const issue of issues) {
    const match = /^\s*disable:\s*(\S+)\s*$/i.exec(issue.title || '');
    const id = match && match[1].toLowerCase();
    if (!id || (id !== '*' && !known.has(id))) {
      ignored.push(issue.number);
      continue;
    }
    const reason = (issue.body || '').split('\n').map((line) => line.trim()).find(Boolean) || 'Switched off by the site owner.';
    disabled.push({ id, reason: reason.slice(0, 300), issue: issue.number });
  }
  return { disabled: disabled.sort((a, b) => a.issue - b.issue), ignored };
}

// The second signal: Steam's change number for the app, from steamcmd.net. It moves on any change to the app, so it
// says only "something changed". If it moved and GameTracking has had no commit for six hours, GameTracking may be
// behind. -> { changeNumber, movedAt, gtBehind }
export function steamSignal(previous, changeNumber, now, gtTime) {
  if (changeNumber === null || changeNumber === undefined) return previous || { changeNumber: null, movedAt: null, gtBehind: false };
  const moved = previous && previous.changeNumber !== null && previous.changeNumber !== changeNumber;
  const movedAt = moved ? now : previous?.movedAt ?? null;
  const gtBehind = Boolean(movedAt && gtTime && Date.parse(gtTime) < Date.parse(movedAt) && Date.parse(now) - Date.parse(movedAt) >= SIX_HOURS);
  return { changeNumber, movedAt, gtBehind };
}

// What to do with the one game-drift issue. -> { action: 'create' | 'update' | 'close' | 'none', title?, body? }
export function issuePlan(status, openIssue, body) {
  const title = body.split('\n')[0].replace(/^#\s*/, '');
  if (status.state === 'stale') {
    if (!openIssue) return { action: 'create', title, body };
    if (openIssue.title !== title || (openIssue.body || '').trim() !== body.trim()) return { action: 'update', number: openIssue.number, title, body };
    return { action: 'none', number: openIssue.number };
  }
  if (openIssue) return { action: 'close', number: openIssue.number, comment: `Every file the site ships copies of matches the manifest again (GameTracking build ${status.gt.build}). Closing.` };
  return { action: 'none' };
}

// A new GameBanana batch means the Shop's presets changed upstream; the deploy syncs it at build time, so a new
// mdate starts a deploy. The status file remembers the last mdate seen, so each batch deploys once.
// -> { mdate, deploy }
export function gamebananaPlan(previousMdate, committedMdate, liveMdate) {
  if (!liveMdate) return { mdate: previousMdate ?? committedMdate ?? null, deploy: false };
  const known = previousMdate ?? committedMdate ?? null;
  return { mdate: liveMdate, deploy: known !== null && liveMdate !== known };
}
