// DATA-1: the 6774 client moved the stock filter category labels into a nested
// <ToggleButton><SyncedFontSizeLabel id="CategoryLabel" text="#category_x"/></ToggleButton>, and the filter tree parser
// (parseShopFilterTree, scripts/lib/shopFilterTree.mjs) crashed reading the button's own text (7e4efd8). Here the
// stock layout is generated: each label sits on the button or nested at any depth among decoys, wrapped in extra
// panels, with comments, varying attribute order and option counts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseShopFilterTree } from '../../scripts/lib/shopFilterTree.mjs';
import { check, fc } from './helpers/fc.js';

const CATEGORIES = ['Physical', 'Spirit', 'Defense', 'Mobility', 'Disruption', 'Misc'];
const OPTION_LABELS = ['Ammo', 'Range', 'Melee', 'Regen', 'Stealth', 'Slow'];
const localization = new Map([
  ...CATEGORIES.map((category) => [`category_${category.toLowerCase()}`, category]),
  ...OPTION_LABELS.map((label) => [`option_${label.toLowerCase()}`, label]),
  ['shopfilter_hintsecondary', 'Select<br>Expand'],
  ['citadelshopfilter_filtersactive', 'Active'],
  ['citadelshopfilter_clearfilters', 'Clear'],
  ['citadelshopfilter_filteror', 'OR']
]);
const rules = new Map(CATEGORIES.flatMap((category) => [
  [`.FilterCategory.${category} .top_filter_img`, { 'background-image': 'url("s2r://panorama/images/filter.vtex")' }],
  [`@filter-color-${category === 'Spirit' ? 'Magic' : category}`, { color: '#ffffff' }]
]));

const wrapperArb = fc.constantFrom('Panel', 'Label', 'Image', 'Frame');
const categoryArb = fc.record({
  // 0 = on the button itself; d > 0 = a CategoryLabel d elements below it.
  depth: fc.integer({ min: 0, max: 3 }),
  wrappers: fc.array(wrapperArb, { minLength: 3, maxLength: 3 }),
  decoysBefore: fc.integer({ min: 0, max: 2 }),
  decoysAfter: fc.integer({ min: 0, max: 2 }),
  outerPanels: fc.integer({ min: 0, max: 2 }),
  textFirst: fc.boolean(),
  comment: fc.boolean(),
  options: fc.uniqueArray(fc.constantFrom(...OPTION_LABELS), { minLength: 1, maxLength: 4 })
});
const layoutArb = fc.tuple(...CATEGORIES.map(() => categoryArb));

// A decoy carries text that is not a category token; the parser must not read it as the label.
const decoy = (i) => `<Label id="Decoy${i}" text="#not_a_category_${i}" />`;

function categoryXml(category, spec, { dropLabel = false } = {}) {
  const token = `#category_${category}`;
  const group = `Group${category}`;
  const attrs = (withText) => {
    const parts = [`filterGroup="${group}"`, ...(withText ? [`text="${token}"`] : [])];
    return (spec.textFirst ? parts.reverse() : parts).join(' ');
  };
  const decoys = (count, from) => Array.from({ length: count }, (_, i) => decoy(from + i)).join('');
  let inner = '';
  if (spec.depth > 0) {
    inner = dropLabel ? '<SyncedFontSizeLabel id="CategoryLabel" />' : `<SyncedFontSizeLabel id="CategoryLabel" text="${token}" />`;
    for (let level = spec.depth - 1; level >= 1; level -= 1) inner = `<${spec.wrappers[level]}>${inner}</${spec.wrappers[level]}>`;
  }
  const body = `${decoys(spec.decoysBefore, 0)}${spec.comment ? '<!-- <Label text="#category_commented" /> -->' : ''}${inner}${decoys(spec.decoysAfter, 10)}`;
  const button = spec.depth === 0 && body === '' ? `<ToggleButton ${attrs(!dropLabel)} />` : `<ToggleButton ${attrs(spec.depth === 0 && !dropLabel)}>${body}</ToggleButton>`;
  let control = button;
  for (let i = 0; i < spec.outerPanels; i += 1) control = `<Panel class="Wrap${i}">${control}</Panel>`;
  return `<Panel>${control}</Panel>`;
}

function layoutXml(specs, dropFor = null) {
  const categories = CATEGORIES.map((category, i) => categoryXml(category, specs[i], { dropLabel: category === dropFor })).join('\n');
  const groups = CATEGORIES.map((category, i) => `<Panel id="Group${category}">${specs[i].options.map((label) => `<ToggleButton filter="#option_${label.toLowerCase()}" />`).join('')}</Panel>`).join('\n');
  return `<root>\n<Panel id="FilterList">\n${categories}\n</Panel>\n${groups}\n</root>`;
}

const oracleFor = (specs, items = []) => ({
  filters: Object.fromEntries(CATEGORIES.flatMap((category, i) => specs[i].options.map((label) => {
    const id = `${category}/${label}`;
    return [id, items.filter((item) => item.shopFilters.includes(id)).map((item) => item.id)];
  })))
});

test('DATA-1: wherever the stock label sits (on the button or nested at any depth among decoys), each category gets its token', () => {
  check(fc.property(layoutArb, (specs) => {
    const { tree } = parseShopFilterTree(layoutXml(specs), rules, localization, [], oracleFor(specs));
    assert.deepEqual(tree.map(({ id, token, stockId }) => ({ id, token, stockId })), CATEGORIES.map((id) => ({ id, token: `category_${id}`, stockId: `Group${id}` })));
    tree.forEach((node, i) => assert.deepEqual(node.children.map((child) => child.id), specs[i].options.map((label) => `${CATEGORIES[i]}/${label}`)));
  }), 300);
});

test('DATA-1: a category with no label anywhere fails with its group named, whatever else is around it', () => {
  check(fc.property(layoutArb, fc.constantFrom(...CATEGORIES), (specs, category) => {
    assert.throws(
      () => parseShopFilterTree(layoutXml(specs, category), rules, localization, [], oracleFor(specs)),
      new RegExp(`Missing stock category label: Group${category}$`)
    );
  }), 200);
});

test('DATA-1/DATA-3: item memberships that match the oracle parse; moving one item in the oracle is refused', () => {
  const itemsArb = (specs) => {
    const leaves = CATEGORIES.flatMap((category, i) => specs[i].options.map((label) => `${category}/${label}`));
    return fc.uniqueArray(fc.record({ id: fc.stringMatching(/^upgrade_[a-z]{1,6}$/), shopFilters: fc.uniqueArray(fc.constantFrom(...leaves), { maxLength: 3 }) }), { selector: (item) => item.id, minLength: 1, maxLength: 8 });
  };
  check(fc.property(layoutArb.chain((specs) => fc.tuple(fc.constant(specs), itemsArb(specs))), ([specs, items]) => {
    const oracle = oracleFor(specs, items);
    parseShopFilterTree(layoutXml(specs), rules, localization, items, oracle);
    const [id, members] = Object.entries(oracle.filters)[0];
    const moved = members.length ? members.slice(1) : [items[0].id];
    if (items.filter((item) => item.shopFilters.includes(id)).map((item) => item.id).sort().join() === [...moved].sort().join()) return;
    const drifted = { filters: { ...oracle.filters, [id]: moved } };
    assert.throws(() => parseShopFilterTree(layoutXml(specs), rules, localization, items, drifted), /Stock filter membership differs from oracle/);
  }), 200);
});
