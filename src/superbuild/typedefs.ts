/** contains a circus of ill-defined types to make the {@link SuperBuild} type possible,
 * while maintaining compatibility with any version of esbuild.
 *
 * @module
*/

import type { AutoSuggestOrString, MaybePromise } from "../deps.ts"
import type { EsbuildBuildOptions, EsbuildLoaderType, OnLoadArgs, OnLoadCallback, OnLoadOptions, OnLoadResult } from "../esbuild/strongtypes.ts"
import type { EsbuildPluginBuildCompatible, EsbuildPluginCompatible } from "../esbuild/weaktypes.ts"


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
	/** value = path of imported content. only include paths that are supposed to be bundled by esbuild. TODO: cleanup. */
	imports?: { [unique_key: string]: string }
}

export type OnTransformCallback<Base_OnLoadResult extends OnLoadResult> = (args: OnTransformArgs) => MaybePromise<OnTransformResult<Base_OnLoadResult> | null | undefined>

export type ChangeReturnType<FN extends (...args: any[]) => any, RET> =
	FN extends (...args: infer ARGS) => any
	? (...args: ARGS) => RET
	: never

type GetFirstArg<FN extends (...args: any[]) => any> =
	FN extends (arg1: infer ARG_1, ...rest: any[]) => any
	? ARG_1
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

export type SuperBuildPluginBuild<Base_PluginBuild extends EsbuildPluginBuildCompatible> = Omit<Base_PluginBuild, "onLoad"> & {
	onLoad: ChangeSecondArg<
		Base_PluginBuild["onLoad"],
		ChangeReturnType<OnLoadCallback, MaybePromise<GenericOnLoadResult | null | undefined>>
	>

	onTransform: (
		options: OnTransformOptions,
		callback: OnTransformCallback<
			AwaitedNonNullableReturnType<GetSecondArg<Base_PluginBuild["onLoad"]>>
		>,
	) => void
}

export type SuperBuildPlugin<Base_EsbuildPlugin extends EsbuildPluginCompatible> = Omit<Base_EsbuildPlugin, "setup"> & {
	setup(build: SuperBuildPluginBuild<
		GetFirstArg<Base_EsbuildPlugin["setup"]>
	>): MaybePromise<void>
}

export type SuperBuildOptions<Base_EsbuildBuildOptions extends { plugins?: EsbuildPluginCompatible[] }> = Omit<Base_EsbuildBuildOptions, "plugins"> & {
	plugins?: (SuperBuildPlugin<
		NonNullable<Base_EsbuildBuildOptions["plugins"]>[number]
	>)[]
}

export type SuperBuild<
	Base_EsbuildBuild extends (
		<OPT extends {
			plugins?: EsbuildPluginCompatible[]
		}>(build_options: OPT) => Promise<any>
	)
> = <
	Base_OPT extends GetFirstArg<Base_EsbuildBuild> = GetFirstArg<Base_EsbuildBuild>
>(options: SuperBuildOptions<Base_OPT> & {
	entryPoints: EsbuildBuildOptions["entryPoints"]
}) => ReturnType<Base_EsbuildBuild>
