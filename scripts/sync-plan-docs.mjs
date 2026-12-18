#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT_DIR = process.cwd();
const PLAN_DIR = path.join(ROOT_DIR, 'plan');
const INDEX_PATH = path.join(PLAN_DIR, 'INDEX.md');
const CHECK_MODE = process.argv.includes('--check');

const MAX_FRONTMATTER_USED_BY = 10;
const MAX_REF_FILES = 6;
const MAX_REF_TYPE_FILES = 8;
const MAX_CALLERS_PER_FILE = 6;

const AUTO_REFS_START = '<!-- AUTO:REFS:START -->';
const AUTO_REFS_END = '<!-- AUTO:REFS:END -->';
const AUTO_DEPS_START = '<!-- AUTO:DEPS:START -->';
const AUTO_DEPS_END = '<!-- AUTO:DEPS:END -->';

const AUTO_FRONTMATTER_HEADER = '# --- Auto-managed by docs:sync (do not edit manually) ---';
const AUTO_FRONTMATTER_KEYS = new Set(['exports', 'depends_on', 'used_by', 'doc_hash']);

/** Normalizes a filesystem path to repo-relative POSIX form. */
function toRepoRel(absPath) {
	return path.relative(ROOT_DIR, absPath).split(path.sep).join('/');
}

/** Returns true if a repo-relative path is a test file excluded from plan docs. */
function isTestFile(relPath) {
	return relPath.startsWith('src/test/') || relPath.includes('/test/') || /\.test\.[tj]sx?$/.test(relPath);
}

/** Computes a deterministic 12-char SHA-256 hash over one or more files (LF-normalized). */
function computeFilesHash(relPaths) {
	const hash = crypto.createHash('sha256');
	for (const rel of relPaths) {
		const abs = path.join(ROOT_DIR, rel);
		hash.update(`FILE:${rel}\n`);
		if (fs.existsSync(abs)) {
			const raw = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
			hash.update(raw);
		} else {
			hash.update('MISSING');
		}
		hash.update('\n---\n');
	}
	return hash.digest('hex').slice(0, 12);
}

/** Loads a TypeScript Program from a tsconfig path, excluding src/test/**. */
function createTsProgram(tsconfigName) {
	const configPath = path.join(ROOT_DIR, tsconfigName);
	const readResult = ts.readConfigFile(configPath, ts.sys.readFile);
	if (readResult.error) {
		throw new Error(`Failed reading ${tsconfigName}: ${ts.flattenDiagnosticMessageText(readResult.error.messageText, '\n')}`);
	}
	const parsed = ts.parseJsonConfigFileContent(readResult.config, ts.sys, ROOT_DIR);
	const filteredFiles = parsed.fileNames.filter((f) => !isTestFile(toRepoRel(f)));
	return ts.createProgram({
		rootNames: filteredFiles,
		options: parsed.options,
	});
}

