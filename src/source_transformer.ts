/** this esbuild plugin lets you rename your imports to some custom name.
 * 
 * this is useful for linking various imports to different paths.
 * 
 * 
 * // TODO: idea allow setDeps to also bundle midway, so that the user will be able to perform incremental builds/bundles of a single source.
 * 
 * // NOTE: to delete a "with" import attribute, one must note down that dependency (via `getDeps`), then delete it (via `setDeps`),
 * //   then prepend that dependency again. but wait! how will we note down all of the symbols that are being imported?
 * //   (i.e. how will we preserve the `{x, y, z}` import symbols in `import {x, y, z} from "abc"` ?)
 * 
 * // TODO: prepend import statementens and append export statements. 
 * // TODO: virtual path esbuild plugin
*/

import type { EsbuildTypes } from "./deps.ts"
import { parseFilepathInfo } from "./deps.ts"


export interface SourceTransformerConfig {
	contents: string
	path: string
	loader: EsbuildTypes.Loader
	build: typeof EsbuildTypes.build
	plugins?: Array<EsbuildTypes.Plugin>
}

export interface SourceDependency {
	path: string
	kind: Exclude<EsbuildTypes.ImportKind, "entry-point">
	with: Record<string, string>
}

export type RenameMap = Record<string, string | undefined | null | "">

export interface SourceTransformer_getDepsConfig {
	/** specify if the source code should be updated (i.e. transpile via esbuild) upon acquiring the dependencies.
	 * 
	 * @defaultValue `false` (source code is not modified)
	*/
	update: boolean
}

const defaultSourceTransformer_getDepsConfig: SourceTransformer_getDepsConfig = {
	update: false,
}

export class SourceTransformer implements SourceTransformerConfig {
	contents: string
	loader: EsbuildTypes.Loader
	path: string
	build: typeof EsbuildTypes.build
	plugins: Array<EsbuildTypes.Plugin>

	constructor(config: SourceTransformerConfig) {
		const { build, contents, loader, path, plugins } = config
		this.build = build
		this.loader = loader
		this.path = path
		this.contents = contents
		this.plugins = plugins ?? []
	}

	async getDeps(options?: Partial<SourceTransformer_getDepsConfig>): Promise<Array<SourceDependency>> {
		const
			{ update } = { ...defaultSourceTransformer_getDepsConfig, ...options },
			{ contents: original_contents } = this,
			dependencies = await this.setDeps({})
		// the `setDeps` method always replaced the source code with the transpiled code, so we must revert that change below.
		if (!update) { this.contents = original_contents }
		return dependencies
	}

	async setDeps(renameMap: RenameMap): Promise<Array<SourceDependency>> {
		const
			{ build, contents, loader, path, plugins } = this,
			depsAccumulator: Array<SourceDependency> = [],
			outdir_name = "vfs-dist"

		const result = await build({
			stdin: {
				contents: contents,
				loader: loader,
				sourcefile: path,
			},
			plugins: [dependencyTransformerPlugin({ depsAccumulator, renameMap }), ...plugins],
			outdir: `./${outdir_name}/`,
			write: false,
			bundle: true,
			format: "esm",
			logLevel: "error",
		})

		const transformed_code = result.outputFiles.find((output) => {
			const { basename, dirname } = parseFilepathInfo(output.path)
			return basename === "stdin" && dirname === outdir_name
		})
		if (!transformed_code) { throw new Error("failed to find the input file to update the source with.") }
		this.contents = transformed_code.text

		return depsAccumulator
	}
}

interface DependencyTransformerPluginSetupConfig {
	depsAccumulator: Array<SourceDependency>
	renameMap?: RenameMap
}

const dependencyTransformerPluginSetup = (config: DependencyTransformerPluginSetupConfig): EsbuildTypes.Plugin["setup"] => {
	const { renameMap = {}, depsAccumulator } = config

	return async (build: EsbuildTypes.PluginBuild): Promise<void> => {
		const ALREADY_ENCOUNTERED = Symbol("entity already encountered")

		build.onResolve({ filter: /.*/ }, async (args) => {
			const
				{ path, pluginData = {}, ...rest_args } = args,
				{ kind, with: withArg } = rest_args
			// ignore entry points and resources that have already been encountered before. 
			if (kind === "entry-point") { return undefined }
			if (pluginData[ALREADY_ENCOUNTERED] === true) { return undefined }
			// before recording the dependency, let other plugins resolve this resource first.
			const
				{ path: plugin_resolved_path } = await build.resolve(path, { ...rest_args, pluginData: { ...pluginData, [ALREADY_ENCOUNTERED]: true } }),
				resolved_path = plugin_resolved_path ? plugin_resolved_path : path,
				finalized_path = resolved_path in renameMap ? renameMap[resolved_path] : resolved_path
			// now, if the `finalized_path` is falsey (possibly due to the `renameMap`), then this import resource is supposed to be deleted.
			// to delete this import, we will pass it on to a custom loader (via namespace), and that loader will set the file's contents to an empty string.
			if (!finalized_path) { return { path: resolved_path, namespace: "delete-import" } }
			depsAccumulator.push({ kind, path: finalized_path, with: withArg })
			return { path: finalized_path, external: true }
		})

		build.onLoad({ filter: /.*/, namespace: "delete-import" }, async (args) => {
			return { contents: "", loader: "empty" }
		})
	}
}

const dependencyTransformerPlugin = (config: DependencyTransformerPluginSetupConfig): EsbuildTypes.Plugin => {
	return { name: "deps-transformer", setup: dependencyTransformerPluginSetup(config) }
}
