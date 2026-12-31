// Transforma as playlists da pasta /streams em um catálogo único de canais.
// Usado tanto na geração do instalador quanto na atualização dentro do aplicativo.
const zlib = require('node:zlib')

const REPOSITORIO = 'karifelix/iptv'
const RAMO = 'master'
const URL_PLAYLISTS = `https://codeload.github.com/${REPOSITORIO}/tar.gz/refs/heads/${RAMO}`
const URL_DADOS = 'https://raw.githubusercontent.com/iptv-org/database/master/data'
const TABELAS = ['channels', 'logos', 'feeds', 'blocklist']

// Feeds que só indicam a resolução, e não uma programação diferente.
const FEED_DE_QUALIDADE = /^(SD|HD|FHD|UHD|4K|8K)$/i

function lerCsv(texto) {
  const linhas = []
  let linha = []
  let campo = ''
  let entreAspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (entreAspas) {
      if (c !== '"') campo += c
      else if (texto[i + 1] === '"') {
        campo += '"'
        i++
      } else entreAspas = false
    } else if (c === '"') entreAspas = true
    else if (c === ',') {
      linha.push(campo)
      campo = ''
    } else if (c === '\n') {
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else if (c !== '\r') campo += c
  }
  if (campo || linha.length) {
    linha.push(campo)
    linhas.push(linha)
  }
  const colunas = linhas.shift() || []
  return linhas
    .filter(l => l.length === colunas.length)
    .map(l => Object.fromEntries(colunas.map((nome, i) => [nome, l[i]])))
}

function tipoDaFonte(url) {
  const caminho = url.split('?')[0].toLowerCase()
  if (caminho.endsWith('.mpd')) return 'dash'
  if (caminho.endsWith('.flv')) return 'flv'
  if (caminho.endsWith('.ts')) return 'mpegts'
  if (/\.(mp4|ogg|webm|mp3|aac)$/.test(caminho)) return 'arquivo'
  return 'hls'
}

function lerM3u(texto) {
  const itens = []
  let atual = null
  for (const bruta of texto.split('\n')) {
    const linha = bruta.trim()
    if (linha.startsWith('#EXTINF')) {
      const partes = linha.match(/^#EXTINF:\s*-?[\d.]+((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/)
      const titulo = partes ? partes[2].trim() : linha.slice(linha.lastIndexOf(',') + 1).trim()
      const id = linha.match(/tvg-id="([^"]*)"/)
      const altura = titulo.match(/\((\d{3,4})[pi]\)/)
      atual = {
        tvgId: id ? id[1] : '',
        nome: titulo
          .replace(/\s*\[[^\]]*\]/g, '')
          .replace(/\s*\(\d{3,4}[pi]\)/g, '')
          .trim(),
        altura: altura ? Number(altura[1]) : 0,
        geo: titulo.includes('[Geo-blocked]'),
        intermitente: titulo.includes('[Not 24/7]')
      }
    } else if (atual && linha.startsWith('#EXTVLCOPT:')) {
      const opcao = linha.slice('#EXTVLCOPT:'.length)
      const igual = opcao.indexOf('=')
      const valor = opcao.slice(igual + 1).trim()
      if (opcao.startsWith('http-referrer=')) atual.referer = valor
      if (opcao.startsWith('http-user-agent=')) atual.agente = valor
    } else if (atual && linha && !linha.startsWith('#')) {
      // rtmp, rtsp e srt não são reproduzidos pelo motor de vídeo do aplicativo.
      if (/^https?:\/\//i.test(linha)) itens.push({ ...atual, url: linha })
      atual = null
    }
  }
  return itens
}