/** Returns true if a declaration has the `export` modifier. */
function hasExportModifier(node) {
	return Boolean(ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

/** Returns true if a class member is private or protected. */
function isNonPublicMember(node) {
	if (!ts.canHaveModifiers(node)) {
		return false;
	}
	const mods = ts.getModifiers(node) ?? [];
	return mods.some(
		(m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword
	);
}

/** Formats concise parameter + return type signature body for a function or method. */
function formatCallableSignature(node, sourceFile) {
	const params = (node.parameters ?? []).map((p) => {
		const pName = p.name.getText(sourceFile);
		const dotDotDot = p.dotDotDotToken ? '...' : '';
		const opt = p.questionToken || p.initializer ? '?' : '';
		const typeStr = p.type ? `: ${p.type.getText(sourceFile).replace(/\s+/g, ' ')}` : '';
		const shortType = typeStr.length > 48 ? ': ...' : typeStr;
		return `${dotDotDot}${pName}${opt}${shortType}`;
	});
	const ret = node.type ? node.type.getText(sourceFile).replace(/\s+/g, ' ') : '';
	const shortRet = ret.length > 56 ? '...' : ret;
	const paramJoined = params.join(', ');
	const compactParams = paramJoined.length > 96 ? `${params.length} params` : paramJoined;
	return shortRet ? `(${compactParams}) -> ${shortRet}` : `(${compactParams})`;
}

/** Resolves a relative module specifier from a source file to a repo-relative path. */
function resolveInternalModule(fromRelPath, specifier) {
	if (!specifier.startsWith('.')) {
		return null;
	}
	const fromDir = path.dirname(path.join(ROOT_DIR, fromRelPath));
	const base = path.resolve(fromDir, specifier);
	const stripped = base.replace(/\.(js|mjs|cjs|ts|tsx)$/, '');
	const candidates = [
		`${stripped}.ts`,
		`${stripped}.tsx`,
		`${stripped}.js`,
		`${stripped}.mjs`,
		path.join(stripped, 'index.ts'),
		path.join(stripped, 'index.tsx'),
		path.join(stripped, 'index.js'),
		base,
	];
	for (const candidate of candidates) {
		if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
			return toRepoRel(candidate);
		}
	}
	return null;
}

/** Finds a readable enclosing symbol name for a reference node inside a file. */
function getEnclosingSymbolName(node, sourceFile) {
	let current = node.parent;
	let methodOrFn = '';
	let className = '';
	while (current && !ts.isSourceFile(current)) {
		if (!methodOrFn) {
			if (ts.isMethodDeclaration(current) || ts.isGetAccessorDeclaration(current) || ts.isSetAccessorDeclaration(current)) {
				methodOrFn = `${current.name.getText(sourceFile)}()`;
			} else if (ts.isConstructorDeclaration(current)) {
				methodOrFn = 'constructor()';
			} else if (ts.isFunctionDeclaration(current) && current.name) {
				methodOrFn = `${current.name.getText(sourceFile)}()`;
			} else if (
				(ts.isArrowFunction(current) || ts.isFunctionExpression(current)) &&
				current.parent &&
				ts.isVariableDeclaration(current.parent) &&
				ts.isIdentifier(current.parent.name)
			) {
				methodOrFn = `${current.parent.name.getText(sourceFile)}()`;
			}
		}
		if (!className && ts.isClassDeclaration(current) && current.name) {
			className = current.name.getText(sourceFile);
		}
		current = current.parent;
	}
	if (className && methodOrFn) {
		return `${className}.${methodOrFn}`;
	}
	if (methodOrFn) {
		return methodOrFn;
	}
	if (className) {
		return className;
	}
	return 'module scope';
}

/** Returns true if an identifier node is the declared name of a declaration or import binding. */
function isDeclarationOrImportName(node) {
	const parent = node.parent;
	if (!parent) {
		return false;
	}
	if (
		(ts.isClassDeclaration(parent) ||
			ts.isFunctionDeclaration(parent) ||
			ts.isInterfaceDeclaration(parent) ||
			ts.isTypeAliasDeclaration(parent) ||
			ts.isEnumDeclaration(parent) ||
			ts.isVariableDeclaration(parent) ||
			ts.isMethodDeclaration(parent) ||
			ts.isPropertyDeclaration(parent) ||
			ts.isParameter(parent) ||
			ts.isImportClause(parent) ||
			ts.isNamespaceImport(parent) ||
			ts.isImportSpecifier(parent) ||
			ts.isExportSpecifier(parent)) &&
		parent.name === node
	) {
		return true;
	}
	if (ts.isImportSpecifier(parent) && parent.propertyName === node) {
		return true;
	}
	return false;
}

/** Analyzes TypeScript files across both extension-host and webview tsconfigs. */
function analyzeTypeScriptCodebase() {
	const programs = [createTsProgram('tsconfig.json'), createTsProgram('tsconfig.webview.json')];

	/** @type {Map<string, { exports: Array<any>, reExports: Array<any>, internalDeps: Map<string, Set<string>>, externalDeps: Set<string> }>} */
	const fileInfo = new Map();
	/** @type {Map<string, Map<string, Set<string>>>} */
	const symbolRefs = new Map();
	/** @type {Map<string, Set<string>>} */
	const reverseDeps = new Map();

	const addSymbolRef = (key, refFile, enclosing) => {
		if (!symbolRefs.has(key)) {
			symbolRefs.set(key, new Map());
		}
		const byFile = symbolRefs.get(key);
		if (!byFile.has(refFile)) {
			byFile.set(refFile, new Set());
		}
		byFile.get(refFile).add(enclosing);
	};

	const ensureFileRecord = (relPath) => {
		if (!fileInfo.has(relPath)) {
			fileInfo.set(relPath, {
				exports: [],
				reExports: [],
				internalDeps: new Map(),
				externalDeps: new Set(),
			});
		}
		return fileInfo.get(relPath);
	};

	// Pass 1: collect exports and imports once per unique source file.
	const inspectedFiles = new Set();
	for (const program of programs) {
		for (const sf of program.getSourceFiles()) {
			if (sf.isDeclarationFile) {
				continue;
			}
			const relPath = toRepoRel(sf.fileName);
			if (!relPath.startsWith('src/') || isTestFile(relPath)) {
				continue;
			}
			if (inspectedFiles.has(relPath)) {
				continue;
			}
			inspectedFiles.add(relPath);

			const record = ensureFileRecord(relPath);

			for (const stmt of sf.statements) {
				// Imports
				if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
					const spec = stmt.moduleSpecifier.text;
					const resolved = resolveInternalModule(relPath, spec);
					if (resolved) {
						if (!record.internalDeps.has(resolved)) {
							record.internalDeps.set(resolved, new Set());
						}
						const syms = record.internalDeps.get(resolved);
						const clause = stmt.importClause;
						if (clause?.name) {
							syms.add(clause.name.text);
						}
						if (clause?.namedBindings) {
							if (ts.isNamespaceImport(clause.namedBindings)) {
								syms.add(`* as ${clause.namedBindings.name.text}`);
							} else if (ts.isNamedImports(clause.namedBindings)) {
								for (const el of clause.namedBindings.elements) {
									syms.add(el.propertyName ? el.propertyName.text : el.name.text);
								}
							}
						}
					} else if (!spec.startsWith('.')) {
						record.externalDeps.add(spec);
					}
				}

				// Re-exports (`export { ... } from '...'` or `export * from '...'`)
				if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
					const spec = stmt.moduleSpecifier.text;
					const resolved = resolveInternalModule(relPath, spec);
					const exportedNames = [];
					if (!stmt.exportClause) {
						exportedNames.push('*');
					} else if (ts.isNamedExports(stmt.exportClause)) {
						for (const el of stmt.exportClause.elements) {
							exportedNames.push(el.name.text);
						}
					} else if (ts.isNamespaceExport(stmt.exportClause)) {
						exportedNames.push(`* as ${stmt.exportClause.name.text}`);
					}
					if (resolved) {
						if (!record.internalDeps.has(resolved)) {
							record.internalDeps.set(resolved, new Set());
						}
						for (const n of exportedNames) {
							record.internalDeps.get(resolved).add(n);
						}
					}
					record.reExports.push({
						from: resolved ?? spec,
						names: exportedNames,
					});
					continue;
				}

				if (!hasExportModifier(stmt)) {
					continue;
				}

				if (ts.isClassDeclaration(stmt) && stmt.name) {
					const className = stmt.name.text;
					const methods = [];
					for (const member of stmt.members) {
						if (ts.isMethodDeclaration(member) && !isNonPublicMember(member) && member.name) {
							const mName = member.name.getText(sf);
							if (mName.startsWith('#')) {
								continue;
							}
							methods.push({
								name: mName,
								signature: formatCallableSignature(member, sf),
							});
						}
					}
					record.exports.push({
						name: className,
						kind: 'class',
						signature: className,
						methods,
					});
				} else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
					const fnName = stmt.name.text;
					record.exports.push({
						name: fnName,
						kind: 'function',
						signature: formatCallableSignature(stmt, sf),
					});
				} else if (ts.isInterfaceDeclaration(stmt)) {
					record.exports.push({
						name: stmt.name.text,
						kind: 'interface',
						signature: stmt.name.text,
					});
				} else if (ts.isTypeAliasDeclaration(stmt)) {
					record.exports.push({
						name: stmt.name.text,
						kind: 'type',
						signature: stmt.name.text,
					});
				} else if (ts.isEnumDeclaration(stmt)) {
					record.exports.push({
						name: stmt.name.text,
						kind: 'enum',
						signature: stmt.name.text,
					});
				} else if (ts.isVariableStatement(stmt)) {
					for (const decl of stmt.declarationList.declarations) {
						if (ts.isIdentifier(decl.name)) {
							const isFn =
								decl.initializer &&
								(ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer));
							record.exports.push({
								name: decl.name.text,
								kind: isFn ? 'function' : 'const',
								signature: isFn ? formatCallableSignature(decl.initializer, sf) : decl.name.text,
							});
						}
					}
				}
			}
		}
	}

	// Build reverse dependency map.
	for (const [fromRel, rec] of fileInfo.entries()) {
		for (const depRel of rec.internalDeps.keys()) {
			if (!reverseDeps.has(depRel)) {
				reverseDeps.set(depRel, new Set());
			}
			reverseDeps.get(depRel).add(fromRel);
		}
	}

	// Pass 2: collect semantic symbol usages across both programs.
	for (const program of programs) {
		const checker = program.getTypeChecker();
		for (const sf of program.getSourceFiles()) {
			if (sf.isDeclarationFile) {
				continue;
			}
			const refFile = toRepoRel(sf.fileName);
			if (!refFile.startsWith('src/') || isTestFile(refFile)) {
				continue;
			}

			const visit = (node) => {
				if (ts.isIdentifier(node) && !isDeclarationOrImportName(node)) {
					let sym = checker.getSymbolAtLocation(node);
					if (sym && (sym.flags & ts.SymbolFlags.Alias) !== 0) {
						try {
							sym = checker.getAliasedSymbol(sym);
						} catch {
							// Keep original symbol if alias cannot be resolved.
						}
					}
					const decls = sym?.getDeclarations();
					if (decls && decls.length > 0) {
						for (const decl of decls) {
							const declSf = decl.getSourceFile();
							if (!declSf || declSf.isDeclarationFile) {
								continue;
							}
							const declFile = toRepoRel(declSf.fileName);
							if (declFile === refFile || !declFile.startsWith('src/') || isTestFile(declFile)) {
								continue;
							}
							const enclosing = getEnclosingSymbolName(node, sf);

							if (ts.isMethodDeclaration(decl) && decl.parent && ts.isClassDeclaration(decl.parent) && decl.parent.name) {
								const className = decl.parent.name.text;
								const mName = decl.name.getText(declSf);
								addSymbolRef(`${declFile}::${className}.${mName}`, refFile, enclosing);
							} else if (sym?.name) {
								addSymbolRef(`${declFile}::${sym.name}`, refFile, enclosing);
							}
						}
					}
				}
				ts.forEachChild(node, visit);
			};
			visit(sf);
		}
	}

	return { fileInfo, symbolRefs, reverseDeps };
}

