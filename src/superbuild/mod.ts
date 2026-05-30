/** a wrapper over esbuild to provide an `onTransform` feature on top of esbuild,
 * in order to make custom loaders (when returning from `onLoad`) possible.
 *
 * see this github issue on esbuild that initially proposed such an api:
 * [issues#647](https://github.com/evanw/esbuild/issues/647)
 *
 * @module
*/

import { array_isEmpty, isArray, isString, type MaybePromise } from "../deps.ts"
import type { EsbuildBuild, EsbuildBuildOptions, EsbuildBuildResult, EsbuildOnEndResult, EsbuildOnStartResult, EsbuildPlugin, EsbuildPluginBuild, EsbuildResolveOptions, EsbuildResolveResult, OnLoadCallback, OnLoadOptions, OnLoadResult, OnResolveCallback, OnResolveOptions } from "../esbuild/strongtypes.ts"
import type { EsbuildPluginBuildCompatible } from "../esbuild/weaktypes.ts"
import type { ChangeReturnType, GenericOnLoadResult, OnTransformCallback, OnTransformOptions, SuperBuildPlugin, SuperBuildPluginBuild } from "./typedefs.ts"


interface OnTransformHandler {
	filter: RegExp
	namespace?: string
	loader?: string
	callback: OnTransformCallback<OnLoadResult>
}

/* the reason why as shared context is necessary is because esbuild creates a new `EsbuildPluginBuild` object for each plugin setup, inididually.
 * in addition to the fact that it clones the original array of plugins, so that mutations to it cannot occur after the process of initialization has begin.
 * see this: "https://github.com/evanw/esbuild/blob/v0.28.0/lib/shared/common.ts#L1218".
*/
export class SPluginBuildContext {
	/** this is for cleaning up purposes */
	protected childSPluginBuilds: SPluginBuild[] = []

	public onTransformHandlers: OnTransformHandler[] = []
	public buildOptions: EsbuildBuildOptions

	constructor(build_options: EsbuildBuildOptions) {
		const ctx = this
		const original_plugins = build_options.plugins
		build_options.plugins = original_plugins?.map((plugin) => ctx.wrapPlugin(plugin))
		this.buildOptions = build_options
	}

	protected wrapPlugin(plugin: SuperBuildPlugin<EsbuildPlugin>): EsbuildPlugin {
		const ctx = this
		return {
			name: plugin.name,
			setup(base_plugin_build) {
				const super_plugin_build = new SPluginBuild(ctx, base_plugin_build)
				ctx.childSPluginBuilds.push(super_plugin_build)
				return plugin.setup(super_plugin_build)
			}
		}
	}

	public execute(esbuild_build_fn: EsbuildBuild): Promise<EsbuildBuildResult<EsbuildBuildOptions>> {
		return esbuild_build_fn(this.buildOptions)
	}

	/** clean up the memory occupied by this object, as its children (the wrapped plugins) hold a reference to it.
	 *
	 * TODO: it seems that I should revise my javascript,
	 * because I recall that most GC are able to clean up two objects referencing one another,
	 * so long as both objects go out of scope. still this might be useful for simple ref-counted GCs (such as quickjs).
	*/
	public destroy() {
		for (const super_plugin_build of this.childSPluginBuilds) {
			// @ts-ignore: hey! that's not legal... IN AMERICA! - bandit kieth, the canadian.
			delete super_plugin_build.ctx
		}
		this.childSPluginBuilds = []
	}
}

export class SPluginBuild implements SuperBuildPluginBuild<EsbuildPluginBuild> {
	protected ctx: SPluginBuildContext
	protected basePluginBuild: EsbuildPluginBuild

	public initialOptions: EsbuildBuildOptions
	public readonly esbuild: EsbuildPluginBuild["esbuild"]

	constructor(ctx: SPluginBuildContext, base_plugin_build: EsbuildPluginBuildCompatible) {
		this.ctx = ctx
		this.basePluginBuild = base_plugin_build
		this.initialOptions = base_plugin_build.initialOptions
		// TODO: `esbuild.build` and `esbuild.buildSync` should always initialize a new `sbuild`.
		this.esbuild = base_plugin_build.esbuild
	}

	public resolve(path: string, options?: EsbuildResolveOptions): Promise<EsbuildResolveResult> {
		return this.basePluginBuild.resolve(path, options)
	}

