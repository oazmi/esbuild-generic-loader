export type * as esbuild from "@oazmi/esbuild-types"
export { console_log, json_parse, json_stringify, math_min, noop, object_entries, object_fromEntries, object_keys, object_values, promise_all } from "@oazmi/kitchensink/alias"
export { rangeArray, zipArrays, zipIteratorsMapperFactory } from "@oazmi/kitchensink/array1d"
export { ensureFile, getRuntime, getRuntimeCwd, identifyCurrentRuntime, readFile, RUNTIME, writeFile, writeTextFile, type WriteFileConfig } from "@oazmi/kitchensink/crossenv"
export { ensureEndSlash, ensureFileUrlIsLocalPath, getUriScheme, joinPaths, parseFilepathInfo, pathToPosixPath, relativePath, resolveAsUrl, resolvePathFactory } from "@oazmi/kitchensink/pathman"
export { escapeLiteralStringForRegex } from "@oazmi/kitchensink/stringman"
export { isArray, isString } from "@oazmi/kitchensink/struct"

/** flags used for minifying (or eliminating) debugging logs and asserts, when an intelligent bundler, such as `esbuild`, is used. */
export const enum DEBUG {
	META = 1,
	LOG = 0,
	ASSERT = 1,
	ERROR = 1,
	PRODUCTION = 1,
	MINIFY = 1,
}
