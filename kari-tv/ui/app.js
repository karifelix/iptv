/* global Reprodutor */
const $ = id => document.getElementById(id)
const corpo = document.body
const video = $('video')
const lista = $('lista')
const trilho = $('trilho')

const ALTURA_LINHA = 64
const MAX_RECENTES = 40

const CATEGORIAS = {
  animation: 'Animação',
  auto: 'Automóveis',
  business: 'Negócios',
  classic: 'Clássicos',
  comedy: 'Comédia',
  cooking: 'Culinária',
  culture: 'Cultura',
  documentary: 'Documentários',
  education: 'Educação',
  entertainment: 'Entretenimento',
  family: 'Família',
  general: 'Variedades',
  interactive: 'Interativo',
  kids: 'Infantil',
  legislative: 'Legislativo',
  lifestyle: 'Estilo de vida',
  movies: 'Filmes',
  music: 'Música',
  news: 'Notícias',
  outdoor: 'Ar livre',
  public: 'Interesse público',
  relax: 'Relaxar',
  religious: 'Religiosos',
  science: 'Ciência',
  series: 'Séries',
  shop: 'Compras',
  sports: 'Esportes',
  travel: 'Viagem',
  weather: 'Clima'
}

const ordem = new Intl.Collator('pt-BR', { sensitivity: 'base' })
const nomesDePaises = new Intl.DisplayNames(['pt-BR'], { type: 'region' })

let canais = []
let porId = new Map()
let visiveis = []
let marcado = -1
let atual = null
let fonteAtual = 0
let fontesTentadas = new Set()
let relogioEstavel = null
let relogioParado = null
let relogioPreferencias = null
let atualizando = false
let emTelaCheia = false
const foraDoAr = new Set()
const logosQuebradas = new Set()

const prefs = {
  favoritos: [],
  recentes: [],
  aba: 'todos',
  pais: 'BR',
  categoria: '',
  volume: 0.8,
  mudo: false
}

const normalizar = texto =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function nomeDoPais(codigo) {
  try {
    return nomesDePaises.of(codigo === 'UK' ? 'GB' : codigo)
  } catch {
    return codigo
  }
}

function salvar() {
  clearTimeout(relogioPreferencias)
  relogioPreferencias = null
  window.kari.salvarPreferencias(prefs)
}

// O volume muda muitas vezes por segundo enquanto é arrastado.
function salvarLogo() {
  clearTimeout(relogioPreferencias)
  relogioPreferencias = setTimeout(salvar, 400)
}
window.addEventListener('beforeunload', () => relogioPreferencias && salvar())

function icone(nome) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const uso = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  uso.setAttribute('href', `#i-${nome}`)
  svg.append(uso)
  return svg
}

function trocarIcone(botao, nome, rotulo) {
  botao.replaceChildren(icone(nome))
  botao.title = rotulo
  botao.setAttribute('aria-label', rotulo.replace(/ \(.*\)$/, ''))
}

function criar(marca, classe, texto) {
  const elemento = document.createElement(marca)
  if (classe) elemento.className = classe
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

/* ---------- Lista ---------- */

function detalhe(canal) {
  const partes = canal.categorias.map(c => CATEGORIAS[c] || c).slice(0, 2)
  if (prefs.aba !== 'todos' || !prefs.pais) partes.unshift(nomeDoPais(canal.pais))
  const altura = Math.max(...canal.fontes.map(f => f.altura))
  if (altura) partes.push(`${altura}p`)
  if (canal.fontes.every(f => f.geo)) partes.push('Restrito por região')
  if (foraDoAr.has(canal.id)) return 'Sem sinal agora'
  return partes.join(', ')
}

function criarLogo(canal) {
  const caixa = criar('div', 'logo')
  const iniciais = () =>
    caixa.replaceChildren(canal.nome.replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 3).trim().toUpperCase())
  if (!canal.logo || logosQuebradas.has(canal.logo)) iniciais()
  else {
    const imagem = criar('img')
    imagem.alt = ''
    imagem.onerror = () => {
      logosQuebradas.add(canal.logo)
      iniciais()
    }
    imagem.src = canal.logo
    caixa.append(imagem)
  }
  return caixa
}

