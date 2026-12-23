import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { zstdDecompressSync } from 'node:zlib';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { GAMEBANANA_MOD_SOURCE } from '../src/data/gamebananaSources.generated.js';
import { PRESET_TEMPLATE_IDS, REQUIRED_GAMEBANANA_TEMPLATE, getPresetTemplate } from '../src/lib/presetTemplates.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { requiredTemplateArchive } from './helpers/templateArchive.js';
import { GAME_BUILDS, gameStatus, mockGameStatus } from './helpers/gameStatus.js';
import { GAME_STATUS_URL } from '../src/lib/gameStatus.js';
import { withoutBuildInfo } from './helpers/downloadInfo.js';
import { LAST_DOWNLOAD_KEY, SITE_GAME_BUILD } from '../src/lib/downloadInfo.js';
import { GAME_TARGETS } from '../src/data/gameTargets.generated.js';

test.beforeEach(async ({ page }) => {
  await mockGameStatus(page);
  await page.route('https://api.deadlock-api.com/**', (route) => route.abort());
});

const ITEM_IDS = DEADLOCK_ITEMS.map((item) => item.id);
const REQUIRED_TEMPLATE_UPLOAD = requiredTemplateArchive();
const TEMPLATE_VERIFICATION_STORAGE_KEY = 'custom-passive:template-verification:v1';
const SELECTED_ITEMS_STORAGE_KEY = 'custom-passive:selected-items:v2';
const TEMPLATE_VERIFICATION_TTL_MS = 12 * 60 * 60 * 1000;
const SUPPORTER_LEADERBOARD = Object.freeze([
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

async function seedTemplateVerification(page, expiresAt) {
  await page.addInitScript(({ key, sha256, expiresAtValue }) => {
    window.localStorage.setItem(key, JSON.stringify({
      sha256,
      expiresAt: expiresAtValue
    }));
  }, {
    key: TEMPLATE_VERIFICATION_STORAGE_KEY,
    sha256: REQUIRED_GAMEBANANA_TEMPLATE.sha256,
    expiresAtValue: expiresAt
  });
}

async function linkTemplate(page, presetId = PRESET_TEMPLATE_IDS.PASSIVE_ONLY) {
  const preset = getPresetTemplate(presetId);
  await expect(page.getByTestId('template-gate')).toBeVisible();
  await expect(page.getByTestId('template-gate')).toContainText(REQUIRED_GAMEBANANA_TEMPLATE.fileName);
  await page.getByTestId('template-gate-preset').selectOption(presetId);
  await page.getByTestId('template-gate-file').setInputFiles(REQUIRED_TEMPLATE_UPLOAD);
  await expect(page.getByRole('status')).toContainText(`Verified ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}; ${preset.label}`, { timeout: 15000 });
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
}

async function readDownloadedVpk(filePath, memberName) {
  expect(filePath).toBeTruthy();
  const archiveBytes = new Uint8Array(await readFile(filePath));
  const vpkBytes = await extractArchiveMember(archiveBytes, 'download.7z', memberName);
  const files = withoutBuildInfo(readVpk(vpkBytes), { list: true });
  expect(files.map((file) => file.path)).toEqual(['scripts/abilities.vdata_c']);
  const parsedTemplate = readPassiveFlagTemplate(uncompressSource2Resource(files[0].bytes, { decompressZstd: zstdDecompressSync }), ITEM_IDS);
  return { files, selectedItemIds: parsedTemplate.selectedItemIds, vdataSize: files[0].bytes.byteLength, archiveSize: archiveBytes.byteLength };
}

async function searchForToxic(page) {
  await expect(page.getByTestId('search-input')).toBeVisible();
  await page.getByTestId('search-input').fill('Toxic');
  await expect(page.getByTestId('item-card-upgrade_toxic_bullets')).toBeVisible();
}

async function waitForHydration(page, presetId = PRESET_TEMPLATE_IDS.PASSIVE_ONLY) {
  await page.waitForLoadState('networkidle');
  await linkTemplate(page, presetId);
}
async function openVitalityShop(page, viewport, presetId = PRESET_TEMPLATE_IDS.PASSIVE_ONLY) {
  await page.setViewportSize(viewport);
  await page.goto('/custom-passive/');
  await waitForHydration(page, presetId);
  await page.getByTestId('tab-vitality').click();
  await expect(page.getByTestId('tab-vitality')).toHaveAttribute('aria-pressed', 'true');
}

async function openWeaponShop(page, presetId = PRESET_TEMPLATE_IDS.PASSIVE_ONLY) {
  await page.goto('/custom-passive/');
  await waitForHydration(page, presetId);
  await page.getByTestId('tab-weapon').click();
  await expect(page.getByTestId('tab-weapon')).toHaveAttribute('aria-pressed', 'true');
}

async function findWeaponApproachTarget(page, mode) {
  return page.evaluate((approachMode) => {
    for (const card of document.querySelectorAll('.item-card')) {
      const box = card.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const nearY = box.top - (approachMode === 'far-above' ? 80 : 18);
      if (nearY <= 1) continue;
      if (document.elementFromPoint(x, nearY)?.closest('.item-card')) continue;
      return {
        testId: card.getAttribute('data-testid'),
        x,
        startY: Math.max(1, nearY - 90),
        nearY
      };
    }
    return null;
  }, mode);
}

async function moveToApproachTarget(page, target) {
  expect(target).toBeTruthy();
  await page.mouse.move(target.x, target.startY, { steps: 2 });
  await page.mouse.move(target.x, target.nearY, { steps: 4 });
}

async function readShopGeometry(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('.build-panel').getBoundingClientRect();
    const tabs = document.querySelector('.shop-tabs').getBoundingClientRect();
    const board = document.querySelector('.catalog-board').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.catalog-board .item-card')];
    const outsideIds = cards.filter((card) => {
      const rect = card.getBoundingClientRect();
      return rect.left < board.left - 1 || rect.right > board.right + 1
        || rect.top < board.top - 1 || rect.bottom > board.bottom + 1;
    }).map((card) => card.dataset.itemId);
    return {
      panelWidth: panel.width,
      panelRight: panel.right,
      tabsLeft: tabs.left,
      tabsWidth: tabs.width,
      boardWidth: board.width,
      boardRight: board.right,
      cardCount: cards.length,
      minimumCardWidth: Math.min(...cards.map((card) => card.getBoundingClientRect().width)),
      outsideIds,
      viewportWidth: window.innerWidth
    };
  });
}

