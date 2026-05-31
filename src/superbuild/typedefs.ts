/** contains a circus of brute-force types to make the {@link SuperBuildOf} type possible,
 * while maintaining compatibility with any version of esbuild.
 *
 * @module
*/

import type { AutoSuggestOrString, MaybePromise } from "../deps.ts"
import type { EsbuildBuildOptions, EsbuildBuildResult, EsbuildLoaderType, EsbuildPluginBuild, OnLoadArgs, OnLoadOptions, OnLoadResult } from "../esbuild/strongtypes.ts"


/** extracting the `esbuild.BuildOptions` of any `esbuild.build` function. */
type BuildOptionsOf<Base_EsbuildBuild> = Base_EsbuildBuild extends (options: infer OPT, ...args: any[]) => any ? OPT : never

/** extracting the esbuild-plugin type from any `esbuild.build` function. */
type PluginOf<Base_EsbuildBuild> = BuildOptionsOf<Base_EsbuildBuild> extends {
	plugins?: Array<infer Plugin> | undefined
} ? NonNullable<Plugin> : never

/** extracting the `PluginBuild` argument received by plugin's `setup` method, from any `esbuild.build` function. */
type PluginBuildOf<Base_EsbuildBuild> = PluginOf<Base_EsbuildBuild> extends {
	setup: (plugin_build: infer PluginBuild) => any
} ? PluginBuild : never

/** extracting the `PluginBuild["onLoad"]` function received by plugin's `setup` method, from any `esbuild.build` function. */
type OnloadOf<Base_EsbuildBuild> = PluginBuildOf<Base_EsbuildBuild> extends {
	onLoad: (options: infer OPT, callback: ((args: infer ARGS) => MaybePromise<infer RET>)) => void
} ? ((options: OPT, callback: ((args: ARGS) => MaybePromise<RET>)) => void) : never

/** extracting the return type of an `esbuild.build` function. */
export type BuildReturnOf<Base_EsbuildBuild> = Base_EsbuildBuild extends (...args: any[]) => infer RET ? RET : never

/** replacing the `setup` method of a plugin with our superbuild's version, while preserving everything else on the setup's argument's properties. */
type SuperPluginSetupOf<Base_Plugin, Super_PluginBuild> = Base_Plugin extends { setup: (build: any) => infer RET }
	? Omit<Base_Plugin, "setup"> & { setup: (build: Super_PluginBuild) => RET }
	: Base_Plugin

/** create a an overloaded `PluginBuild` version for the superbuild, given an input base `esbuild.build` function. */
export type SuperPluginBuildOf<Base_EsbuildBuild> = PluginBuildOf<Base_EsbuildBuild> & SuperPluginBuildExtensionsOf<Base_EsbuildBuild>

/** infer an `esbuild.build` function to create a plugin that use superbuild, instead of being just a plain `esbuild.Plugin`. */
export type SuperPluginOf<Base_EsbuildBuild> = SuperPluginSetupOf<PluginOf<Base_EsbuildBuild>, SuperPluginBuildOf<Base_EsbuildBuild>>

/** replace the `esbuild.BuildOptions`'s plugins with superbuild plugins. */
export type SuperBuildOptionsOf<Base_EsbuildBuild> = Omit<BuildOptionsOf<Base_EsbuildBuild>, "plugins"> & {
	plugins?: SuperPluginOf<Base_EsbuildBuild>[]
}

/** convert an `esbuild.build` function to become a superbuild function (that accepts superbuild-plugins). */
export type SuperBuildOf<
	Base_EsbuildBuild extends (...args: any[]) => any
> = (options: SuperBuildOptionsOf<Base_EsbuildBuild>) => BuildReturnOf<Base_EsbuildBuild>

//// superbuild extension definition ////

export interface OnTransformOptions extends OnLoadOptions {
	loader?: string
}

export interface OnTransformArgs extends OnLoadArgs {
	contents: string
	loader: string
}

export type GenericOnLoadResult<AvailableLoaders extends string = EsbuildLoaderType> = Omit<OnLoadResult, "loader"> & {
	/** arbitrary loaders permitted. TODO: cleanup. */
	loader?: AutoSuggestOrString<"// you may enter arbitrary string" | AvailableLoaders>
}

// arbitrary loaders not permitted in the result type of the transform.
export type OnTransformResult<Base_OnLoadResult extends OnLoadResult> = Base_OnLoadResult & {
	// TODO: in the future, turn the import `string` value-counterpart not be just a plain string, but an object containing other metadata,
	// such as any custom `with` argument that should be announced (so that it gets passed to the appropriate resolver),
	// or a change in namespace (iff it is feasible, otherwise don't), or the import `kind` argument.
	/** value = path of imported content. only include paths that are supposed to be bundled by esbuild. TODO: cleanup. */
	imports?: { [unique_key: string]: string }
}

export type OnTransformCallback<Base_OnLoadResult extends OnLoadResult> = (args: OnTransformArgs) => MaybePromise<OnTransformResult<Base_OnLoadResult> | null | undefined>

export type ChangeReturnType<FN extends (...args: any[]) => any, RET> =
	FN extends (...args: infer ARGS) => any
	? (...args: ARGS) => RET
	: never

type GetSecondArg<FN extends (...args: any[]) => any> =
	FN extends (arg1: any, arg2: infer ARG_2) => any
	? ARG_2
	: never

type ChangeSecondArg<FN extends (...args: any[]) => any, NEW_ARG_2> =
	FN extends (arg1: infer ARG_1, arg2: any) => infer RET
	? (arg1: ARG_1, arg2: NEW_ARG_2) => RET
	: FN

type AwaitedNonNullableReturnType<FN extends (...args: any) => any> = NonNullable<Awaited<ReturnType<FN>>>

interface SuperPluginBuildExtensionsOf<Base_EsbuildBuild> {
	onLoad: ChangeSecondArg<
		OnloadOf<Base_EsbuildBuild>,
		ChangeReturnType<
			GetSecondArg<OnloadOf<Base_EsbuildBuild>>,
			MaybePromise<GenericOnLoadResult | null | undefined>
		>
	>

	onTransform: (
		options: OnTransformOptions,
		callback: OnTransformCallback<
			AwaitedNonNullableReturnType<GetSecondArg<OnloadOf<Base_EsbuildBuild>>>
		>,
	) => void
}

//// tight superbuild definitions for internal classes ////

type SuperPluginBuildExtensions = SuperPluginBuildExtensionsOf<(build_options: EsbuildBuildOptions) => EsbuildBuildResult>

export type SuperPluginBuild = EsbuildPluginBuild & SuperPluginBuildExtensions

export interface SuperPlugin {
	name: string
	setup(build: SuperPluginBuild): MaybePromise<void>
}