function criarLinha(canal, indice) {
  const linha = criar('div', 'canal')
  linha.id = `canal-${indice}`
  linha.dataset.indice = indice
  linha.setAttribute('role', 'option')
  linha.setAttribute('aria-posinset', indice + 1)
  linha.setAttribute('aria-setsize', visiveis.length)
  linha.setAttribute('aria-selected', canal === atual)
  linha.classList.toggle('atual', canal === atual)
  linha.classList.toggle('marcado', indice === marcado)
  linha.classList.toggle('fora', foraDoAr.has(canal.id))
  linha.style.top = `${indice * ALTURA_LINHA}px`

  const texto = criar('div', 'texto')
  const nome = criar('span', 'nome', canal.nome)
  nome.title = canal.nome
  texto.append(nome, criar('span', 'detalhe', detalhe(canal)))

  const favorito = prefs.favoritos.includes(canal.id)
  const estrela = criar('button', 'icone estrela')
  estrela.tabIndex = -1
  estrela.setAttribute('aria-pressed', favorito)
  trocarIcone(estrela, 'estrela', favorito ? 'Tirar dos favoritos' : 'Adicionar aos favoritos')

  linha.append(criarLogo(canal), texto, estrela)
  return linha
}

// Só desenha as linhas que aparecem: são mais de dez mil canais.
let faixa = ''
function desenharLista(forcar) {
  const inicio = Math.max(0, Math.floor(lista.scrollTop / ALTURA_LINHA) - 4)
  const fim = Math.min(visiveis.length, inicio + Math.ceil(lista.clientHeight / ALTURA_LINHA) + 9)
  const nova = `${inicio}-${fim}`
  if (!forcar && nova === faixa) return
  faixa = nova
  trilho.style.height = `${visiveis.length * ALTURA_LINHA}px`
  trilho.replaceChildren(
    ...visiveis.slice(inicio, fim).map((canal, i) => criarLinha(canal, inicio + i))
  )
  if (marcado >= inicio && marcado < fim) {
    lista.setAttribute('aria-activedescendant', `canal-${marcado}`)
  } else lista.removeAttribute('aria-activedescendant')
}

function baseDaAba() {
  if (prefs.aba === 'favoritos') {
    return prefs.favoritos
      .map(id => porId.get(id))
      .filter(Boolean)
      .sort((a, b) => ordem.compare(a.nome, b.nome))
  }
  if (prefs.aba === 'recentes') return prefs.recentes.map(id => porId.get(id)).filter(Boolean)
  return canais.filter(
    c =>
      (!prefs.pais || c.pais === prefs.pais) &&
      (!prefs.categoria || c.categorias.includes(prefs.categoria))
  )
}

function filtrar({ manterPosicao = false } = {}) {
  const termos = normalizar($('busca').value).split(/\s+/).filter(Boolean)
  visiveis = baseDaAba().filter(c => termos.every(t => c.busca.includes(t)))
  marcado = -1
  if (!manterPosicao) lista.scrollTop = 0

  document.querySelectorAll('[data-aba]').forEach(aba => {
    aba.setAttribute('aria-selected', aba.dataset.aba === prefs.aba)
  })
  $('filtros').hidden = prefs.aba !== 'todos'
  lista.hidden = !visiveis.length
  $('lista-vazia').hidden = Boolean(visiveis.length)
  if (!visiveis.length) explicarListaVazia(termos.length > 0)
  const total = visiveis.length.toLocaleString('pt-BR')
  mostrarRodape(visiveis.length === 1 ? '1 canal' : `${total} canais`)
  desenharLista(true)
}

function explicarListaVazia(buscando) {
  const [texto, botao] = $('lista-vazia').children
  const filtrado = prefs.aba !== 'todos' || prefs.pais || prefs.categoria
  botao.hidden = !(buscando && filtrado)
  if (buscando) {
    texto.textContent = 'Nenhum canal com esse nome aqui.'
    botao.textContent = 'Buscar em todos os países'
  } else if (prefs.aba === 'favoritos') {
    texto.textContent = 'Clique na estrela de um canal para guardar aqui.'
  } else if (prefs.aba === 'recentes') {
    texto.textContent = 'Os canais que você assistir aparecem aqui.'
  } else texto.textContent = 'Nenhum canal nessa combinação de país e categoria.'
}

function mostrarRodape(texto) {
  if (!atualizando) $('rodape').textContent = texto
}

function rolarAte(indice) {
  const topo = indice * ALTURA_LINHA
  if (topo < lista.scrollTop) lista.scrollTop = topo
  else if (topo + ALTURA_LINHA > lista.scrollTop + lista.clientHeight) {
    lista.scrollTop = topo + ALTURA_LINHA - lista.clientHeight
  }
}

