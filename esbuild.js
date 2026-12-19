const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** Copies the prebuilt browser Mermaid runtime into dist/webview/mermaid for lazy loading. */
function copyMermaidRuntimeAsset() {
	const srcPath = path.join(__dirname, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');
	const destDir = path.join(__dirname, 'dist', 'webview', 'mermaid');
	const destPath = path.join(destDir, 'mermaid.min.js');
	if (!fs.existsSync(srcPath)) {
		return;
	}
	fs.mkdirSync(destDir, { recursive: true });
	if (fs.existsSync(destPath)) {
		const srcStat = fs.statSync(srcPath);
		const destStat = fs.statSync(destPath);
		if (srcStat.size === destStat.size && srcStat.mtimeMs <= destStat.mtimeMs) {
			return;
		}
	}
	fs.copyFileSync(srcPath, destPath);
}

/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
	name: 'esbuild-problem-matcher',

	setup(build) {
		build.onStart(() => {
			console.log('[watch] build started');
		});
		build.onEnd((result) => {
			result.errors.forEach(({ text, location }) => {
				console.error(`✘ [ERROR] ${text}`);
				console.error(`    ${location.file}:${location.line}:${location.column}:`);
			});
			console.log('[watch] build finished');
		});
	},
};

async function main() {
	const extensionCtx = await esbuild.context({
		entryPoints: [
			'src/extension.ts'
		],
		bundle: true,
		format: 'cjs',
		minify: production,
		sourcemap: !production,
		sourcesContent: false,
		platform: 'node',
		outfile: 'dist/extension.js',
		external: ['vscode'],
		define: {
			__DEV__: JSON.stringify(!production),
		},
		drop: production ? ['console'] : [],
		logLevel: 'silent',
		plugins: [
			/* add to the end of plugins array */
			esbuildProblemMatcherPlugin,
		],
	});

	const webviewCtx = await esbuild.context({
		entryPoints: [
			'src/ui/sidePanel/components/bookmarks/client.ts',
			'src/ui/sidePanel/components/bookmarks/styles.css',
			'src/ui/sidePanel/components/conversationHistory/client.ts',
			'src/ui/sidePanel/components/conversationHistory/styles.css',
			'src/ui/sidePanel/components/harnessOutput/styles.css',
			'src/ui/sidePanel/components/mermaid/styles.css',
			'src/ui/sidePanel/components/promptInput/client.ts',
			'src/ui/sidePanel/components/promptInput/styles.css',
			'src/ui/sidePanel/components/topBar/client.ts',
			'src/ui/sidePanel/components/topBar/styles.css',
		],
		bundle: true,
		format: 'iife',
		minify: production,
		sourcemap: !production,
		sourcesContent: false,
		platform: 'browser',
		outbase: 'src/ui/sidePanel/components',
		outdir: 'dist/webview',
		drop: production ? ['console'] : [],
		logLevel: 'silent',
		plugins: [
			esbuildProblemMatcherPlugin,
		],
	});

	copyMermaidRuntimeAsset();

	if (watch) {
		await Promise.all([extensionCtx.watch(), webviewCtx.watch()]);
	} else {
		await Promise.all([extensionCtx.rebuild(), webviewCtx.rebuild()]);
		await Promise.all([extensionCtx.dispose(), webviewCtx.dispose()]);
	}
}

main().catch(e => {
	console.error(e);
	process.exit(1);
});
