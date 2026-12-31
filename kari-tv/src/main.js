const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, Menu, ipcMain, net, powerSaveBlocker, session } = require('electron')
const { baixarCatalogo } = require('./catalogo')

const PARTICAO = 'persist:kari-tv'
const UM_DIA = 24 * 60 * 60 * 1000

let janela = null
let bloqueioDeTela = null
// Alguns canais só respondem com um Referer ou User-Agent específico.
let cabecalhosDoCanal = {}

const arquivoDePreferencias = () => path.join(app.getPath('userData'), 'preferencias.json')
const catalogoBaixado = () => path.join(app.getPath('userData'), 'catalogo.json')
const catalogoEmbutido = path.join(__dirname, '..', 'dados', 'catalogo.json')

function lerJson(arquivo) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'))
  } catch {
    return null
  }
}

// Grava em um arquivo temporário e troca, para nunca deixar o arquivo pela metade.
function gravarJson(arquivo, valor) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true })
  fs.writeFileSync(`${arquivo}.tmp`, JSON.stringify(valor))
  fs.renameSync(`${arquivo}.tmp`, arquivo)
}

function carregarCatalogo() {
  const opcoes = [lerJson(catalogoBaixado()), lerJson(catalogoEmbutido)].filter(c => c && c.canais)
  opcoes.sort((a, b) => (a.geradoEm < b.geradoEm ? 1 : -1))
  return opcoes[0] || { geradoEm: null, canais: [] }
}

async function atualizarCatalogo() {
  const catalogo = await baixarCatalogo(url => net.fetch(url, { signal: AbortSignal.timeout(60000) }))
  gravarJson(catalogoBaixado(), catalogo)
  return catalogo
}

function configurarRede() {
  const sessao = session.fromPartition(PARTICAO)
  const agentePadrao = sessao
    .getUserAgent()
    .replace(/\s(kari-tv|Kari TV|KariTV|Electron)\/\S+/gi, '')
  sessao.setUserAgent(agentePadrao)
  sessao.setPermissionRequestHandler((_wc, _permissao, responder) => responder(false))

  const filtro = { urls: ['http://*/*', 'https://*/*'] }
  sessao.webRequest.onBeforeSendHeaders(filtro, (detalhes, responder) => {
    const cabecalhos = { ...detalhes.requestHeaders }
    if (detalhes.resourceType !== 'image') {
      delete cabecalhos.Origin
      if (cabecalhosDoCanal.referer) cabecalhos.Referer = cabecalhosDoCanal.referer
      if (cabecalhosDoCanal.agente) cabecalhos['User-Agent'] = cabecalhosDoCanal.agente
    }
    responder({ requestHeaders: cabecalhos })
  })

  // Os servidores de TV raramente liberam CORS, que só faz sentido para sites.
  sessao.webRequest.onHeadersReceived(filtro, (detalhes, responder) => {
    const cabecalhos = {}
    for (const [nome, valor] of Object.entries(detalhes.responseHeaders || {})) {
      if (!nome.toLowerCase().startsWith('access-control-')) cabecalhos[nome] = valor
    }
    cabecalhos['Access-Control-Allow-Origin'] = ['*']
    cabecalhos['Access-Control-Allow-Headers'] = ['*']
    cabecalhos['Access-Control-Expose-Headers'] = ['*']
    const resposta = { responseHeaders: cabecalhos }
    if (detalhes.method === 'OPTIONS') resposta.statusLine = 'HTTP/1.1 200 OK'
    responder(resposta)
  })
}

function manterTelaLigada(ligada) {
  if (ligada && bloqueioDeTela === null) {
    bloqueioDeTela = powerSaveBlocker.start('prevent-display-sleep')
  } else if (!ligada && bloqueioDeTela !== null) {
    powerSaveBlocker.stop(bloqueioDeTela)
    bloqueioDeTela = null
  }
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 780,
    minWidth: 860,
    minHeight: 540,
    title: 'Kari TV',
    backgroundColor: '#12161c',
    icon: path.join(__dirname, '..', 'ui', 'icone.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      partition: PARTICAO,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
      spellcheck: false
    }
  })
  janela.once('ready-to-show', () => janela.show())
  janela.on('enter-full-screen', () => janela.webContents.send('tela-cheia', true))
  janela.on('leave-full-screen', () => janela.webContents.send('tela-cheia', false))
  janela.on('closed', () => {
    janela = null
    manterTelaLigada(false)
  })
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  janela.webContents.on('will-navigate', evento => evento.preventDefault())
  janela.loadFile(path.join(__dirname, '..', 'ui', 'index.html'))
}

function registrarComandos() {
  ipcMain.handle('catalogo:carregar', () => {
    const catalogo = carregarCatalogo()
    const idade = Date.now() - Date.parse(catalogo.geradoEm || 0)
    return { catalogo, desatualizado: !(idade < UM_DIA) }
  })
  ipcMain.handle('catalogo:atualizar', async () => {
    try {
      return { catalogo: await atualizarCatalogo() }
    } catch (erro) {
      console.error('Falha ao atualizar a lista:', erro)
      return { erro: true }
    }
  })
  ipcMain.handle('preferencias:ler', () => lerJson(arquivoDePreferencias()) || {})
  // Síncrono para que nada se perca quando a janela é fechada logo após uma mudança.
  ipcMain.on('preferencias:salvar', (evento, preferencias) => {
    try {
      gravarJson(arquivoDePreferencias(), preferencias)
      evento.returnValue = true
    } catch (erro) {
      console.error('Falha ao salvar as preferências:', erro)
      evento.returnValue = false
    }
  })
  ipcMain.handle('canal:cabecalhos', (_evento, { referer, agente } = {}) => {
    cabecalhosDoCanal = { referer, agente }
  })
  ipcMain.on('canal:reproduzindo', (_evento, ativo) => manterTelaLigada(Boolean(ativo)))
  ipcMain.on('janela:tela-cheia', (_evento, ativa) => janela && janela.setFullScreen(Boolean(ativa)))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!janela) return
    if (janela.isMinimized()) janela.restore()
    janela.focus()
  })
  app.whenReady().then(() => {
    app.setAppUserModelId('br.karitv.app')
    Menu.setApplicationMenu(null)
    configurarRede()
    registrarComandos()
    criarJanela()
  })
  app.on('window-all-closed', () => app.quit())
}
