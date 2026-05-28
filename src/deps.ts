export type * as esbuild from "@oazmi/esbuild-types"
export { array_isEmpty, console_log, json_parse, json_stringify, math_min, noop, object_entries, object_fromEntries, object_keys, object_values, promise_all } from "@oazmi/kitchensink/alias"
export { rangeArray, zipArrays, zipIteratorsMapperFactory } from "@oazmi/kitchensink/array1d"
export { ensureFile, getRuntime, getRuntimeCwd, identifyCurrentRuntime, readFile, RUNTIME, writeFile, writeTextFile, type WriteFileConfig } from "@oazmi/kitchensink/crossenv"
export { ensureEndSlash, ensureFileUrlIsLocalPath, getUriScheme, joinPaths, parseFilepathInfo, pathToPosixPath, relativePath, resolveAsUrl, resolvePathFactory } from "@oazmi/kitchensink/pathman"
export { escapeLiteralStringForRegex } from "@oazmi/kitchensink/stringman"
export { isArray, isString } from "@oazmi/kitchensink/struct"
export type { MaybePromise } from "@oazmi/kitchensink/typedefs"

/** flags used for minifying (or eliminating) debugging logs and asserts, when an intelligent bundler, such as `esbuild`, is used. */
export const enum DEBUG {
	META = 1,
	LOG = 0,
	ASSERT = 1,
	ERROR = 1,
	PRODUCTION = 1,
	MINIFY = 1,
}

/** this utility type lets makes your typescript LSP auto-suggest literals defined in the input generic type `T`,
 * while also permitting arbitrary strings to be used.
 *
 * TODO: add this utility type to kitchensink.
 *
 * @example
 * ```ts
 * type InstallationPath = AutoSuggestOrString<0 | undefined | "$CWD" | "C-DRIVE" | "$ROOT">
 *
 * const installProgram = async (installation_path: InstallationPath) => {
 * 	const abs_path = installation_path === undefined ? ""
 * 		: installation_path === "$CWD" ? Deno.cwd()   // LSP will suggest `0 | "$CWD" | "C-DRIVE" | "$ROOT"`.
 * 			: installation_path === "C-DRIVE" ? "C:/" // LSP will suggest `0 | "C-DRIVE" | "$ROOT"`.
 * 				: installation_path === "$ROOT" ? "/" // LSP will suggest `0 | "$ROOT"`.
 * 					: installation_path === 0 ? ""    // LSP will suggest `0`.
 * 						: installation_path satisfies string // `(string & {})` is still a valid string.
 * 	// perform installation
 * }
 *
 * await installProgram("$CWD")             // valid, and LSP will suggest the default options first.
 * await installProgram(undefined)          // valid.
 * await installProgram(0)                  // valid.
 * await installProgram("/etc/hello/world") // also valid.
 * ```
*/
export type AutoSuggestOrString<T> = T | (string & {})
