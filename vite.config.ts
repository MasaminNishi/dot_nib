import { existsSync, realpathSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// node_modules は Nix ストアへのシンボリックリンク（読み取り専用）なので、
// キャッシュは外に置き、dev サーバーにはリンク先の配信を許可する。
const nodeModules = existsSync('node_modules') ? [realpathSync('node_modules')] : [];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  cacheDir: '.vite',
  server: { fs: { allow: ['.', ...nodeModules] } },
  test: { environment: 'node', include: ['src/**/*.test.ts'], fsModuleCache: false },
});
