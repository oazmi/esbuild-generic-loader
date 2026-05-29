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
import type { ChangeReturnType, GenericOnLoadResult, OnTransformCallback, OnTransformOptions, SuperBuild, SuperBuildPlugin, SuperBuildPluginBuild } from "./typedefs.ts"


interface OnTransformHandler {
	pluginName: string,
	filter: RegExp
	namespace?: string
	loader?: string
	callback: OnTransformCallback<OnLoadResult>
}

export class SPluginBuild implements SuperBuildPluginBuild<EsbuildPluginBuild> {
	protected basePluginBuild: EsbuildPluginBuild
	protected onTransformHandlers: OnTransformHandler[] = []
	protected currentPluginName?: string = undefined

	public initialOptions: EsbuildBuildOptions
	public readonly esbuild: EsbuildPluginBuild["esbuild"]

	constructor(base_plugin_build: EsbuildPluginBuildCompatible) {
		this.basePluginBuild = base_plugin_build
		this.initialOptions = base_plugin_build.initialOptions
		// TODO: `esbuild.build` and `esbuild.buildSync` should always initialize a new `sbuild`.
		this.esbuild = base_plugin_build.esbuild
	}

	protected async initPlugin(plugin: SuperBuildPlugin<EsbuildPlugin>): Promise<void> {
		this.currentPluginName = plugin.name
		await plugin.setup(this)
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
		const
			onTransformHandlers = this.onTransformHandlers,
			currentPluginName = this.currentPluginName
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
					transform_result.pluginName = currentPluginName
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
		const
			{ filter, namespace, loader } = options,
			pluginName = this.currentPluginName!
		this.onTransformHandlers.push({ pluginName, filter, namespace, loader, callback })
	}
}

export const createSuperBuild = <Base_EsbuildBuild extends EsbuildBuild>(base_esbuild: Base_EsbuildBuild): SuperBuild<Base_EsbuildBuild> => {
	return base_esbuild as any
}
