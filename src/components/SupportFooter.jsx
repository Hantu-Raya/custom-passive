// The Ko-fi support strip (top supporters + Donate), shared by the Shop and Removal pages.
// The leaderboard rows are the Ko-fi CSV, ranked as AGENTS.md "Supporter leaderboard" says. Styles: src/styles/supportFooter.css.
import { useEffect, useRef, useState } from 'preact/hooks';

export const KOFI_DONATION_URL = 'https://ko-fi.com/hantuaraya';
export const KOFI_LEADERBOARD_URL = 'https://ko-fi.com/hantuaraya/leaderboard';
export const SUPPORTERS = Object.freeze([
  Object.freeze({ rank: 1, displayName: 'civo', totalUsd: 100 }),
  Object.freeze({ rank: 2, displayName: 'www.skillnshred.com', totalUsd: 20 }),
  Object.freeze({ rank: 2, displayName: 'dacooder', totalUsd: 20 }),
  Object.freeze({ rank: 4, displayName: 'DimpuMudit', totalUsd: 17 }),
  Object.freeze({ rank: 5, displayName: 'Kaku', totalUsd: 10 }),
  Object.freeze({ rank: 5, displayName: 'oOBansh33', totalUsd: 10 }),
  Object.freeze({ rank: 5, displayName: 'Ko-fi Supporter', totalUsd: 10 }),
  Object.freeze({ rank: 8, displayName: 'GaryGolem', totalUsd: 5 }),
  Object.freeze({ rank: 8, displayName: 'Ko-fi Supporter', totalUsd: 5 }),
  Object.freeze({ rank: 8, displayName: 'greggey', totalUsd: 5 }),
  Object.freeze({ rank: 8, displayName: 'Timmcd', totalUsd: 5 })
]);
const SUPPORTER_SPEED_PX_PER_SECOND = 36;
const MIN_ANIMATION_SECONDS = 4;
const USD_FORMATTER = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});
export function formatDonation(total) {
  return USD_FORMATTER.format(total);
}
function SupporterSequence({ duplicate = false, sequenceRef = null }) {
  return (
    <span class="catalog-supporter-sequence" ref={sequenceRef} aria-hidden={duplicate ? 'true' : undefined}>
      {SUPPORTERS.map((supporter, index) => (
        <span
          class={`catalog-supporter-item${index < 3 ? ` catalog-supporter-place-${index + 1}` : ''}`}
          key={`${duplicate ? 'duplicate' : 'primary'}-${supporter.rank}-${supporter.displayName}-${supporter.totalUsd}`}
        >
          <span class="catalog-supporter-rank">{supporter.rank}</span>
          <span class="catalog-supporter-name">{supporter.displayName}</span>
          <span class="catalog-supporter-amount">{formatDonation(supporter.totalUsd)}</span>
        </span>
      ))}
    </span>
  );
}
export default function CatalogSupportFooter() {
  const [duration, setDuration] = useState(MIN_ANIMATION_SECONDS);
  const sequenceRef = useRef(null);

  useEffect(() => {
    const sequence = sequenceRef.current;
    if (!sequence) return undefined;
    const measureSequence = () => {
      const width = sequence.getBoundingClientRect().width || sequence.scrollWidth;
      if (width > 0) setDuration(Math.max(MIN_ANIMATION_SECONDS, width / SUPPORTER_SPEED_PX_PER_SECOND));
    };

    measureSequence();
    if ('ResizeObserver' in window) {
      const observer = new window.ResizeObserver(measureSequence);
      observer.observe(sequence);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measureSequence);
    return () => window.removeEventListener('resize', measureSequence);
  }, []);

  const accessibleLabel = `Ko-fi top supporters: ${SUPPORTERS.map((supporter) => `${supporter.rank} ${supporter.displayName} ${formatDonation(supporter.totalUsd)}`).join(', ')}`;

  return (
    <footer class="catalog-support-footer" aria-label="Support the project">
      <span class="catalog-support-copy">
        <strong>Back the next update</strong>
        <span>Donations fund hosting and release work.</span>
      </span>
      <span class="catalog-supporter-strip">
        <span class="catalog-supporter-label" aria-hidden="true">Top supporters</span>
        <a
          class="catalog-supporter-window"
          href={KOFI_LEADERBOARD_URL}
          target="_blank"
          rel="noreferrer"
          aria-label={accessibleLabel}
          data-testid="supporter-leaderboard-link"
        >
          <span class="catalog-supporter-track" aria-hidden="true" style={{ '--catalog-supporter-duration': `${duration}s` }}>
            <SupporterSequence sequenceRef={sequenceRef} />
            <SupporterSequence duplicate />
          </span>
        </a>
      </span>
      <a
        class="catalog-donation-link"
        data-testid="donation-link"
        href={KOFI_DONATION_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="Donate on Ko-fi"
      >
        Donate
      </a>
    </footer>
  );
}
