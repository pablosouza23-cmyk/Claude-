# BINI iPHONES — site (Netlify) + loja (WordPress/WooCommerce)

## Como as peças se conectam

```
Site na Netlify (este projeto)          WordPress + WooCommerce (sua hospedagem)
─────────────────────────────           ─────────────────────────────────────────
Página inicial, loja, filtros,  ──lê──▶  /wp-json/binii/v1/catalog   (plugin Binii Core)
páginas de cada iPhone, carrinho         produtos, preços, estoque, fotos, avaliações

"Finalizar compra"              ──────▶  /?binii_cart=…  → checkout do WooCommerce
                                          Pix, cartão, frete, cupons, cadastro, pedidos

Salvou um produto no painel     ◀─────  build hook da Netlify (o site é publicado de novo)
```

- **Sem WordPress conectado:** o site funciona com o catálogo inicial (iPhone 14 ao 18 Pro Max, MacBook, iPad, Apple Watch, AirPods e acessórios), mostra "Consultar preço" e o carrinho é finalizado pelo **WhatsApp**.
- **Com WordPress conectado:** preços, estoque, ofertas, seminovos, fotos e avaliações vêm do WooCommerce. O botão **Finalizar compra** leva ao checkout real (Pix e cartão pelo gateway configurado).
- Nenhuma senha ou chave fica no código. O site só lê dados que já são públicos na loja.

## Publicar na Netlify (pelo celular)

O projeto **biniiphones** já existe na sua conta da Netlify.

1. Abra **app.netlify.com** > projeto **biniiphones** > **Project configuration** > **Build & deploy** > **Link repository**.
2. Escolha **GitHub**, autorize, selecione o repositório e o ramo (branch) indicado na mensagem de entrega.
3. A Netlify lê o `netlify.toml`: comando `node build.mjs`, pasta `dist`. Toque em **Deploy**.
4. Em **Environment variables**, crie:
   - `WHATSAPP_NUMBER` = seu número com DDI e DDD, só números (ex.: `5541999999999`)
   - `WP_URL` = endereço do WordPress, quando ele estiver no ar (ex.: `https://loja.biniiphones.com.br`)
5. **Deploys > Trigger deploy** para publicar com as variáveis.

Domínio próprio: **Domain management > Add a domain**. O SSL é automático.

## Conectar o WordPress

1. Instale o WordPress + WooCommerce na hospedagem e o plugin **Binii Core 1.1** (`binii-core.zip`). O tema `biniiphones-theme.zip` continua servindo para as páginas de checkout, conta e pedidos.
2. **Binii Core > Configurar loja** (1 clique), depois **Catálogo > Importar catálogo**.
3. **Binii Core > Configurações > Site na Netlify**:
   - **Endereço do site:** `https://biniiphones.netlify.app` (ou o seu domínio)
   - **Build hook:** crie em Netlify > Build & deploy > **Build hooks** e cole aqui.
4. Na Netlify, preencha `WP_URL` e publique de novo.

Teste: abra `SEU-WORDPRESS/wp-json/binii/v1/catalog` no navegador. Deve aparecer uma lista de produtos.

## Painel do dia a dia (tudo no WordPress)

| Quero… | Onde |
|---|---|
| Cadastrar produto, fotos, preço, estoque | Produtos > Adicionar novo |
| Preço por capacidade/cor | Produto > Dados do produto > Variações |
| Condição, saúde da bateria, garantia, parcelas, especificações | Produto > aba **BINI iPhones** |
| Promoção | Preço promocional (gera a etiqueta "-X%" e entra em "Ofertas") |
| Seminovo | Duplicar produto > condição **Seminovo** > categoria **iPhones seminovos** > fotos reais |
| Pedidos, clientes, cupons | WooCommerce > Pedidos / Clientes / Marketing > Cupons |
| Pix e cartão | WooCommerce > Configurações > Pagamentos (plugin oficial do gateway + credenciais de produção) |
| Frete | WooCommerce > Configurações > Entrega |
| WhatsApp, dados legais, diferenciais | Binii Core > Configurações |

Preço e estoque aparecem no site na hora. Produto novo, foto nova ou texto novo aparecem após a nova publicação automática (cerca de 2 minutos com o build hook).

## O que tem no site

- **Página inicial com 12 seções:** iPhone 3D em luz dourada, apresentação da marca com o logo animado, iPhone em destaque que gira com a rolagem e troca de cor, linha de iPhones, ecossistema Apple, tecnologia em detalhes, ofertas, seminovos, acessórios, diferenciais, Instagram, avaliações reais (só aparecem quando existem) e chamada final.
- **Loja com filtros:** categoria, modelo, preço, armazenamento, cor, condição e disponibilidade, com ordenação e endereço compartilhável.
- **Página própria para cada iPhone:** galeria com zoom (traseira, frente, câmeras, lateral e cada cor), 3D com ângulos e cores, especificações, armazenamento, preço por variação, Comprar agora, Adicionar ao carrinho, Comprar pelo WhatsApp e relacionados.
- **3D:** Three.js (materiais físicos e reflexos de ambiente), com volta automática para um motor WebGL próprio se o Three.js não carregar. Em aparelhos fracos, com economia de dados ou com "reduzir movimento", mostra imagem.
- **Animações:** entrada com o logo, título revelado linha a linha, rotação 3D ligada à rolagem, parallax, zoom progressivo, revelações em sequência, transição entre páginas e microinterações. GSAP/ScrollTrigger refinam quando disponíveis; tudo respeita "reduzir movimento".
- **SEO:** título e descrição por página, URLs amigáveis, `sitemap.xml`, `robots.txt`, Open Graph, dados estruturados (Store, WebSite com busca, Product com condição, BreadcrumbList).
- **Segurança:** HTTPS, HSTS, CSP, X-Frame-Options e demais cabeçalhos em `_headers`. Formulário de contato da Netlify com anti-spam e consentimento LGPD.

## Imagens

As imagens atuais são **renderizações 3D** de cada modelo, nas cores oficiais. Para fotos reais, cadastre-as no WooCommerce: quando um produto tem fotos próprias, o site passa a usá-las automaticamente.

As fotos do Apple Newsroom são liberadas para uso jornalístico, não comercial. Use fotos próprias ou as fornecidas pelo seu distribuidor. Nos seminovos, use sempre fotos do aparelho real.

## Logo

O logo atual é provisório. Para trocar:

- `assets/img/brand/mark.svg` (símbolo, favicon e tela de carregamento);
- a marca em texto no `build.mjs` (constantes `LOGO_MARK` e `LOGO`);
- `assets/img/brand/icon-*.png` e `assets/img/og.jpg` (ícones e imagem de compartilhamento).

## Desenvolvimento

```
node build.mjs                        # gera dist/
WP_URL=https://sua-loja node build.mjs  # gera usando o WooCommerce
```
Sem dependências: não precisa de `npm install`.
