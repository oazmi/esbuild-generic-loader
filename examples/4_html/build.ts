import { denoPlugins } from "jsr:@oazmi/esbuild-plugin-deno@0.4.0"
import { ensureDir, identifyCurrentRuntime, removeEntry } from "jsr:@oazmi/kitchensink@0.9.13/crossenv"
import esbuild from "npm:esbuild@^0.25.0"
import { ensureFileUrlIsLocalPath, resolveAsUrl } from "../../src2/deps.ts"
import { writeOutputFiles } from "../../src2/fs.ts"
import { genericLoaderFactory } from "../../src2/funcdefs.ts"


const
	dryrun = false,
	this_dir_path = resolveAsUrl("./", import.meta.url),
	html_file_path = resolveAsUrl("./input/index.html", this_dir_path),
	outdir = "./output/dist/"

const html_src_regex = /src\s*\=\s*\"(?<link>.*?)\"/g
const template_key_wrapper_fn = (key: string) => ("\\\{" + key + "\\\}")

const results = await esbuild.build({
	absWorkingDir: ensureFileUrlIsLocalPath(this_dir_path),
	format: "esm",
	target: "esnext",
	platform: "browser",
	entryPoints: [ensureFileUrlIsLocalPath(html_file_path)],
	minify: true,
	outdir: outdir,
	splitting: true,
	bundle: true,
	write: false,
	metafile: true,
	assetNames: "assets/[name]-[hash]",
	chunkNames: "[ext]/[name]-[hash]",
	plugins: [...denoPlugins({ log: true }), {
		name: "html-plugin",
		setup(build) {
			const onGenericLoad = genericLoaderFactory(build)

			onGenericLoad({ filter: /\.html$/ }, async (args) => {
				const
					{ path, pluginData } = args,
					contents = await (await fetch(resolveAsUrl(path, this_dir_path))).text(),
					import_id_and_path_map = new Map<string, string>(),
					templated_content = contents.replaceAll(html_src_regex, (full_match, group1, offset, full_string, groups) => {
						const
							unique_id = crypto.randomUUID(),
							path_link = groups.link as string
						import_id_and_path_map.set(unique_id, path_link)
						return `src="${template_key_wrapper_fn(unique_id)}"`
					})

				const onDepsResolved = (deps: string[]): string => {
					let contents = templated_content
					import_id_and_path_map.entries().forEach(([unique_id, original_path_link], index) => {
						const
							bundled_path = deps[index],
							templated_key = template_key_wrapper_fn(unique_id)
						contents = contents.replaceAll(templated_key, bundled_path)
					})
					return contents
				}

				return {
					pluginData,
					deps: [...import_id_and_path_map.values()],
					onDepsResolved,
					rename: (relative_output_path) => {
						return relative_output_path.replace(/\.js$/, ".html")
					},
				}
			})
		}
	}],
})

const abs_output_dir = ensureFileUrlIsLocalPath(resolveAsUrl(outdir, this_dir_path))
console.log(`clearing out the output directory: "${abs_output_dir}"`)
if (!dryrun) {
	await removeEntry(identifyCurrentRuntime(), abs_output_dir, { isDirectory: true, recursive: true })
	await ensureDir(identifyCurrentRuntime(), abs_output_dir)
}
await writeOutputFiles(results.outputFiles, {
	dir: abs_output_dir,
	log: "verbose",
	dryrun,
})
