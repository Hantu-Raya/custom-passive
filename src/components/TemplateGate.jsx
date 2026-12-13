// The "Template required" gate and the web-version Refresh button, shared by the Shop and Removal.
// Styles stay in global.css (Removal loads it too). Without preset props the preset rows are left out.
import { PRESET_TEMPLATES, REQUIRED_GAMEBANANA_TEMPLATE } from '../lib/presetTemplates.js';
import { WEB_VERSION, formatBatch, formatBuildDate } from '../lib/webVersion.js';
import { isWebCheckBusy } from '../lib/templateGateFlow.js';
import { freshnessText } from '../lib/downloadInfo.js';
import { useDownloadFreshness } from '../lib/gameStatus.js';
import { REMOVAL_EDITS } from '../lib/removalEdits.js';

const CARD_IDS = REMOVAL_EDITS.map((edit) => edit.id);

export const WEB_CHECK_STATES = Object.freeze({
  idle: { tone: 'idle', label: 'Not checked yet' },
  checking: { tone: 'idle', label: 'Checking…' },
  current: { tone: 'ok', label: 'Up to date' },
  outdated: { tone: 'update', label: 'Newer version available' },
  reloading: { tone: 'update', label: 'Update found, reloading…' },
  error: { tone: 'warn', label: 'Check failed' }
});

export function WebRefreshButton({ webCheck, onRefresh, class: className, testId }) {
  const isChecking = isWebCheckBusy(webCheck);
  const isUpdate = webCheck.status === 'outdated';
  return (
    <button
      type="button"
      class={`${className}${isUpdate ? ' is-update' : ''}`}
      data-testid={testId}
      onClick={onRefresh}
      disabled={isChecking}
      aria-busy={isChecking}
      title={isUpdate ? 'Load the newer web version; your selection is kept' : 'Check for a newer web version and recheck the template'}
    >
      <span class="verification-refresh-icon" aria-hidden="true">↻</span>
      <span class="verification-refresh-label">{isChecking ? 'Checking' : isUpdate ? 'Update' : 'Refresh'}</span>
    </button>
  );
}

export default function TemplateGate({
  presetTemplateId,
  selectedPresetTemplate,
  onPresetTemplateChange,
  onTemplateFile,
  webCheck,
  onRefresh,
  status
}) {
  const webState = WEB_CHECK_STATES[webCheck.status];
  const hasPreset = Boolean(selectedPresetTemplate);
  // Returning players land here when a new batch or the 12-hour check sends them back: say if their download is old.
  const freshnessLine = freshnessText(useDownloadFreshness(CARD_IDS));
  return (
    <div class="template-gate-backdrop" data-testid="template-gate">
      <section class="template-gate-dialog" role="dialog" aria-modal="true" aria-labelledby="template-gate-heading">
        <header class="template-gate-heading">
          <h2 id="template-gate-heading">Template required</h2>
        </header>
        <div class="template-gate-body">
          {hasPreset && <div class="template-gate-row preset-template-panel">
            <div class="preset-template-header">
              <label for="template-gate-preset">Template type</label>
              <p class="template-gate-hint">Choose your preset.</p>
            </div>
            <div class="preset-template-select-wrap">
              <select
                id="template-gate-preset"
                data-testid="template-gate-preset"
                value={presetTemplateId}
                title={selectedPresetTemplate.label}
                onInput={(event) => onPresetTemplateChange(event.currentTarget.value)}
                onChange={(event) => onPresetTemplateChange(event.currentTarget.value)}
              >
                {PRESET_TEMPLATES.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.label}</option>
                ))}
              </select>
              <span aria-hidden="true">↓</span>
            </div>
          </div>}
          <dl class="template-gate-details">
            <div class="template-gate-row">
              <dt>Required archive</dt>
              <dd>{REQUIRED_GAMEBANANA_TEMPLATE.fileName}</dd>
            </div>
            <div class="template-gate-row">
              <dt>SHA-256</dt>
              <dd class="template-gate-sha">{REQUIRED_GAMEBANANA_TEMPLATE.sha256}</dd>
            </div>
            {hasPreset && <div class="template-gate-row">
              <dt>Preset selected</dt>
              <dd>{selectedPresetTemplate.presetItemIds.length} item{selectedPresetTemplate.presetItemIds.length === 1 ? '' : 's'}</dd>
            </div>}
          </dl>
          <div class="template-gate-row">
            <div class="template-gate-row-label">
              <strong>GameBanana template</strong>
              <p class="template-gate-hint">Get the required archive.</p>
            </div>
            <a
              class="gamebanana-template-link"
              data-testid="template-gate-link"
              href={REQUIRED_GAMEBANANA_TEMPLATE.downloadPageUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open GameBanana page
            </a>
          </div>
          <div class="template-gate-row">
            <div class="template-gate-row-label">
              <strong>Link template</strong>
              <p class="template-gate-hint">Files stay local.</p>
            </div>
            <label
              class="template-gate-dropzone"
              for="template-gate-file"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer?.files?.[0];
                if (file) onTemplateFile(file);
              }}
            >
              <span>Choose archive</span>
              <em>or drop it here</em>
              <input
                id="template-gate-file"
                class="template-gate-file"
                data-testid="template-gate-file"
                type="file"
                accept=".7z,application/x-7z-compressed"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) onTemplateFile(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
          </div>
          <div class="template-gate-row" data-testid="template-gate-web-version">
            <div class="template-gate-row-label">
              <strong>Web version</strong>
              <p class={`template-gate-hint verification-state is-${webState.tone}`} data-testid="template-gate-web-state" title={webCheck.error || `Build ${WEB_VERSION.commit}, ${formatBuildDate(WEB_VERSION.builtAt)}`}>
                {`Batch ${formatBatch(WEB_VERSION.batch)}`}<em>{webState.label}</em>
              </p>
            </div>
            <WebRefreshButton class="template-gate-refresh" testId="template-gate-refresh" webCheck={webCheck} onRefresh={onRefresh} />
          </div>
          {freshnessLine && <p class="template-gate-freshness" data-testid="template-gate-freshness">{freshnessLine}</p>}
          <p class="template-gate-status" data-testid="template-gate-status" aria-live="polite">{status}</p>
        </div>
      </section>
    </div>
  );
}
