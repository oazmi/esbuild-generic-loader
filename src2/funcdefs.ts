/** submodule for utility functions.
 * 
 * @module
*/

import { currentWorkingDir, ensureEndSlash, ensureStartDotSlash, escapeLiteralStringForRegex, getUriScheme, isString, joinPaths, json_parse, json_stringify, memorize, object_entries, object_fromEntries, object_keys, pathToPosixPath, promise_all, relativePath, textEncoder, trimStartDotSlashes, type EsbuildTypes, type MaybePromise, type Require } from "./deps.ts"
import type { EsbuildOnLoadArgs, EsbuildOnLoadResult, EsbuildPluginBuild } from "./esbuild_typedefs.ts"


export type GenericOnLoadCallback<PB extends EsbuildPluginBuild> = (
	args: Parameters<Parameters<PB["onLoad"]>[1]>[0]
) => MaybePromise<
	| undefined
	| null
	| GenericOnLoadResult<NonNullable<Awaited<
		ReturnType<Parameters<PB["onLoad"]>[1]>
	>>>
>

export type GenericOnLoadFunction<PB extends EsbuildPluginBuild> = (options: Parameters<PB["onLoad"]>[0], callback: GenericOnLoadCallback<PB>) => void

export interface GenericOnLoadResultExtension {
	deps: string[]
	onDepsResolved: (deps: string[]) => MaybePromise<string | Uint8Array>
	rename?: (relative_output: string) => string
}

export type GenericOnLoadResult<BASE extends EsbuildOnLoadResult> = BASE | (BASE & GenericOnLoadResultExtension)

// TODO: only export the memorized version of this function, so that it would return the same closure function when the same `build` object is passed.
// each unique `build: PluginBuild` must contain a single unique `genericLoader` function in it, so that multiple `onEnd` calls are not made,
// and so that all various plugins making use of the `genericLoader` will also use a single global registry of `unparse_paths_list`.

