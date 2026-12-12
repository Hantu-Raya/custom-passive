// The SHOP · REMOVAL switch. Both pages render it as the first line of the
// same left panel, so it sits at the same screen position on either page and
// going back is a short move along one line. Styles: src/styles/pageSwitch.css.
const PAGES = Object.freeze([
  Object.freeze({ id: 'shop', label: 'Shop', path: '' }),
  Object.freeze({ id: 'removal', label: 'Removal', path: 'removal/' })
]);

export default function PageSwitch({ current }) {
  const base = import.meta.env.BASE_URL;
  return (
    <nav class="pageSwitch" aria-label="Custom Passive pages" data-testid="page-switch">
      {PAGES.map((page) => (
        <a
          key={page.id}
          class={`pageSwitchItem${page.id === current ? ' is-current' : ''}`}
          href={`${base}${page.path}`}
          aria-current={page.id === current ? 'page' : undefined}
          data-testid={`page-switch-${page.id}`}
        >
          {page.label}
        </a>
      ))}
    </nav>
  );
}
