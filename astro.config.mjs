import {defineConfig} from 'astro/config';
import mdx from '@astrojs/mdx';
import {unified} from '@astrojs/markdown-remark';
import yml from '@rollup/plugin-yaml';
import highlight, {defaultParams} from './lib/rehype-familymarkup.mjs';

export default defineConfig({
	site: 'https://familymarkup.site',
	integrations: [mdx()],
	i18n: {
		defaultLocale: "en",
		locales: ["en", "uk", "ru"],
		routing: {
			prefixDefaultLocale: false,
		},
	},
	markdown: {
		// Astro 7 defaults to Sätteri; stay on unified so the rehype
		// highlighter below keeps working.
		processor: unified({
			rehypePlugins: [[highlight, defaultParams]],
		}),
		syntaxHighlight: false,
	},
	vite: {
		plugins: [yml()]
	},
});
