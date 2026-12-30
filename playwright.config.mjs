import fs from "node:fs";
import { defineConfig } from "@playwright/test";

const systemChromePath = "/usr/bin/google-chrome";
const useSystemChrome = fs.existsSync(systemChromePath);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: {
    timeout: 5_000
  },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4190",
    viewport: { width: 360, height: 780 },
    hasTouch: true,
    isMobile: true,
    launchOptions: useSystemChrome ? { executablePath: systemChromePath } : undefined
  },
  webServer: {
    command: "node tests/static-server.mjs",
    url: "http://127.0.0.1:4190",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000
  }
});