function marcar(indice) {
  if (!visiveis.length) return
  marcado = Math.max(0, Math.min(visiveis.length - 1, indice))
  rolarAte(marcado)
  desenharLista(true)
}

function preencherFiltros() {
  const paises = [...new Set(canais.map(c => c.pais))]
    .map(codigo => [codigo, nomeDoPais(codigo)])
    .sort((a, b) => ordem.compare(a[1], b[1]))
  const brasil = paises.findIndex(p => p[0] === 'BR')
  if (brasil > 0) paises.unshift(...paises.splice(brasil, 1))
  $('pais').replaceChildren(
    new Option('Todos os países', ''),
    ...paises.map(([codigo, nome]) => new Option(nome, codigo))
  )
  if (!paises.some(p => p[0] === prefs.pais)) prefs.pais = ''
  $('pais').value = prefs.pais

  const usadas = new Set(canais.flatMap(c => c.categorias))
  const categorias = Object.entries(CATEGORIAS).filter(([id]) => usadas.has(id))
  $('categoria').replaceChildren(
    new Option('Categorias', ''),
    ...categorias.map(([id, nome]) => new Option(nome, id))
  )
  $('categoria').value = prefs.categoria
}

function usarCatalogo(catalogo) {
  canais = catalogo.canais
  for (const canal of canais) canal.busca = normalizar(`${canal.nome} ${canal.outrosNomes || ''}`)
  porId = new Map(canais.map(c => [c.id, c]))
  foraDoAr.clear()
  // Quem está assistindo continua no mesmo sinal, já apontando para a lista nova.
  if (atual && porId.has(atual.id)) {
    const novo = porId.get(atual.id)
    const url = atual.fontes[fonteAtual].url
    const indice = novo.fontes.findIndex(f => f.url === url)
    if (indice < 0) novo.fontes.unshift(atual.fontes[fonteAtual])
    atual = novo
    fonteAtual = Math.max(0, indice)
    fontesTentadas = new Set([fonteAtual])
    preencherFontes()
  }
  preencherFiltros()
  filtrar({ manterPosicao: true })
}

async function atualizarLista() {
  if (atualizando) return
  atualizando = true
  $('atualizar').classList.add('girando')
  $('rodape').textContent = 'Atualizando a lista de canais…'
  const { catalogo } = await window.kari.atualizarCatalogo()
  atualizando = false
  $('atualizar').classList.remove('girando')
  if (catalogo) usarCatalogo(catalogo)
  $('rodape').textContent = catalogo
    ? `Lista atualizada: ${catalogo.canais.length.toLocaleString('pt-BR')} canais no total`
    : 'Não foi possível atualizar. Usando a lista já salva.'
}

/* ---------- Reprodução ---------- */

const reprodutor = new Reprodutor(video, {
  aoTocar() {
    $('carregando').hidden = true
    foraDoAr.delete(atual.id)
    clearTimeout(relogioEstavel)
    // Depois de um tempo estável, uma queda volta a ter direito a todas as fontes.
    relogioEstavel = setTimeout(() => fontesTentadas.clear(), 30000)
  },
  aoFalhar() {
    clearTimeout(relogioEstavel)
    fontesTentadas.add(fonteAtual)
    const proxima = atual.fontes.findIndex((_, i) => !fontesTentadas.has(i))
    if (proxima >= 0) tocarFonte(proxima)
    else mostrarSemSinal()
  },
  aoMudarQualidades(niveis) {
    const seletor = $('qualidade')
    seletor.hidden = niveis.length < 2
    seletor.replaceChildren(
      new Option('Automática', -1),
      ...niveis
        .sort((a, b) => b.altura - a.altura || b.taxa - a.taxa)
        .map(n => new Option(n.altura ? `${n.altura}p` : `${Math.round(n.taxa / 1000)} kbps`, n.indice))
    )
  }
})

function mostrarAviso(titulo, texto, acoes) {
  const aviso = $('aviso')
  aviso.querySelector('h2').textContent = titulo
  aviso.querySelector('p').textContent = texto
  aviso.querySelector('.acoes').replaceChildren(
    ...acoes.map(([rotulo, funcao], i) => {
      const botao = criar('button', i ? 'secundario' : 'principal', rotulo)
      botao.onclick = funcao
      return botao
    })
  )
  aviso.hidden = false
}