async function readCardBadgeMetrics(card) {
  return card.evaluate((cardElement) => {
    const cardBox = cardElement.getBoundingClientRect();
    const iconBox = cardElement.querySelector('.item-icon').getBoundingClientRect();
    const nameBox = cardElement.querySelector('.item-name').getBoundingClientRect();
    const badges = [...cardElement.querySelectorAll('.item-activation-badge')].map((badge) => {
      const box = badge.getBoundingClientRect();
      const style = getComputedStyle(badge);
      return {
        text: badge.textContent,
        top: box.top,
        bottom: box.bottom,
        widthRatio: box.width / cardBox.width,
        heightRatio: box.height / cardBox.width,
        borderRadius: style.borderRadius,
        transform: style.transform,
        background: style.backgroundColor
      };
    });
    return {
      iconBottom: iconBox.bottom,
      nameTop: nameBox.top,
      badges
    };
  });
}

async function readCardTextMetrics(card) {
  return card.evaluate((cardElement) => {
    const cardBox = cardElement.getBoundingClientRect();
    const nameBox = cardElement.querySelector('.item-name').getBoundingClientRect();
    const nameStyle = getComputedStyle(cardElement.querySelector('.item-name'));
    return {
      cardRight: cardBox.right,
      cardBottom: cardBox.bottom,
      cardWidth: cardBox.width,
      nameRight: nameBox.right,
      nameBottom: nameBox.bottom,
      nameSize: parseFloat(nameStyle.fontSize),
    };
  });
}

test('downloads a compressed archive with browser-selected passive flag bytes', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  await expect(page.getByTestId('selected-count')).toHaveText(String(getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY).presetItemIds.length));
  await page.getByTestId('clear-selection').click();
  await expect(page.getByTestId('selected-count')).toHaveText('0');
  await page.getByTestId('tab-all').click();
  await page.getByTestId('search-input').fill('Headshot');
  await page.getByTestId('item-card-upgrade_headshot_booster').click();
  await expect(page.getByTestId('item-card-upgrade_headshot_booster')).toHaveAttribute('aria-pressed', 'true');

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('build-download').click();
  await page.getByTestId('build-prompt-no').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY).archiveOutputFileName);

  const { selectedItemIds, archiveSize } = await readDownloadedVpk(await download.path(), 'pak04_dir.vpk');
  expect(archiveSize).toBeLessThan(450_000);
  expect(selectedItemIds).toEqual(['upgrade_headshot_booster']);
  await expect(page.getByRole('status')).toContainText(`Built ${getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY).archiveOutputFileName}`);
});

test('a Shop download made for an older game asks for a rebuild, and the next download clears it', async ({ page }) => {
  // The site now has a newer abilities file than the one this download was made from.
  await page.addInitScript(([key, record]) => localStorage.setItem(key, JSON.stringify(record)), [LAST_DOWNLOAD_KEY, { gameBuild: 6800, targets: { 'scripts/abilities.vdata_c': '00deadbeef' } }]);
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  const line = page.getByTestId('download-freshness');
  await expect(line).toContainText('Your last download was made for game version 6800. The game has changed files it carries since. Rebuild it.');
  const downloadPromise = page.waitForEvent('download');
  await line.getByTestId('download-rebuild').click();
  await page.getByTestId('build-prompt-no').click();
  await downloadPromise;
  await expect(line).toHaveCount(0);
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LAST_DOWNLOAD_KEY);
  expect(saved.gameBuild).toBe(SITE_GAME_BUILD);
  expect(saved.targets).toEqual({ 'scripts/abilities.vdata_c': GAME_TARGETS['scripts/abilities.vdata_c'].crc });
});

test('when the game changed and the site has not caught up, the Shop says to wait, with no rebuild button', async ({ page }) => {
  await page.unrouteAll();
  await mockGameStatus(page, { status: gameStatus({ state: 'stale', changes: [{ path: 'scripts/abilities.vdata_c' }], shop: { state: 'stale', upstream: true } }) });
  await page.addInitScript(([key, record]) => localStorage.setItem(key, JSON.stringify(record)), [LAST_DOWNLOAD_KEY, { gameBuild: SITE_GAME_BUILD, targets: { 'scripts/abilities.vdata_c': GAME_TARGETS['scripts/abilities.vdata_c'].crc } }]);
  await page.goto('/custom-passive/');
  await expect(page.getByTestId('download-freshness')).toContainText('This site will have the update soon; rebuild it then.');
  await expect(page.getByTestId('download-rebuild')).toHaveCount(0);
});