function escolherLogos(logos) {
  const mapa = new Map()
  for (const logo of logos) {
    if (logo.in_use !== 'TRUE' || !/^https?:\/\//.test(logo.url)) continue
    const chave = logo.feed ? `${logo.channel}@${logo.feed}` : logo.channel
    if (!mapa.has(chave)) mapa.set(chave, logo.url)
  }
  return mapa
}

/**
 * @param {Record<string, string>} playlists nome do arquivo (ex.: "br.m3u") e conteúdo
 * @param {{channels: string, logos: string, feeds: string, blocklist: string}} tabelas CSVs
 */
function montarCatalogo(playlists, tabelas) {
  const canaisDb = new Map(lerCsv(tabelas.channels).map(c => [c.id, c]))
  const feedsPrincipais = new Set(
    lerCsv(tabelas.feeds)
      .filter(f => f.is_main === 'TRUE')
      .map(f => `${f.channel}@${f.id}`)
  )
  const bloqueados = new Set(lerCsv(tabelas.blocklist).map(b => b.channel))
  const logos = escolherLogos(lerCsv(tabelas.logos))
  const canais = new Map()

  for (const [arquivo, texto] of Object.entries(playlists)) {
    const paisDoArquivo = arquivo.slice(0, 2).toUpperCase()
    for (const item of lerM3u(texto)) {
      const [idCanal, feed = ''] = item.tvgId.split('@')
      const db = canaisDb.get(idCanal)
      if (bloqueados.has(idCanal) || (db && db.is_nsfw === 'TRUE')) continue

      const principal =
        !feed || FEED_DE_QUALIDADE.test(feed) || feedsPrincipais.has(`${idCanal}@${feed}`)
      const id = idCanal
        ? principal
          ? idCanal
          : `${idCanal}@${feed}`
        : `${paisDoArquivo}:${item.nome.toLowerCase()}`

      let canal = canais.get(id)
      if (!canal) {
        canal = {
          id,
          nome: item.nome || (db && db.name) || idCanal,
          pais: (db && db.country) || paisDoArquivo,
          categorias: db && db.categories ? db.categories.split(';') : [],
          logo: logos.get(`${idCanal}@${feed}`) || logos.get(idCanal) || '',
          fontes: []
        }
        if (db && db.alt_names) canal.outrosNomes = db.alt_names
        canais.set(id, canal)
      }
      if (canal.fontes.some(f => f.url === item.url)) continue
      const fonte = { url: item.url, tipo: tipoDaFonte(item.url), altura: item.altura }
      if (item.geo) fonte.geo = true
      if (item.intermitente) fonte.intermitente = true
      if (item.referer) fonte.referer = item.referer
      if (item.agente) fonte.agente = item.agente
      canal.fontes.push(fonte)
    }
  }

  const peso = f => (f.geo ? 2 : 0) + (f.intermitente ? 1 : 0)
  const lista = [...canais.values()]
  for (const canal of lista) {
    canal.fontes.sort((a, b) => peso(a) - peso(b) || b.altura - a.altura)
  }
  const ordem = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
  lista.sort((a, b) => ordem.compare(a.nome, b.nome))
  return { geradoEm: new Date().toISOString(), canais: lista }
}

// Lê do .tar.gz do GitHub só os arquivos streams/*.m3u.
function extrairPlaylists(targz) {
  const tar = zlib.gunzipSync(targz, { maxOutputLength: 500 * 1024 * 1024 })
  const playlists = {}
  for (let pos = 0; pos + 512 <= tar.length; ) {
    const nome = tar.toString('utf8', pos, pos + 100).replace(/\0.*$/s, '')
    if (!nome) break
    const tamanho = parseInt(tar.toString('ascii', pos + 124, pos + 136), 8) || 0
    const achado = nome.match(/^[^/]+\/streams\/([^/]+\.m3u)$/)
    if (achado) playlists[achado[1]] = tar.toString('utf8', pos + 512, pos + 512 + tamanho)
    pos += 512 + Math.ceil(tamanho / 512) * 512
  }
  return playlists
}

async function baixarTabelas(buscar) {
  const textos = await Promise.all(
    TABELAS.map(async nome => {
      const r = await buscar(`${URL_DADOS}/${nome}.csv`)
      if (!r.ok) throw new Error(`${nome}.csv: HTTP ${r.status}`)
      return r.text()
    })
  )
  return Object.fromEntries(TABELAS.map((nome, i) => [nome, textos[i]]))
}

async function baixarCatalogo(buscar) {
  const [resposta, tabelas] = await Promise.all([buscar(URL_PLAYLISTS), baixarTabelas(buscar)])
  if (!resposta.ok) throw new Error(`playlists: HTTP ${resposta.status}`)
  const playlists = extrairPlaylists(Buffer.from(await resposta.arrayBuffer()))
  const catalogo = montarCatalogo(playlists, tabelas)
  if (!catalogo.canais.length) throw new Error('A lista baixada veio vazia')
  return catalogo
}

module.exports = { lerCsv, lerM3u, montarCatalogo, extrairPlaylists, baixarTabelas, baixarCatalogo }