/** this is the unmemorized version of {@link genericLoaderFactory}.
 * 
 * the reason why you should only use the memorized version is because so that each unique `build: PluginBuild` would only make a single call to `onEnd.
 * and also so that all various plugins making use of the `genericLoader` will use a single global registry of `unparse_paths_list`.
*/
const genericLoaderFactoryUnmemorized = <PB extends EsbuildPluginBuild>(build: PB): GenericOnLoadFunction<PB> => {
	type OnLoadArgs = Parameters<Parameters<PB["onLoad"]>[1]>[0]
	type OnLoadResult = NonNullable<Awaited<ReturnType<Parameters<PB["onLoad"]>[1]>>>

	const
		{ absWorkingDir, outdir, outfile, entryPoints, loader } = build.initialOptions,
		working_dir = absWorkingDir ? ensureEndSlash(pathToPosixPath(absWorkingDir)) : currentWorkingDir

	if (!(build.initialOptions.metafile ?? false)) {
		if (build.initialOptions.metafile === false) { console.log(`[generic-loader]: the "metafile" option was explicitly turned off by the user, but it is absolutely required for the generic loader to work.`) }
		build.initialOptions.metafile = true
	}
	if (build.initialOptions.write ?? true) {
		console.log(`[generic-loader]: the "write" option was enabled by the user, but it is absolutely required to be off for the generic loader to work.`)
		build.initialOptions.write = false
	}
	build.onStart(() => {
		if (!(build.initialOptions.metafile ?? false)) { throw new Error(`[generic-loader]: cannot operate without "metafile: true".`) }
		if (build.initialOptions.write ?? true) { throw new Error(`[generic-loader]: cannot operate without "write: false".`) }
	})

	// key = namespaced meta-file path.
	// value = an object containing the function to unparse the transformed array of dependencies back to the original format (such as html).
	const unparse_paths_list = new Map<string, GenericOnLoadResultExtension>()

	const on_generic_load_callback: GenericOnLoadFunction<PB> = (options, callback) => {
		const wrapper_callback = async (args: OnLoadArgs): Promise<OnLoadResult | null | undefined> => {
			const result = await callback(args)
			if (!result) { return undefined }
			const has_deps = "deps" in result && result.deps
			if (!has_deps) { return result }
			const
				{ deps, onDepsResolved, rename, contents, loader, ...rest_result } = result,
				deps_js_string = parseDepsToJs(deps),
				metafile_path = onLoadArgsToMetaPath(args, working_dir)
			unparse_paths_list.set(metafile_path, { deps, onDepsResolved, rename })
			return {
				...rest_result as OnLoadResult,
				contents: deps_js_string,
				loader: "js",
			}
		}
		build.onLoad(options, wrapper_callback as any)
	}

	build.onEnd(async (build_result) => {
		const
			{ metafile, outputFiles = [] } = build_result,
			meta_outputs = object_entries(metafile?.outputs ?? {}),
			file_outputs = object_fromEntries(outputFiles.map((file) => {
				return [pathToPosixPath(file.path), file] as const
			}))

		const unparse_transformation_promises = meta_outputs.map(async ([output_path, meta]) => {
			output_path = ensureStartDotSlash(pathToPosixPath(output_path))
			const
				abs_output_path = joinPaths(working_dir, output_path),
				input_paths = object_keys(meta.inputs).map(pathToPosixPath),
				input_path_to_unparse_deps_from = input_paths.find((input_path) => {
					return unparse_paths_list.has(input_path)
				})
			if (!input_path_to_unparse_deps_from) { return }
			const
				{ onDepsResolved, rename } = unparse_paths_list.get(input_path_to_unparse_deps_from)!,
				matched_output = file_outputs[abs_output_path],
				js_content: string | undefined = matched_output?.text
			if (js_content === undefined) { throw new Error(`[generic-loader]: onEnd: failed to locate "${output_path}" that was present in "metafile", but not in the virtual "outputFiles".`) }

			const
				deps = unparseDepsFromJs(js_content),
				content = contentToUint8Array(await onDepsResolved(deps))
			// now, to insert the new content back into the file_outputs, we don't have to swap the old file object with a new one.
			// instead, we can mutate the old file object with the new content, and it will automatically (lazily) update the "text" field with it.
			// this works because of the way `outputFile` is implemented in esbuild: "https://github.com/evanw/esbuild/blob/v0.25.0/lib/shared/common.ts#L1834-1861".
			matched_output.contents = content

			// quite often, the ".js" extension of the output file needs to be replaced back to the original kind (such as ".html"),
			// which is why the user can supply an optional `rename` function to carry out such transformations.
			if (rename) { matched_output.path = joinPaths(working_dir, rename(output_path)) }
		})

		// TODO: ensure that all contents in `unparse_paths_list` were processed at least once, otherwise it would imply that there is some missing content in the output.
		await promise_all(unparse_transformation_promises)
		// after unparsing for all of the contents is complete, we can write the output to the filesystem if the `write` command was originally enabled.
		// TODO: write to fs.
	})

	return on_generic_load_callback
}

/** TODO: add docs */
export const genericLoaderFactory: typeof genericLoaderFactoryUnmemorized = memorize(genericLoaderFactoryUnmemorized)

const
	imports_beginning_marker = "globalThis.start_of_imports()",
	imports_ending_marker = "globalThis.end_of_imports()",
	import_statements_block_regex = new RegExp(
		escapeLiteralStringForRegex(imports_beginning_marker)
		+ "[\,\;]*" // if esbuild minification is enabled, then either a ";" or a "," delimiter will be placed between statements instead of a new line.
		+ `(?<importStatements>.*?)`
		+ escapeLiteralStringForRegex(imports_ending_marker),
		"gs",
	),
	import_statement_regex = new RegExp(`await\\s+import\\(\\s*(["'])(?<importPath>.*?)\\1\\s*\\)[\,\;]*`, "g")