function mostrarSemSinal() {
  foraDoAr.add(atual.id)
  $('carregando').hidden = true
  $('tocar').disabled = true
  window.kari.avisarReproducao(false)
  const restrito = atual.fontes.some(f => f.geo)
  mostrarAviso(
    `${atual.nome} está sem sinal`,
    restrito
      ? 'A emissora costuma liberar este canal só para algumas regiões.'
      : 'A emissora pode ter saído do ar por um tempo. Tente de novo mais tarde.',
    [
      ['Próximo canal', () => zapear(1)],
      ['Tentar de novo', () => assistir(atual)]
    ]
  )
  acordar()
  desenharLista(true)
}

async function tocarFonte(indice) {
  const canal = atual
  const fonte = canal.fontes[indice]
  fonteAtual = indice
  $('fonte').value = indice
  $('aviso').hidden = true
  $('tocar').disabled = false
  $('carregando').hidden = false
  $('carregando').lastElementChild.textContent = fontesTentadas.size
    ? `Tentando a fonte ${indice + 1} de ${canal.fontes.length}`
    : `Abrindo ${canal.nome}`
  reprodutor.parar()
  await window.kari.definirCabecalhos({ referer: fonte.referer, agente: fonte.agente })
  // A pessoa pode ter trocado de canal enquanto isso.
  if (atual === canal && fonteAtual === indice) reprodutor.tocar(fonte)
}

function preencherFontes() {
  const seletor = $('fonte')
  seletor.hidden = atual.fontes.length < 2
  seletor.replaceChildren(
    ...atual.fontes.map((f, i) => new Option(`Fonte ${i + 1}${f.altura ? ` (${f.altura}p)` : ''}`, i))
  )
  seletor.value = fonteAtual
}

function assistir(canal) {
  atual = canal
  fontesTentadas = new Set()
  clearTimeout(relogioEstavel)
  prefs.recentes = [canal.id, ...prefs.recentes.filter(id => id !== canal.id)].slice(0, MAX_RECENTES)
  salvar()

  document.title = `${canal.nome} | Kari TV`
  $('agora-nome').textContent = canal.nome
  $('agora-info').textContent = [
    nomeDoPais(canal.pais),
    ...canal.categorias.map(c => CATEGORIAS[c] || c)
  ].join(', ')
  for (const id of ['anterior', 'proximo', 'favoritar', 'janelinha']) $(id).disabled = false
  preencherFontes()
  mostrarFavorito()
  tocarFonte(0)
  desenharLista(true)
  acordar()
}

function zapear(passo) {
  const opcoes = visiveis.length ? visiveis : canais
  if (!opcoes.length) return
  const posicao = opcoes.indexOf(atual)
  const novo = posicao < 0 ? (passo > 0 ? 0 : opcoes.length - 1) : posicao + passo
  const indice = (novo + opcoes.length) % opcoes.length
  assistir(opcoes[indice])
  if (opcoes === visiveis) {
    rolarAte(indice)
    desenharLista(true)
  }
}

function alternarReproducao() {
  if (!atual || !$('aviso').hidden) return
  if (video.paused) {
    reprodutor.irAoVivo()
    reprodutor.iniciar()
  } else video.pause()
}

function mostrarReproducao() {
  trocarIcone($('tocar'), video.paused ? 'play' : 'pausa', video.paused ? 'Assistir (espaço)' : 'Pausar (espaço)')
  window.kari.avisarReproducao(!video.paused)
  acordar()
}

function favoritar(canal) {
  if (!canal) return
  prefs.favoritos = prefs.favoritos.includes(canal.id)
    ? prefs.favoritos.filter(id => id !== canal.id)
    : [...prefs.favoritos, canal.id]
  salvar()
  mostrarFavorito()
  if (prefs.aba === 'favoritos') filtrar({ manterPosicao: true })
  else desenharLista(true)
}

function mostrarFavorito() {
  const favorito = Boolean(atual) && prefs.favoritos.includes(atual.id)
  $('favoritar').setAttribute('aria-pressed', favorito)
  $('favoritar').title = favorito ? 'Tirar dos favoritos (S)' : 'Adicionar aos favoritos (S)'
  $('favoritar').setAttribute('aria-label', favorito ? 'Tirar dos favoritos' : 'Adicionar aos favoritos')
}

