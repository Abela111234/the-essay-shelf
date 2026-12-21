import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  site: 'https://theessayshelf.org',
  output: 'server',
  adapter: cloudflare({ imageService: { build: 'compile', runtime: 'cloudflare-binding' } }),
  compressHTML: true,
  build: { assets: '_astro' },
  security: { checkOrigin: true },
});
