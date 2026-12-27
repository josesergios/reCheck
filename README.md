# CheckSync — Checklist Reutilizável (PWA Offline)

Aplicativo web **mobile-first**, **100% local** (sem servidor, sem contas e sem nada para configurar), instalável no **Android** e no **iPhone**, pronto para deploy estático no GitHub Pages ou Netlify.

## Recursos
- **100% Offline & Local:** tudo salvo automaticamente no aparelho (`localStorage`), sem perder dados ao atualizar a página.
- **2 templates prontos:** *Viagem* e *Carro*, além de criar, renomear, **duplicar** e excluir listas.
- **Categorias recolhíveis (acordeão):** toque no título da categoria para expandir ou recolher.
- **Busca rápida e filtros:** busque por item ou categoria, ordene **Pendentes 1º** e ative **Ocultar feitos**.
- **Edição segura com Desfazer:** botão discreto `⋯` por item e opção **Desfazer** ao remover.
- **Backup em JSON:** exporte e importe suas listas quando quiser trocar de aparelho.
- **Reset reutilizável:** desmarca todos os itens mantendo sua lista pronta para a próxima viagem ou rotina.

## Estrutura do Projeto

```text
.
├── index.html               # Shell semântico mobile-first + bottom-sheets
├── styles.css               # Design system Dark Mode, safe-areas e glassmorphism
├── app.js                   # Estado local, templates, busca, acordeão, undo e backup JSON
├── manifest.json            # Manifesto PWA (standalone + ícones maskable)
├── sw.js                    # Service Worker offline (Stale-While-Revalidate)
├── icons/
│   ├── icon.svg             # Ícone vetorial base
│   ├── icon-192.png         # Ícone PWA 192x192 (any maskable)
│   ├── icon-512.png         # Ícone PWA 512x512 (any maskable)
│   └── apple-touch-icon.png # Ícone 180x180 para tela inicial do iPhone
└── README.md
```

## 1. Testar Localmente

```bash
python3 -m http.server 8080
```

Acesse `http://localhost:8080`.

## 2. Deploy Estático (Zero Configuração)

### GitHub Pages
1. No repositório no GitHub, vá em **Settings → Pages**.
2. Em **Source**, escolha **Deploy from a branch**, selecione `main` e `/ (root)`, e salve.
3. Em 1–2 minutos estará no ar via HTTPS (requisito para instalar como PWA).

### Netlify
1. Arraste a pasta do projeto para [app.netlify.com/drop](https://app.netlify.com/drop) **ou** conecte o repositório GitHub.
2. Deixe **Build command** vazio e **Publish directory** como `.` (raiz).

## 3. Instalar no Celular (Android e iPhone)

### Android (Chrome)
1. Abra a URL HTTPS publicada no **Google Chrome**.
2. Toque no menu `⋮` → **Instalar aplicativo** (ou **Adicionar à tela inicial**).

### iPhone / iPad (Safari)
1. Abra a URL HTTPS publicada no **Safari** (o iOS só permite instalar PWAs pelo Safari).
2. Toque no botão **Compartilhar** (ícone de quadrado com seta para cima na barra inferior).
3. Role e toque em **Adicionar à Tela de Início** → **Adicionar**.
