import { expect } from '@playwright/test';
import { BUILD_INFO_PATH, SITE_GAME_BUILD } from '../../src/lib/downloadInfo.js';

// Every download carries custom_passive_build.txt naming the game version. Checks it, then returns the other files
// as a Map path -> bytes (or the list, with `list: true`).
export function withoutBuildInfo(files, { list = false } = {}) {
  const info = files.find((file) => file.path === BUILD_INFO_PATH);
  expect(info, `${BUILD_INFO_PATH} in the VPK`).toBeTruthy();
  expect(new TextDecoder().decode(info.bytes)).toContain(`Game version: ${SITE_GAME_BUILD}\r\n`);
  const rest = files.filter((file) => file.path !== BUILD_INFO_PATH);
  return list ? rest : new Map(rest.map((file) => [file.path, file.bytes]));
}
