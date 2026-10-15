import Fs from 'node:fs'
import Path from 'node:path'
import Crypto from 'node:crypto'
import C from './util/common.js'
import { fetch } from './util/fetch.js'
import * as Tar from 'tar'

const commonHeaders = {
	"Accept": 'application/vnd.github+json',
	"Authorization": `Bearer ${process.env.GITHUB_TOKEN}`,
	'User-Agent': `${C.repo}@${C.version}`,
}

let response

getRelease: {
	console.log("get release", C.version)

	try {
		response = await fetch(
			`https://api.github.com/repos/${C.owner}/${C.repo}/releases/tags/v${C.version}`,
			{ headers: commonHeaders },
		)
		console.log("release exists", C.version)
		break getRelease
	} catch (error) {
		console.log(error.message)
	}

	console.log("create release", C.version)

	response = await fetch(
		`https://api.github.com/repos/${C.owner}/${C.repo}/releases`,
		{
			method: 'POST',
			headers: commonHeaders,
			body: JSON.stringify({
				tag_name: `v${C.version}`,
				name: `v${C.version}`,
				prerelease: C.isPrerelease,
				make_latest: `${!C.isPrerelease}`,
			}),
		},
	)
}
const releaseId = (await response.json()).id


async function upload (name, buffer, contentType) {
	response = await fetch(
		`https://api.github.com/repos/${C.owner}/${C.repo}/releases/${releaseId}/assets?per_page=100`,
		{ headers: commonHeaders },
	)
	const list = await response.json()
	const asset = list.find((x) => x.name === name)
	if (asset) {
		console.log("delete asset", name)
		await fetch(
			`https://api.github.com/repos/${C.owner}/${C.repo}/releases/assets/${asset.id}`,
			{ method: 'DELETE', headers: commonHeaders },
		)
	}
	console.log("upload", name)
	await fetch(
		`https://uploads.github.com/repos/${C.owner}/${C.repo}/releases/${releaseId}/assets?name=${name}`,
		{
			method: 'POST',
			headers: { ...commonHeaders, 'Content-Type': contentType },
			body: buffer,
		},
	)
}

// each archive goes up with a <name>.sha256 beside it ("<hash>  <name>", sha256sum -c format)
async function uploadArchive (name, cwd, entries) {
	const file = Path.join(C.dir.publish, name)
	await Tar.create({ gzip: true, file, cwd }, entries)
	const buffer = await Fs.promises.readFile(file)
	const hash = Crypto.createHash('sha256').update(buffer).digest('hex')
	await upload(name, buffer, 'application/gzip')
	await upload(`${name}.sha256`, Buffer.from(`${hash}  ${name}\n`), 'text/plain')
}

await Fs.promises.rm(C.dir.publish, { recursive: true }).catch(() => {})
await Fs.promises.mkdir(C.dir.publish, { recursive: true })

console.log("create archive", C.assetName)
await uploadArchive(C.assetName, C.dir.dist, await Fs.promises.readdir(C.dir.dist))

// ANGLE on its own (macOS, Windows), for C programs that link it directly:
// include/ (EGL, GLES2, GLES3, KHR) and lib/ (the dylibs, or the DLLs with
// their import libraries)
if (Fs.existsSync(Path.join(C.dir.angle, 'lib')) && Fs.existsSync(Path.join(C.dir.angle, 'include'))) {
	await uploadArchive(C.angleAssetName, C.dir.angle, [ 'include', 'lib' ])
}