/** Extracts basic JS/MJS imports for non-TS scripts (e.g., esbuild.js, sync-plan-docs.mjs). */
function analyzeJsFile(relPath) {
	const abs = path.join(ROOT_DIR, relPath);
	const internalDeps = new Map();
	const externalDeps = new Set();
	if (!fs.existsSync(abs)) {
		return { exports: [], reExports: [], internalDeps, externalDeps };
	}
	const text = fs.readFileSync(abs, 'utf8');
	const patterns = [
		/require\(\s*['"]([^'"]+)['"]\s*\)/g,
		/\bfrom\s+['"]([^'"]+)['"]/g,
	];
	for (const regex of patterns) {
		let match;
		while ((match = regex.exec(text)) !== null) {
			const spec = match[1];
			const resolved = resolveInternalModule(relPath, spec);
			if (resolved) {
				if (!internalDeps.has(resolved)) {
					internalDeps.set(resolved, new Set());
				}
			} else if (!spec.startsWith('.')) {
				externalDeps.add(spec);
			}
		}
	}
	return { exports: [], reExports: [], internalDeps, externalDeps };
}

/** Renders the AUTO:DEPS markdown block for a source file. */
function renderAutoDeps(record) {
	const lines = [];
	const internalEntries = [...record.internalDeps.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	const externalList = [...record.externalDeps].sort((a, b) => a.localeCompare(b));

	if (internalEntries.length === 0 && externalList.length === 0) {
		return '- None.';
	}
	if (internalEntries.length > 0) {
		lines.push('- **Internal dependencies:**');
		for (const [depPath, syms] of internalEntries) {
			const symList = [...syms].sort((a, b) => a.localeCompare(b));
			if (symList.length > 0) {
				const capped = symList.slice(0, 8).map((s) => `\`${s}\``).join(', ');
				const suffix = symList.length > 8 ? ` *(+${symList.length - 8} more)*` : '';
				lines.push(`  - \`${depPath}\` — ${capped}${suffix}`);
			} else {
				lines.push(`  - \`${depPath}\``);
			}
		}
	} else {
		lines.push('- **Internal dependencies:** None.');
	}
	if (externalList.length > 0) {
		lines.push(`- **External packages:** ${externalList.map((p) => `\`${p}\``).join(', ')}`);
	}
	return lines.join('\n');
}

/** Escapes pipe characters and newlines for safe GFM table cells. */
function escapeTableCell(value) {
	return String(value).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

/** Formats grouped file -> enclosing caller sites for a callable/class symbol. */
function formatGroupedCallers(fileMap, emptyLabel) {
	if (!fileMap || fileMap.size === 0) {
		return emptyLabel;
	}
	const files = [...fileMap.keys()].sort((a, b) => a.localeCompare(b));
	const parts = files.slice(0, MAX_REF_FILES).map((file) => {
		const enclosings = [...fileMap.get(file)]
			.map((e) => (e === 'module scope' ? 'module' : e))
			.sort((a, b) => a.localeCompare(b));
		if (enclosings.length === 1 && enclosings[0] === 'module') {
			return `\`${file}\``;
		}
		const shown = enclosings.slice(0, MAX_CALLERS_PER_FILE).map((e) => `\`${e}\``);
		if (enclosings.length > MAX_CALLERS_PER_FILE) {
			shown.push(`+${enclosings.length - MAX_CALLERS_PER_FILE}`);
		}
		return `\`${file}\` (${shown.join(', ')})`;
	});
	if (files.length > MAX_REF_FILES) {
		parts.push(`*(+${files.length - MAX_REF_FILES} more files)*`);
	}
	return parts.join('; ');
}

