import { getRuntimeCwd, identifyCurrentRuntime } from "jsr:@oazmi/kitchensink@0.9.14/crossenv"
import { ensureEndSlash, pathToPosixPath } from "jsr:@oazmi/kitchensink@0.9.14/pathman"


export type * as EsbuildTypes from "jsr:@oazmi/esbuild-types@0.25.0"
export { console_log, json_parse, json_stringify, math_min, noop, object_entries, object_fromEntries, object_keys, object_values, promise_all } from "jsr:@oazmi/kitchensink@0.9.14/alias"
export { rangeArray, zipArrays, zipIteratorsMapperFactory } from "jsr:@oazmi/kitchensink@0.9.14/array1d"
export { ensureFile, getRuntime, getRuntimeCwd, identifyCurrentRuntime, readFile, RUNTIME, writeFile, writeTextFile, type WriteFileConfig } from "jsr:@oazmi/kitchensink@0.9.14/crossenv"
export { memorize } from "jsr:@oazmi/kitchensink@0.9.14/lambda"
export { ensureEndSlash, ensureFileUrlIsLocalPath, ensureStartDotSlash, getUriScheme, joinPaths, parseFilepathInfo, pathToPosixPath, relativePath, resolveAsUrl, resolvePathFactory, trimStartDotSlashes } from "jsr:@oazmi/kitchensink@0.9.14/pathman"
export { escapeLiteralStringForRegex } from "jsr:@oazmi/kitchensink@0.9.14/stringman"
export { isArray, isString } from "jsr:@oazmi/kitchensink@0.9.14/struct"
export type { MaybePromise, Require } from "jsr:@oazmi/kitchensink@0.9.14/typedefs"

/** flags used for minifying (or eliminating) debugging logs and asserts, when an intelligent bundler, such as `esbuild`, is used. */
export const enum DEBUG {
	META = 1,
	LOG = 0,
	ASSERT = 1,
	ERROR = 1,
	PRODUCTION = 1,
	MINIFY = 1,
}

export const currentWorkingDir: string = /*@__PURE__*/ ensureEndSlash(pathToPosixPath(getRuntimeCwd(identifyCurrentRuntime(), true)))

export const
	textEncoder = new TextEncoder(),
	textDecoder = new TextDecoder()
