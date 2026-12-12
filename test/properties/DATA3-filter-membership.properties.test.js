// DATA-3: shop filter membership drifts with every Valve patch (6828 moved 3 items; "Weapon Damage OR HP" went from
// 71 to 72). The exact memberships are checked against the oracle in test/shopFilters.test.js; these properties pin
// the rules around them: the runtime filter algebra (src/lib/shopFilterSelection.js) and the VData derivation
// (scripts/lib/shopFilters.mjs) on generated item records.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEADLOCK_ITEMS } from '../../src/data/deadlockItems.generated.js';
import { SHOP_FILTER_TREE } from '../../src/data/shopFilters.generated.js';
import { filterItems, flattenFilters, searchableText } from '../../src/lib/shopFilterSelection.js';
import { deriveShopFilters, FILTER_BY_ENUM, FILTER_BY_PROPERTY, parseShopFilterRecord } from '../../scripts/lib/shopFilters.mjs';
import { check, fc } from './helpers/fc.js';

const NODES = flattenFilters(SHOP_FILTER_TREE);
const LEAF_IDS = new Set(NODES.filter((node) => !node.children).map((node) => node.id));
const leavesOf = (node) => (node.children ? node.children.flatMap(leavesOf) : [node.id]);
const filterIdArb = fc.oneof({ weight: 9, arbitrary: fc.constantFrom(...NODES.map((node) => node.id)) }, { weight: 1, arbitrary: fc.constantFrom('Nope/Unknown', 'Physical') });
const filterSetArb = fc.uniqueArray(filterIdArb, { maxLength: 4 });
const matches = (item, ids) => filterItems([item], ids).length === 1;

// ---- runtime filter algebra, over the real catalog and tree ----

test('DATA-3: filtering by A or B gives the items of A, plus those of B, in catalog order', () => {
  check(fc.property(filterSetArb, filterSetArb, (a, b) => {
    const union = filterItems(DEADLOCK_ITEMS, [...a, ...b]);
    const expected = a.length || b.length
      ? DEADLOCK_ITEMS.filter((item) => (a.length && matches(item, a)) || (b.length && matches(item, b)))
      : DEADLOCK_ITEMS;
    assert.deepEqual(union.map((item) => item.id), expected.map((item) => item.id));
  }), 300);
});

test('DATA-3: a group selects exactly the union of its leaves', () => {
  const groups = NODES.filter((node) => node.children);
  check(fc.property(fc.constantFrom(...groups), (group) => {
    assert.deepEqual(filterItems(DEADLOCK_ITEMS, [group.id]), filterItems(DEADLOCK_ITEMS, leavesOf(group)));
  }), 100);
});

test('DATA-3: search intersects the filter result, ignores case and outer spaces, and filtering again changes nothing', () => {
  const queryArb = fc.oneof(
    fc.constantFrom(...DEADLOCK_ITEMS.slice(0, 40).map((item) => item.label.split(' ')[0])),
    fc.constantFrom('tier 2', 'spirit', 'weapon', 'zzz-no-match', ''),
    fc.string({ maxLength: 4 })
  );
  check(fc.property(filterSetArb, queryArb, fc.constantFrom('', ' ', '  '), fc.boolean(), (ids, query, pad, upper) => {
    const typed = `${pad}${upper ? query.toUpperCase() : query}${pad}`;
    const result = filterItems(DEADLOCK_ITEMS, ids, typed);
    const searched = query.trim() ? filterItems(DEADLOCK_ITEMS, ids).filter((item) => searchableText(item).includes(query.trim().toLowerCase())) : filterItems(DEADLOCK_ITEMS, ids);
    assert.deepEqual(result.map((item) => item.id), searched.map((item) => item.id));
    assert.deepEqual(filterItems(result, ids, typed), result);
  }), 300);
});

test('DATA-3: unknown filter ids add nothing next to known ones', () => {
  const known = fc.uniqueArray(fc.constantFrom(...NODES.map((node) => node.id)), { minLength: 1, maxLength: 3 });
  check(fc.property(known, (ids) => {
    assert.deepEqual(filterItems(DEADLOCK_ITEMS, [...ids, 'Nope/Unknown']), filterItems(DEADLOCK_ITEMS, ids));
  }), 200);
});

// ---- derivation from VData records ----

