#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN_DIR = path.join(ROOT_DIR, 'plan');
const INDEX_PATH = path.join(PLAN_DIR, 'INDEX.md');
const PLAN_README_PATH = path.join(PLAN_DIR, 'README.md');
const CHECK_MODE = process.argv.includes('--check');

const MAX_FRONTMATTER_USED_BY = 10;
const MAX_REF_FILES = 6;
const MAX_REF_TYPE_FILES = 8;
const MAX_CALLERS_PER_FILE = 6;
const MAX_INDEX_EXTRA_TAGS = 4;

const AUTO_REFS_START = '<!-- AUTO:REFS:START -->';
const AUTO_REFS_END = '<!-- AUTO:REFS:END -->';
const AUTO_DEPS_START = '<!-- AUTO:DEPS:START -->';
const AUTO_DEPS_END = '<!-- AUTO:DEPS:END -->';

const AUTO_FRONTMATTER_HEADER = '# --- Auto-managed by docs:sync (do not edit manually) ---';
const AUTO_FRONTMATTER_KEYS = new Set([
	'exports',
	'depends_on',
	'type_depends_on',
	'used_by_count',
	'used_by',
	'doc_hash',
]);

const VALID_RUNTIMES = new Set(['extension-host', 'webview', 'shared', 'build', 'manifest']);
const VALID_TIERS = new Set(['minimal', 'standard', 'full']);
const VALID_STATUSES = new Set(['active', 'deprecated', 'planned']);

const RUNTIME_SHORT_CODES = {
	'extension-host': 'host',
	webview: 'wv',
	shared: 'shared',
	build: 'build',
	manifest: 'manifest',
};

const SECTION_DESCRIPTIONS = {
	bookmarks: 'Bookmark store, messaging, Split/Full UI, and code preview pane',
	'chunk-selector': 'Editor selection extraction and Chat/Bookmarks commands',
	context: 'Context store/types, workspace index, mention picker, chips, and drop zone',
	core: 'Extension activation, constants, logger, manifest, esbuild, tsconfig, and docs sync',
	harness: 'Registry, session manager, adapters, stdio transport, MCP server, Arena, and handoff',
	launcher: 'Status bar item and editor-title toggle command',
	'side-panel-chat-composer': 'Composer state/options/textarea, slash picker, message and turn renderers',
	'side-panel-harness-output': 'Streaming Markdown parser/renderer, reasoning, read-files, and footer/metrics',
	'side-panel-host': 'Webview view provider, harness IPC bridge, and tool location verifier',
	'side-panel-mermaid': 'Lazy Mermaid diagram card renderer and SVG sanitizer',
	'side-panel-top-bar': 'Side panel header config, icons, markup, styles, and webview client',
	state: 'Conversation, message, and line-chunk stores plus shared message types',
};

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
		throw new Error(
			`Failed reading ${tsconfigName}: ${ts.flattenDiagnosticMessageText(readResult.error.messageText, '\n')}`
		);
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
	return Boolean(
		ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
	);
}

