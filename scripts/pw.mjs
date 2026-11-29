// Playwright の 場所を さがして 読みこむ（グローバルの @playwright/cli に 同梱）
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
const req = createRequire(path.join(root, '@playwright/cli/node_modules/') );
export const { chromium } = req('playwright-core');
export const launch = () => chromium.launch({ channel: 'chrome', headless: true });
