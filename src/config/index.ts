import { existsSync } from 'node:fs';
import path from 'node:path';

export const APP_BUILDS = ['v1', 'v2-drift', 'v3-bug'] as const;
export type AppBuild = (typeof APP_BUILDS)[number];

export const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

export function getAppBuild(env: NodeJS.ProcessEnv = process.env): AppBuild {
  const value = env.APP_BUILD ?? 'v1';
  if ((APP_BUILDS as readonly string[]).includes(value)) return value as AppBuild;
  throw new Error(`Unknown APP_BUILD "${value}". Valid builds: ${APP_BUILDS.join(', ')}`);
}

export function appPath(build: AppBuild, root: string = REPO_ROOT): string {
  const file =
    build === 'v1'
      ? path.join(root, 'apps', 'General-Store.apk')
      : path.join(root, 'builds', `general-store-${build}.apk`);
  if (!existsSync(file)) {
    throw new Error(`APK for build "${build}" not found at ${file}. Run \`npm run builds\` to generate the drift builds.`);
  }
  return file;
}
