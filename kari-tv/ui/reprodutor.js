/* global Hls, mpegts, dashjs */
// Toca uma fonte por vez, escolhendo o motor certo para cada formato.
class Reprodutor {
  constructor(video, { aoTocar, aoFalhar, aoMudarQualidades }) {
    this.video = video
    this.aoTocar = aoTocar
    this.aoFalhar = aoFalhar
    this.aoMudarQualidades = aoMudarQualidades
    this.encerrar = () => {}
    this.vigia = null
    this.ativo = false

    video.addEventListener('playing', () => {
      if (!this.ativo) return
      clearTimeout(this.vigia)
      this.aoTocar()
    })
    // Sinal que congela sem devolver erro também conta como falha.
    video.addEventListener('waiting', () => this.ativo && this.vigiar(20000))
    video.addEventListener('pause', () => clearTimeout(this.vigia))
    video.addEventListener('timeupdate', () => {
      if (!video.paused && video.readyState > 2) clearTimeout(this.vigia)
    })
  }

  vigiar(prazo) {
    clearTimeout(this.vigia)
    this.vigia = setTimeout(() => this.falhar(), prazo)
  }

  falhar() {
    if (!this.ativo) return
    this.parar()
    this.aoFalhar()
  }

  parar() {
    this.ativo = false
    clearTimeout(this.vigia)
    this.encerrar()
    this.encerrar = () => {}
    this.definirQualidade = () => {}
    this.irAoVivo = () => {}
    this.video.onerror = null
    this.video.removeAttribute('src')
    this.video.load()
    this.aoMudarQualidades([])
  }

  tocar(fonte) {
    this.parar()
    this.ativo = true
    this.vigiar(15000)
    const motor = { hls: 'tocarHls', dash: 'tocarDash', flv: 'tocarMpegts', mpegts: 'tocarMpegts' }
    this[motor[fonte.tipo] || 'tocarArquivo'](fonte)
  }

  iniciar() {
    this.video.play().catch(erro => {
      if (erro.name === 'NotSupportedError') this.falhar()
    })
  }

  tocarHls({ url }) {
    const hls = new Hls({ capLevelToPlayerSize: false, backBufferLength: 30 })
    let recuperacoes = 0
    this.encerrar = () => hls.destroy()
    this.definirQualidade = indice => (hls.nextLevel = indice)
    this.irAoVivo = () => {
      if (hls.liveSyncPosition) this.video.currentTime = hls.liveSyncPosition
    }
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      this.aoMudarQualidades(
        hls.levels.map((nivel, indice) => ({
          indice,
          altura: nivel.height || 0,
          taxa: nivel.bitrate || 0
        }))
      )
      this.iniciar()
    })
    hls.on(Hls.Events.ERROR, (_evento, dados) => {
      if (!dados.fatal) return
      if (dados.type === Hls.ErrorTypes.MEDIA_ERROR && recuperacoes < 2) {
        recuperacoes++
        hls.recoverMediaError()
      } else this.falhar()
    })
    hls.loadSource(url)
    hls.attachMedia(this.video)
  }

  tocarDash({ url }) {
    const dash = dashjs.MediaPlayer().create()
    this.encerrar = () => dash.destroy()
    dash.updateSettings({ debug: { logLevel: dashjs.Debug.LOG_LEVEL_NONE } })
    dash.on(dashjs.MediaPlayer.events.ERROR, () => this.falhar())
    dash.initialize(this.video, url, true)
  }

  tocarMpegts({ url, tipo }) {
    const motor = mpegts.createPlayer({ type: tipo, isLive: true, url })
    this.encerrar = () => motor.destroy()
    motor.on(mpegts.Events.ERROR, () => this.falhar())
    motor.attachMediaElement(this.video)
    motor.load()
    this.iniciar()
  }

  tocarArquivo({ url }) {
    this.video.onerror = () => this.falhar()
    this.video.src = url
    this.iniciar()
  }
}