/** Formats unique referencing file paths for type/interface/enum/const symbols. */
function formatFileUsage(fileMap, emptyLabel) {
	if (!fileMap || fileMap.size === 0) {
		return emptyLabel;
	}
	const files = [...fileMap.keys()].sort((a, b) => a.localeCompare(b));
	const shown = files.slice(0, MAX_REF_TYPE_FILES).map((f) => `\`${f}\``);
	if (files.length > MAX_REF_TYPE_FILES) {
		shown.push(`*(+${files.length - MAX_REF_TYPE_FILES} more)*`);
	}
	return shown.join(', ');
}

/** Renders the AUTO:REFS compact markdown table block for a source file. */
function renderAutoRefs(relPath, record, symbolRefs) {
	const lines = [];

	if (record.exports.length === 0 && record.reExports.length === 0) {
		return '_No TypeScript exports._';
	}

	if (record.exports.length > 0) {
		const classCount = record.exports.filter((e) => e.kind === 'class').length;
		lines.push('| Symbol | Signature / Kind | Callers / Usage |');
		lines.push('| --- | --- | --- |');

		for (const exp of record.exports) {
			const fileMap = symbolRefs.get(`${relPath}::${exp.name}`);

			if (exp.kind === 'class') {
				const usage = formatGroupedCallers(fileMap, '_entry point / unused_');
				lines.push(`| \`${escapeTableCell(exp.name)}\` | class | ${escapeTableCell(usage)} |`);

				for (const m of exp.methods ?? []) {
					const mMap = symbolRefs.get(`${relPath}::${exp.name}.${m.name}`);
					const mUsage = formatGroupedCallers(mMap, '_internal / unused_');
					const mSymbol = classCount > 1 ? `${exp.name}.${m.name}` : `.${m.name}`;
					lines.push(
						`| \`${escapeTableCell(mSymbol)}\` | \`${escapeTableCell(m.signature)}\` | ${escapeTableCell(mUsage)} |`
					);
				}
			} else if (exp.kind === 'function') {
				const usage = formatGroupedCallers(fileMap, '_entry point / internal_');
				lines.push(
					`| \`${escapeTableCell(exp.name)}\` | \`${escapeTableCell(exp.signature)}\` | ${escapeTableCell(usage)} |`
				);
			} else {
				const usage = formatFileUsage(fileMap, '_local / re-exported_');
				lines.push(`| \`${escapeTableCell(exp.name)}\` | ${exp.kind} | ${escapeTableCell(usage)} |`);
			}
		}
	}

	if (record.reExports.length > 0) {
		if (lines.length > 0) {
			lines.push('');
		}
		lines.push('**Re-exports:**');
		for (const re of record.reExports) {
			lines.push(`- From \`${re.from}\`: ${re.names.map((n) => `\`${n}\``).join(', ')}`);
		}
	}

	return lines.join('\n').trimEnd();
}

/** Parses simple YAML frontmatter key/values needed by docs:sync. */
function parseFrontmatter(content) {
	const normalized = content.replace(/\r\n/g, '\n');
	if (!normalized.startsWith('---\n')) {
		return null;
	}
	const endIdx = normalized.indexOf('\n---\n', 4);
	if (endIdx === -1) {
		return null;
	}
	const fmText = normalized.slice(4, endIdx);
	const body = normalized.slice(endIdx + 5);
	const lines = fmText.split('\n');

	const meta = {
		source: '',
		companion_sources: [],
		runtime: '',
		layer: '',
		domain: '',
		tier: '',
		status: '',
		summary: '',
		keywords: [],
	};

	let currentListKey = null;
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) {
			continue;
		}
		if (line.startsWith('  - ') && currentListKey) {
			const val = line.slice(4).trim().replace(/^['"]|['"]$/g, '');
			if (Array.isArray(meta[currentListKey])) {
				meta[currentListKey].push(val);
			}
			continue;
		}
		const match = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
		if (!match) {
			currentListKey = null;
			continue;
		}
		const [, key, rawVal] = match;
		const val = rawVal.replace(/\s+#.*$/, '').trim();
		if (key === 'companion_sources') {
			currentListKey = key;
			if (val.startsWith('[') && val.endsWith(']')) {
				meta.companion_sources = val
					.slice(1, -1)
					.split(',')
					.map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
					.filter(Boolean);
				currentListKey = null;
			}
		} else if (key === 'keywords') {
			currentListKey = key;
			if (val.startsWith('[') && val.endsWith(']')) {
				meta.keywords = val
					.slice(1, -1)
					.split(',')
					.map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
					.filter(Boolean);
				currentListKey = null;
			}
		} else if (key in meta) {
			meta[key] = val.replace(/^['"]|['"]$/g, '');
			currentListKey = null;
		} else {
			currentListKey = null;
		}
	}

	if (!meta.source) {
		return null;
	}
	return { fmText, body, meta };
}

/** Strips previously generated auto-managed keys from frontmatter while preserving human keys. */
function stripAutoFrontmatter(fmText) {
	const lines = fmText.split('\n');
	const kept = [];
	let skippingAutoList = false;

	for (const line of lines) {
		if (line.trim() === AUTO_FRONTMATTER_HEADER) {
			skippingAutoList = false;
			continue;
		}
		if (skippingAutoList && /^\s+-\s/.test(line)) {
			continue;
		}
		const keyMatch = line.match(/^([a-zA-Z0-9_]+):/);
		if (keyMatch && AUTO_FRONTMATTER_KEYS.has(keyMatch[1])) {
			skippingAutoList = true;
			continue;
		}
		skippingAutoList = false;
		kept.push(line);
	}
	while (kept.length > 0 && kept[kept.length - 1].trim() === '') {
		kept.pop();
	}
	return kept.join('\n');
}

/** Formats a YAML string list key (or inline [] when empty). */
function formatYamlList(key, items) {
	if (items.length === 0) {
		return `${key}: []`;
	}
	return `${key}:\n${items.map((item) => `  - ${item}`).join('\n')}`;
}

/** Replaces content between two HTML comment markers if both markers exist. */
function replaceMarkerBlock(body, startMarker, endMarker, innerContent) {
	const startIdx = body.indexOf(startMarker);
	const endIdx = body.indexOf(endMarker);
	if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
		return body;
	}
	const before = body.slice(0, startIdx + startMarker.length);
	const after = body.slice(endIdx);
	return `${before}\n${innerContent}\n${after}`;
}

/** Collects all plan markdown files excluding plan/ideas, README, AGENTS, and INDEX. */
function collectPlanDocFiles(dir, acc = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		const rel = toRepoRel(full);
		if (entry.isDirectory()) {
			if (rel === 'plan/ideas') {
				continue;
			}
			collectPlanDocFiles(full, acc);
		} else if (entry.isFile() && entry.name.endsWith('.md')) {
			if (rel === 'plan/README.md' || rel === 'plan/AGENTS.md' || rel === 'plan/INDEX.md') {
				continue;
			}
			acc.push(rel);
		}
	}
	return acc.sort((a, b) => a.localeCompare(b));
}

/** Renders the central plan/INDEX.md lookup table for AI context discovery. */
function renderIndex(migratedEntries, totalPlanDocs) {
	const lines = [
		'# Plan Index (Auto-Generated)',
		'',
		'> Generated by `npm run docs:sync` (`scripts/sync-plan-docs.mjs`). Do not edit manually.',
		`> **Coverage:** ${migratedEntries.length} / ${totalPlanDocs} plan docs migrated to structured frontmatter.`,
		'',
		'Read this index first to locate relevant files by domain, layer, summary, or keywords before opening individual `plan/` docs.',
		'',
	];

	/** @type {Map<string, Array<any>>} */
	const byDomain = new Map();
	for (const entry of migratedEntries) {
		const domain = entry.domain || 'uncategorized';
		if (!byDomain.has(domain)) {
			byDomain.set(domain, []);
		}
		byDomain.get(domain).push(entry);
	}

	for (const domain of [...byDomain.keys()].sort((a, b) => a.localeCompare(b))) {
		lines.push(`## \`${domain}\``);
		lines.push('');
		lines.push('| Plan Doc | Source | Runtime | Layer | Tier | Summary | Keywords |');
		lines.push('|---|---|---|---|---|---|---|');
		const rows = byDomain.get(domain).sort((a, b) => a.source.localeCompare(b.source));
		for (const row of rows) {
			const relLink = `./${row.planRel.replace(/^plan\//, '')}`;
			const label = path.basename(row.planRel);
			const kw = row.keywords.map((k) => `\`${k}\``).join(', ');
			const summary = (row.summary || '').replace(/\|/g, '\\|');
			lines.push(
				`| [${label}](${relLink}) | \`${row.source}\` | \`${row.runtime}\` | \`${row.layer}\` | \`${row.tier}\` | ${summary} | ${kw} |`
			);
		}
		lines.push('');
	}

	return `${lines.join('\n').trimEnd()}\n`;
}

