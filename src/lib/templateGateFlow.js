// Removal's "Template required" gate as plain logic: an upload or a Refresh starts an action, the hashing and the
// version check finish in any order, and only the latest action may write the status (createActionSequence). The
// page's hook renders the state this reports through onChange; the dependencies are injected so the property tests
// can run every interleaving (test/properties/APP2-gate-latest-action.properties.test.js).
import { createActionSequence } from './actionSequence.js';
import { versionCheckFailureMessage } from './webVersion.js';

export function isWebCheckBusy(webCheck) {
  return webCheck.status === 'checking' || webCheck.status === 'reloading';
}

export function createTemplateGateFlow({
  requiredFileName,
  currentVersion,
  sha256Hex,
  isRequiredSha256,
  fetchDeployedWebVersion,
  isNewerWebVersion,
  storeVerification,
  hasVerification,
  reload,
  formatBatch,
  onChange = () => {}
}) {
  let state = Object.freeze({
    open: !hasVerification(),
    webCheck: Object.freeze({ status: 'idle', error: '' }),
    status: `Template required. Upload ${requiredFileName} to continue.`
  });
  const actions = createActionSequence();
  const set = (patch) => {
    state = Object.freeze({ ...state, ...patch });
    onChange(state);
  };
  const setWebCheck = (status, error = '') => set({ webCheck: Object.freeze({ status, error }) });

  async function checkWebVersion() {
    setWebCheck('checking');
    try {
      const deployed = await fetchDeployedWebVersion();
      const isNewer = isNewerWebVersion(currentVersion, deployed);
      setWebCheck(isNewer ? 'outdated' : 'current');
      return isNewer ? deployed : null;
    } catch (error) {
      const reason = error?.message || String(error);
      setWebCheck('error', reason);
      throw new Error(versionCheckFailureMessage(reason));
    }
  }

  async function onTemplateFile(file) {
    if (!file) return;
    const isLatest = actions.start();
    set({ status: `Checking ${file.name || 'template'} SHA-256...` });
    try {
      const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      if (!isLatest()) return;
      if (isRequiredSha256(hash)) {
        storeVerification();
        set({ open: false });
        return;
      }
      const mismatch = `SHA-256 of ${file.name || 'this archive'} does not match ${requiredFileName}.`;
      // A template that fails the check is often newer than a cached page, so look for an update.
      set({ status: `${mismatch} Checking for a newer web version...` });
      const deployed = await checkWebVersion();
      if (!isLatest()) return;
      set({
        status: deployed
          ? `${mismatch} A newer web version (batch ${formatBatch(deployed.batch)}) is live; press Update to load it, then link the template again.`
          : `${mismatch} This page is current; download ${requiredFileName} from GameBanana.`
      });
    } catch (error) {
      if (isLatest()) set({ status: error?.message || String(error) });
    }
  }

  async function onRefresh() {
    if (isWebCheckBusy(state.webCheck)) return;
    const isLatest = actions.start();
    if (state.webCheck.status === 'outdated') {
      setWebCheck('reloading');
      reload();
      return;
    }
    set({ status: 'Checking for a newer web version...' });
    try {
      const deployed = await checkWebVersion();
      if (!isLatest()) return;
      if (deployed) {
        setWebCheck('reloading');
        set({ status: `Newer web version found (batch ${formatBatch(deployed.batch)}, build ${deployed.commit}). Reloading.` });
        reload();
        return;
      }
      set({ open: !hasVerification(), status: `Web version is up to date (batch ${formatBatch(currentVersion.batch)}). Upload ${requiredFileName} to continue.` });
    } catch (error) {
      if (isLatest()) set({ status: error?.message || String(error) });
    }
  }

  return { getState: () => state, onTemplateFile, onRefresh };
}