/** this function tries to predict the resource input path supplied by esbuild's [meta-file](https://esbuild.github.io/api/#metafile).
 * 
 * more specifically, assuming that `meta` is your {@link EsbuildTypes.Metafile}, it identifies the resource path name supplied in the following fields:
 * - `Object.keys(meta.inputs)`
 * - `meta.inputs[string].imports[number].path`
 * - `Object.keys(meta.outputs[string].inputs)`
 * 
 * @example
 * ```ts
 * import { assertEquals } from "jsr:@std/assert"
 * 
 * const working_dir = "D:/abc/"
 * 
 * assertEquals(onLoadArgsToMetaPath({
 * 	namespace: "file",
 * 	path: "D:\\abc/xyz\\index.html",
 * }, working_dir),
 * 	"xyz/index.html",
 * )
 * 
 * // notice that path is not transformed into a posix path when a non-file namespace is used.
 * assertEquals(onLoadArgsToMetaPath({
 * 	namespace: "oazmi-html",
 * 	path: "D:\\abc/xyz/index.html",
 * }, working_dir),
 * 	"oazmi-html:D:\\abc/xyz/index.html",
 * )
 * 
 * assertEquals(onLoadArgsToMetaPath({
 * 	namespace: "",
 * 	path: "./xyz\\index.html",
 * }, working_dir),
 * 	"xyz/index.html",
 * )
 * 
 * assertEquals(onLoadArgsToMetaPath({
 * 	namespace: "",
 * 	path: "D:/efg/ijk/mod.js",
 * }, working_dir),
 * 	"../efg/ijk/mod.js",
 * )
 * 
 * // notice that if the path cannot be traversed from the `working_dir`, then it will be returned as is.
 * assertEquals(onLoadArgsToMetaPath({
 * 	namespace: "",
 * 	path: "C:/windows\\system32\\mod.js",
 * }, working_dir),
 * 	"C:/windows/system32/mod.js",
 * )
 * ```
*/
export const onLoadArgsToMetaPath = (args: Require<Partial<EsbuildOnLoadArgs>, "path" | "namespace">, working_dir: string): string => {
	const { path = "", namespace = "" } = args
	if (!namespace || namespace === "file") {
		// in the case of a file namespace, or an empty namespace, no namespace prefix is added to the final path.
		// moreover, the resource is identified by its path relative to the current `working_dir` (minus the leading "./"), instead of an absolute path.
		const
			posix_path = pathToPosixPath(path),
			path_scheme = getUriScheme(posix_path),
			working_dir_scheme = getUriScheme(working_dir)
		if (!path_scheme || path_scheme === "relative") { return trimStartDotSlashes(posix_path) }
		if (path_scheme === working_dir_scheme) {
			try {
				const relative_path = trimStartDotSlashes(relativePath(working_dir, posix_path))
				return relative_path
			} catch (error) {
				// path traversal is not possible from `working_dir` to `posix_path` (for instance, they might be in different drive partitions).
				// so in this case, we will return the path as is.
				return posix_path
			}
		}
		return posix_path
	}
	return `${namespace}:${path}`
}

/** this function converts the provided array of dependency strings into dynamic import statements,
 * so that it can be consumed by `esbuild`, and bundled up with code-splitting support.
 * 
 * the generated javascript code looks like the following:
 * 
 * ```js ignore
 * export const importKeys = []
 * globalThis.start_of_imports()
 * importKeys.push(0)
 * await import("path_0")
 * // ...
 * importKeys.push(123)
 * await import("path_123")
 * globalThis.end_of_imports()
 * ```
 * 
 * to unparse the javascript code above, use the {@link unparseDepsFromJs} function.
 * 
 * @example
 * ```ts
 * import { assertEquals } from "jsr:@std/assert"
 * 
 * const
 * 	original_deps = [`./hello/"world".js`, "http://example.com/favicon.ico"],
 * 	js_string = parseDepsToJs(original_deps)
 * 
 * assertEquals(js_string.trim(), `
 * export const importKeys = []
 * globalThis.start_of_imports()
 * importKeys.push(0)
 * await import("./hello/\\"world\\".js")
 * importKeys.push(1)
 * await import("http://example.com/favicon.ico")
 * globalThis.end_of_imports()
 * `.trim())
 * 
 * const unparsed_deps = unparseDepsFromJs(js_string)
 * 
 * assertEquals(unparsed_deps, original_deps)
 * ```
*/
export const parseDepsToJs = (deps: string[]): string => {
	const deps_js_string = deps.map((dep, i) => {
		return `importKeys.push(${json_stringify(i)})\nawait import(${json_stringify(dep)})`
	}).join("\n")

	return `
export const importKeys = []
${imports_beginning_marker}
${deps_js_string}
${imports_ending_marker}`
}