test('loads verified GameBanana presets before building', async ({ page }) => {
  // Tall enough that the details keep their copy of the status (a short screen drops it; see below).
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  const passiveOnly = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  const passiveAndActive = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await expect(page.getByTestId('gamebanana-template-link')).toHaveAttribute('href', REQUIRED_GAMEBANANA_TEMPLATE.downloadPageUrl);
  await expect(page.getByTestId('donation-link')).toHaveAttribute('href', 'https://ko-fi.com/hantuaraya');
  await expect(page.getByTestId('donation-link')).toHaveText('Donate');
  await expect(page.getByTestId('supporter-leaderboard-link')).toHaveAttribute('href', 'https://ko-fi.com/hantuaraya/leaderboard');
  await expect(page.getByTestId('preset-template-details-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('output-filename')).toBeHidden();
  await page.getByTestId('preset-template-details-toggle').click();
  await expect(page.getByTestId('preset-template-details-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('output-filename')).toBeVisible();
  const completeStatus = await page.getByRole('status').textContent();
  await expect(page.getByRole('status')).toHaveAttribute('title', completeStatus);
  await expect(page.locator('.build-details-status dd')).toBeVisible();
  await expect(page.locator('.build-details-status dd')).toHaveText(completeStatus);
  // On a short screen the copy goes so the panel fits; the status line above still holds the whole text.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('.build-details-status dd')).toBeHidden();
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(completeStatus);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.getByTestId('preset-template-archive-sha')).toHaveText(REQUIRED_GAMEBANANA_TEMPLATE.sha256);
  await expect(page.getByTestId('preset-template-sha')).toHaveText(passiveOnly.templateSha256);
  await expect(page.getByTestId('output-filename')).toHaveText(passiveOnly.archiveOutputFileName);
  await expect(page.getByTestId('preset-template-count')).toHaveText(String(passiveOnly.presetItemIds.length));
  await expect(page.getByTestId('change-template')).toHaveCount(0);
  await expect(page.getByTestId('selected-count')).toHaveText(String(passiveOnly.presetItemIds.length));

  await page.getByTestId('preset-template-select').selectOption(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await expect(page.getByRole('status')).toContainText(`Verified ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}; ${passiveAndActive.label}`, { timeout: 15000 });
  await expect(page.getByTestId('output-filename')).toHaveText(passiveAndActive.archiveOutputFileName);
  await expect(page.getByTestId('preset-template-count')).toHaveText(String(passiveAndActive.presetItemIds.length));
  await expect(page.getByTestId('selected-count')).toHaveText(String(passiveAndActive.presetItemIds.length));

  await page.getByTestId('clear-selection').click();
  await page.getByTestId('tab-all').click();
  await page.getByTestId('search-input').fill('Close Range');
  await page.getByTestId('item-card-upgrade_close_range').click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('build-download').click();
  await page.getByTestId('build-prompt-no').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(passiveAndActive.archiveOutputFileName);
  const { selectedItemIds, archiveSize } = await readDownloadedVpk(await download.path(), passiveAndActive.outputFileName);
  expect(archiveSize).toBeLessThan(450_000);
  expect(selectedItemIds).toEqual(['upgrade_close_range']);
  await expect(page.getByRole('status')).toContainText(`Built ${passiveAndActive.archiveOutputFileName}`);
});

test('reuses template verification for 12 hours then asks again', async ({ page }) => {
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.goto('/custom-passive/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText(`Verified saved ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}`, { timeout: 15000 });
  await expect(page.getByTestId('build-download')).toBeEnabled();

  const expiredPage = await page.context().newPage();
  await seedTemplateVerification(expiredPage, Date.now() - 1);
  await expiredPage.goto('/custom-passive/');
  await expect(expiredPage.getByTestId('template-gate')).toBeVisible();
  await expect(expiredPage.getByTestId('template-gate-link')).toHaveAttribute('href', REQUIRED_GAMEBANANA_TEMPLATE.downloadPageUrl);
  await expect(expiredPage.getByTestId('build-download')).toBeDisabled();
});

test('does not predict hover while template is required', async ({ page }) => {
  await page.addInitScript(({ key }) => {
    window.localStorage.setItem(key, JSON.stringify(['upgrade_split_shot']));
  }, { key: SELECTED_ITEMS_STORAGE_KEY });
  await page.goto('/custom-passive/');
  await expect(page.getByTestId('template-gate')).toBeVisible();

  const cardBox = await page.getByTestId('item-card-upgrade_split_shot').boundingBox();
  expect(cardBox).toBeTruthy();
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2, { steps: 4 });

  await expect(page.locator('.item-card.is-predicted-hover')).toHaveCount(0);
  await expect(page.locator('.shop-shell.is-item-hovered')).toHaveCount(0);
});

test('plays the Source 2 item hover animation', async ({ page }) => {
  await openWeaponShop(page, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);

  const target = await page.getByTestId('item-card-upgrade_split_shot').evaluate((card) => {
    const box = card.getBoundingClientRect();
    const nearX = box.left - 2;
    const y = box.top + box.height / 2;
    return {
      testId: card.getAttribute('data-testid'),
      startX: Math.max(1, nearX - 90),
      nearX,
      centerX: box.left + box.width / 2,
      y
    };
  });

  await page.mouse.move(target.centerX, target.y);
  await expect.poll(async () => page.locator(`[data-testid="${target.testId}"]`).evaluate((card) => {
    const frame = card.closest('.item-hover-frame');
    const texture = frame.querySelector('.hover-texture-primary');
    return Number(getComputedStyle(texture).opacity);
  })).toBeGreaterThan(0.7);
  const hoverStyle = await page.locator(`[data-testid="${target.testId}"]`).evaluate((card) => {
    const frame = card.closest('.item-hover-frame');
    const texture = frame.querySelector('.hover-texture-primary');
    const cardBox = card.getBoundingClientRect();
    const textureBox = texture.getBoundingClientRect();
    const cardStyle = getComputedStyle(card);
    const textureStyle = getComputedStyle(texture);
    return {
      cardAnimation: cardStyle.animationName,
      cardAnimationDuration: cardStyle.animationDuration,
      cardAnimationTiming: cardStyle.animationTimingFunction,
      cardTransform: cardStyle.transform,
      textureAnimation: textureStyle.animationName,
      textureAnimationDuration: textureStyle.animationDuration,
      textureAnimationTiming: textureStyle.animationTimingFunction,
      textureImage: textureStyle.backgroundImage,
      textureWidthRatio: textureBox.width / cardBox.width
    };
  });
  expect(hoverStyle.cardAnimation).toBe('tooltipCardFloat');
  expect(hoverStyle.cardTransform).not.toBe('none');
  expect(hoverStyle.textureAnimation).toBe('tooltipSlashDrift');
  expect(hoverStyle.cardAnimationDuration).toBe('5s');
  expect(hoverStyle.textureAnimationDuration).toBe('5s');
  expect(hoverStyle.cardAnimationTiming).toBe('linear');
  expect(hoverStyle.textureAnimationTiming).toBe('linear');
  expect(hoverStyle.textureImage).toContain('catalog_tooltip_header_weapon_psd');
  expect(hoverStyle.textureWidthRatio).toBeGreaterThan(2);
});

test('darkens shop while linked upgrade cards pop without splash', async ({ page }) => {
  await openWeaponShop(page);
  const selectedCard = page.getByTestId('item-card-upgrade_close_range');
  if (await selectedCard.getAttribute('aria-pressed') !== 'true') {
    await selectedCard.click();
  }
  await page.getByTestId('item-card-upgrade_headshot_booster').hover();

  await expect(page.locator('.shop-shell')).toHaveClass(/is-item-hovered/);
  await expect(page.locator('.item-card.is-hover-related')).toHaveCount(1);

  await expect.poll(async () => page.evaluate(() => {
    const board = document.querySelector('.catalog-list-board, .catalog-board');
    return Number(getComputedStyle(board, '::after').opacity);
  })).toBeGreaterThan(0.8);
  const metrics = await page.evaluate(() => {
    const hovered = document.querySelector('[data-testid="item-card-upgrade_headshot_booster"]');
    const related = document.querySelector('.item-card.is-hover-related');
    const relatedIds = Array.from(document.querySelectorAll('.item-card.is-hover-related'), (card) => card.dataset.itemId);
    const selected = document.querySelector('[data-testid="item-card-upgrade_close_range"]');
    const dimmed = Array.from(document.querySelectorAll('.item-card')).find((card) => card !== hovered && card !== related && card !== selected);
    const relatedTexture = related.closest('.item-hover-frame').querySelector('.hover-texture-primary');
    const board = document.querySelector('.catalog-list-board, .catalog-board');
    const boardDimOpacity = getComputedStyle(board, '::after').opacity;
    return {
      boardOverflow: getComputedStyle(document.querySelector('.catalog-content')).overflow,
      boardPaddingLeft: parseFloat(getComputedStyle(board).paddingLeft),
      hoveredFilter: getComputedStyle(hovered).filter,
      relatedId: related.dataset.itemId,
      relatedIds,
      weakeningHeadshotRelated: Boolean(document.querySelector('[data-testid="item-card-upgrade_headshot_booster2"]')?.classList.contains('is-hover-related')),
      relatedFilter: getComputedStyle(related).filter,
      relatedTransform: getComputedStyle(related).transform,
      relatedTextureOpacity: Number(getComputedStyle(relatedTexture).opacity),
      dimmedFilter: getComputedStyle(dimmed).filter,
      selectedFilter: getComputedStyle(selected).filter,
      boardDimOpacity
    };
  });

  expect(metrics.boardOverflow).toBe('visible');
  expect(metrics.hoveredFilter).toBe('none');
  expect(metrics.relatedId).toBe('upgrade_headhunter');
  expect(metrics.relatedFilter).toBe('none');
  expect(metrics.relatedIds).toEqual(['upgrade_headhunter']);
  expect(metrics.weakeningHeadshotRelated).toBe(false);
  expect(metrics.relatedTransform).not.toBe('none');
  expect(metrics.relatedTextureOpacity).toBe(0);
  expect(metrics.dimmedFilter).toContain('brightness');
  expect(metrics.selectedFilter).toContain('brightness');
  expect(Number(metrics.boardDimOpacity)).toBeGreaterThan(0.8);
});

test('does not predict hover for fast movement above item cards', async ({ page }) => {
  await openWeaponShop(page);

  const target = await findWeaponApproachTarget(page, 'far-above');
  await moveToApproachTarget(page, target);

  await expect(page.locator('.item-card.is-predicted-hover')).toHaveCount(0);
});

test('predicts vertical hover only near an item card', async ({ page }) => {
  await openWeaponShop(page);

  const target = await findWeaponApproachTarget(page, 'near-above');
  await moveToApproachTarget(page, target);

  await expect(page.locator(`[data-testid="${target.testId}"]`)).toHaveClass(/is-predicted-hover/);
  await expect(page.locator('.shop-shell')).not.toHaveClass(/is-item-hovered/);
});


test('embeds search only inside the All Items tab', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  await page.getByTestId('tab-weapon').click();
  await expect(page.locator('.catalog-title-row')).toHaveCount(0);
  await expect(page.getByTestId('search-input')).toHaveCount(0);

  await page.getByTestId('tab-all').click();
  await searchForToxic(page);

  await page.getByTestId('tab-weapon').click();
  await expect(page.getByTestId('search-input')).toHaveCount(0);
  await expect(page.getByTestId('item-card-upgrade_toxic_bullets')).toBeVisible();
});

test('places search at the right end of the six-category filter bar without a shortcut hint', async ({ page }) => {
  await page.setViewportSize({ width: 1569, height: 912 });
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  await page.getByTestId('tab-all').click();
  await expect(page.locator('.search-hint')).toHaveCount(0);
  await expect(page.locator('.shop-filter-bar .filter-category-button')).toHaveCount(6);
  await expect(page.getByTestId('search-input')).toHaveAttribute('placeholder', 'Search items');
  const bar = await page.locator('.shop-filter-bar').boundingBox();
  const search = await page.getByTestId('search-input').boundingBox();
  const lastCategory = await page.getByTestId('filter-category-misc').boundingBox();
  expect(search.x).toBeGreaterThanOrEqual(lastCategory.x + lastCategory.width);
  expect(search.x + search.width).toBeLessThanOrEqual(bar.x + bar.width);
  expect(search.y).toBeGreaterThanOrEqual(bar.y);
  expect(search.y + search.height).toBeLessThanOrEqual(bar.y + bar.height);
});

test('shows Selected and All Items as three-column tier boards', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await page.getByTestId('tab-all').click();
  await page.getByTestId('search-input').fill('Close Range');
  await page.getByTestId('item-card-upgrade_close_range').click();

  await page.getByTestId('tab-selected').click();
  await expect(page.locator('.catalog-list-board')).toHaveCount(1);
  await expect(page.locator('.tier-board-row')).toHaveCount(4);
  await expect(page.locator('.tier-board-cell')).toHaveCount(12);
  await page.getByTestId('tab-all').click();
  await expect(page.locator('.catalog-list-board')).toHaveCount(1);
  await expect(page.getByTestId('item-card-upgrade_close_range')).toBeVisible();
  await expect(page.getByTestId('item-card-upgrade_health')).toBeVisible();
  await expect(page.getByTestId('item-card-upgrade_extra_charge')).toBeVisible();

  await searchForToxic(page);
  await expect(page.getByTestId('item-card-upgrade_close_range')).not.toBeVisible();
});

test('keeps selected and category card scale stable across tab switches', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await page.getByTestId('clear-selection').click();
  await page.getByTestId('tab-weapon').click();
  await page.getByRole('button', { name: 'Select all shown' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('53');

  const readCloseRangeWidth = () => page.getByTestId('item-card-upgrade_close_range').evaluate((card) => card.getBoundingClientRect().width);
  const weaponWidth = await readCloseRangeWidth();
  await page.getByTestId('tab-selected').click();
  const selectedWidth = await readCloseRangeWidth();
  await page.getByTestId('tab-weapon').click();
  const weaponAfterSelectedWidth = await readCloseRangeWidth();

  expect(Math.abs(selectedWidth - weaponWidth)).toBeLessThan(1);
  expect(Math.abs(weaponAfterSelectedWidth - weaponWidth)).toBeLessThan(0.5);
});

test('fits the compact build panel without moving the desktop shop board', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openWeaponShop(page);
  await page.evaluate(() => document.fonts.ready);

  const readPanelGeometry = () => page.evaluate(() => {
    const panel = document.querySelector('.build-panel');
    const panelRect = panel.getBoundingClientRect();
    const board = document.querySelector('.catalog-board').getBoundingClientRect();
    return {
      scrollHeight: panel.scrollHeight,
      clientHeight: panel.clientHeight,
      bottom: panelRect.bottom,
      viewportHeight: window.innerHeight,
      board: { x: board.x, y: board.y, width: board.width, height: board.height }
    };
  });
  // Recorded from the pre-redesign Weapon board at 1600 × 900.
  const expectedBoard = { x: 602.390625, y: 14, width: 943.84375, height: 819.984375 };
  const collapsed = await readPanelGeometry();
  expect(collapsed.scrollHeight).toBeLessThanOrEqual(collapsed.clientHeight + 1);
  expect(collapsed.bottom).toBeLessThanOrEqual(collapsed.viewportHeight);
  for (const [dimension, value] of Object.entries(expectedBoard)) {
    expect(Math.abs(collapsed.board[dimension] - value), dimension).toBeLessThanOrEqual(0.1);
  }

  await page.getByTestId('preset-template-details-toggle').click();
  const expanded = await readPanelGeometry();
  expect(expanded.scrollHeight).toBeLessThanOrEqual(expanded.clientHeight + 1);
  expect(expanded.bottom).toBeLessThanOrEqual(expanded.viewportHeight);
  expect(expanded.board).toEqual(collapsed.board);

  await page.setViewportSize({ width: 1280, height: 720 });
  for (const presetId of Object.values(PRESET_TEMPLATE_IDS)) {
    await page.getByTestId('preset-template-select').selectOption(presetId);
    await page.getByTestId('tab-weapon').click();
    const compact = await readPanelGeometry();
    expect(compact.scrollHeight).toBeLessThanOrEqual(compact.clientHeight + 1);
    expect(compact.bottom).toBeLessThanOrEqual(compact.viewportHeight);
  }
});

test('keeps the stacked phone build controls touch-sized', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/custom-passive/');
  await waitForHydration(page);
  const controls = await page.locator('.build-panel').evaluate((panel) =>
    [...panel.querySelectorAll('button, select, a')].map((control) => ({
      name: control.getAttribute('aria-label') || control.textContent,
      height: control.getBoundingClientRect().height
    }))
  );
  for (const control of controls) expect(control.height, control.name).toBeGreaterThanOrEqual(44);
  const panel = await page.locator('.build-panel').boundingBox();
  const shop = await page.locator('.catalog-shell').boundingBox();
  expect(panel.y + panel.height).toBeLessThanOrEqual(shop.y);
});

test('places the shop catalog close to the builder panel on desktop', async ({ page }) => {
  await openVitalityShop(page, { width: 1569, height: 912 });

  const geometry = await readShopGeometry(page);

  expect(geometry.tabsLeft).toBeGreaterThan(geometry.panelRight);
  expect(geometry.tabsLeft - geometry.panelRight).toBeGreaterThan(40);
  expect(geometry.tabsLeft - geometry.panelRight).toBeLessThan(58);
  expect(geometry.cardCount).toBe(DEADLOCK_ITEMS.filter((item) => item.category === 'vitality' && !item.season).length);
  expect(geometry.outsideIds).toEqual([]);
  expect(geometry.boardRight).toBeLessThanOrEqual(geometry.viewportWidth);
});

test('keeps the game shop board usable on compact desktop viewports', async ({ page }) => {
  await openVitalityShop(page, { width: 1000, height: 900 });

  const geometry = await readShopGeometry(page);

  expect(geometry.panelWidth).toBeGreaterThanOrEqual(240);
  expect(geometry.tabsWidth).toBeLessThanOrEqual(56);
  expect(geometry.boardWidth).toBeGreaterThanOrEqual(620);
  expect(geometry.tabsLeft - geometry.panelRight).toBeGreaterThanOrEqual(28);
  expect(geometry.tabsLeft - geometry.panelRight).toBeLessThanOrEqual(32);
  expect(geometry.cardCount).toBe(DEADLOCK_ITEMS.filter((item) => item.category === 'vitality' && !item.season).length);
  expect(geometry.outsideIds).toEqual([]);
  expect(geometry.minimumCardWidth).toBeGreaterThanOrEqual(40);
  expect(geometry.boardRight).toBeLessThanOrEqual(geometry.viewportWidth);
});

test('keeps build status and footer readable on low-dpi desktop panel', async ({ page }) => {
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.setViewportSize({ width: 1000, height: 875 });
  await page.goto('/custom-passive/');
  await expect(page.getByRole('status')).toContainText('Verified saved');

  const metrics = await page.evaluate(() => {
    const readableBox = (selector) => {
      const element = document.querySelector(selector);
      return {
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight
      };
    };
    const status = document.querySelector('.build-status').getBoundingClientRect();
    const footer = document.querySelector('.page-footer').getBoundingClientRect();
    const catalogContent = document.querySelector('.catalog-content').getBoundingClientRect();
    const supportFooter = document.querySelector('.catalog-support-footer').getBoundingClientRect();
    const donationLink = document.querySelector('[data-testid="donation-link"]').getBoundingClientRect();
    return {
      status: readableBox('.build-status'),
      footer: readableBox('.page-footer'),
      supportFooter: readableBox('.catalog-support-footer'),
      supportFooterBottom: supportFooter.bottom,
      supportFooterGap: supportFooter.top - catalogContent.bottom,
      donationInsideFooter: donationLink.top >= supportFooter.top && donationLink.bottom <= supportFooter.bottom,
      viewportHeight: window.innerHeight,
      statusFooterGap: footer.top - status.bottom
    };
  });

  expect(metrics.status.scrollHeight).toBeLessThanOrEqual(metrics.status.clientHeight + 1);
  expect(metrics.footer.scrollHeight).toBeLessThanOrEqual(metrics.footer.clientHeight + 1);
  expect(metrics.supportFooter.scrollHeight).toBeLessThanOrEqual(metrics.supportFooter.clientHeight + 1);
  expect(metrics.supportFooterBottom).toBeLessThanOrEqual(metrics.viewportHeight);
  expect(metrics.supportFooterGap).toBeGreaterThanOrEqual(7);
  expect(metrics.donationInsideFooter).toBe(true);
  expect(metrics.statusFooterGap).toBeGreaterThanOrEqual(10);
});

test('keeps the support footer visible across catalog modes', async ({ page }) => {
  await openVitalityShop(page, { width: 1600, height: 1000 });
  const supportFooter = page.locator('.catalog-support-footer');

  await expect(supportFooter).toBeVisible();
  await expect(page.getByTestId('donation-link')).toBeVisible();
  await expect(page.getByTestId('supporter-leaderboard-link')).toBeVisible();

  await page.getByTestId('tab-selected').click();
  await expect(supportFooter).toBeVisible();

  await page.getByTestId('tab-all').click();
  await expect(supportFooter).toBeVisible();
});

test('renders the complete donation leaderboard without private CSV fields', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.goto('/custom-passive/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
  const supporterLink = page.getByTestId('supporter-leaderboard-link');
  const supporterItems = page.locator('.catalog-supporter-sequence').first().locator('.catalog-supporter-item');
  const accessibleLabel = `Ko-fi top supporters: ${SUPPORTER_LEADERBOARD
    .map((supporter) => `${supporter.rank} ${supporter.displayName} $${supporter.totalUsd}`)
    .join(', ')}`;

  await expect(page.locator('.catalog-supporter-label')).toHaveText('Top supporters');
  await expect(supporterLink).toHaveAttribute('aria-label', accessibleLabel);
  await expect(page.locator('.catalog-supporter-track')).toHaveAttribute('aria-hidden', 'true');
  await expect(supporterItems).toHaveCount(SUPPORTER_LEADERBOARD.length);
  expect((await supporterItems.allTextContents()).map((text) => text.replace(/\s+/g, '')))
    .toEqual(SUPPORTER_LEADERBOARD.map((supporter) => `${supporter.rank}${supporter.displayName}$${supporter.totalUsd}`.replace(/\s+/g, '')));
  expect(await supporterItems.first().locator(':scope > *').evaluateAll((nodes) => nodes.map((node) => node.className)))
    .toEqual(['catalog-supporter-rank', 'catalog-supporter-name', 'catalog-supporter-amount']);
  await expect(supporterItems.filter({ hasText: 'Ko-fi Supporter' })).toHaveCount(2);
  await expect(page.locator('.catalog-supporter-strip')).not.toContainText(/\bAnonymous\b/i);
  await expect(page.locator('.catalog-supporter-sequence').nth(1)).toHaveAttribute('aria-hidden', 'true');
  for (let index = 0; index < 3; index += 1) {
    await expect(supporterItems.nth(index)).toHaveClass(new RegExp(`catalog-supporter-place-${index + 1}`));
  }
});

test('keeps the supporter ticker moving with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openVitalityShop(page, { width: 1600, height: 1000 });

  const ticker = page.locator('.catalog-supporter-track');
  const readTickerAnimation = () => ticker.evaluate((track) => {
    const style = getComputedStyle(track);
    const sequence = track.querySelector('.catalog-supporter-sequence');
    return {
      name: style.animationName,
      duration: Number.parseFloat(style.animationDuration),
      expectedDuration: sequence.getBoundingClientRect().width / 36
    };
  });
  await expect.poll(async () => (await readTickerAnimation()).duration).toBeGreaterThan(4);
  const tickerAnimation = await readTickerAnimation();

  expect(tickerAnimation.name).toBe('catalog-supporter-scroll');
  expect(tickerAnimation.duration).toBeCloseTo(tickerAnimation.expectedDuration, 1);
});