function mudarVolume(volume, mudo = false) {
  prefs.volume = Math.max(0, Math.min(1, volume))
  prefs.mudo = mudo
  aplicarVolume()
  salvarLogo()
}

function aplicarVolume() {
  video.volume = prefs.volume
  video.muted = prefs.mudo
  $('volume').value = prefs.mudo ? 0 : prefs.volume
  const semSom = prefs.mudo || prefs.volume === 0
  trocarIcone($('mudo'), semSom ? 'mudo' : 'som', semSom ? 'Ligar o som (M)' : 'Tirar o som (M)')
}

function alternarMudo() {
  if (prefs.volume === 0) mudarVolume(0.5)
  else mudarVolume(prefs.volume, !prefs.mudo)
}

async function alternarJanelinha() {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture()
    else await video.requestPictureInPicture()
  } catch {
    // Ainda não há imagem para destacar.
  }
}

/* ---------- Tela cheia e lista por cima do vídeo ---------- */

const listaAberta = () => corpo.classList.contains('lista-aberta')

function abrirLista(aberta) {
  corpo.classList.toggle('lista-aberta', aberta)
  $('abrir-lista').setAttribute('aria-expanded', aberta)
  if (aberta) {
    desenharLista(true)
    const indice = visiveis.indexOf(atual)
    if (indice >= 0) {
      lista.scrollTop = indice * ALTURA_LINHA - lista.clientHeight / 2 + ALTURA_LINHA / 2
      marcado = indice
      desenharLista(true)
    }
    if (emTelaCheia) lista.focus({ preventScroll: true })
  } else if ($('painel').contains(document.activeElement)) document.activeElement.blur()
  acordar()
}

function aplicarTelaCheia(ativa) {
  emTelaCheia = ativa
  corpo.classList.toggle('cheia', ativa)
  trocarIcone(
    $('tela-cheia'),
    ativa ? 'recolher' : 'expandir',
    ativa ? 'Sair da tela cheia (Esc)' : 'Tela cheia (F)'
  )
  // Em tela cheia começa só o vídeo; na janela a lista volta para o lado.
  abrirLista(!ativa)
}

// Mostra os controles e volta a escondê-los quando o mouse fica parado.
function acordar() {
  corpo.classList.remove('parado')
  clearTimeout(relogioParado)
  relogioParado = setTimeout(() => {
    const ocupado = video.paused || listaAberta() || !$('aviso').hidden
    if (emTelaCheia && !ocupado) corpo.classList.add('parado')
  }, 3000)
}

/* ---------- Eventos ---------- */

lista.addEventListener('scroll', () => desenharLista(false))
window.addEventListener('resize', () => desenharLista(true))

lista.addEventListener('click', evento => {
  const linha = evento.target.closest('.canal')
  if (!linha) return
  const indice = Number(linha.dataset.indice)
  if (evento.target.closest('.estrela')) return favoritar(visiveis[indice])
  marcado = -1
  assistir(visiveis[indice])
})

$('lista-vazia').lastElementChild.onclick = () => {
  prefs.aba = 'todos'
  prefs.pais = $('pais').value = ''
  prefs.categoria = $('categoria').value = ''
  salvar()
  filtrar()
}

$('busca').addEventListener('input', () => filtrar())
$('pais').onchange = evento => {
  prefs.pais = evento.target.value
  salvar()
  filtrar()
}
$('categoria').onchange = evento => {
  prefs.categoria = evento.target.value
  salvar()
  filtrar()
}
document.querySelectorAll('[data-aba]').forEach(aba => {
  aba.onclick = () => {
    prefs.aba = aba.dataset.aba
    salvar()
    filtrar()
  }
})

$('atualizar').onclick = atualizarLista
$('fechar-lista').onclick = () => abrirLista(false)
$('abrir-lista').onclick = () => abrirLista(!listaAberta())
$('tela-cheia').onclick = () => window.kari.telaCheia(!emTelaCheia)
$('tocar').onclick = alternarReproducao
$('anterior').onclick = () => zapear(-1)
$('proximo').onclick = () => zapear(1)
$('favoritar').onclick = () => favoritar(atual)
$('mudo').onclick = alternarMudo
$('janelinha').onclick = alternarJanelinha
$('volume').oninput = evento => mudarVolume(Number(evento.target.value))
$('qualidade').onchange = evento => reprodutor.definirQualidade(Number(evento.target.value))
$('fonte').onchange = evento => {
  fontesTentadas = new Set()
  tocarFonte(Number(evento.target.value))
}

