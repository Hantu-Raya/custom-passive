// Template-gate actions (an upload, a Refresh) finish in any order. Each start() returns that action's isLatest
// check, which turns false as soon as a newer action starts: only the latest action may write the gate status.
export function createActionSequence() {
  let latest = 0;
  return {
    start() {
      latest += 1;
      const action = latest;
      return () => action === latest;
    }
  };
}