test('renders active and imbue badges as in-game card strips', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await page.getByTestId('tab-spirit').click();

  const imbueCardMetrics = await readCardBadgeMetrics(page.getByTestId('item-card-upgrade_quick_silver'));
  const imbueMetrics = imbueCardMetrics.badges.find((badge) => badge.text === 'IMBUE');

  const activeCardMetrics = await readCardBadgeMetrics(page.getByTestId('item-card-upgrade_cold_front'));
  const activeMetrics = activeCardMetrics.badges.find((badge) => badge.text === 'ACTIVE');

  const echoMetrics = await readCardBadgeMetrics(page.getByTestId('item-card-upgrade_ability_power_shard'));

  expect(imbueMetrics.text).toBe('IMBUE');
  expect(imbueMetrics.widthRatio).toBeGreaterThan(0.88);
  expect(imbueMetrics.widthRatio).toBeLessThan(0.94);
  expect(imbueMetrics.heightRatio).toBeGreaterThan(0.1);
  expect(imbueMetrics.heightRatio).toBeLessThan(0.13);
  expect(Math.abs(imbueMetrics.bottom - imbueCardMetrics.iconBottom)).toBeLessThan(1);
  expect(imbueMetrics.bottom).toBeLessThanOrEqual(imbueCardMetrics.nameTop + 0.5);
  expect(imbueMetrics.borderRadius).toBe('0px');
  expect(imbueMetrics.transform).toBe('none');
  expect(imbueMetrics.background).toBe('rgb(111, 56, 147)');
  expect(activeMetrics.text).toBe('ACTIVE');
  expect(activeMetrics.background).toBe('rgb(24, 23, 24)');
  expect(echoMetrics.badges.map((badge) => badge.text)).toEqual(['IMBUE', 'ACTIVE']);
  expect(echoMetrics.badges[0].widthRatio).toBeGreaterThan(0.86);
  expect(echoMetrics.badges[1].widthRatio).toBeLessThan(0.7);
  expect(Math.abs(echoMetrics.badges[1].top - echoMetrics.badges[0].bottom)).toBeLessThan(0.5);
  expect(Math.abs(echoMetrics.badges.at(-1).bottom - echoMetrics.iconBottom)).toBeLessThan(1);
  expect(echoMetrics.badges.at(-1).bottom).toBeLessThanOrEqual(echoMetrics.nameTop + 0.5);
  expect(echoMetrics.badges[0].top).toBeGreaterThan(echoMetrics.iconBottom - 16);
});

