// SheetScan, dsalex1, https://github.com/dsalex1/sheetscan/tree/main/web/src
// AGPL-3.0, siehe COPYING. 17.12.2026: Module für Notenprofi gebündelt,
// Modellpfad und Cache angepasst, Parallelität begrenzt. Python unverändert.
// 18.12.2026: Sparmodus mit sequenziellem Modellstart.
// The three recognition networks on onnxruntime-web, behind the two calls the Python side
// needs (see py/ort_shim.py). Used inside the recognition worker where the browser has
// WebAssembly JSPI, and in a worker of its own (ort.worker.js) where it has not.
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/'
const MODELS = ['segnet', 'encoder', 'decoder']

let ort
const sessions = {}
const kept = new Map() // outputs which stay here: the decoder's cache, fed back in each step

/** Fetch with byte progress, kept in the Cache API so that it downloads once. */
export async function cached(url, onBytes = () => {}) {
  const cache = await caches.open('notenprofi-omr-v1')
  let res = await cache.match(url)
  if (!res) {
    res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    const total = +res.headers.get('content-length') || 0
    const reader = res.body.getReader()
    const chunks = []
    for (let got = 0; ;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      onBytes((got += value.length), total)
    }
    const blob = new Blob(chunks)
    chunks.length=0
    await cache.put(url, new Response(blob))
    return blob.arrayBuffer()
  }
  return res.arrayBuffer()
}

/** Download the models from `base` and start them. onProgress(bytes done, bytes in all). */
export async function load(base, onProgress) {
  ort = await import(/* @vite-ignore */ ORT + 'ort.wasm.min.mjs')
  ort.env.wasm.wasmPaths = ORT
  const compact = self.name === 'np-compact'
  ort.env.wasm.numThreads = !compact && typeof SharedArrayBuffer === 'function' ? Math.min(navigator.hardwareConcurrency || 2, 4) : 1
  const progress = {}
  const init = async name => {
    const bytes = await cached(`${base}models/${name}.onnx`, (got, total) => {
      progress[name] = [got, total]
      const sum = (i) => Object.values(progress).reduce((s, p) => s + p[i], 0)
      onProgress(sum(0), sum(1))
    })
    // WASM with threads; the WebGPU provider was tried and stalled while starting.
    sessions[name] = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] })
  }
  if(compact){for(const name of MODELS) await init(name)}
  else await Promise.all(MODELS.map(init))
}

const session = (path) => sessions[MODELS.find((name) => path.includes(name))]

/** Input and output names of the model stored at `path` (as homr names its files). */
export const names = (path) => ({ inputs: session(path).inputNames, outputs: session(path).outputNames })

/**
 * Run a model. feeds: {input: {type, dims, data} | {keep: name of an output kept earlier}}.
 * Returns {output: {type, dims, data}} for the wanted outputs, except "cache_out…" ones,
 * which are kept here under their name.
 */
export async function run(path, feeds, wanted) {
  const inputs = {}
  for (const [name, feed] of Object.entries(feeds))
    inputs[name] = feed.keep ? kept.get(`${path}/${feed.keep}`) : new ort.Tensor(feed.type, feed.data, feed.dims)
  const results = await session(path).run(inputs)
  const out = {}
  for (const name of wanted) {
    if (name.startsWith('cache_out')) kept.set(`${path}/${name}`, results[name])
    else out[name] = { type: results[name].type, dims: results[name].dims, data: results[name].data }
  }
  return out
}