/** Returns true if a declaration has the `default` modifier. */
function hasDefaultModifier(node) {
	return Boolean(
		ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
	);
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

/** Formats concise parameter + return type signature body, preserving parameter names before falling back to counts. */
function formatCallableSignature(node, sourceFile) {
	const rawParams = node.parameters ?? [];
	const typedParams = [];
	const nameOnlyParams = [];

	for (const p of rawParams) {
		const pName = p.name.getText(sourceFile).replace(/\s+/g, ' ');
		const dotDotDot = p.dotDotDotToken ? '...' : '';
		const opt = p.questionToken || p.initializer ? '?' : '';
		const typeStr = p.type ? `: ${p.type.getText(sourceFile).replace(/\s+/g, ' ')}` : '';
		const shortType = typeStr.length > 48 ? ': ...' : typeStr;
		typedParams.push(`${dotDotDot}${pName}${opt}${shortType}`);
		nameOnlyParams.push(`${dotDotDot}${pName}${opt}`);
	}

	const ret = node.type ? node.type.getText(sourceFile).replace(/\s+/g, ' ') : '';
	const shortRet = ret.length > 56 ? '...' : ret;

	const typedJoined = typedParams.join(', ');
	let compactParams = typedJoined;
	if (typedJoined.length > 96) {
		const namesJoined = nameOnlyParams.join(', ');
		compactParams = namesJoined.length <= 96 ? namesJoined : `${rawParams.length} params`;
	}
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

/** Resolves a TypeScript symbol through aliases safely. */
function resolveAliasedSymbol(checker, sym) {
	if (!sym) {
		return undefined;
	}
	if ((sym.flags & ts.SymbolFlags.Alias) !== 0) {
		try {
			return checker.getAliasedSymbol(sym);
		} catch {
			return sym;
		}
	}
	return sym;
}

/** Returns true when a resolved symbol represents a compile-time-only type (no runtime value). */
function isTypeOnlySymbol(checker, node) {
	const raw = checker.getSymbolAtLocation(node);
	const resolved = resolveAliasedSymbol(checker, raw);
	if (!resolved) {
		return false;
	}
	return (resolved.flags & ts.SymbolFlags.Value) === 0;
}

/** Classifies a declaration node into an export kind label. */
function classifyDeclarationKind(decl) {
	if (!decl) {
		return 'const';
	}
	if (ts.isClassDeclaration(decl)) {
		return 'class';
	}
	if (ts.isFunctionDeclaration(decl)) {
		return 'function';
	}
	if (ts.isInterfaceDeclaration(decl)) {
		return 'interface';
	}
	if (ts.isTypeAliasDeclaration(decl)) {
		return 'type';
	}
	if (ts.isEnumDeclaration(decl)) {
		return 'enum';
	}
	if (ts.isVariableDeclaration(decl)) {
		const isFn =
			decl.initializer &&
			(ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer));
		return isFn ? 'function' : 'const';
	}
	return 'const';
}

/** Extracts implemented interface descriptors (internal and external/ambient) for a class declaration. */
function collectImplementedInterfaces(classDecl, sf, checker) {
	const implemented = [];
	for (const clause of classDecl.heritageClauses ?? []) {
		if (clause.token !== ts.SyntaxKind.ImplementsKeyword) {
			continue;
		}
		for (const expr of clause.types) {
			const displayName = expr.expression.getText(sf).replace(/\s+/g, ' ');
			const type = checker.getTypeAtLocation(expr);
			const memberNames = new Set();
			for (const prop of type.getProperties()) {
				memberNames.add(prop.getName());
			}
			const sym = resolveAliasedSymbol(checker, checker.getSymbolAtLocation(expr.expression));
			let internalKey = null;
			let isExternal = true;
			const decls = sym?.getDeclarations() ?? [];
			for (const decl of decls) {
				const declSf = decl.getSourceFile();
				if (!declSf || declSf.isDeclarationFile) {
					continue;
				}
				const declFile = toRepoRel(declSf.fileName);
				if (declFile.startsWith('src/') && !isTestFile(declFile) && sym?.name) {
					internalKey = `${declFile}::${sym.name}`;
					isExternal = false;
					break;
				}
			}
			implemented.push({
				displayName,
				internalKey,
				isExternal,
				memberNames,
			});
		}
	}
	return implemented;
}

/** Finds a readable enclosing symbol name for a reference node inside a file. */
function getEnclosingSymbolName(node, sourceFile) {
	let current = node.parent;
	let methodOrFn = '';
	let className = '';
	while (current && !ts.isSourceFile(current)) {
		if (!methodOrFn) {
			if (
				ts.isMethodDeclaration(current) ||
				ts.isGetAccessorDeclaration(current) ||
				ts.isSetAccessorDeclaration(current)
			) {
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

/** Returns true if an identifier node is the declared name of a declaration or import/export binding. */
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
			ts.isMethodSignature(parent) ||
			ts.isPropertyDeclaration(parent) ||
			ts.isPropertySignature(parent) ||
			ts.isGetAccessorDeclaration(parent) ||
			ts.isSetAccessorDeclaration(parent) ||
			ts.isParameter(parent) ||
			ts.isImportClause(parent) ||
			ts.isNamespaceImport(parent) ||
			ts.isImportSpecifier(parent) ||
			ts.isExportSpecifier(parent)) &&
		parent.name === node
	) {
		return true;
	}
	if ((ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) && parent.propertyName === node) {
		return true;
	}
	return false;
}

/** Creates an empty dependency/export record for a source file. */
function createEmptyFileRecord() {
	return {
		exports: [],
		reExports: [],
		runtimeDeps: new Map(),
		typeDeps: new Map(),
		externalRuntimeDeps: new Set(),
		externalTypeDeps: new Set(),
	};
}

/** Adds an internal dependency symbol to either runtimeDeps or typeDeps map. */
function addInternalDep(depMap, targetRel, symbolName) {
	if (!depMap.has(targetRel)) {
		depMap.set(targetRel, new Set());
	}
	if (symbolName) {
		depMap.get(targetRel).add(symbolName);
	}
}

/** Analyzes TypeScript files across both extension-host and webview tsconfigs. */
function analyzeTypeScriptCodebase() {
	const programs = [createTsProgram('tsconfig.json'), createTsProgram('tsconfig.webview.json')];

	/** @type {Map<string, ReturnType<typeof createEmptyFileRecord>>} */
	const fileInfo = new Map();
	/** @type {Map<string, Map<string, Set<string>>>} */
	const symbolRefs = new Map();
	/** @type {Map<string, Set<string>>} */
	const directReverseDeps = new Map();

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
			fileInfo.set(relPath, createEmptyFileRecord());
		}
		return fileInfo.get(relPath);
	};

	// Pass 1: collect exports, re-exports, and runtime vs. type-only dependencies once per file.
	const inspectedFiles = new Set();
	for (const program of programs) {
		const checker = program.getTypeChecker();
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
			/** @type {Map<string, string>} local identifier -> resolved internal module path */
			const importedOriginByLocal = new Map();

			for (const stmt of sf.statements) {
				// Imports
				if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
					const spec = stmt.moduleSpecifier.text;
					const resolved = resolveInternalModule(relPath, spec);
					const clause = stmt.importClause;

					if (!clause) {
						// Side-effect import: `import './polyfill'`
						if (resolved) {
							addInternalDep(record.runtimeDeps, resolved, '');
						} else if (!spec.startsWith('.')) {
							record.externalRuntimeDeps.add(spec);
						}
						continue;
					}

					const clauseTypeOnly = Boolean(clause.isTypeOnly);
					let hasRuntimeBinding = false;
					let hasTypeBinding = false;

					const recordImportBinding = (localIdent, exportedName, explicitTypeOnly) => {
						const typeOnly = clauseTypeOnly || explicitTypeOnly || isTypeOnlySymbol(checker, localIdent);
						if (resolved) {
							importedOriginByLocal.set(localIdent.text, resolved);
							addInternalDep(typeOnly ? record.typeDeps : record.runtimeDeps, resolved, exportedName);
						}
						if (typeOnly) {
							hasTypeBinding = true;
						} else {
							hasRuntimeBinding = true;
						}
					};

					if (clause.name) {
						recordImportBinding(clause.name, clause.name.text, false);
					}
					if (clause.namedBindings) {
						if (ts.isNamespaceImport(clause.namedBindings)) {
							recordImportBinding(
								clause.namedBindings.name,
								`* as ${clause.namedBindings.name.text}`,
								false
							);
						} else if (ts.isNamedImports(clause.namedBindings)) {
							for (const el of clause.namedBindings.elements) {
								const origName = el.propertyName ? el.propertyName.text : el.name.text;
								recordImportBinding(el.name, origName, Boolean(el.isTypeOnly));
							}
						}
					}

					if (!resolved && !spec.startsWith('.')) {
						if (hasRuntimeBinding || !hasTypeBinding) {
							record.externalRuntimeDeps.add(spec);
						} else {
							record.externalTypeDeps.add(spec);
						}
					}
					continue;
				}

				// Export declarations: both `export { ... } from '...'` and local `export [type] { ... };`
				if (ts.isExportDeclaration(stmt)) {
					if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
						const spec = stmt.moduleSpecifier.text;
						const resolved = resolveInternalModule(relPath, spec);
						const exportedNames = [];
						let hasRuntime = false;
						let hasType = false;

						if (!stmt.exportClause) {
							exportedNames.push('*');
							const typeOnly = Boolean(stmt.isTypeOnly);
							if (resolved) {
								addInternalDep(typeOnly ? record.typeDeps : record.runtimeDeps, resolved, '*');
							}
							hasRuntime = !typeOnly;
							hasType = typeOnly;
						} else if (ts.isNamedExports(stmt.exportClause)) {
							for (const el of stmt.exportClause.elements) {
								exportedNames.push(el.name.text);
								const origName = el.propertyName ? el.propertyName.text : el.name.text;
								const typeOnly =
									Boolean(stmt.isTypeOnly) || Boolean(el.isTypeOnly) || isTypeOnlySymbol(checker, el.name);
								if (resolved) {
									addInternalDep(typeOnly ? record.typeDeps : record.runtimeDeps, resolved, origName);
								}
								if (typeOnly) {
									hasType = true;
								} else {
									hasRuntime = true;
								}
							}
						} else if (ts.isNamespaceExport(stmt.exportClause)) {
							const nsName = `* as ${stmt.exportClause.name.text}`;
							exportedNames.push(nsName);
							const typeOnly = Boolean(stmt.isTypeOnly);
							if (resolved) {
								addInternalDep(typeOnly ? record.typeDeps : record.runtimeDeps, resolved, nsName);
							}
							hasRuntime = !typeOnly;
							hasType = typeOnly;
						}

						if (!resolved && !spec.startsWith('.')) {
							if (hasRuntime || !hasType) {
								record.externalRuntimeDeps.add(spec);
							} else {
								record.externalTypeDeps.add(spec);
							}
						}

						record.reExports.push({
							from: resolved ?? spec,
							names: exportedNames,
							typeOnly: Boolean(stmt.isTypeOnly) || (hasType && !hasRuntime),
						});
						continue;
					}

					// Local named exports without `from` (e.g. `export type { SelectionTarget };`)
					if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
						/** @type {Map<string, { names: string[], allTypeOnly: boolean }>} */
						const reExportGroups = new Map();

						for (const el of stmt.exportClause.elements) {
							const localName = el.propertyName ? el.propertyName.text : el.name.text;
							const exportedName = el.name.text;
							const isType =
								Boolean(stmt.isTypeOnly) || Boolean(el.isTypeOnly) || isTypeOnlySymbol(checker, el.name);
							const importedFrom = importedOriginByLocal.get(localName);

							if (importedFrom) {
								if (!reExportGroups.has(importedFrom)) {
									reExportGroups.set(importedFrom, { names: [], allTypeOnly: true });
								}
								const group = reExportGroups.get(importedFrom);
								group.names.push(exportedName);
								if (!isType) {
									group.allTypeOnly = false;
								}
							} else {
								const sym = resolveAliasedSymbol(checker, checker.getSymbolAtLocation(el.name));
								const decl = sym?.getDeclarations()?.[0];
								const kind = isType ? 'type' : classifyDeclarationKind(decl);
								let sig = exportedName;
								if (decl && (ts.isFunctionDeclaration(decl) || (ts.isVariableDeclaration(decl) && decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))))) {
									sig = formatCallableSignature(ts.isFunctionDeclaration(decl) ? decl : decl.initializer, sf);
								}
								record.exports.push({
									name: exportedName,
									kind,
									signature: sig,
								});
							}
						}

						for (const [from, group] of reExportGroups.entries()) {
							record.reExports.push({
								from,
								names: group.names,
								typeOnly: group.allTypeOnly,
							});
						}
					}
					continue;
				}

				// `export default <expr>;`
				if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
					record.exports.push({
						name: 'default',
						kind: 'const',
						signature: 'default',
					});
					continue;
				}

				if (!hasExportModifier(stmt)) {
					continue;
				}

				if (ts.isClassDeclaration(stmt)) {
					const className = stmt.name?.text ?? (hasDefaultModifier(stmt) ? 'default' : '');
					if (!className) {
						continue;
					}
					const methods = [];
					const properties = [];
					let ctorSignature = null;

					for (const member of stmt.members) {
						if (isNonPublicMember(member)) {
							continue;
						}
						if (ts.isConstructorDeclaration(member)) {
							if (member.parameters.length > 0) {
								ctorSignature = formatCallableSignature(member, sf);
							}
							continue;
						}
						if (!member.name) {
							continue;
						}
						const mName = member.name.getText(sf);
						if (mName.startsWith('#')) {
							continue;
						}
						if (ts.isMethodDeclaration(member)) {
							methods.push({
								name: mName,
								signature: formatCallableSignature(member, sf),
							});
						} else if (ts.isGetAccessorDeclaration(member)) {
							const retType = member.type ? member.type.getText(sf).replace(/\s+/g, ' ') : '';
							properties.push({
								name: mName,
								kind: 'getter',
								signature: retType ? `get -> ${retType.length > 56 ? '...' : retType}` : 'get',
							});
						} else if (ts.isSetAccessorDeclaration(member)) {
							properties.push({
								name: mName,
								kind: 'setter',
								signature: `set ${formatCallableSignature(member, sf)}`,
							});
						} else if (ts.isPropertyDeclaration(member)) {
							if (
								member.initializer &&
								(ts.isArrowFunction(member.initializer) || ts.isFunctionExpression(member.initializer))
							) {
								methods.push({
									name: mName,
									signature: formatCallableSignature(member.initializer, sf),
								});
							} else {
								const propType = member.type ? member.type.getText(sf).replace(/\s+/g, ' ') : '';
								const isReadonly = ts
									.getModifiers(member)
									?.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword);
								const prefix = isReadonly ? 'readonly ' : '';
								properties.push({
									name: mName,
									kind: 'prop',
									signature: propType
										? `${prefix}${propType.length > 56 ? '...' : propType}`
										: `${prefix}prop`,
								});
							}
						}
					}

					const implemented = collectImplementedInterfaces(stmt, sf, checker);
					record.exports.push({
						name: className,
						kind: 'class',
						signature: className,
						ctorSignature,
						methods,
						properties,
						implemented,
					});
				} else if (ts.isFunctionDeclaration(stmt)) {
					const fnName = stmt.name?.text ?? (hasDefaultModifier(stmt) ? 'default' : '');
					if (!fnName) {
						continue;
					}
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

	// Build direct reverse dependency map (runtime + type-only imports).
	for (const [fromRel, rec] of fileInfo.entries()) {
		for (const depRel of new Set([...rec.runtimeDeps.keys(), ...rec.typeDeps.keys()])) {
			if (!directReverseDeps.has(depRel)) {
				directReverseDeps.set(depRel, new Set());
			}
			directReverseDeps.get(depRel).add(fromRel);
		}
	}

	// Pass 2: collect semantic symbol usages (including interface methods/properties) across both programs.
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
					const sym = resolveAliasedSymbol(checker, checker.getSymbolAtLocation(node));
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

							if (
								(ts.isMethodDeclaration(decl) ||
									ts.isPropertyDeclaration(decl) ||
									ts.isGetAccessorDeclaration(decl) ||
									ts.isSetAccessorDeclaration(decl)) &&
								decl.parent &&
								ts.isClassDeclaration(decl.parent) &&
								decl.parent.name
							) {
								const className = decl.parent.name.text;
								const mName = decl.name.getText(declSf);
								addSymbolRef(`${declFile}::${className}.${mName}`, refFile, enclosing);
							} else if (
								(ts.isMethodSignature(decl) || ts.isPropertySignature(decl)) &&
								decl.parent &&
								ts.isInterfaceDeclaration(decl.parent)
							) {
								const ifaceName = decl.parent.name.text;
								const mName = decl.name.getText(declSf);
								addSymbolRef(`${declFile}::${ifaceName}.${mName}`, refFile, enclosing);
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

	// Build resolved reverse dependency map by merging direct imports and barrel-resolved symbol consumers.
	/** @type {Map<string, Set<string>>} */
	const reverseDeps = new Map();
	for (const [depRel, callers] of directReverseDeps.entries()) {
		reverseDeps.set(depRel, new Set(callers));
	}
	for (const [symKey, fileMap] of symbolRefs.entries()) {
		const sepIdx = symKey.indexOf('::');
		if (sepIdx === -1) {
			continue;
		}
		const declFile = symKey.slice(0, sepIdx);
		if (!reverseDeps.has(declFile)) {
			reverseDeps.set(declFile, new Set());
		}
		const targetSet = reverseDeps.get(declFile);
		for (const refFile of fileMap.keys()) {
			if (refFile !== declFile) {
				targetSet.add(refFile);
			}
		}
	}

	return { fileInfo, symbolRefs, reverseDeps };
}

/** Extracts JS/MJS imports using TypeScript's AST parser (avoiding comment/string false matches). */
function analyzeJsFile(relPath) {
	const record = createEmptyFileRecord();
	const abs = path.join(ROOT_DIR, relPath);
	if (!fs.existsSync(abs)) {
		return record;
	}
	const text = fs.readFileSync(abs, 'utf8');
	const sf = ts.createSourceFile(relPath, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

	const addSpec = (spec) => {
		const resolved = resolveInternalModule(relPath, spec);
		if (resolved) {
			addInternalDep(record.runtimeDeps, resolved, '');
		} else if (!spec.startsWith('.')) {
			record.externalRuntimeDeps.add(spec);
		}
	};

	const visit = (node) => {
		if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
			addSpec(node.moduleSpecifier.text);
		} else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
			addSpec(node.moduleSpecifier.text);
		} else if (
			ts.isCallExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === 'require' &&
			node.arguments.length === 1 &&
			ts.isStringLiteral(node.arguments[0])
		) {
			addSpec(node.arguments[0].text);
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return record;
}

/** Formats a single dependency map section into markdown bullet lines. */
function renderInternalDepGroup(header, depMap) {
	const entries = [...depMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	if (entries.length === 0) {
		return [];
	}
	const lines = [`- **${header}:**`];
	for (const [depPath, syms] of entries) {
		const symList = [...syms].filter(Boolean).sort((a, b) => a.localeCompare(b));
		if (symList.length > 0) {
			const capped = symList.slice(0, 8).map((s) => `\`${s}\``).join(', ');
			const suffix = symList.length > 8 ? ` *(+${symList.length - 8} more)*` : '';
			lines.push(`  - \`${depPath}\` — ${capped}${suffix}`);
		} else {
			lines.push(`  - \`${depPath}\``);
		}
	}
	return lines;
}

/** Renders the AUTO:DEPS markdown block separating runtime and type-only dependencies. */
function renderAutoDeps(record) {
	const pureTypeDeps = new Map();
	const combinedRuntimeDeps = new Map();

	for (const [depPath, syms] of record.runtimeDeps.entries()) {
		combinedRuntimeDeps.set(depPath, new Set(syms));
	}
	for (const [depPath, syms] of record.typeDeps.entries()) {
		if (combinedRuntimeDeps.has(depPath)) {
			for (const s of syms) {
				combinedRuntimeDeps.get(depPath).add(s);
			}
		} else {
			pureTypeDeps.set(depPath, new Set(syms));
		}
	}

	const extRuntime = [...record.externalRuntimeDeps].sort((a, b) => a.localeCompare(b));
	const extType = [...record.externalTypeDeps]
		.filter((p) => !record.externalRuntimeDeps.has(p))
		.sort((a, b) => a.localeCompare(b));

	if (
		combinedRuntimeDeps.size === 0 &&
		pureTypeDeps.size === 0 &&
		extRuntime.length === 0 &&
		extType.length === 0
	) {
		return '- None.';
	}

	const lines = [];
	if (combinedRuntimeDeps.size > 0) {
		lines.push(...renderInternalDepGroup('Internal runtime dependencies', combinedRuntimeDeps));
	} else {
		lines.push('- **Internal runtime dependencies:** None.');
	}
	if (pureTypeDeps.size > 0) {
		lines.push(...renderInternalDepGroup('Internal type-only dependencies', pureTypeDeps));
	}
	if (extRuntime.length > 0) {
		lines.push(`- **External packages:** ${extRuntime.map((p) => `\`${p}\``).join(', ')}`);
	}
	if (extType.length > 0) {
		lines.push(`- **External type-only packages:** ${extType.map((p) => `\`${p}\``).join(', ')}`);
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

/** Resolves caller usage for a class member, falling back to implemented internal or external interfaces. */
function formatClassMemberUsage(relPath, classExp, memberName, symbolRefs, isCallable) {
	const directMap = symbolRefs.get(`${relPath}::${classExp.name}.${memberName}`);
	const parts = [];

	if (directMap && directMap.size > 0) {
		parts.push(isCallable ? formatGroupedCallers(directMap, '') : formatFileUsage(directMap, ''));
	}

	const externalIfaces = [];
	for (const iface of classExp.implemented ?? []) {
		if (!iface.memberNames.has(memberName)) {
			continue;
		}
		if (iface.internalKey) {
			const ifaceMap = symbolRefs.get(`${iface.internalKey}.${memberName}`);
			if (ifaceMap && ifaceMap.size > 0) {
				const formatted = isCallable
					? formatGroupedCallers(ifaceMap, '')
					: formatFileUsage(ifaceMap, '');
				parts.push(`*via \`${iface.displayName}\`*: ${formatted}`);
			} else if (parts.length === 0) {
				externalIfaces.push(iface.displayName);
			}
		} else if (iface.isExternal) {
			externalIfaces.push(iface.displayName);
		}
	}

	if (parts.length > 0) {
		return parts.join('; ');
	}
	if (externalIfaces.length > 0) {
		return `*implements ${externalIfaces.map((n) => `\`${n}\``).join(', ')}*`;
	}
	return '_internal / unused_';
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
				const implNote =
					exp.implemented && exp.implemented.length > 0
						? `class (implements ${exp.implemented.map((i) => `\`${i.displayName}\``).join(', ')})`
						: 'class';
				lines.push(`| \`${escapeTableCell(exp.name)}\` | ${escapeTableCell(implNote)} | ${escapeTableCell(usage)} |`);

				if (exp.ctorSignature) {
					const ctorSym = classCount > 1 ? `${exp.name}.constructor` : '.constructor';
					lines.push(
						`| \`${escapeTableCell(ctorSym)}\` | \`${escapeTableCell(exp.ctorSignature)}\` | *constructed via \`${escapeTableCell(exp.name)}\`* |`
					);
				}

				for (const prop of exp.properties ?? []) {
					const pUsage = formatClassMemberUsage(relPath, exp, prop.name, symbolRefs, false);
					const pSymbol = classCount > 1 ? `${exp.name}.${prop.name}` : `.${prop.name}`;
					lines.push(
						`| \`${escapeTableCell(pSymbol)}\` | \`${escapeTableCell(prop.signature)}\` | ${escapeTableCell(pUsage)} |`
					);
				}

				for (const m of exp.methods ?? []) {
					const mUsage = formatClassMemberUsage(relPath, exp, m.name, symbolRefs, true);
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
			const typeTag = re.typeOnly ? ' *(type-only)*' : '';
			lines.push(`- From \`${re.from}\`${typeTag}: ${re.names.map((n) => `\`${n}\``).join(', ')}`);
		}
	}

	return lines.join('\n').trimEnd();
}

/** Parses a YAML scalar while preserving `#` inside quoted values and prose keys like `summary`. */
function parseYamlScalar(rawVal, key) {
	const trimmed = rawVal.trim();
	if (
		(trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
		(trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
	) {
		return trimmed.slice(1, -1);
	}
	if (key === 'summary') {
		return trimmed;
	}
	return trimmed.replace(/\s+#.*$/, '').trim();
}

/** Parses a YAML inline array (`[a, "b, c", d]`) respecting single and double quotes. */
function parseInlineYamlArray(rawBracketed) {
	const inner = rawBracketed.slice(1, -1).trim();
	if (!inner) {
		return [];
	}
	const items = [];
	let current = '';
	let quote = null;
	for (let i = 0; i < inner.length; i += 1) {
		const ch = inner[i];
		if (quote) {
			if (ch === quote) {
				quote = null;
			} else {
				current += ch;
			}
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (ch === ',') {
			const val = current.trim();
			if (val) {
				items.push(val);
			}
			current = '';
			continue;
		}
		current += ch;
	}
	const last = current.trim();
	if (last) {
		items.push(last);
	}
	return items;
}

/** Parses YAML frontmatter key/values (including quoted strings and block scalars) needed by docs:sync. */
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
		doc_hash: '',
	};

	let currentListKey = null;
	let blockScalarKey = null;
	let blockScalarStyle = null;
	let blockScalarLines = [];

	const flushBlockScalar = () => {
		if (!blockScalarKey) {
			return;
		}
		const joined =
			blockScalarStyle === '>'
				? blockScalarLines.join(' ').replace(/\s+/g, ' ').trim()
				: blockScalarLines.join('\n').trim();
		meta[blockScalarKey] = joined;
		blockScalarKey = null;
		blockScalarStyle = null;
		blockScalarLines = [];
	};

	for (const line of lines) {
		if (blockScalarKey) {
			if (/^\s+/.test(line) || line.trim() === '') {
				blockScalarLines.push(line.trim());
				continue;
			}
			flushBlockScalar();
		}

		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) {
			continue;
		}
		if (line.startsWith('  - ') && currentListKey) {
			const val = parseYamlScalar(line.slice(4), currentListKey);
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
		const trimmedRaw = rawVal.trim();

		if ((trimmedRaw === '|' || trimmedRaw === '|-' || trimmedRaw === '>' || trimmedRaw === '>-') && key in meta) {
			blockScalarKey = key;
			blockScalarStyle = trimmedRaw[0];
			blockScalarLines = [];
			currentListKey = null;
			continue;
		}

		if (key === 'companion_sources' || key === 'keywords') {
			currentListKey = key;
			const cleanListVal = trimmedRaw.replace(/\s+#.*$/, '').trim();
			if (cleanListVal.startsWith('[') && cleanListVal.endsWith(']')) {
				meta[key] = parseInlineYamlArray(cleanListVal);
				currentListKey = null;
			}
		} else if (key in meta) {
			meta[key] = parseYamlScalar(rawVal, key);
			currentListKey = null;
		} else {
			currentListKey = null;
		}
	}
	flushBlockScalar();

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

/** Returns true if a markdown body contains a properly ordered start/end comment marker pair. */
function hasValidMarkerBlock(body, startMarker, endMarker) {
	const startIdx = body.indexOf(startMarker);
	const endIdx = body.indexOf(endMarker);
	return startIdx !== -1 && endIdx !== -1 && endIdx > startIdx;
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

/** Collects all non-test TypeScript source files under src/ for 1:1 coverage verification. */
function collectNonTestSrcTsFiles(dir, acc = []) {
	if (!fs.existsSync(dir)) {
		return acc;
	}
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		const rel = toRepoRel(full);
		if (entry.isDirectory()) {
			if (rel === 'src/test' || rel.includes('/test/')) {
				continue;
			}
			collectNonTestSrcTsFiles(full, acc);
		} else if (entry.isFile() && /\.tsx?$/.test(entry.name) && !isTestFile(rel)) {
			acc.push(rel);
		}
	}
	return acc.sort((a, b) => a.localeCompare(b));
}

/** Maps a plan doc entry to its INDEX.md section ID (splitting large `side-panel` into sub-areas). */
function getIndexSectionId(entry) {
	if (entry.domain !== 'side-panel') {
		return entry.domain || 'uncategorized';
	}
	const s = entry.source;
	if (s.includes('/components/promptInput/')) {
		return 'side-panel-chat-composer';
	}
	if (s.includes('/components/harnessOutput/')) {
		return 'side-panel-harness-output';
	}
	if (s.includes('/components/mermaid/')) {
		return 'side-panel-mermaid';
	}
	if (s.includes('/components/topBar/')) {
		return 'side-panel-top-bar';
	}
	return 'side-panel-host';
}

/** Deduplicates row keywords against words already present in source, runtime, layer, and summary. */
function extractExtraTags(row) {
	const haystack = `${row.source} ${row.runtime} ${row.layer} ${row.summary}`
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ');
	const extra = [];
	const seen = new Set();

	for (const kw of row.keywords) {
		const normalized = kw.trim().toLowerCase();
		if (!normalized || seen.has(normalized)) {
			continue;
		}
		const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
		const alreadyCovered = tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
		if (!alreadyCovered) {
			seen.add(normalized);
			extra.push(kw.trim());
			if (extra.length >= MAX_INDEX_EXTRA_TAGS) {
				break;
			}
		}
	}
	return extra;
}

/** Renders the compact, sub-domain-grouped plan/INDEX.md lookup table for AI context discovery. */
function renderIndex(migratedEntries) {
	/** @type {Map<string, Array<any>>} */
	const bySection = new Map();
	for (const entry of migratedEntries) {
		const sectionId = getIndexSectionId(entry);
		if (!bySection.has(sectionId)) {
			bySection.set(sectionId, []);
		}
		bySection.get(sectionId).push(entry);
	}

	const sectionIds = [...bySection.keys()].sort((a, b) => a.localeCompare(b));

	const lines = [
		'# Plan Index (Auto-Generated)',
		'',
		`> Generated by \`npm run docs:sync\` (\`scripts/sync-plan-docs.mjs\`). **${migratedEntries.length} specs** | Runtime codes: \`host\` (\`extension-host\`), \`wv\` (\`webview\`), \`shared\`, \`build\`, \`manifest\`.`,
		'',
		'Read this index first to locate relevant specs by section, runtime/layer, summary, or tags before opening individual `plan/` docs.',
		'',
		'## Sections',
		'',
		'| Section | Files | Scope |',
		'|---|---:|---|',
	];

	for (const sectionId of sectionIds) {
		const count = bySection.get(sectionId).length;
		const desc = SECTION_DESCRIPTIONS[sectionId] ?? 'Mirrored source specifications';
		lines.push(`| [\`${sectionId}\`](#${sectionId}) | ${count} | ${desc} |`);
	}
	lines.push('');

	for (const sectionId of sectionIds) {
		const rows = bySection.get(sectionId).sort((a, b) => a.source.localeCompare(b.source));
		lines.push(`## ${sectionId}`);
		lines.push('');
		lines.push('| Source (→ Plan) | RT / Layer | Summary | Extra Tags |');
		lines.push('|---|---|---|---|');
		for (const row of rows) {
			const relLink = `./${row.planRel.replace(/^plan\//, '')}`;
			const rtShort = RUNTIME_SHORT_CODES[row.runtime] ?? row.runtime;
			const rtLayer = `\`${rtShort}/${row.layer}\``;
			const summary = escapeTableCell(row.summary || '');
			const tags = escapeTableCell(extractExtraTags(row).join(', '));
			lines.push(`| [${row.source}](${relLink}) | ${rtLayer} | ${summary} | ${tags} |`);
		}
		lines.push('');
	}

	return {
		content: `${lines.join('\n').trimEnd()}\n`,
		sectionIds: new Set(sectionIds),
	};
}

/** Strips AUTO:REFS and AUTO:DEPS sections so prose validators inspect only human-authored content. */
function stripAutoBlocks(body) {
	let cleaned = body;
	for (const [start, end] of [
		[AUTO_REFS_START, AUTO_REFS_END],
		[AUTO_DEPS_START, AUTO_DEPS_END],
	]) {
		const sIdx = cleaned.indexOf(start);
		const eIdx = cleaned.indexOf(end);
		if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
			cleaned = `${cleaned.slice(0, sIdx)}${cleaned.slice(eIdx + end.length)}`;
		}
	}
	return cleaned;
}

/** Finds backticked `src/...` file paths in human-authored markdown prose that do not exist on disk. */
function findBrokenProseSrcPaths(body) {
	const humanText = stripAutoBlocks(body);
	const broken = new Set();
	const regex = /`(src\/[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)`/g;
	let match;
	while ((match = regex.exec(humanText)) !== null) {
		const refPath = match[1];
		if (refPath.includes('*') || refPath.includes('<') || refPath.includes('{')) {
			continue;
		}
		if (!fs.existsSync(path.join(ROOT_DIR, refPath))) {
			broken.add(refPath);
		}
	}
	return [...broken].sort((a, b) => a.localeCompare(b));
}

/** Validates relative links (and INDEX.md section anchors) inside plan/README.md. */
function validatePlanReadmeLinks(validIndexAnchors) {
	const errors = [];
	if (!fs.existsSync(PLAN_README_PATH)) {
		return errors;
	}
	const content = fs.readFileSync(PLAN_README_PATH, 'utf8');
	// Ignore fenced code blocks (such as Mermaid diagrams or examples).
	const withoutFences = content.replace(/```[\s\S]*?```/g, '');
	const linkRegex = /\[[^\]]+\]\((\.\.?\/[^)\s]+)\)/g;
	let match;
	while ((match = linkRegex.exec(withoutFences)) !== null) {
		const rawTarget = match[1];
		const [relFile, anchor] = rawTarget.split('#');
		const absTarget = path.resolve(PLAN_DIR, relFile);
		if (!fs.existsSync(absTarget)) {
			errors.push(`plan/README.md: broken link target \`${rawTarget}\``);
			continue;
		}
		if (anchor && path.normalize(absTarget) === path.normalize(INDEX_PATH)) {
			if (!validIndexAnchors.has(anchor)) {
				errors.push(`plan/README.md: broken INDEX.md anchor \`#${anchor}\` in \`${rawTarget}\``);
			}
		}
	}
	return errors;
}

function main() {
	const { fileInfo, symbolRefs, reverseDeps } = analyzeTypeScriptCodebase();
	const planFiles = collectPlanDocFiles(PLAN_DIR);

	const staleFiles = [];
	const updatedFiles = [];
	const hashChangedFiles = [];
	const integrityErrors = [];
	const migratedEntries = [];
	const coveredSources = new Set();

	for (const planRel of planFiles) {
		const absPlan = path.join(ROOT_DIR, planRel);
		const original = fs.readFileSync(absPlan, 'utf8');
		const parsed = parseFrontmatter(original);
		if (!parsed) {
			integrityErrors.push(`${planRel}: missing valid YAML frontmatter with \`source:\` key`);
			continue;
		}

		const { fmText, body, meta } = parsed;
		const sourceRel = meta.source;
		coveredSources.add(sourceRel);

		// Validate frontmatter schema & file existence.
		if (!fs.existsSync(path.join(ROOT_DIR, sourceRel))) {
			integrityErrors.push(`${planRel}: \`source\` file does not exist on disk (\`${sourceRel}\`)`);
		}
		for (const companion of meta.companion_sources) {
			if (!fs.existsSync(path.join(ROOT_DIR, companion))) {
				integrityErrors.push(`${planRel}: \`companion_sources\` file missing (\`${companion}\`)`);
			}
		}
		if (!VALID_RUNTIMES.has(meta.runtime)) {
			integrityErrors.push(`${planRel}: invalid \`runtime\` (\`${meta.runtime || '(empty)'}\`)`);
		}
		if (!meta.layer) {
			integrityErrors.push(`${planRel}: missing \`layer\``);
		}
		if (!meta.domain) {
			integrityErrors.push(`${planRel}: missing \`domain\``);
		}
		if (!VALID_TIERS.has(meta.tier)) {
			integrityErrors.push(`${planRel}: invalid \`tier\` (\`${meta.tier || '(empty)'}\`)`);
		}
		if (!VALID_STATUSES.has(meta.status)) {
			integrityErrors.push(`${planRel}: invalid \`status\` (\`${meta.status || '(empty)'}\`)`);
		}
		if (!meta.summary) {
			integrityErrors.push(`${planRel}: missing \`summary\``);
		}

		const isTs = sourceRel.endsWith('.ts') || sourceRel.endsWith('.tsx');
		const isJs = sourceRel.endsWith('.js') || sourceRel.endsWith('.mjs') || sourceRel.endsWith('.cjs');

		if (isTs && !hasValidMarkerBlock(body, AUTO_REFS_START, AUTO_REFS_END)) {
			integrityErrors.push(`${planRel}: missing \`${AUTO_REFS_START}\` / \`${AUTO_REFS_END}\` markers`);
		}
		if ((isTs || isJs) && !hasValidMarkerBlock(body, AUTO_DEPS_START, AUTO_DEPS_END)) {
			integrityErrors.push(`${planRel}: missing \`${AUTO_DEPS_START}\` / \`${AUTO_DEPS_END}\` markers`);
		}

		for (const brokenRef of findBrokenProseSrcPaths(body)) {
			integrityErrors.push(`${planRel}: broken backticked prose path \`${brokenRef}\``);
		}

		const record = isTs
			? fileInfo.get(sourceRel) ?? createEmptyFileRecord()
			: isJs
				? analyzeJsFile(sourceRel)
				: createEmptyFileRecord();

		const exportNames = [
			...record.exports.map((e) => e.name),
			...record.reExports.flatMap((re) => re.names.filter((n) => n !== '*')),
		];
		const uniqueExports = [...new Set(exportNames)];

		const dependsOn = [...record.runtimeDeps.keys()].sort((a, b) => a.localeCompare(b));
		const runtimeDepSet = new Set(dependsOn);
		const typeDependsOn = [...record.typeDeps.keys()]
			.filter((dep) => !runtimeDepSet.has(dep))
			.sort((a, b) => a.localeCompare(b));

		const usedByAll = [...(reverseDeps.get(sourceRel) ?? [])].sort((a, b) => a.localeCompare(b));
		const usedBy = usedByAll.slice(0, MAX_FRONTMATTER_USED_BY);

		const hashInputs = [sourceRel, ...meta.companion_sources];
		const docHash = computeFilesHash(hashInputs);
		if (meta.doc_hash && meta.doc_hash !== docHash) {
			hashChangedFiles.push(planRel);
		}

		const humanFm = stripAutoFrontmatter(fmText);
		const autoFmParts = [
			AUTO_FRONTMATTER_HEADER,
			formatYamlList('exports', uniqueExports),
			formatYamlList('depends_on', dependsOn),
		];
		if (typeDependsOn.length > 0) {
			autoFmParts.push(formatYamlList('type_depends_on', typeDependsOn));
		}
		autoFmParts.push(`used_by_count: ${usedByAll.length}`);
		autoFmParts.push(formatYamlList('used_by', usedBy));
		autoFmParts.push(`doc_hash: ${docHash}`);
		const autoFm = autoFmParts.join('\n');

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

	// Verify 1:1 coverage for every non-test TypeScript file under src/.
	const allSrcTsFiles = collectNonTestSrcTsFiles(path.join(ROOT_DIR, 'src'));
	for (const srcRel of allSrcTsFiles) {
		if (!coveredSources.has(srcRel)) {
			integrityErrors.push(`Missing plan doc for source file \`${srcRel}\``);
		}
	}

	const { content: nextIndex, sectionIds } = renderIndex(migratedEntries);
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

	integrityErrors.push(...validatePlanReadmeLinks(sectionIds));

	if (CHECK_MODE) {
		if (staleFiles.length > 0 || integrityErrors.length > 0) {
			if (staleFiles.length > 0) {
				console.error(`Stale plan docs (${staleFiles.length}):`);
				for (const f of staleFiles) {
					console.error(`  - ${f}`);
				}
			}
			if (integrityErrors.length > 0) {
				console.error(`Plan doc integrity errors (${integrityErrors.length}):`);
				for (const err of integrityErrors) {
					console.error(`  - ${err}`);
				}
			}
			console.error('Run `npm run docs:sync` and fix any integrity errors above.');
			process.exit(1);
		}
		console.log(`docs:check passed (${migratedEntries.length} plan docs verified and in sync).`);
		return;
	}

	console.log(
		`docs:sync complete — ${migratedEntries.length} plan docs processed, ${updatedFiles.length} file(s) updated.`
	);
	if (hashChangedFiles.length > 0) {
		console.log(`Source hash changed (${hashChangedFiles.length}) — verify human prose matches:`);
		for (const f of hashChangedFiles) {
			console.log(`  - ${f}`);
		}
	}
	if (integrityErrors.length > 0) {
		console.warn(`Integrity warnings (${integrityErrors.length}) — resolve before \`npm run docs:check\`:`);
		for (const err of integrityErrors) {
			console.warn(`  - ${err}`);
		}
	}
}

main();
