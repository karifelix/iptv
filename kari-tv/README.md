# Kari TV

Aplicativo de TV ao vivo para Windows que usa os canais da pasta [`streams`](../streams) deste repositório.

## O que ele faz

- Lista os canais com busca, filtro por país e por categoria.
- Guarda favoritos e os últimos canais assistidos.
- Abre em tela cheia, com a lista de canais por cima do vídeo para trocar sem sair.
- Quando um canal tem mais de uma fonte, passa sozinho para a próxima se a primeira falhar.
- Atualiza a lista uma vez por dia, ou na hora pelo botão no topo da lista. Ela vem do ramo `master` deste repositório.

## Atalhos

| Tecla | Ação |
| --- | --- |
| F ou F11 | Tela cheia |
| L | Abrir ou fechar a lista de canais |
| Seta para cima / para baixo | Trocar de canal (ou andar pela lista, se ela estiver em uso) |
| Enter | Assistir ao canal marcado na lista |
| Seta para a esquerda / direita | Volume |
| M | Tirar ou ligar o som |
| S | Favoritar o canal atual |
| P | Janela flutuante |
| Espaço | Pausar |
| Ctrl + F | Buscar canal |
| Esc | Fechar a lista e, depois, sair da tela cheia |

## Desenvolvimento

É preciso ter o Node.js 22 ou mais novo.

```sh
cd kari-tv
npm install
npm run catalogo    # monta a lista embutida e copia as bibliotecas de vídeo
npm start           # abre o aplicativo
npm test            # testa a leitura das playlists
npm run instalador  # gera dist/Kari-TV-Instalador-<versão>.exe (rode no Windows)
```

Canais marcados como adultos ou bloqueados no [banco de dados do iptv-org](https://github.com/iptv-org/database) não entram na lista. Fontes `rtmp`, `rtsp` e `srt` também ficam de fora, porque o motor de vídeo não as reproduz.
