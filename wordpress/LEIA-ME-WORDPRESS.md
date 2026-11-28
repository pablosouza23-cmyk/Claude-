# BiniiPhones: instalação e configuração

São dois arquivos, instalados no WordPress:

| Arquivo | O que é | Onde instalar |
|---|---|---|
| `biniiphones-theme.zip` | Visual da loja: página inicial com iPhone 3D, vitrine, página de produto, carrinho, rodapé | Aparência > Temas > Adicionar novo > Enviar tema |
| `binii-core.zip` | Funções da loja: WhatsApp, condição/bateria/garantia/parcelamento, importador do catálogo, páginas institucionais, configuração do WooCommerce, SEO e segurança | Plugins > Adicionar novo > Enviar plugin |

Tudo pode ser feito pelo navegador do celular.

## 1. Hospedagem e WordPress

1. Contrate uma hospedagem WordPress com **PHP 8.1 ou superior**, **MySQL/MariaDB**, **SSL grátis (Let's Encrypt)** e **backup diário**.
2. No painel da hospedagem, use a instalação de WordPress em 1 clique e ligue o SSL no domínio.
3. Entre em `seudominio.com.br/wp-admin`.
4. Em **Configurações > Geral**, confirme que os dois endereços começam com `https://`, o idioma é **Português do Brasil** e o fuso é **São Paulo**.

## 2. WooCommerce

1. **Plugins > Adicionar novo**, procure **WooCommerce**, instale e ative.
2. Pode pular o assistente do WooCommerce: o Binii Core faz os ajustes para o Brasil no passo 4.

## 3. Tema e plugin

1. **Plugins > Adicionar novo > Enviar plugin**, escolha `binii-core.zip`, instale e ative.
2. **Aparência > Temas > Adicionar novo > Enviar tema**, escolha `biniiphones-theme.zip`, instale e ative.

## 4. Configurar a loja (1 clique)

**Binii Core > Configurar loja > Configurar loja agora**. Isso aplica:

- Real (R$), separadores brasileiros, venda para o Brasil;
- URLs amigáveis (`/produto/iphone-16-pro/`, `/categoria/iphones/`);
- controle de estoque;
- avaliações só de compradores verificados (avaliações reais);
- cadastro de cliente no checkout e acompanhamento de pedidos;
- páginas Início, Sobre, Contato, Perguntas frequentes, Privacidade, Trocas e devoluções, Termos de uso, Informações de entrega e Acompanhar pedido;
- menu principal: Início, iPhones, Smartphones, Acessórios, Apple Watch, Ofertas, Contato.

## 5. Dados da loja e WhatsApp

**Binii Core > Configurações**:

- **Número do WhatsApp** com DDI e DDD, só números (ex.: `5541999999999`). Todos os botões do site passam a usar esse número.
- **Mensagem dos produtos**: o `{produto}` é trocado pelo nome do aparelho com armazenamento e cor escolhidos. Ex.: *"Olá! Tenho interesse no iPhone 16 Pro Max (256 GB, Titânio-deserto) disponível na BiniiPhones…"*
- **Parcelas padrão** e se o parcelamento é **sem juros** (marque só se o seu meio de pagamento oferecer).
- **Razão social, CNPJ, endereço, e-mail, horário, garantia padrão e prazo de trocas.** Esses dados aparecem no rodapé e nas páginas legais **somente quando preenchidos**. Nada foi inventado.

## 6. Catálogo

**Binii Core > Catálogo > Importar catálogo**:

- iPhone 18 Pro e 18 Pro Max; 17, 17 Pro, 17 Pro Max e 17e; 16, 16 Plus, 16 Pro, 16 Pro Max e 16e; 15, 15 Plus, 15 Pro e 15 Pro Max; 14, 14 Plus, 14 Pro e 14 Pro Max;
- Apple Watch Series 11, Ultra 3 e SE 3; AirPods 4, AirPods Pro 3 e AirPods Max; carregadores, cabo, capa e película.

Cada iPhone entra com as capacidades e as cores oficiais do modelo, especificações básicas e imagens ilustrativas geradas a partir do 3D.

**Importante:**

- **Nenhum preço é cadastrado.** Sem preço, o site mostra **"Consultar preço"** e o botão do WhatsApp.
- Recomendado: importar como **rascunho** e publicar só os modelos que a loja tem.
- Troque as imagens ilustrativas pelas fotos reais dos aparelhos.

### Como cadastrar preço, estoque e condição

Em **Produtos > (produto) > Dados do produto**:

1. Aba **Variações**: para cada capacidade, informe **Preço** (à vista), **Preço promocional** (opcional, cria a etiqueta "-X%" automaticamente), estoque e, se quiser, **Preço parcelado total**. A variação aceita qualquer cor; para controlar o estoque por cor, crie variações "256 GB + Preto", "256 GB + Branco"…
2. Aba **BiniiPhones**: **Condição** (novo, seminovo, usado), **Saúde da bateria**, **Garantia**, **Parcelas**, **Modelo 3D** e **Especificações** (uma por linha, `Rótulo: valor`).
3. Para vender um seminovo do mesmo modelo, use **Duplicar** na lista de produtos, mude a condição e a categoria para "iPhones seminovos".
4. **Publicar / Rascunho** controla o que aparece. **Destacar** (a estrela na lista de produtos) coloca o produto em "Em destaque" na página inicial.

Cores novas: **Produtos > Atributos > Cor > Configurar termos**. Cada cor tem um seletor de cor (hexadecimal) usado nas bolinhas e no iPhone 3D.

## 7. Pagamentos (Pix e cartão)

Os pagamentos usam **credenciais reais da loja**; o site não simula pagamento aprovado.

1. Escolha um intermediador com Pix e cartão e crie a conta da loja (ex.: Mercado Pago, PagBank ou Pagar.me).
2. Instale o **plugin oficial** dele para WooCommerce.
3. Em **WooCommerce > Configurações > Pagamentos**, ative Pix e cartão e cole as **credenciais de produção** do painel do intermediador.
4. Faça uma compra de teste com valor baixo e estorne.

As formas ativas aparecem sozinhas no rodapé e nas Perguntas frequentes.

**CPF/CNPJ no checkout:** a maioria dos intermediadores exige CPF. Se o seu plugin não adicionar o campo, instale um plugin de campos brasileiros (ex.: "Brazilian Market on WooCommerce"). Se algum plugin pedir o checkout clássico, edite a página **Finalizar compra** e troque o bloco pelo shortcode `[woocommerce_checkout]`.

## 8. Frete

**WooCommerce > Configurações > Entrega > Adicionar zona** "Brasil" e adicione um método:

- integração com transportadoras/Correios (ex.: plugin do **Melhor Envio**), que calcula pelo CEP; ou
- frete fixo / frete grátis acima de um valor.

Cadastre **peso e dimensões** nos produtos para o cálculo funcionar.

## 9. Visual (sem código)

**Aparência > Personalizar > BiniiPhones**:

- **Banner principal:** textos, botões, modelo e cor do iPhone 3D, imagem alternativa e o modo dos efeitos 3D (Automático desliga em celulares fracos e com economia de dados).
- **Conheça o iPhone:** quais produtos aparecem (IDs); cores e especificações vêm do cadastro.
- **Banner de ofertas, Benefícios, Instagram (6 fotos), Rodapé** e quais seções mostrar.
- **Cores e fontes:** cor de destaque (padrão bordô `#6e1f2b`) e logo (Identidade do site > Logo).

Quando tiver a identidade oficial do Instagram (logo e cores), troque o logo e a cor de destaque aqui.

## 10. Antes de abrir

**Binii Core > Checklist de lançamento** mostra o que falta: SSL, WhatsApp, moeda, pagamento, frete, política de privacidade, CNPJ e URLs.

Também:

- **Revise as páginas institucionais** com os dados e regras reais. As políticas são modelos com base na LGPD e no Código de Defesa do Consumidor; vale a revisão de um advogado.
- Ative **backup diário** na hospedagem (ou UpdraftPlus) e mantenha WordPress, tema e plugins atualizados.
- Recomendado: **Wordfence** ou **Limit Login Attempts Reloaded** (proteção de login), **Akismet** (spam), um plugin de cache (LiteSpeed Cache se a hospedagem for LiteSpeed) e, opcionalmente, **Rank Math** ou **Yoast** para sitemap e SEO avançado.
- Em `wp-config.php`, adicione `define( 'DISALLOW_FILE_EDIT', true );`.

## O que já está pronto

- **iPhone 3D real** em WebGL (sem imagem fingindo 3D): estrutura metálica, vidro, câmeras, flash, LiDAR e botões; flutua, gira, inclina com o mouse, gira com o dedo, vira ao rolar a página, entra com animação e troca de cor e de modelo. Motor próprio de ~20 KB, sem dependências, só carregado na página inicial e pausado quando sai da tela. Em aparelhos fracos, sem WebGL ou com "redução de movimento" ativada, mostra imagem.
- **Animações:** uma entrada coordenada no banner, rotação ligada à rolagem, revelação dos produtos em sequência, parallax leve nas ofertas, transição suave entre páginas (View Transitions do navegador, que não afeta o SEO), skeleton nas imagens, ponto "voando" até o carrinho e aviso de produto adicionado. Tudo respeita "reduzir movimento".
- **Loja WooCommerce de verdade:** carrinho com contador animado, Comprar agora (vai direto ao checkout), cadastro e login, histórico e status de pedidos, cupons, e-mails automáticos, estoque, frete por CEP.
- **Pesquisa inteligente** com resultados enquanto digita.
- **WhatsApp:** botão flutuante em todas as páginas, botão em cada card e na página do produto com mensagem automática.
- **SEO:** URLs amigáveis, meta description e Open Graph (quando não há plugin de SEO), dados estruturados de produto com a condição do aparelho, imagens WebP com lazy loading.
- **Segurança:** XML-RPC desligado, versão do WordPress oculta, enumeração de usuários bloqueada, cabeçalhos de segurança, formulário de contato com nonce, honeypot, limite por IP e consentimento LGPD.

## Fontes sem Google (opcional, LGPD)

O tema carrega **Archivo Black** e **DM Sans** do Google Fonts. Para hospedar localmente, use o plugin **OMGF** ou desmarque a opção em Personalizar > BiniiPhones > Cores e fontes (o site usa a fonte do sistema).

## Elementor

Não é necessário. As páginas institucionais podem ser editadas com o editor de blocos ou com o Elementor, se preferir; a página inicial, o produto e a loja usam os modelos do tema.
