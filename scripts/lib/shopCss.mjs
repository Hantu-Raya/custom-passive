// Stock Panorama CSS helpers for the shop layout extraction (scripts/generate-custom-passive-data.mjs). Pure: no game
// files, so the tier resolution is tested in test/properties/shopCss.properties.test.js.

function fail(message) {
  throw new Error(message);
}

export function parseShopCss(text, rules) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*@(?:define|import)\b[^;]*;/gm, '');
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = {};
    for (const declaration of body.split(';')) {
      const match = declaration.match(/^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/);
      if (match) declarations[match[1]] = match[2];
    }
    for (const selector of selectors.split(',')) {
      const key = selector.trim().replace(/\s+/g, ' ');
      rules.set(key, { ...rules.get(key), ...declarations });
    }
  }
}

export function shopStyleValue(rules, selector, property) {
  const value = rules.get(selector)?.[property];
  if (value === undefined) fail(`Missing stock shop layout field: ${selector} { ${property} }`);
  return value;
}

export function shopPixels(value, label) {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)) fail(`Unparsable stock shop layout field ${label}: ${value}`);
  return Number(value.slice(0, -2));
}

export function shopMargin(value, label) {
  const values = value.split(/\s+/).map((part) => shopPixels(part, label));
  if (values.length < 1 || values.length > 4) fail(`Unparsable stock shop layout margin ${label}: ${value}`);
  const [top, right = top, bottom = top, left = right] = values;
  return { top, right, bottom, left };
}

// One tier row of a category board: its position and price label. Stock tier 1 leaves out the label's font-size
// (it inherits the generic .tierRow rule) and its margin-bottom (Panorama defaults it to 0); other tiers must set both.
export function categoryTierLayout(rules, showing, tier) {
  const pixels = (selector, property) => shopPixels(shopStyleValue(rules, selector, property), `${selector} { ${property} }`);
  const selector = `.Showing${showing}Only CitadelShopModsFiltered .tierRow.EModTier_${tier}`;
  const costSelector = `${selector} .CostLabel`;
  return {
    x: pixels(selector, 'x'),
    y: pixels(selector, 'y'),
    width: pixels(selector, 'width'),
    costLabel: {
      fontSize: tier === 1 && rules.get(`${costSelector} Label`)?.['font-size'] === undefined
        ? pixels('CitadelShopModsFiltered .tierRow .CostLabel Label', 'font-size')
        : pixels(`${costSelector} Label`, 'font-size'),
      marginLeft: pixels(costSelector, 'margin-left'),
      marginTop: pixels(costSelector, 'margin-top'),
      marginBottom: tier === 1 && rules.get(costSelector)?.['margin-bottom'] === undefined ? 0 : pixels(costSelector, 'margin-bottom')
    }
  };
}