	public onStart(callback: () => MaybePromise<EsbuildOnStartResult | null | void>): void {
		return this.basePluginBuild.onStart(callback)
	}

	public onEnd(callback: (result: EsbuildBuildResult) => MaybePromise<EsbuildOnEndResult | null | void>): void {
		return this.basePluginBuild.onEnd(callback)
	}

	public onResolve(options: OnResolveOptions, callback: OnResolveCallback): void {
		return this.basePluginBuild.onResolve(options, callback)
	}

	public onLoad(options: OnLoadOptions, callback: ChangeReturnType<OnLoadCallback, MaybePromise<GenericOnLoadResult | null | undefined>>): void {
		const onTransformHandlers = this.ctx.onTransformHandlers
		const new_callback: OnLoadCallback = async (args) => {
			const
				{ namespace, path, suffix, with: withAttrs } = args,
				result = await callback(args),
				loader = result?.loader
			if (!isString(result?.contents) || !loader) { return }

			for (const handler of onTransformHandlers) {
				const { filter, namespace: handler_ns, loader: handler_loader } = handler
				if (
					filter.test(path)
					&& (handler_ns ? (handler_ns === namespace) : true)
					&& (handler_loader ? handler_loader === loader : true)
				) {
					const
						{ contents, errors, pluginData, pluginName, resolveDir, warnings = [], watchDirs, watchFiles } = result,
						transform_result = await handler.callback({ contents, loader, namespace, path, pluginData, suffix, with: withAttrs })
					// TODO: `watchDirs` and `watchFiles` should not be a part of `transform_result`.
					// we should ideally return only the `result`'s `watchDirs` and `watchFiles` to the true underlying `OnLoadResult`.
					// as for `warnings`, we should merge the one from the `result` with the ones coming from `transform_result`, before handing them over to esbuild.

					// if any error occurs during the plugin's `onLoad` callback, we should halt the build altogether by passing esbuild the error early.
					// also, since generic `loader`s are not permitted by esbuild, so we'll use `as any` to bypass the type error, since the build has failed anyway.
					if (isArray(errors) && !array_isEmpty(errors)) { return result as any }
					// if the transformation did not generate any result (i.e. void) or generated no `content`, then we shall move to testing the next transformation handler.
					if (!isString(transform_result?.contents) || !transform_result.loader) { continue }
					transform_result.warnings = [...warnings, ...(transform_result.warnings ?? [])]
					// transform_result.pluginName = pluginName
					transform_result.resolveDir = resolveDir
					transform_result.watchDirs = watchDirs
					transform_result.watchFiles = watchFiles
					return transform_result
				}
			}

			// at this point, we've already tried all available transformation handlers, but none produced a viable result,
			// hence we shall return the original result directly to esbuild.
			return result as any
		}
		return this.basePluginBuild.onLoad(options, new_callback)
	}

	public onDispose(callback: () => void): void {
		return this.basePluginBuild.onDispose(callback)
	}

	public onTransform(options: OnTransformOptions, callback: OnTransformCallback<OnLoadResult>): void {
		const { filter, namespace, loader } = options
		this.ctx.onTransformHandlers.push({ filter, namespace, loader, callback })
	}
}

export const createSuperBuild = <OPT, RET>(base_esbuild: (build_options: OPT) => Promise<RET>): typeof base_esbuild => {
	return async (options: OPT): Promise<RET> => {
		const ctx = new SPluginBuildContext(options as EsbuildBuildOptions)
		return ctx.execute(base_esbuild as any) as any
	}
}

// the following does not work (`esbuild.build`'s types get stripped away), even I feel like it should've worked.
// the function right above preserves esbuild's build option types, but it does not integrate our `onTransform` method into the `PluginBuild` object.

// type MutateFirstArg<FN extends (arg1: any) => any> =
// 	FN extends (arg1: infer ARG_1 extends { plugins?: EsbuildPluginCompatible[] }) => infer RET
// 	? (arg1: SuperBuildOptions<ARG_1>) => RET
// 	: FN

// export const createSuperBuild = <OPT, RET>(base_esbuild: (build_options: OPT) => Promise<RET>): MutateFirstArg<typeof base_esbuild> => {
// 	return (async (options: OPT) => {
// 		const ctx = new SPluginBuildContext(options as EsbuildBuildOptions)
// 		return ctx.execute(base_esbuild as any)
// 	}) as any
// }
