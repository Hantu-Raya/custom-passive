// DATA-2: the tier-1 price label had no font size, because the stock CSS leaves it out for tier 1 (it inherits the
// generic `.tierRow .CostLabel Label` rule), so the shop drew the wrong price size (eaf9b43). The extraction is
// parseShopCss + categoryTierLayout (scripts/lib/shopCss.mjs); the generator runs it on the game's CSS.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SHOP_LAYOUT } from '../../src/data/shopLayout.generated.js';
import { categoryTierLayout, parseShopCss, shopPixels } from '../../scripts/lib/shopCss.mjs';
import { check, fc } from './helpers/fc.js';

const CATEGORIES = [['weapon', 'Weapon'], ['spirit', 'Spirit'], ['vitality', 'Vitality']];
const TIERS = [1, 2, 3, 4];
const GENERIC_LABEL = 'CitadelShopModsFiltered .tierRow .CostLabel Label';
const tierSelector = (showing, tier) => `.Showing${showing}Only CitadelShopModsFiltered .tierRow.EModTier_${tier}`;

const px = fc.integer({ min: -400, max: 400 });
const tierArb = (tier) => fc.record({
  x: px,
  y: px,
  width: fc.integer({ min: 1, max: 2000 }),
  fontSize: fc.integer({ min: 1, max: 96 }),
  marginLeft: px,
  marginTop: px,
  marginBottom: px,
  // Only tier 1 may leave these out, as the stock CSS does.
  omitFontSize: tier === 1 ? fc.boolean() : fc.constant(false),
  omitMarginBottom: tier === 1 ? fc.boolean() : fc.constant(false)
});
const tableArb = fc.record({
  genericFontSize: fc.integer({ min: 1, max: 96 }),
  categories: fc.tuple(...CATEGORIES.map(() => fc.tuple(...TIERS.map(tierArb)))),
  // Layout noise the parser must see through: comments, rules split over two blocks, combined selector lists.
  split: fc.boolean(),
  combine: fc.boolean()
});

function stylesheet({ genericFontSize, categories, split, combine }) {
  const blocks = [`/* stock shop layout */\n${GENERIC_LABEL} { font-size: ${genericFontSize}px; }`];
  CATEGORIES.forEach(([, showing], c) => TIERS.forEach((tier, t) => {
    const row = categories[c][t];
    const selector = tierSelector(showing, tier);
    const cost = `${selector} .CostLabel`;
    const costBody = [`margin-left: ${row.marginLeft}px`, `margin-top: ${row.marginTop}px`, ...(row.omitMarginBottom ? [] : [`margin-bottom: ${row.marginBottom}px`])];
    if (split) {
      blocks.push(`${selector} { x: ${row.x}px; width: 1px; }`, `${selector} {\n  y: ${row.y}px;\n  width: ${row.width}px;\n}`);
    } else {
      blocks.push(`${selector} { x: ${row.x}px; y: ${row.y}px; width: ${row.width}px; }`);
    }
    blocks.push(combine ? `${cost},\n.Unrelated .CostLabel { ${costBody.join('; ')}; }` : `${cost} { ${costBody.join('; ')} }`);
    if (!row.omitFontSize) blocks.push(`${cost} Label { /* size */ font-size: ${row.fontSize}px; }`);
  }));
  return blocks.join('\n');
}

function expectedRow(row, genericFontSize) {
  return {
    x: row.x,
    y: row.y,
    width: row.width,
    costLabel: {
      fontSize: row.omitFontSize ? genericFontSize : row.fontSize,
      marginLeft: row.marginLeft,
      marginTop: row.marginTop,
      marginBottom: row.omitMarginBottom ? 0 : row.marginBottom
    }
  };
}

test('DATA-2: for any stock-shaped shop CSS, every category and tier resolves its layout, tier 1 inheriting the generic label size', () => {
  check(fc.property(tableArb, (table) => {
    const rules = new Map();
    parseShopCss(stylesheet(table), rules);
    CATEGORIES.forEach(([, showing], c) => TIERS.forEach((tier, t) => {
      const layout = categoryTierLayout(rules, showing, tier);
      assert.deepEqual(layout, expectedRow(table.categories[c][t], table.genericFontSize), `${showing} tier ${tier}`);
      assert.ok(Number.isFinite(layout.costLabel.fontSize) && layout.costLabel.fontSize > 0);
    }));
  }), 300);
});

test('DATA-2: a tier above 1 that leaves out its label size or margin-bottom is refused, not filled in', () => {
  check(fc.property(tableArb, fc.constantFrom(...CATEGORIES), fc.constantFrom(2, 3, 4), fc.constantFrom('font-size', 'margin-bottom'), (table, [, showing], tier, field) => {
    const rules = new Map();
    parseShopCss(stylesheet(table), rules);
    const key = `${tierSelector(showing, tier)} .CostLabel${field === 'font-size' ? ' Label' : ''}`;
    const { [field]: _dropped, ...rest } = rules.get(key);
    rules.set(key, rest);
    assert.throws(() => categoryTierLayout(rules, showing, tier), /Missing stock shop layout field/);
  }), 200);
});

test('DATA-2: pixel values parse to their number, and anything else is refused', () => {
  check(fc.property(fc.double({ min: -1e4, max: 1e4, noNaN: true }).map((n) => Math.round(n * 100) / 100 + 0), (n) => {
    assert.equal(shopPixels(`${n}px`, 'x'), n);
  }), 300);
  check(fc.property(fc.string().filter((value) => !/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)), (value) => {
    assert.throws(() => shopPixels(value, 'x'), /Unparsable/);
  }), 300);
});

// Exhaustive over the shipped table (3 categories x 4 tiers).
test('DATA-2: every shipped price label has finite fields and a positive size that never shrinks from tier 1 to 4', () => {
  for (const [category] of CATEGORIES) {
    let previous = 0;
    for (const tier of TIERS) {
      const { costLabel } = SHOP_LAYOUT.categoryTiers[category][tier];
      for (const [field, value] of Object.entries(costLabel)) assert.ok(Number.isFinite(value), `${category} T${tier} ${field}`);
      assert.ok(costLabel.fontSize > 0);
      assert.ok(costLabel.fontSize >= previous, `${category} T${tier} shrinks`);
      previous = costLabel.fontSize;
    }
  }
});
