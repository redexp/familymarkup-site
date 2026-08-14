import {defineConfig} from 'astro/config';
import mdx from '@astrojs/mdx';
import yml from '@rollup/plugin-yaml';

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
		// fml blocks are highlighted client-side by CodeMirror, see
		// src/components/FmlEditors.astro
		syntaxHighlight: false,
	},
	vite: {
		plugins: [yml()]
	},
});
