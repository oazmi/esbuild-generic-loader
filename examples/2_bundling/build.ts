import { denoPlugins } from "jsr:@oazmi/esbuild-plugin-deno@0.4.0"
import { ensureDir, identifyCurrentRuntime, removeEntry } from "jsr:@oazmi/kitchensink@0.9.13/crossenv"
import esbuild from "npm:esbuild@^0.25.0"
import { ensureFileUrlIsLocalPath, resolveAsUrl } from "../../src/deps.ts"
import { writeOutputFiles } from "../../src/fs.ts"


const
	dryrun = false,
	this_dir_path = resolveAsUrl("./", import.meta.url),
	entry_file_path = resolveAsUrl("./input/nyaa.ts", this_dir_path),
	entry_file_content = await (await fetch(entry_file_path)).text(),
	outdir = "./output/dist/"

if (!dryrun) {
	await removeEntry(
		identifyCurrentRuntime(),
		resolveAsUrl(outdir, this_dir_path),
		{ isDirectory: true, recursive: true },
	)
}

const results = await esbuild.build({
	absWorkingDir: ensureFileUrlIsLocalPath(this_dir_path),
	format: "esm",
	target: "esnext",
	platform: "browser",
	stdin: {
		contents: entry_file_content,
		loader: "ts",
		resolveDir: ensureFileUrlIsLocalPath(resolveAsUrl("./", entry_file_path)),
		sourcefile: ensureFileUrlIsLocalPath(entry_file_path),
	},
	minify: true,
	outdir: outdir,
	splitting: true,
	bundle: true,
	write: true,
	assetNames: "assets/[name]-[hash]",
	chunkNames: "[ext]/[name]-[hash]",
	plugins: [{
		name: "oazmi-renamer",
		setup(build) {
			build.onResolve({ filter: /^nyaa/ }, async (args) => {
				const { importer, kind, path } = args
				if (kind === "entry-point") { return undefined }
				return {
					path: path.replace("nyaa", "MEOW"),
					external: true,
				}
			})
		}
	}],
})


// const abs_output_dir = ensureFileUrlIsLocalPath(resolveAsUrl("./output/dist/", this_dir_path))
// console.log(`clearing out the output directory: "${abs_output_dir}"`)
// if (!dryrun) {
// 	await removeEntry(identifyCurrentRuntime(), abs_output_dir, { isDirectory: false, recursive: true })
// 	await ensureDir(identifyCurrentRuntime(), abs_output_dir)
// }
