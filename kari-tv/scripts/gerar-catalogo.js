// Prepara o que o aplicativo leva embutido: a lista de canais e as bibliotecas de vídeo.
const fs = require('node:fs')
const path = require('node:path')
const { montarCatalogo, baixarTabelas } = require('../src/catalogo')

const raiz = path.join(__dirname, '..')
const pastaStreams = path.join(raiz, '..', 'streams')

const BIBLIOTECAS = {
  'hls.min.js': 'hls.js/dist/hls.min.js',
  'mpegts.js': 'mpegts.js/dist/mpegts.js',
  'dash.all.min.js': 'dashjs/dist/modern/umd/dash.all.min.js',
  'bricolage.woff2':
    '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2'
}

async function main() {
  fs.mkdirSync(path.join(raiz, 'ui', 'libs'), { recursive: true })
  for (const [destino, origem] of Object.entries(BIBLIOTECAS)) {
    fs.copyFileSync(path.join(raiz, 'node_modules', origem), path.join(raiz, 'ui', 'libs', destino))
  }

  const playlists = {}
  for (const nome of fs.readdirSync(pastaStreams)) {
    if (nome.endsWith('.m3u')) playlists[nome] = fs.readFileSync(path.join(pastaStreams, nome), 'utf8')
  }
  const catalogo = montarCatalogo(playlists, await baixarTabelas(fetch))
  fs.mkdirSync(path.join(raiz, 'dados'), { recursive: true })
  fs.writeFileSync(path.join(raiz, 'dados', 'catalogo.json'), JSON.stringify(catalogo))

  const fontes = catalogo.canais.reduce((n, c) => n + c.fontes.length, 0)
  const brasil = catalogo.canais.filter(c => c.pais === 'BR').length
  console.log(`${catalogo.canais.length} canais (${brasil} do Brasil), ${fontes} fontes`)
}

main()
