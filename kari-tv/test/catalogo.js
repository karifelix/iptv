const test = require('node:test')
const assert = require('node:assert/strict')
const { lerCsv, lerM3u, montarCatalogo } = require('../src/catalogo')

const tabelas = {
  channels:
    'id,name,alt_names,country,categories,is_nsfw\nA.br,"Canal, A",,BR,news;kids,FALSE\nB.br,B,,BR,,TRUE\nC.br,C,,BR,,FALSE\n',
  logos: 'channel,feed,in_use,url\nA.br,,TRUE,https://logo/a.png\nA.br,Rio,TRUE,https://logo/rio.png\n',
  feeds: 'channel,id,is_main\nA.br,SD,TRUE\nA.br,Rio,FALSE\n',
  blocklist: 'channel,reason\nC.br,dmca\n'
}

test('CSV com vírgula e aspas dentro do campo', () => {
  assert.deepEqual(lerCsv('a,b\n"x, ""y""",2\r\n'), [{ a: 'x, "y"', b: '2' }])
})

test('M3U: título, qualidade, avisos e cabeçalhos', () => {
  const [item] = lerM3u(
    '#EXTM3U\n#EXTINF:-1 tvg-id="A.br@SD",Notícias, Agora (720p) [Geo-blocked]\n#EXTVLCOPT:http-referrer=https://site/?a=1\n#EXTVLCOPT:http-user-agent=X=Y\nhttps://s/a.m3u8\n'
  )
  assert.equal(item.nome, 'Notícias, Agora')
  assert.equal(item.altura, 720)
  assert.equal(item.geo, true)
  assert.equal(item.referer, 'https://site/?a=1')
  assert.equal(item.agente, 'X=Y')
})

test('M3U: formatos que o aplicativo não toca ficam de fora sem afetar o próximo', () => {
  const itens = lerM3u('#EXTINF:-1,Um\nrtmp://s/a\n#EXTINF:-1,Dois\nhttp://s/b.mpd\n')
  assert.deepEqual(itens.map(i => i.nome), ['Dois'])
})

test('catálogo junta fontes do mesmo canal, separa regionais e respeita bloqueios', () => {
  const m3u = [
    ['A.br@SD', 'A (480p)', 'https://s/1.m3u8'],
    ['A.br@HD', 'A (1080p)', 'https://s/2.m3u8'],
    ['A.br@HD', 'A (2160p) [Geo-blocked]', 'https://s/3.m3u8'],
    ['A.br@Rio', 'A Rio', 'https://s/4.m3u8'],
    ['B.br@SD', 'B', 'https://s/5.m3u8'],
    ['C.br@SD', 'C', 'https://s/6.m3u8']
  ]
    .map(([id, nome, url]) => `#EXTINF:-1 tvg-id="${id}",${nome}\n${url}`)
    .join('\n')
  const { canais } = montarCatalogo({ 'br.m3u': m3u }, tabelas)
  assert.deepEqual(canais.map(c => c.id), ['A.br', 'A.br@Rio'])
  assert.deepEqual(canais[0].fontes.map(f => f.altura), [1080, 480, 2160])
  assert.deepEqual(canais[0].categorias, ['news', 'kids'])
  assert.equal(canais[1].logo, 'https://logo/rio.png')
})
