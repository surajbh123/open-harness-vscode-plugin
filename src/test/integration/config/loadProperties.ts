import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';

/** Resolved configuration values loaded from `integrationTest.properties`. */
export interface IntegrationTestProperties {
	/** Absolute path to the properties file that was read. */
	propertiesFilePath: string;
	/** Resolved directory path used to pick random files for testing. */
	workspacePath: string;
	/** Indicates where `workspacePath` was resolved from for diagnostics. */
	workspacePathSource: 'env' | 'properties' | 'vscode-workspace' | 'repo-root-fallback';
	/** Number of random files and line selections to iterate over. */
	randomFileCount: number;
	/** Name of the bookmark category to create during testing. */
	categoryName: string;
	/** Prompt text sent after attaching bookmarked context. */
	promptMessage: string;
	/** Optional preferred harness ID to try first. */
	preferredHarness?: string;
	/** Optional preferred model ID to select if advertised. */
	preferredModel?: string;
	/** Raw key/value map parsed from the properties file for custom step extensions. */
	raw: Readonly<Record<string, string>>;
}

const DEFAULT_RANDOM_FILE_COUNT = 4;
const DEFAULT_CATEGORY_NAME = 'Integration Test Category';
const DEFAULT_PROMPT_MESSAGE = 'analyse context';

/** Resolves the repository root directory from the compiled `out/test/integration/config` location. */
export function resolveRepoRoot(): string {
	return path.resolve(__dirname, '..', '..', '..', '..');
}

/**
 * Parses Java-style `.properties` text (`key=value` or `key:value`) while preserving
 * Windows drive paths and backslashes verbatim. Ignores blank lines and `#` / `!` comments.
 */
export function parsePropertiesContent(content: string): Record<string, string> {
	const result: Record<string, string> = {};
	const lines = content.split(/\r?\n/);

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
			continue;
		}

		const separatorIndex = trimmed.indexOf('=');
		if (separatorIndex <= 0) {
			continue;
		}

		const key = trimmed.slice(0, separatorIndex).trim();
		let value = trimmed.slice(separatorIndex + 1).trim();

		// Strip matching outer single or double quotes if present.
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1).trim();
		}

		if (key) {
			result[key] = value;
		}
	}

	return result;
}

/**
 * Loads and validates integration test properties from
 * `src/test/integration/config/integrationTest.properties` (or `ZOLARI_TEST_PROPERTIES_FILE`).
 * Resolves `workspacePath` from env override, properties file, open VS Code workspace, or repo root.
 */
export async function loadIntegrationTestProperties(
	customPropertiesPath?: string
): Promise<IntegrationTestProperties> {
	const repoRoot = resolveRepoRoot();
	const propertiesFilePath =
		customPropertiesPath ??
		process.env.ZOLARI_TEST_PROPERTIES_FILE ??
		path.join(repoRoot, 'src', 'test', 'integration', 'config', 'integrationTest.properties');

	let raw: Record<string, string> = {};
	try {
		const content = await fs.readFile(propertiesFilePath, 'utf8');
		raw = parsePropertiesContent(content);
	} catch (error) {
		const err = error as NodeJS.ErrnoException;
		if (err.code !== 'ENOENT') {
			throw new Error(
				`Failed to read integration test properties at '${propertiesFilePath}': ${err.message}`
			);
		}
	}

	const envWorkspace = process.env.ZOLARI_TEST_WORKSPACE_PATH?.trim();
	const propWorkspace = raw.workspacePath?.trim();
	const openWorkspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

	let workspacePath: string;
	let workspacePathSource: IntegrationTestProperties['workspacePathSource'];

	if (envWorkspace) {
		workspacePath = path.resolve(envWorkspace);
		workspacePathSource = 'env';
	} else if (propWorkspace) {
		workspacePath = path.resolve(propWorkspace);
		workspacePathSource = 'properties';
	} else if (openWorkspace) {
		workspacePath = path.resolve(openWorkspace);
		workspacePathSource = 'vscode-workspace';
	} else {
		workspacePath = repoRoot;
		workspacePathSource = 'repo-root-fallback';
	}

	// Verify the resolved workspace path exists and is a directory.
	try {
		const stat = await fs.stat(workspacePath);
		if (!stat.isDirectory()) {
			throw new Error(
				`Configured workspacePath '${workspacePath}' (from ${workspacePathSource}) is not a directory. ` +
				`Update workspacePath in '${propertiesFilePath}'.`
			);
		}
	} catch (error) {
		const err = error as NodeJS.ErrnoException;
		if (err.code === 'ENOENT') {
			throw new Error(
				`Configured workspacePath '${workspacePath}' (from ${workspacePathSource}) does not exist. ` +
				`Update workspacePath in '${propertiesFilePath}'.`
			);
		}
		throw error;
	}

	const parsedCount = Number.parseInt(raw.randomFileCount ?? '', 10);
	const randomFileCount =
		Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : DEFAULT_RANDOM_FILE_COUNT;

	const categoryName = raw.categoryName?.trim() || DEFAULT_CATEGORY_NAME;
	const promptMessage = raw.promptMessage?.trim() || DEFAULT_PROMPT_MESSAGE;
	const preferredHarness = raw.preferredHarness?.trim() || undefined;
	const preferredModel = raw.preferredModel?.trim() || undefined;

	return {
		propertiesFilePath,
		workspacePath,
		workspacePathSource,
		randomFileCount,
		categoryName,
		promptMessage,
		preferredHarness,
		preferredModel,
		raw,
	};
}
