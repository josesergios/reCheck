# CheckSync — Checklist Reutilizável (PWA)

Aplicativo web **mobile-first**, instalável no Android (PWA) e pronto para deploy estático, feito em **HTML5, CSS3 e JavaScript puro (ES Modules)** sem frameworks ou etapa de build.

## Estrutura do Projeto

```text
.
├── index.html          # Shell semântico mobile-first + modais/bottom-sheets
├── styles.css          # Design system Dark Mode, safe-areas e glassmorphism
├── app.js              # Estado local, templates, CRUD e sincronização Firestore v10+
├── manifest.json       # Manifesto PWA (standalone + ícones maskable)
├── sw.js               # Service Worker (cache-first estático, network-first navegação)
├── icons/
│   ├── icon.svg        # Ícone vetorial base
│   ├── icon-192.png    # Ícone PWA 192x192 (any maskable)
│   └── icon-512.png    # Ícone PWA 512x512 (any maskable)
└── README.md
```

## 1. Uso Local (sem Firebase)

O CheckSync funciona imediatamente sem nenhuma configuração:
- Salva tudo em `localStorage`.
- Inclui 2 templates prontos (**Viagem de Fim de Semana** e **Revisão do Carro**).
- Para testar localmente com Service Worker e ES Modules, sirva a pasta via HTTP local:

```bash
python3 -m http.server 8080
```

Acesse `http://localhost:8080`.

## 2. Configurar Colaboração em Tempo Real (Firebase Firestore)

1. Acesse o [Firebase Console](https://console.firebase.google.com/) e crie um projeto.
2. No menu lateral, vá em **Build → Firestore Database → Create database** (modo de produção).
3. Na aba **Rules** do Firestore, cole as regras recomendadas (também documentadas no final do `app.js`):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /listas/{listaId} {
      allow get, create, update: if true
        && request.resource.data.keys().hasAll(['name', 'items', 'updatedAt'])
        && request.resource.data.name is string
        && request.resource.data.name.size() <= 80
        && request.resource.data.items is list
        && request.resource.data.items.size() <= 300;
      allow list: if false;
      allow delete: if false;
    }
  }
}
```

4. Em **Project Settings → Your apps → Web (`</>`)**, registre um app web e copie o objeto `firebaseConfig`.
5. Cole as credenciais no bloco `firebaseConfig` no topo de `app.js`.

## 3. Deploy Estático

### GitHub Pages
1. Faça commit e push dos arquivos para a branch `main`.
2. No repositório no GitHub, vá em **Settings → Pages**.
3. Em **Build and deployment → Source**, escolha **Deploy from a branch**, selecione `main` e `/ (root)`, e salve.
4. O PWA estará acessível via HTTPS (requisito obrigatório para Service Worker e instalação no Android).

### Netlify
1. Arraste a pasta do projeto para [app.netlify.com/drop](https://app.netlify.com/drop) **ou** conecte o repositório GitHub.
2. Deixe **Build command** vazio e **Publish directory** como `.` (raiz).

## 4. Instalar no Celular (Android e iPhone)

### Android (Chrome)
1. Abra a URL HTTPS publicada no **Google Chrome**.
2. Toque no menu `⋮` → **Instalar aplicativo** (ou **Adicionar à tela inicial**).

### iPhone / iPad (Safari)
1. Abra a URL HTTPS publicada no **Safari** (o iOS só permite instalar PWAs pelo Safari).
2. Toque no botão **Compartilhar** (ícone de quadrado com seta para cima na barra inferior).
3. Role e toque em **Adicionar à Tela de Início** → **Adicionar**.

Em ambos os sistemas, o app abrirá em tela cheia (`standalone`), respeitando notch/Dynamic Island (`safe-area-inset-*`) e funcionando offline.

## 5. Personalizar Ícones PNG (Opcional)

Os arquivos `icons/icon-192.png` e `icons/icon-512.png` já estão prontos com margem segura para `maskable`. Caso edite `icons/icon.svg`, você pode regerá-los com ImageMagick ou Inkscape:

```bash
# Exemplo com Inkscape
inkscape icons/icon.svg -w 192 -h 192 -o icons/icon-192.png
inkscape icons/icon.svg -w 512 -h 512 -o icons/icon-512.png
```
