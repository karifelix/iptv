const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('kari', {
  carregarCatalogo: () => ipcRenderer.invoke('catalogo:carregar'),
  atualizarCatalogo: () => ipcRenderer.invoke('catalogo:atualizar'),
  lerPreferencias: () => ipcRenderer.invoke('preferencias:ler'),
  salvarPreferencias: preferencias => ipcRenderer.sendSync('preferencias:salvar', preferencias),
  definirCabecalhos: cabecalhos => ipcRenderer.invoke('canal:cabecalhos', cabecalhos),
  avisarReproducao: ativo => ipcRenderer.send('canal:reproduzindo', ativo),
  telaCheia: ativa => ipcRenderer.send('janela:tela-cheia', ativa),
  aoMudarTelaCheia: funcao => ipcRenderer.on('tela-cheia', (_evento, ativa) => funcao(ativa))
})