/** this function unparses the esbuild-bundled javascript code generated by {@link parseDepsToJs},
 * and then extracts the transformed paths of the imported dependencies.
 * 
 * for usage example, check out the doc comments of {@link parseDepsToJs}.
*/
export const unparseDepsFromJs = (js_content: string): string[] => {
	const import_paths: string[] = []

	const js_content_without_imports = js_content.replaceAll(import_statements_block_regex, (_full_match, ...args) => {
		// here, `_full_match` is:
		// `${imports_beginning_marker}\n${deps_js_string}\n${imports_ending_marker}`
		const
			[named_groups, _full_string, _offset, ..._unused_groups] = args.toReversed(),
			marked_import_statements = named_groups.importStatements as string
		// now, `marked_import_statements` is:
		// `\n${deps_js_string}\n`
		const ordered_import_key_statements = marked_import_statements.replaceAll(import_statement_regex, (_full_match, ...args) => {
			// here, `_full_match` is:
			// `await import(${JSON.stringify(bundled_import_path)})`
			const
				[named_groups, _full_string, _offset, ..._unused_groups] = args.toReversed(),
				bundled_import_path: string = json_parse("\"" + named_groups.importPath as string + "\"")
			import_paths.push(bundled_import_path)
			// since we will be dynamically running/evaluating our `js_content` as a module, in order to retrieve the original raw content,
			// we will have to strip away these dynamic imports, since they are a dependency of the raw content, but not a requirement to _load_ the raw content.
			return "\n"
		})
		/** all what remains now is:
		 * ```js ignore
		 * export const importKeys = []
		 * importKeys.push(0)
		 * // ...
		 * importKeys.push(123)
		 * ```
		*/
		return ordered_import_key_statements
	})
	// .replaceAll(/import\s*\".*?\"/g, "")
	// .replaceAll(/import\s*((\{\s*[0-9a-zA-Z_$]*\s*\})|([0-9a-zA-Z_$]*))\s*from\s*\".*?\"(\s*with\s*\{.*?\})?/g, "")

	return import_paths
}

const contentToUint8Array = (contents: string | Uint8Array): Uint8Array => {
	return isString(contents)
		? textEncoder.encode(contents)
		: contents
}

// export const loadedResultToOutputFile = (result: { path: string, contents: string | Uint8Array, hash?: string }): EsbuildOutputFile => {
// 	const
// 		{ path, contents, ...rest_result } = result,
// 		binary = isString(contents)
// 			? textEncoder.encode(contents)
// 			: contents
// 	let text: string | undefined = undefined
// 	return {
// 		...rest_result,
// 		path,
// 		contents: binary,
// 		get text() {
// 			const binary = this.contents
// 			if (text === null || binary !== contents) {
// 				contents = binary
// 				text = protocol.decodeUTF8(binary)
// 			}
// 			return text
// 		}
// 	}
// }

// import esbuild from "npm:esbuild@0.24.x"

// const pb: esbuild.Plugin = {
// 	name: "nyaaa", setup: (build) => {
// 		const genericLoader = genericLoaderFactory(build)
// 		genericLoader({ filter: /nyaaa/ }, (args) => {
// 			args
// 			return undefined
// 		})
// 	}
// }
