# CheckSync — Checklist Reutilizável (PWA Offline + Sync Google)

Aplicativo web **mobile-first**, instalável no **Android** e no **iPhone**, com modo **offline local** (`localStorage`) e **sincronização em tempo real celular ↔ computador** via **Login com Google (Firebase Auth + Cloud Firestore)**.

## Recursos
- **Offline-first + Nuvem opcional:** funciona sem login salvando no aparelho; ao clicar em **Entrar** (conta Google), suas listas sincronizam automaticamente entre celular e computador em tempo real.
- **Privacidade por conta:** as regras do Firestore (`firestore.rules`) permitem que cada usuário acesse **apenas as próprias listas** (`ownerId == request.auth.uid`).
- **2 templates prontos:** *Viagem* e *Carro*, além de criar, renomear, **duplicar** e excluir listas (botão `✎` na aba ativa).
- **Categorias recolhíveis (acordeão):** toque no título da categoria para expandir ou recolher.
- **Busca rápida e filtros:** busque por item ou categoria, ordene **Pendentes 1º** e ative **Ocultar feitos**.
- **Edição segura com Desfazer:** botão discreto `⋯` por item e opção **Desfazer** ao remover.
- **Compartilhamento com família e amigos (`👤+`):** ative o link público somente leitura (sem login e sem expor e-mails) ou convide e-mails Google para editar itens em tempo real.
- **Reset reutilizável:** desmarca todos os itens mantendo sua lista pronta para a próxima viagem ou rotina.

## Estrutura do Projeto

```text
.
├── index.html                  # Shell semântico mobile-first + bottom-sheets
├── styles.css                  # Design system Dark Mode, safe-areas e glassmorphism
├── app.js                      # Estado local + Firebase Auth (Google) + Firestore sync
├── firebase-applet-config.json # Configuração pública do App Web Firebase + checksync-db
├── firebase-blueprint.json     # Modelo de dados das coleções Firestore
├── firestore.rules             # Regras de segurança (acesso exclusivo ao dono da conta)
├── manifest.json               # Manifesto PWA (standalone + ícones maskable)
├── sw.js                       # Service Worker offline (Stale-While-Revalidate)
├── icons/
│   ├── icon.svg                # Ícone vetorial base
│   ├── icon-192.png            # Ícone PWA 192x192 (any maskable)
│   ├── icon-512.png            # Ícone PWA 512x512 (any maskable)
│   └── apple-touch-icon.png    # Ícone 180x180 para tela inicial do iPhone
└── README.md
```

## 1. Testar Localmente

```bash
python3 -m http.server 8080
```

Acesse `http://localhost:8080` *(use `localhost`, não `127.0.0.1`, para testar o Login com Google)*.

## 2. Publicação no GitHub Pages

Publicado em `https://josesergios.github.io/reCheck/` (domínio já autorizado no Firebase Authentication).

## 3. Instalar no Celular (Android e iPhone)

### Android (Chrome)
1. Abra a URL HTTPS publicada no **Google Chrome**.
2. Toque no menu `⋮` → **Instalar aplicativo** (ou **Adicionar à tela inicial**).

### iPhone / iPad (Safari)
1. Abra a URL HTTPS publicada no **Safari** (o iOS só permite instalar PWAs pelo Safari).
2. Toque no botão **Compartilhar** (ícone de quadrado com seta para cima na barra inferior).
3. Role e toque em **Adicionar à Tela de Início** → **Adicionar**.