// Devolve o teclado aos atalhos: num seletor em foco, as setas mudariam o valor dele.
document.querySelectorAll('select').forEach(seletor => {
  seletor.addEventListener('change', () => seletor.blur())
})

// O mesmo vale para botões clicados com o mouse, senão o espaço os apertaria de novo.
$('controles').addEventListener('click', evento => {
  const botao = evento.target.closest('button')
  if (botao && evento.detail) botao.blur()
})

video.addEventListener('play', mostrarReproducao)
video.addEventListener('pause', mostrarReproducao)

// Um clique fecha a lista por cima do vídeo ou pausa; dois cliques alternam a tela cheia.
let cliqueNoVideo = null
video.addEventListener('click', () => {
  if (emTelaCheia && listaAberta()) return abrirLista(false)
  clearTimeout(cliqueNoVideo)
  cliqueNoVideo = setTimeout(alternarReproducao, 250)
})
video.addEventListener('dblclick', () => {
  clearTimeout(cliqueNoVideo)
  window.kari.telaCheia(!emTelaCheia)
})

document.addEventListener('mousemove', acordar)
window.kari.aoMudarTelaCheia(aplicarTelaCheia)

document.addEventListener('keydown', evento => {
  const alvo = evento.target
  const digitando = alvo.id === 'busca'
  if (evento.key === 'Escape') {
    if (digitando && alvo.value) {
      alvo.value = ''
      filtrar()
    } else if (emTelaCheia && listaAberta()) abrirLista(false)
    else if (emTelaCheia) window.kari.telaCheia(false)
    return
  }
  if (evento.key === 'F11') {
    evento.preventDefault()
    if (!evento.repeat) window.kari.telaCheia(!emTelaCheia)
    return
  }
  if (evento.ctrlKey && evento.key.toLowerCase() === 'f') {
    evento.preventDefault()
    if (!listaAberta()) abrirLista(true)
    $('busca').select()
    return
  }
  if (evento.ctrlKey || evento.altKey || evento.metaKey || alvo.tagName === 'SELECT') return

  // Na busca ou na lista, as setas escolhem um canal e o Enter abre.
  if (digitando || alvo === lista) {
    const passo = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[evento.key]
    if (passo) {
      evento.preventDefault()
      return marcar((marcado < 0 ? visiveis.indexOf(atual) : marcado) + passo)
    }
    if (evento.key === 'Enter' && visiveis.length) return assistir(visiveis[Math.max(0, marcado)])
    if (digitando) return
  }
  if (alvo.id === 'volume' && evento.key.startsWith('Arrow')) return
  if (evento.key === ' ' && alvo.tagName === 'BUTTON') return

  const atalhos = {
    ' ': alternarReproducao,
    ArrowUp: () => zapear(-1),
    ArrowDown: () => zapear(1),
    ArrowLeft: () => mudarVolume(prefs.volume - 0.05),
    ArrowRight: () => mudarVolume(prefs.volume + 0.05),
    f: () => window.kari.telaCheia(!emTelaCheia),
    l: () => abrirLista(!listaAberta()),
    m: alternarMudo,
    p: alternarJanelinha,
    s: () => favoritar(atual)
  }
  const acao = atalhos[evento.key.length === 1 ? evento.key.toLowerCase() : evento.key]
  if (!acao) return
  evento.preventDefault()
  if (evento.repeat && !/^Arrow(Left|Right)$/.test(evento.key)) return
  acao()
  acordar()
})

async function iniciar() {
  const [salvas, { catalogo, desatualizado }] = await Promise.all([
    window.kari.lerPreferencias(),
    window.kari.carregarCatalogo()
  ])
  Object.assign(prefs, salvas)
  aplicarVolume()
  mostrarReproducao()
  mostrarFavorito()
  aplicarTelaCheia(false)
  usarCatalogo(catalogo)

  const ultimo = porId.get(prefs.recentes[0])
  mostrarAviso(
    ultimo ? 'Que bom ter você de volta' : 'Escolha um canal na lista',
    ultimo
      ? `Da última vez você assistiu ${ultimo.nome}.`
      : 'Use a estrela para guardar os seus preferidos.',
    ultimo ? [[`Continuar em ${ultimo.nome}`, () => assistir(ultimo)]] : []
  )
  if (desatualizado) atualizarLista()
}

iniciar()