function main() {
	const { fileInfo, symbolRefs, reverseDeps } = analyzeTypeScriptCodebase();
	const planFiles = collectPlanDocFiles(PLAN_DIR);

	const staleFiles = [];
	const updatedFiles = [];
	const migratedEntries = [];

	for (const planRel of planFiles) {
		const absPlan = path.join(ROOT_DIR, planRel);
		const original = fs.readFileSync(absPlan, 'utf8');
		const parsed = parseFrontmatter(original);
		if (!parsed) {
			// Legacy unmigrated doc — skip safely during phase-wise rollout.
			continue;
		}

		const { fmText, body, meta } = parsed;
		const sourceRel = meta.source;
		const isTs = sourceRel.endsWith('.ts') || sourceRel.endsWith('.tsx');
		const isJs = sourceRel.endsWith('.js') || sourceRel.endsWith('.mjs') || sourceRel.endsWith('.cjs');

		const record = isTs
			? fileInfo.get(sourceRel) ?? { exports: [], reExports: [], internalDeps: new Map(), externalDeps: new Set() }
			: isJs
				? analyzeJsFile(sourceRel)
				: { exports: [], reExports: [], internalDeps: new Map(), externalDeps: new Set() };

		const exportNames = [
			...record.exports.map((e) => e.name),
			...record.reExports.flatMap((re) => re.names.filter((n) => n !== '*')),
		];
		const uniqueExports = [...new Set(exportNames)];
		const dependsOn = [...record.internalDeps.keys()].sort((a, b) => a.localeCompare(b));
		const usedByAll = [...(reverseDeps.get(sourceRel) ?? [])].sort((a, b) => a.localeCompare(b));
		const usedBy = usedByAll.slice(0, MAX_FRONTMATTER_USED_BY);

		const hashInputs = [sourceRel, ...meta.companion_sources];
		const docHash = computeFilesHash(hashInputs);

		const humanFm = stripAutoFrontmatter(fmText);
		const autoFm = [
			AUTO_FRONTMATTER_HEADER,
			formatYamlList('exports', uniqueExports),
			formatYamlList('depends_on', dependsOn),
			formatYamlList('used_by', usedBy),
			`doc_hash: ${docHash}`,
		].join('\n');

		let updatedBody = body;
		if (isTs) {
			updatedBody = replaceMarkerBlock(
				updatedBody,
				AUTO_REFS_START,
				AUTO_REFS_END,
				renderAutoRefs(sourceRel, record, symbolRefs)
			);
		}
		updatedBody = replaceMarkerBlock(updatedBody, AUTO_DEPS_START, AUTO_DEPS_END, renderAutoDeps(record));

		const nextContent = `---\n${humanFm}\n${autoFm}\n---\n${updatedBody}`;
		const normalizedOriginal = original.replace(/\r\n/g, '\n');

		migratedEntries.push({
			planRel,
			source: sourceRel,
			runtime: meta.runtime,
			layer: meta.layer,
			domain: meta.domain,
			tier: meta.tier,
			summary: meta.summary,
			keywords: meta.keywords,
		});

		if (nextContent !== normalizedOriginal) {
			if (CHECK_MODE) {
				staleFiles.push(planRel);
			} else {
				fs.writeFileSync(absPlan, nextContent, 'utf8');
				updatedFiles.push(planRel);
			}
		}
	}

	const nextIndex = renderIndex(migratedEntries, planFiles.length);
	const currentIndex = fs.existsSync(INDEX_PATH)
		? fs.readFileSync(INDEX_PATH, 'utf8').replace(/\r\n/g, '\n')
		: '';

	if (nextIndex !== currentIndex) {
		if (CHECK_MODE) {
			staleFiles.push('plan/INDEX.md');
		} else {
			fs.writeFileSync(INDEX_PATH, nextIndex, 'utf8');
			updatedFiles.push('plan/INDEX.md');
		}
	}

	if (CHECK_MODE) {
		if (staleFiles.length > 0) {
			console.error(`Stale plan docs (${staleFiles.length}):`);
			for (const f of staleFiles) {
				console.error(`  - ${f}`);
			}
			console.error('Run `npm run docs:sync` to update.');
			process.exit(1);
		}
		console.log(`docs:check passed (${migratedEntries.length}/${planFiles.length} plan docs migrated and in sync).`);
		return;
	}

	console.log(
		`docs:sync complete — ${migratedEntries.length}/${planFiles.length} migrated, ${updatedFiles.length} file(s) updated.`
	);
}

main();
