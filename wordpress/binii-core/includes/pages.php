<?php
/**
 * Páginas institucionais. Os dados da empresa entram por shortcodes que leem
 * Binii Core > Configurações — nada de CNPJ, endereço ou política inventados.
 */
defined( 'ABSPATH' ) || exit;

function binii_pages_definitions() {
	$note = '<!-- Revise este texto com os dados e regras reais da loja. Trechos entre [binii_se] só aparecem quando o dado está preenchido em Binii Core > Configurações. -->';
	return array(
		'inicio' => array( 'Início', '' ),
		'sobre' => array( 'Sobre a BiniiPhones', $note . '
<p>A BiniiPhones vende iPhones novos e seminovos, Apple Watch, AirPods e acessórios, com atendimento direto pelo WhatsApp.</p>
<!-- Conte aqui a história da loja: desde quando atende, onde, e o que a diferencia. -->
[binii_se campo="company_name"]<p><strong>Razão social:</strong> [binii_info campo="company_name"]</p>[/binii_se]
[binii_se campo="cnpj"]<p><strong>CNPJ:</strong> [binii_info campo="cnpj"]</p>[/binii_se]
[binii_se campo="store_address"]<p><strong>Endereço:</strong> [binii_info campo="store_address"]</p>[/binii_se]
<p>[binii_whatsapp texto="Falar com a BiniiPhones"]</p>' ),
		'contato' => array( 'Contato', $note . '
<p>O jeito mais rápido de falar com a gente é pelo WhatsApp.</p>
<p>[binii_whatsapp texto="Chamar no WhatsApp"]</p>
[binii_se campo="store_email"]<p><strong>E-mail:</strong> [binii_info campo="store_email"]</p>[/binii_se]
[binii_se campo="store_phone"]<p><strong>Telefone:</strong> [binii_info campo="store_phone"]</p>[/binii_se]
[binii_se campo="store_hours"]<p><strong>Horário:</strong> [binii_info campo="store_hours"]</p>[/binii_se]
[binii_se campo="store_address"]<p><strong>Endereço:</strong> [binii_info campo="store_address"]</p>[/binii_se]
<h2>Envie uma mensagem</h2>
[binii_contato]' ),
		'perguntas-frequentes' => array( 'Perguntas frequentes', $note . '
<div class="faq">
<details><summary>Qual a diferença entre novo e seminovo?</summary><div><p>Novo é o aparelho sem uso anterior. Seminovo já teve dono e foi revisado pela loja; a condição, a saúde da bateria e a garantia de cada aparelho aparecem na página do produto.</p></div></details>
<details><summary>Como vejo a saúde da bateria?</summary><div><p>Nos seminovos e usados, a porcentagem informada pela loja aparece na página do produto. Se tiver dúvida, peça fotos pelo WhatsApp antes de comprar.</p></div></details>
<details><summary>Os aparelhos têm garantia?</summary><div><p>[binii_info campo="warranty_default" vazio="A garantia de cada aparelho aparece na página do produto. Confirme as condições pelo WhatsApp."]</p><p>Além da garantia da loja, todo produto tem a garantia legal de 90 dias para defeitos, prevista no Código de Defesa do Consumidor.</p></div></details>
<details><summary>Quais são as formas de pagamento?</summary><div><p>[binii_pagamentos]</p></div></details>
<details><summary>Quanto custa o frete e qual o prazo?</summary><div><p>O valor e o prazo são calculados pelo CEP no carrinho, antes de finalizar a compra. Veja também <a href="[binii_url p=informacoes-de-entrega]">Informações de entrega</a>.</p></div></details>
<details><summary>Como acompanho meu pedido?</summary><div><p>Entre em <a href="[binii_url p=minha-conta]">Minha conta</a> &gt; Pedidos, ou use a página <a href="[binii_url p=acompanhar-pedido]">Acompanhar pedido</a> com o número do pedido e o e-mail da compra.</p></div></details>
<details><summary>Posso comprar pelo WhatsApp?</summary><div><p>Sim. Em cada produto há o botão "Comprar pelo WhatsApp", que já envia o modelo escolhido para o nosso atendimento.</p></div></details>
<details><summary>Posso desistir da compra?</summary><div><p>Em compras feitas pela internet, você pode desistir em até 7 dias após receber o produto (art. 49 do CDC). Veja a <a href="[binii_url p=trocas-e-devolucoes]">Política de trocas e devoluções</a>.</p></div></details>
</div>' ),
		'politica-de-privacidade' => array( 'Política de privacidade', $note . '<!-- Modelo de referência. Revise com um profissional de direito antes de publicar. -->
<p>Esta política explica como [binii_info campo="store_name" vazio="a BiniiPhones"] trata os dados pessoais de quem usa este site, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
<h2>Quem é o controlador</h2>
<p>[binii_info campo="company_name" vazio="BiniiPhones"][binii_se campo="cnpj"], CNPJ [binii_info campo="cnpj"][/binii_se][binii_se campo="store_address"], com endereço em [binii_info campo="store_address"][/binii_se].</p>
<h2>Quais dados coletamos</h2>
<ul><li>Cadastro e pedido: nome, CPF, e-mail, telefone e endereço de entrega.</li><li>Pagamento: processado pela empresa de pagamento escolhida no checkout; a loja não armazena os dados completos do cartão.</li><li>Navegação: cookies necessários para o carrinho, o login e a segurança do site.</li><li>Mensagens enviadas pelo formulário de contato ou pelo WhatsApp.</li></ul>
<h2>Para que usamos</h2>
<ul><li>Processar e entregar pedidos, emitir documentos fiscais e prestar atendimento (execução de contrato e obrigação legal).</li><li>Prevenir fraudes e manter o site seguro (legítimo interesse).</li><li>Enviar novidades e ofertas, somente com o seu consentimento, que pode ser retirado a qualquer momento.</li></ul>
<h2>Com quem compartilhamos</h2>
<p>Empresas de pagamento, transportadoras e serviços de hospedagem, apenas no necessário para cada finalidade, e autoridades quando a lei exigir.</p>
<h2>Seus direitos</h2>
<p>Você pode pedir confirmação de tratamento, acesso, correção, anonimização, portabilidade, eliminação e informações sobre compartilhamento (art. 18 da LGPD). Escreva para [binii_info campo="store_email" vazio="o nosso atendimento"] ou chame no [binii_whatsapp texto="WhatsApp" estilo="link"].</p>
<h2>Por quanto tempo guardamos</h2>
<p>Pelo tempo necessário para cumprir as finalidades acima e as obrigações legais, como as fiscais.</p>' ),
		'trocas-e-devolucoes' => array( 'Política de trocas e devoluções', $note . '
<h2>Direito de arrependimento</h2>
<p>Em compras online, você pode desistir em até [binii_info campo="returns_days" vazio="7"] dias corridos a partir do recebimento do produto (art. 49 do Código de Defesa do Consumidor). O valor pago é devolvido integralmente.</p>
<h2>Produto com defeito</h2>
<p>Todo produto tem a garantia legal de 90 dias para defeitos (art. 26 do CDC).[binii_se campo="warranty_default"] Além dela, a loja oferece: [binii_info campo="warranty_default"][/binii_se]</p>
<h2>Como solicitar</h2>
<p>Fale com a gente pelo [binii_whatsapp texto="WhatsApp" estilo="link"] informando o número do pedido. Vamos orientar o envio e, quando for o caso, a coleta.</p>
<!-- Acrescente aqui as condições da loja: estado em que o produto deve voltar, acessórios, prazo de análise e de reembolso. -->' ),
		'termos-de-uso' => array( 'Termos de uso', $note . '
<p>Ao usar este site e comprar na [binii_info campo="store_name" vazio="BiniiPhones"], você concorda com estes termos.</p>
<h2>Produtos e preços</h2>
<p>Fotos podem ser ilustrativas. Condição, armazenamento, cor, saúde da bateria (quando aplicável) e garantia de cada aparelho estão descritos na página do produto. Preços e disponibilidade podem mudar sem aviso; vale o valor exibido no momento da finalização da compra.</p>
<h2>Pedidos</h2>
<p>O pedido é confirmado após a aprovação do pagamento. Se um produto ficar indisponível após a compra, você será avisado e poderá escolher outro item ou receber o reembolso integral.</p>
<h2>Conta do cliente</h2>
<p>Você é responsável por manter sua senha em segurança e por informar dados corretos para entrega e faturamento.</p>
<h2>Identificação do vendedor</h2>
<p>[binii_info campo="company_name" vazio="BiniiPhones"][binii_se campo="cnpj"], CNPJ [binii_info campo="cnpj"][/binii_se][binii_se campo="store_address"], [binii_info campo="store_address"][/binii_se].</p>' ),
		'informacoes-de-entrega' => array( 'Informações de entrega', $note . '
<p>O valor e o prazo do frete são calculados pelo CEP no carrinho, antes do pagamento.</p>
<p>O prazo começa a contar após a aprovação do pagamento. Quando o pedido for enviado, você recebe um e-mail e pode acompanhar o status em <a href="[binii_url p=minha-conta]">Minha conta</a> ou na página <a href="[binii_url p=acompanhar-pedido]">Acompanhar pedido</a>.</p>
<!-- Informe aqui: regiões atendidas, transportadoras, se há retirada no local e prazo de postagem. -->' ),
		'acompanhar-pedido' => array( 'Acompanhar pedido', '<p>Digite o número do pedido (está no e-mail de confirmação) e o e-mail usado na compra.</p>
[woocommerce_order_tracking]
<p>Também dá para ver todos os seus pedidos em <a href="[binii_url p=minha-conta]">Minha conta</a>.</p>' ),
	);
}

function binii_create_pages() {
	$ids = array();
	foreach ( binii_pages_definitions() as $slug => $def ) {
		$page = get_page_by_path( $slug );
		if ( $page ) {
			$ids[ $slug ] = $page->ID;
			continue;
		}
		$ids[ $slug ] = wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_title' => $def[0], 'post_name' => $slug, 'post_content' => $def[1] ) );
	}
	if ( ! empty( $ids['politica-de-privacidade'] ) ) {
		update_option( 'wp_page_for_privacy_policy', $ids['politica-de-privacidade'] );
	}
	if ( ! empty( $ids['termos-de-uso'] ) ) {
		update_option( 'woocommerce_terms_page_id', $ids['termos-de-uso'] );
	}
	if ( ! empty( $ids['inicio'] ) ) {
		update_option( 'show_on_front', 'page' );
		update_option( 'page_on_front', $ids['inicio'] );
	}
	return $ids;
}

function binii_core_render_pages() {
	echo '<h2>Páginas institucionais</h2><p>Cria (sem sobrescrever as que já existem): ' . esc_html( implode( ', ', wp_list_pluck( binii_pages_definitions(), 0 ) ) ) . '.</p>';
	echo '<p>Os textos usam os dados de Binii Core &gt; Configurações. CNPJ, endereço e garantia só aparecem quando preenchidos. Revise cada página antes de publicar a loja.</p>';
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="binii_pages">';
	wp_nonce_field( 'binii_pages' );
	submit_button( 'Criar páginas' );
	echo '</form>';
}

add_action( 'admin_post_binii_pages', function () {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'Sem permissão.' );
	}
	check_admin_referer( 'binii_pages' );
	binii_create_pages();
	wp_safe_redirect( admin_url( 'admin.php?page=binii-core&tab=pages&binii_msg=' . rawurlencode( 'Páginas criadas. Revise os textos em Páginas.' ) ) );
	exit;
} );