const TYPES = [...Object.keys(FILTER_BY_PROPERTY).map((key) => `MODIFIER_VALUE_${key}`), 'MODIFIER_VALUE_NOT_A_SHOP_STAT'];
const NAMES = ['BonusHealth', 'WeaponDamage', 'TechDamageHealthPercent', 'BulletLifesteal', 'BulletSplitShot', 'StatusEffectStun', 'Range', 'Prop1', 'Prop2', 'Prop3'];
const ENUMS = Object.keys(FILTER_BY_ENUM);
const valueArb = fc.oneof(fc.integer({ min: -40, max: 40 }).map(String), fc.constantFrom('0', '12.5', '-3.5', 'abc'));
const propertyArb = fc.record({
  m_strValue: valueArb,
  m_eProvidedPropertyType: fc.constantFrom(...TYPES),
  m_strCSSClass: fc.constantFrom('tech_damage', 'bullet_damage', 'fire_rate', 'healing', 'move_speed', 'slow', 'not_a_class'),
  m_eScaleStatFilter: fc.constantFrom('EWeaponPower', 'ETechPower', 'ETechRange', 'ENotAStat'),
  m_eDisplayType: fc.constantFrom('EBulletArmorDamageReduction', 'ETechArmorDamageReduction', 'ENotADisplay')
}, { requiredKeys: ['m_strValue'], noNullPrototype: true });
const recordArb = fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 1, maxLength: 6 }).chain((names) => fc.record({
  names: fc.constant(names),
  props: fc.tuple(...names.map(() => propertyArb)),
  listed: fc.subarray(names),
  important: fc.option(fc.constantFrom(...names), { nil: undefined }),
  active: fc.boolean(),
  imbue: fc.boolean()
})).map(({ names, props, listed, important, active, imbue }) => {
  const record = {
    m_vecTooltipSectionInfo: [{ m_vecAbilityProperties: listed, ...(important ? { m_strImportantProperty: important } : {}) }],
    m_mapAbilityProperties: Object.fromEntries(names.map((name, i) => [name, props[i]]))
  };
  if (active) record.m_eAbilityActivation = 'CITADEL_ABILITY_ACTIVATION_PRESS';
  if (imbue) record.m_TargetAbilityEffectsToApply = 'CITADEL_TARGET_ABILITY_BEHAVIOR_IMBUE';
  return record;
});
const derive = (record, records = new Map()) => deriveShopFilters(record, { records });

test('DATA-3: derived filters are sorted, unique, and every one is a leaf of the stock filter tree', () => {
  check(fc.property(recordArb, fc.uniqueArray(fc.constantFrom(...ENUMS), { maxLength: 3 }), (record, extra) => {
    const filters = derive({ ...record, m_eAdditionalShopFilters: extra.join(' | ') });
    assert.deepEqual(filters, [...new Set(filters)].sort());
    for (const id of filters) assert.ok(LEAF_IDS.has(id), `${id} is not a stock filter leaf`);
  }), 500);
});

test('DATA-3: properties the tooltip does not list, and listed ones that are negative, zero or disabled, change nothing', () => {
  check(fc.property(recordArb, propertyArb, fc.constantFrom('negative', 'zero', 'disabled'), (record, extra, how) => {
    const before = derive(record);
    const unlisted = { ...record, m_mapAbilityProperties: { ...record.m_mapAbilityProperties, Unlisted: extra } };
    assert.deepEqual(derive(unlisted), before);
    const neutral = how === 'negative' ? { ...extra, m_bIsNegativeAttribute: 'true' }
      : how === 'zero' ? { ...extra, m_strValue: '0' }
        : { ...extra, m_strDisableValue: extra.m_strValue };
    const listed = {
      ...record,
      m_vecTooltipSectionInfo: [...record.m_vecTooltipSectionInfo, { m_vecAbilityProperties: ['Neutral'] }],
      m_mapAbilityProperties: { ...record.m_mapAbilityProperties, Neutral: neutral }
    };
    assert.deepEqual(derive(listed), before);
  }), 400);
});

test('DATA-3: the order of tooltip entries and of the property map does not matter', () => {
  check(fc.property(recordArb, (record) => {
    const reversed = {
      ...record,
      m_vecTooltipSectionInfo: record.m_vecTooltipSectionInfo.map((section) => ({ ...section, m_vecAbilityProperties: [...section.m_vecAbilityProperties].reverse() })),
      m_mapAbilityProperties: Object.fromEntries(Object.entries(record.m_mapAbilityProperties).reverse())
    };
    assert.deepEqual(derive(reversed), derive(record));
  }), 300);
});

