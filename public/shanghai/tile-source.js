const empty = new ArrayBuffer(0)
export function installLocalTiles(library, index, corrections = {}) {
  const cache = new Map()
  async function getPack(number) {
    if (cache.has(number)) {
      const hit = cache.get(number)
      cache.delete(number)
      cache.set(number, hit)
      return hit
    }
    const task = fetch(new URL('./data/packs/' + index.packs[number], import.meta.url)).then(r => {
      if (!r.ok) throw new Error('离线分包未能读取 ' + index.packs[number])
      return r.arrayBuffer()
    }).catch(error => {
      if (cache.get(number) === task) cache.delete(number)
      throw error
    })
    cache.set(number, task)
    while (cache.size > 60) cache.delete(cache.keys().next().value)
    return task
  }
  library.addProtocol('atlas', async request => {
    const key = request.url.replace(/^atlas:\/\//, '').split('?')[0]
    if(corrections[key]){
      const response=await fetch(new URL('./data/jiufang/'+corrections[key],import.meta.url))
      if(!response.ok)throw new Error('九街坊修订瓦片未能读取')
      const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      return {data}
    }
    const address = index.index[key]
    if (!address) return { data: empty.slice(0) }
    const [pack, start, size] = address
    const buffer = await getPack(pack)
    const body = new Blob([new Uint8Array(buffer, start, size)]).stream()
    const data = await new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    return { data }
  })
}