test('renders item icons and text at Source 2 shop-card proportions', async ({ page }) => {
  await page.goto('/custom-passive/');
  await waitForHydration(page, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  await page.getByTestId('tab-weapon').click();

  const card = page.getByTestId('item-card-upgrade_close_range');
  const icon = card.locator('.item-icon');
  const image = icon.locator('img');
  const name = card.locator('.item-name');
  await expect(image).toHaveAttribute('src', /assets\/deadlock\/panorama\/images\/items\/weapon\/close_quarters_psd\.webp$/);

  const metrics = await card.evaluate((cardElement) => {
    const cardBox = cardElement.getBoundingClientRect();
    const iconBox = cardElement.querySelector('.item-icon').getBoundingClientRect();
    const imageBox = cardElement.querySelector('.item-icon img').getBoundingClientRect();
    const nameStyle = getComputedStyle(cardElement.querySelector('.item-name'));
    return {
      cardWidth: cardBox.width,
      iconHeight: iconBox.height,
      imageWidth: imageBox.width,
      imageHeight: imageBox.height,
      nameSize: parseFloat(nameStyle.fontSize),
      nameWeight: nameStyle.fontWeight,
      nameFamily: nameStyle.fontFamily,
    };
  });

  const activeMetrics = await page.getByTestId('item-card-upgrade_fleetfoot_boots').evaluate((cardElement) => {
    const cardBox = cardElement.getBoundingClientRect();
    const badgeStyle = getComputedStyle(cardElement.querySelector('.item-activation-badge'));
    return {
      cardWidth: cardBox.width,
      badgeSize: parseFloat(badgeStyle.fontSize),
    };
  });

  const longNameMetrics = await readCardTextMetrics(page.getByTestId('item-card-upgrade_high_velocity_mag'));

  await page.getByTestId('tab-vitality').click();
  const longWordMetrics = await readCardTextMetrics(page.getByTestId('item-card-upgrade_juggernaut'));

  expect(metrics.nameFamily).toMatch(/^VALVEOracle/);
  expect(Math.abs(metrics.iconHeight - metrics.cardWidth)).toBeLessThan(1);
  expect(Math.abs(metrics.imageWidth - metrics.cardWidth * 0.95)).toBeLessThan(1);
  expect(Math.abs(metrics.imageHeight - metrics.cardWidth * 0.95)).toBeLessThan(1);
  expect(Math.abs(metrics.nameSize - metrics.cardWidth * 12 / 76)).toBeLessThan(0.6);
  expect(metrics.nameWeight).toBe('500');
  expect(Math.abs(activeMetrics.badgeSize - activeMetrics.cardWidth * 0.10625)).toBeLessThan(0.6);
  expect(longNameMetrics.nameSize).toBeLessThan(metrics.nameSize);
  // In game a single-word name (Juggernaut) renders larger than a two-word name, but still fits the card.
  expect(longWordMetrics.nameSize).toBeGreaterThan(metrics.nameSize);
  expect(longWordMetrics.nameRight).toBeLessThanOrEqual(longWordMetrics.cardRight + 0.5);
  expect(longWordMetrics.nameBottom).toBeLessThanOrEqual(longWordMetrics.cardBottom + 0.5);
  expect(longNameMetrics.nameBottom).toBeLessThanOrEqual(longNameMetrics.cardBottom + 0.5);
});


test('does not expose debug guide controls or overlays', async ({ page }) => {
  await page.goto('/custom-passive/?debugGuides');
  await waitForHydration(page);
  await page.getByTestId('tab-weapon').click();

  await expect(page.getByTestId('toggle-debug-guides')).toHaveCount(0);
  await expect(page.getByTestId('debug-guides')).toHaveCount(0);
  await expect(page.locator('[data-testid^="debug-tier-"]')).toHaveCount(0);
  await expect(page.getByTestId('item-card-upgrade_close_range')).toBeVisible();
});

test('the verification panel says when the game has changed since the filter was built', async ({ page }) => {
  await page.unrouteAll();
  await mockGameStatus(page, { status: gameStatus({ state: 'stale', gt: { build: 99999 }, shop: { state: 'stale', upstream: true } }) });
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.goto('./');
  const panel = page.getByTestId('verification-panel');
  await expect(panel.getByTestId('game-version-state')).toContainText(`Built for ${GAME_BUILDS.presets}`);
  await expect(panel.getByTestId('game-version-note')).toHaveText(`This filter was built for game version ${GAME_BUILDS.presets}; the game has changed since (now 99999). A new batch will follow.`);
});

test('the verification panel has no game row while the game matches', async ({ page }) => {
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  const checked = page.waitForResponse(GAME_STATUS_URL);
  await page.goto('./');
  await checked;
  await expect(page.getByTestId('verification-template')).toContainText('Verified');
  await expect(page.getByTestId('game-version')).toHaveCount(0);
});

test('verification panel shows the web version and refresh checks the deployed build', async ({ page }) => {
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.goto('./');
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
  const panel = page.getByTestId('verification-panel');
  await expect(panel.getByTestId('verification-template')).toContainText('Verified');
  await expect(panel.getByTestId('verification-template')).toContainText(/\d+h \d{2}m left/);
  await expect(panel.getByTestId('web-version-state')).toContainText(`Batch ${GAMEBANANA_MOD_SOURCE.batchDateTag.replace('_', '/')}`);
  await expect(panel.getByTestId('web-version-state')).toContainText('Not checked yet');

  await page.getByTestId('web-version-refresh').click();
  await expect(panel.getByTestId('web-version-state')).toContainText('Up to date');
  await expect(page.getByRole('status')).toContainText('Web version is up to date');

  await page.route('**/version.json?*', (route) => route.fulfill({
    json: { buildId: 'newer-build', commit: 'abc1234', builtAt: '2026-10-12T00:00:00.000Z', batch: GAMEBANANA_MOD_SOURCE.batchDateTag }
  }));
  const reloaded = page.waitForEvent('framenavigated');
  await page.getByTestId('web-version-refresh').click();
  await reloaded;
  await expect(page.getByTestId('web-version-state')).toContainText('Not checked yet');
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
});

test('refresh reports a failed version check without reloading', async ({ page }) => {
  await seedTemplateVerification(page, Date.now() + TEMPLATE_VERIFICATION_TTL_MS);
  await page.route('**/version.json?*', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('./');
  await page.getByTestId('web-version-refresh').click();
  await expect(page.getByTestId('web-version-state')).toContainText('Check failed');
  await expect(page.getByRole('status')).toContainText('Version check failed with HTTP 503.');
});

test('template gate shows the web version and Refresh confirms it is current', async ({ page }) => {
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  await expect(gate).toBeVisible();
  const webState = gate.getByTestId('template-gate-web-state');
  await expect(webState).toContainText(`Batch ${GAMEBANANA_MOD_SOURCE.batchDateTag.replace('_', '/')}`);
  await expect(webState).toContainText('Not checked yet');
  await gate.getByTestId('template-gate-refresh').click();
  await expect(webState).toContainText('Up to date');
  await expect(gate.getByTestId('template-gate-status')).toContainText(`Upload ${REQUIRED_GAMEBANANA_TEMPLATE.fileName} to continue.`);
  await expect(gate).toBeVisible();
});

test('a mismatched template on a stale page offers Update, which reloads the newer version', async ({ page }) => {
  await page.route('**/version.json?*', (route) => route.fulfill({
    json: { buildId: 'newer-build', commit: 'abc1234', builtAt: '2026-10-12T00:00:00.000Z', batch: '10_12' }
  }));
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'templete_10_12.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('not the required template') });
  await expect(gate.getByTestId('template-gate-status')).toContainText(`does not match ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}.`);
  await expect(gate.getByTestId('template-gate-status')).toContainText('A newer web version (batch 10/12) is live; press Update');
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Newer version available');
  const refresh = gate.getByTestId('template-gate-refresh');
  await expect(refresh).toHaveText(/Update/);
  await expect(refresh).toHaveClass(/is-update/);

  const reloaded = page.waitForEvent('framenavigated');
  await refresh.click();
  await reloaded;
  await expect(page.getByTestId('template-gate-web-state')).toContainText('Not checked yet');
});

test('a mismatched template on a current page points to the required download', async ({ page }) => {
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'old.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('stale template') });
  await expect(gate.getByTestId('template-gate-status')).toContainText(`This page is current; download ${REQUIRED_GAMEBANANA_TEMPLATE.fileName} from GameBanana.`);
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Up to date');
  await expect(gate.getByTestId('template-gate-refresh')).toHaveText(/Refresh/);
});

test('a slow mismatch check does not overwrite the status of a later upload', async ({ page }) => {
  let releaseVersion;
  const versionHeld = new Promise((resolve) => { releaseVersion = resolve; });
  await page.route('**/version.json?*', async (route) => {
    await versionHeld;
    await route.fulfill({ json: { buildId: 'newer-build', commit: 'abc1234', builtAt: '2026-10-12T00:00:00.000Z', batch: '10_12' } });
  });
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  const status = gate.getByTestId('template-gate-status');
  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'first.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('first upload') });
  await expect(status).toContainText('Checking for a newer web version...');

  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'second.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('second upload') });
  await expect(status).not.toContainText('Checking for a newer web version...');
  const secondStatus = await status.textContent();
  expect(secondStatus).toContain(`does not match ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}.`);

  releaseVersion();
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Newer version available');
  await expect(status).toHaveText(secondStatus);
});

test('a slow Refresh does not overwrite the status of an upload made while it ran', async ({ page }) => {
  let releaseVersion;
  const versionHeld = new Promise((resolve) => { releaseVersion = resolve; });
  await page.route('**/version.json?*', async (route) => {
    await versionHeld;
    await route.fulfill({ status: 503, body: '' });
  });
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  const status = gate.getByTestId('template-gate-status');
  await gate.getByTestId('template-gate-refresh').click();
  await expect(status).toHaveText('Checking for a newer web version...');

  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'other.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('other upload') });
  await expect(status).toContainText(`does not match ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}.`);
  const uploadStatus = await status.textContent();

  releaseVersion();
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Check failed');
  await expect(status).toHaveText(uploadStatus);
});

test('an upload still hashing when Refresh starts does not overwrite the Refresh status', async ({ page }) => {
  await page.addInitScript(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const held = new Promise((resolve) => { window.__releaseDigest = resolve; });
    crypto.subtle.digest = async (...args) => { await held; return digest(...args); };
  });
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const gate = page.getByTestId('template-gate');
  const status = gate.getByTestId('template-gate-status');
  await gate.getByTestId('template-gate-file').setInputFiles({ name: 'slow.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from('slow upload') });
  await expect(status).toContainText('Checking slow.7z SHA-256...');

  await gate.getByTestId('template-gate-refresh').click();
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Up to date');
  await expect(status).toContainText('Web version is up to date');
  const refreshStatus = await status.textContent();

  await page.evaluate(() => window.__releaseDigest());
  await page.waitForTimeout(500);
  await expect(status).toHaveText(refreshStatus);
  await expect(gate.getByTestId('template-gate-web-state')).toContainText('Up to date');
});
