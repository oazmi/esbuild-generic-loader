import esbuild from "npm:esbuild@^0.25.0"
import { resolveAsUrl } from "../../src/deps.ts"
import { SourceTransformer } from "../../src/source_transformer.ts"
import { denoPlugins } from "jsr:@oazmi/esbuild-plugin-deno@0.4.0"


const
	dryrun = false,
	this_dir_path = resolveAsUrl("./", import.meta.url),
	entry_file_path = resolveAsUrl("./input/nyaa.ts", this_dir_path),
	entry_file_content = await (await fetch(entry_file_path)).text(),
	outdir = "./output/dist/"

const s = new SourceTransformer({
	contents: entry_file_content,
	build: esbuild.build,
	loader: "ts",
	path: entry_file_path.href,
	plugins: [...denoPlugins()],
})

const deps = await s.getDeps()
console.log(deps)
await s.setDeps({
	"abcdefg": undefined,
})
console.log(s.contents)
