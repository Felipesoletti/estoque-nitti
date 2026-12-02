# Estoque da loja

Sistema de controle de estoque para quem vende na Shopee: produtos com foto, preço, custo e lucro; venda em kits; baixa por código de barras; registro de pedidos e compras por fornecedor; painel com os principais números.

## Funcionalidades

- **Painel**: unidades e valor do estoque, produtos acabando, vendas, lucro, investimento em compras e últimas movimentações.
- **Produtos**: foto, estoque editável, custo, preço de venda, preço sugerido pelas taxas da Shopee, lucro e margem. Venda em kits (ex.: 12 unidades).
- **Dar baixa**: leitura do código de barras (leitor USB/Bluetooth, foto ou digitação), com desfazer.
- **Registrar pedido / Pedidos**: vendas com baixa no estoque e cálculo de lucro.
- **Compras**: investimento por fornecedor e por mês, com filtro de período.
- **Taxas e margem**: margem desejada, imposto, embalagem e tabela de comissão da Shopee (vigente desde 01/10/2026).

## Como funciona

É uma página única (`index.html`), sem dependências de build. Fontes vêm do Google Fonts e o leitor de código de barras por foto carrega a biblioteca `@zxing/library` do jsDelivr.

## Importante: armazenamento de dados

Os dados (produtos, pedidos, compras, fotos) são guardados pelo armazenamento das páginas do Claude (`claude.use("db")` e `claude.use("assets")`). **Aberta fora do Claude** (por exemplo, pelo GitHub Pages), a página carrega, mas mostra que o armazenamento não está disponível e não salva nada. Para rodar de forma independente, é preciso trocar essa camada por outro armazenamento (localStorage, Firebase, Supabase etc.).

As taxas da Shopee mudam com o tempo: confira na Central do Vendedor.