test('DATA-3: an added shop filter is included and a disabled one is removed, exclusions applied last', () => {
  check(fc.property(recordArb, fc.constantFrom(...ENUMS), (record, name) => {
    const base = derive(record);
    const filter = FILTER_BY_ENUM[name];
    assert.deepEqual(derive({ ...record, m_eAdditionalShopFilters: name }), [...new Set([...base, filter])].sort());
    assert.deepEqual(derive({ ...record, m_eDisableShopFilters: name }), base.filter((id) => id !== filter));
    assert.deepEqual(derive({ ...record, m_eAdditionalShopFilters: name, m_eDisableShopFilters: name }), base.filter((id) => id !== filter));
  }), 300);
});

test('DATA-3: splitting a record over _base / m_strBase / _multibase parents derives the same filters', () => {
  check(fc.property(recordArb, fc.constantFrom('_base', 'm_strBase', '_multibase'), fc.boolean(), (record, link, twoLevels) => {
    // Parents carry some properties and the activation; the child keeps the tooltip (arrays are replaced, not merged).
    const entries = Object.entries(record.m_mapAbilityProperties);
    const half = Math.ceil(entries.length / 2);
    const { m_vecTooltipSectionInfo, m_mapAbilityProperties: _props, ...rest } = record;
    const grand = { m_mapAbilityProperties: Object.fromEntries(entries.slice(0, twoLevels ? 1 : 0)) };
    const parent = { ...rest, m_mapAbilityProperties: Object.fromEntries(entries.slice(twoLevels ? 1 : 0, half)), ...(twoLevels ? { _base: 'grand' } : {}) };
    const child = { m_vecTooltipSectionInfo, m_mapAbilityProperties: Object.fromEntries(entries.slice(half)), [link]: link === '_multibase' ? ['parent'] : 'parent' };
    const records = new Map([['parent', parent], ['grand', grand]]);
    assert.deepEqual(derive(child, records), derive(record));
  }), 300);
});

test('DATA-3: a child value overrides its parent, and cycles or missing parents fail instead of dropping filters', () => {
  check(fc.property(recordArb, (record) => {
    const [name, property] = Object.entries(record.m_mapAbilityProperties)[0];
    const parent = { m_mapAbilityProperties: { [name]: { ...property, m_strValue: '0' } } };
    const child = { ...record, _base: 'parent' };
    assert.deepEqual(derive(child, new Map([['parent', parent]])), derive(record));
    assert.throws(() => derive({ ...record, _base: 'a' }, new Map([['a', { _base: 'b' }], ['b', { _base: 'a' }]])), /Cyclic VData inheritance/);
    assert.throws(() => derive({ ...record, _base: 'missing' }), /Missing VData base: missing/);
  }), 200);
});

// Text KV3 as the game ships it: typed string prefixes, comments, optional commas, bare tokens.
function toText(value, { typed, commas }, depth = 0) {
  const pad = '\t'.repeat(depth + 1);
  if (Array.isArray(value)) return `[ ${value.map((entry) => toText(entry, { typed, commas }, depth + 1)).join(commas ? ', ' : ' ')} ]`;
  if (value && typeof value === 'object') {
    const lines = Object.entries(value).map(([key, entry]) => `${pad}${key} = ${toText(entry, { typed, commas }, depth + 1)}${commas ? ',' : ''} // ${key}`);
    return `{\n${lines.join('\n')}\n${'\t'.repeat(depth)}}`;
  }
  const text = String(value);
  if (typed && /^[A-Z_]+$/.test(text)) return `resource_name:${JSON.stringify(text)}`;
  return /^[\w.-]+$/.test(text) && !typed ? text : JSON.stringify(text);
}

test('DATA-3: a record written as VData text parses back to itself and derives the same filters', () => {
  check(fc.property(recordArb, fc.boolean(), fc.boolean(), (record, typed, commas) => {
    const block = `upgrade_generated =\n${toText(record, { typed, commas })}`;
    assert.deepEqual(parseShopFilterRecord(block), record);
    assert.deepEqual(derive(block), derive(record));
  }), 300);
});
