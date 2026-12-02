# Estoque da loja (Nitti)

Sistema de controle de estoque para quem vende na Shopee, hospedado na **Cloudflare Pages**, com os dados no banco **Cloudflare D1** e acesso protegido por senha.

## Funcionalidades

- **Painel**: unidades e valor do estoque, produtos acabando, vendas, lucro, investimento em compras e últimas movimentações.
- **Produtos**: foto, estoque editável, custo, preço de venda, preço sugerido pelas taxas da Shopee, lucro e margem. Venda em kits (ex.: 12 unidades).
- **Dar baixa**: leitura do código de barras (leitor USB/Bluetooth, foto ou digitação), com desfazer.
- **Registrar pedido / Pedidos**: vendas com baixa no estoque e cálculo de lucro.
- **Compras**: investimento por fornecedor e por mês, com filtro de período.
- **Taxas e margem**: margem desejada, imposto, embalagem e tabela de comissão da Shopee (vigente desde 01/10/2026; confira na Central do Vendedor).

## Como está organizado

```
public/            página (Cloudflare Pages serve esta pasta)
  index.html       a página
  app.js           o sistema
  api.js           liga a página à API (login, banco, fotos)
  _headers         cabeçalhos de segurança (CSP etc.)
functions/         API (Pages Functions = Workers)
  _middleware.js   exige login em /api e nas fotos; bloqueia pedidos de outros sites
  api/login.js     login com senha e bloqueio após 5 tentativas erradas (15 min)
  api/db/...       ler e gravar produtos, pedidos, compras, baixas, config
  api/fotos/...    enviar e apagar fotos
  _blob/[id].js    entregar as fotos
lib/seguranca.js   sessão assinada (HMAC), comparação de senha em tempo constante
migrations/        estrutura do banco D1
src/index.html     versão em arquivo único (gera a pasta public/)
tools/             gerar_public.py
test/              servidor local que imita a Cloudflare, para testes
```

## Segurança

- Tudo (dados e fotos) exige login. Sem senha, a API responde 401.
- Senha guardada como **segredo** na Cloudflare (`APP_PASSWORD`), nunca no código.
- Sessão em cookie `__Host-` com `HttpOnly`, `Secure`, `SameSite=Strict`, assinado com HMAC-SHA256 (`SESSION_SECRET`), válido por 30 dias.
- Bloqueio de força bruta: 5 senhas erradas por IP bloqueiam o login por 15 minutos.
- Pedidos de escrita vindos de outros sites são recusados (proteção CSRF).
- Content-Security-Policy rígida: só scripts do próprio site (e o leitor de código de barras do jsDelivr, em versão fixa).
- A API só aceita as coleções do sistema, ids validados, JSON de até 256 KB e fotos de verdade (JPG, PNG, WEBP, GIF) de até 1,2 MB. A página reduz a foto antes de enviar.

## Publicar na Cloudflare (passo a passo)

Tudo pelo painel em **dash.cloudflare.com**, no plano gratuito.

1. **Criar o banco**: *Storage & Databases → D1 SQL Database → Create* → nome `estoque-nitti`.
2. **Criar as tabelas**: abra o banco → aba **Console** → cole o conteúdo de `migrations/0001_inicial.sql` → **Execute**.
3. **(Opcional) Importar seus dados**: no mesmo Console, cole o arquivo de dados que você recebeu à parte (`dados-estoque-cloudflare.sql`) → **Execute**. Esse arquivo **não** fica no GitHub.
4. **Criar o site**: *Workers & Pages → Create → Pages → Connect to Git* → escolha o repositório `estoque-nitti`.
   - Framework preset: **None**
   - Build command: *(deixe vazio)*
   - Build output directory: `public`
   - Clique em **Save and Deploy**.
5. **Ligar o banco ao site**: no projeto → *Settings → Bindings → Add → D1 database* → Variable name `DB` → banco `estoque-nitti` → Save.
6. **Criar os segredos**: *Settings → Variables and Secrets → Add*, tipo **Secret**:
   - `APP_PASSWORD`: a senha para entrar (mínimo 8 caracteres; use uma senha forte).
   - `SESSION_SECRET`: um texto aleatório com 32 caracteres ou mais (não precisa decorar).
7. **Publicar de novo** para aplicar: *Deployments* → no último → **Retry deployment**.
8. Abra o endereço `https://estoque-nitti.pages.dev` (ou o que a Cloudflare mostrar) e entre com a senha.

Sem os passos 5 a 7, a página mostra "Sistema não configurado".

**Camada extra (opcional):** *Zero Trust → Access → Applications* permite exigir também um código enviado ao seu e-mail antes de abrir o site.

## Atualizar o sistema

Edite `src/index.html`, rode `python3 tools/gerar_public.py` e envie ao GitHub. A Cloudflare publica sozinha a cada envio.

## Testar no computador

```
node test/servidor-local.mjs
```

Abre em `http://localhost:8788` com a senha de teste `senha-teste-123` e um banco temporário na memória (Node 22 ou mais novo).

## Backup

O D1 guarda o histórico dos últimos 30 dias (*Time Travel*) e permite voltar o banco para qualquer momento desse período.
