/** a wrapper over esbuild to provide an `onTransform` feature on top of esbuild,
 * in order to make custom loaders (when returning from `onLoad`) possible.
 *
 * see this github issue on esbuild that initially proposed such an api:
 * [issues#647](https://github.com/evanw/esbuild/issues/647)
 *
 * @module
*/

import type { MaybePromise } from "../deps.ts"
import type { EsbuildBuild, EsbuildBuildOptions, EsbuildBuildResult, EsbuildOnEndResult, EsbuildOnStartResult, EsbuildPluginBuild, EsbuildResolveOptions, EsbuildResolveResult, OnLoadCallback, OnLoadOptions, OnLoadResult, OnResolveCallback, OnResolveOptions } from "../esbuild/strongtypes.ts"
import type { EsbuildPluginBuildCompatible } from "../esbuild/weaktypes.ts"
import type { ChangeReturnType, GenericOnLoadResult, OnTransformCallback, OnTransformOptions, SuperBuild, SuperBuildPluginBuild } from "./typedefs.ts"


export class SPluginBuild implements SuperBuildPluginBuild<EsbuildPluginBuild> {
	#base_plugin_build: EsbuildPluginBuild
	public initialOptions: EsbuildBuildOptions
	public readonly esbuild: EsbuildPluginBuild["esbuild"]

	constructor(base_plugin_build: EsbuildPluginBuildCompatible) {
		this.#base_plugin_build = base_plugin_build
		this.initialOptions = base_plugin_build.initialOptions
		// TODO: `esbuild.build` and `esbuild.buildSync` should always initialize a new `sbuild`.
		this.esbuild = base_plugin_build.esbuild
	}
	resolve(path: string, options?: EsbuildResolveOptions): Promise<EsbuildResolveResult> {
		return this.#base_plugin_build.resolve(path, options)
	}

	onStart(callback: () => MaybePromise<EsbuildOnStartResult | null | void>): void {
		return this.#base_plugin_build.onStart(callback)
	}

	onEnd(callback: (result: EsbuildBuildResult) => MaybePromise<EsbuildOnEndResult | null | void>): void {
		return this.#base_plugin_build.onEnd(callback)
	}

	onResolve(options: OnResolveOptions, callback: OnResolveCallback): void {
		return this.#base_plugin_build.onResolve(options, callback)
	}

	onLoad(options: OnLoadOptions, callback: ChangeReturnType<OnLoadCallback, MaybePromise<GenericOnLoadResult | null | undefined>>): void {
		return this.#base_plugin_build.onLoad(options, callback)
	}

	onDispose(callback: () => void): void {
		return this.#base_plugin_build.onDispose(callback)
	}

	onTransform(options: OnTransformOptions, callback: OnTransformCallback<OnLoadResult>): void {

	}
}

export const createSuperBuild = <Base_EsbuildBuild extends EsbuildBuild>(base_esbuild: Base_EsbuildBuild): SuperBuild<Base_EsbuildBuild> => {
	return base_esbuild as any
}
