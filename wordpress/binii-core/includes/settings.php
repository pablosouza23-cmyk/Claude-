<?php
/**
 * Tela "Binii Core" no painel: Configurações, Configurar loja, Catálogo e Páginas.
 */
defined( 'ABSPATH' ) || exit;

function binii_core_fields() {
	return array(
		'WhatsApp'     => array(
			'whatsapp_number'          => array( 'Número do WhatsApp', 'text', 'Com DDI e DDD, só números. Ex.: 5541999999999' ),
			'whatsapp_message_general' => array( 'Mensagem do botão geral', 'textarea', '' ),
			'whatsapp_message_product' => array( 'Mensagem dos produtos', 'textarea', 'Use {produto} onde deve entrar o nome do aparelho (com armazenamento e cor escolhidos).' ),
			'whatsapp_float'           => array( 'Mostrar botão flutuante em todas as páginas', 'checkbox', '' ),
			'whatsapp_float_label'     => array( 'Texto do botão flutuante', 'text', '' ),
		),
		'Preços e parcelamento' => array(
			'installments_default'       => array( 'Parcelas padrão', 'number', 'Quantidade usada quando o produto não define outra. 0 ou 1 = não mostrar parcelamento.' ),
			'installments_interest_free' => array( 'Exibir "sem juros" quando o total parcelado for igual ao preço à vista', 'checkbox', 'Marque só se o seu meio de pagamento realmente oferece parcelas sem juros.' ),
			'ask_price_label'            => array( 'Texto para produto sem preço', 'text', '' ),
			'pix_label'                  => array( 'Linha extra de pagamento na página do produto', 'text', 'Opcional. Ex.: "5% de desconto no Pix" — só se a loja oferecer.' ),
		),
		'Dados da loja' => array(
			'store_name'      => array( 'Nome da loja', 'text', '' ),
			'company_name'    => array( 'Razão social', 'text', 'Aparece no rodapé e nas páginas legais. Deixe vazio até ter o dado oficial.' ),
			'cnpj'            => array( 'CNPJ', 'text', '' ),
			'store_address'   => array( 'Endereço', 'text', 'Só se a loja tiver endereço para divulgar.' ),
			'store_email'     => array( 'E-mail de atendimento', 'text', '' ),
			'store_phone'     => array( 'Telefone', 'text', '' ),
			'store_hours'     => array( 'Horário de atendimento', 'text', 'Ex.: Seg. a sáb., 9h às 18h' ),
			'instagram_url'   => array( 'Link do Instagram', 'text', '' ),
			'warranty_default'=> array( 'Garantia padrão', 'textarea', 'Texto informado pela loja (ex.: prazo e cobertura). Vazio = não exibe garantia.' ),
			'shipping_note'   => array( 'Aviso de entrega na página do produto', 'text', 'Opcional. Ex.: "Enviamos para todo o Brasil" — só se for verdade.' ),
			'returns_days'    => array( 'Prazo para trocas e devoluções (dias)', 'number', 'Usado na política de trocas. Compras online: mínimo legal de 7 dias (art. 49 do CDC).' ),
		),
		'Site na Netlify' => array(
			'frontend_url'       => array( 'Endereço do site (Netlify)', 'text', 'Ex.: https://biniiphones.netlify.app — usado no botão "Voltar para a BiniiPhones" depois do pedido.' ),
			'netlify_build_hook' => array( 'Build hook da Netlify', 'text', 'Netlify > Project configuration > Build & deploy > Build hooks. Quando você salvar um produto, o site é publicado de novo em cerca de 2 minutos. Preço e estoque já atualizam na hora.' ),
		),
		'Diferenciais da loja (site)' => array(
			'why1_title' => array( 'Diferencial 1: título', 'text', 'Descreva apenas o que a loja realmente oferece. Vazio = usa os textos padrão do site.' ),
			'why1_text'  => array( 'Diferencial 1: texto', 'textarea', '' ),
			'why2_title' => array( 'Diferencial 2: título', 'text', '' ),
			'why2_text'  => array( 'Diferencial 2: texto', 'textarea', '' ),
			'why3_title' => array( 'Diferencial 3: título', 'text', '' ),
			'why3_text'  => array( 'Diferencial 3: texto', 'textarea', '' ),
			'why4_title' => array( 'Diferencial 4: título', 'text', '' ),
			'why4_text'  => array( 'Diferencial 4: texto', 'textarea', '' ),
		),
	);
}

function binii_core_default_settings() {
	return array(
		'whatsapp_number'          => '',
		'whatsapp_message_general' => 'Olá! Vim pelo site da BiniiPhones e gostaria de atendimento.',
		'whatsapp_message_product' => 'Olá! Tenho interesse no {produto} disponível na BiniiPhones. Poderia me passar mais informações?',
		'whatsapp_float'           => '1',
		'whatsapp_float_label'     => 'Fale com a gente',
		'installments_default'     => '12',
		'installments_interest_free' => '',
		'ask_price_label'          => 'Consultar preço',
		'store_name'               => 'BiniiPhones',
		'instagram_url'            => 'https://www.instagram.com/biniiphones/',
		'returns_days'             => '7',
	);
}

add_action( 'admin_menu', function () {
	add_menu_page( 'Binii Core', 'Binii Core', 'manage_woocommerce', 'binii-core', 'binii_core_render_page', 'dashicons-smartphone', 56 );
} );

add_action( 'admin_init', function () {
	register_setting( 'binii_core', 'binii_core', array( 'sanitize_callback' => 'binii_core_sanitize' ) );
} );

function binii_core_sanitize( $in ) {
	$out = array();
	foreach ( binii_core_fields() as $group ) {
		foreach ( $group as $key => $f ) {
			$v = isset( $in[ $key ] ) ? $in[ $key ] : '';
			switch ( $f[1] ) {
				case 'checkbox':
					$out[ $key ] = $v ? '1' : '';
					break;
				case 'number':
					$out[ $key ] = '' === $v ? '' : (string) absint( $v );
					break;
				case 'textarea':
					$out[ $key ] = sanitize_textarea_field( $v );
					break;
				default:
					$out[ $key ] = in_array( $key, array( 'instagram_url', 'frontend_url', 'netlify_build_hook' ), true ) ? esc_url_raw( $v ) : sanitize_text_field( $v );
			}
		}
	}
	$out['whatsapp_number'] = preg_replace( '/\D+/', '', $out['whatsapp_number'] );
	return $out;
}

function binii_core_render_page() {
	$tab  = isset( $_GET['tab'] ) ? sanitize_key( $_GET['tab'] ) : 'settings'; // phpcs:ignore
	$tabs = array( 'settings' => 'Configurações', 'setup' => 'Configurar loja', 'catalog' => 'Catálogo', 'pages' => 'Páginas', 'checklist' => 'Checklist de lançamento' );
	echo '<div class="wrap"><h1>Binii Core</h1><nav class="nav-tab-wrapper">';
	foreach ( $tabs as $k => $label ) {
		echo '<a class="nav-tab' . ( $tab === $k ? ' nav-tab-active' : '' ) . '" href="' . esc_url( admin_url( 'admin.php?page=binii-core&tab=' . $k ) ) . '">' . esc_html( $label ) . '</a>';
	}
	echo '</nav>';
	if ( isset( $_GET['binii_msg'] ) ) { // phpcs:ignore
		echo '<div class="notice notice-success"><p>' . esc_html( sanitize_text_field( wp_unslash( $_GET['binii_msg'] ) ) ) . '</p></div>'; // phpcs:ignore
	}
	switch ( $tab ) {
		case 'setup':
			function_exists( 'binii_core_render_setup' ) ? binii_core_render_setup() : print( '<p>Ative o WooCommerce.</p>' );
			break;
		case 'catalog':
			function_exists( 'binii_core_render_catalog' ) ? binii_core_render_catalog() : print( '<p>Ative o WooCommerce.</p>' );
			break;
		case 'pages':
			binii_core_render_pages();
			break;
		case 'checklist':
			binii_core_render_checklist();
			break;
		default:
			binii_core_render_settings();
	}
	echo '</div>';
}

function binii_core_render_settings() {
	$o = wp_parse_args( get_option( 'binii_core', array() ), binii_core_default_settings() );
	echo '<form method="post" action="options.php">';
	settings_fields( 'binii_core' );
	foreach ( binii_core_fields() as $title => $group ) {
		echo '<h2>' . esc_html( $title ) . '</h2><table class="form-table" role="presentation">';
		foreach ( $group as $key => $f ) {
			$v  = isset( $o[ $key ] ) ? $o[ $key ] : '';
			$id = 'binii_' . $key;
			echo '<tr><th scope="row"><label for="' . esc_attr( $id ) . '">' . esc_html( $f[0] ) . '</label></th><td>';
			if ( 'textarea' === $f[1] ) {
				echo '<textarea class="large-text" rows="3" id="' . esc_attr( $id ) . '" name="binii_core[' . esc_attr( $key ) . ']">' . esc_textarea( $v ) . '</textarea>';
			} elseif ( 'checkbox' === $f[1] ) {
				echo '<input type="checkbox" id="' . esc_attr( $id ) . '" name="binii_core[' . esc_attr( $key ) . ']" value="1" ' . checked( $v, '1', false ) . '>';
			} else {
				echo '<input class="regular-text" type="' . ( 'number' === $f[1] ? 'number' : 'text' ) . '" id="' . esc_attr( $id ) . '" name="binii_core[' . esc_attr( $key ) . ']" value="' . esc_attr( $v ) . '">';
			}
			if ( $f[2] ) {
				echo '<p class="description">' . esc_html( $f[2] ) . '</p>';
			}
			echo '</td></tr>';
		}
		echo '</table>';
	}
	submit_button( 'Salvar configurações' );
	echo '</form>';
	echo '<p>Banner, textos da página inicial, cores e imagens: <a href="' . esc_url( admin_url( 'customize.php?autofocus[panel]=binii' ) ) . '">Aparência &gt; Personalizar &gt; BiniiPhones</a>.</p>';
}

function binii_core_render_checklist() {
	$checks = array(
		array( is_ssl(), 'Certificado SSL ativo (endereço com https)', 'Ative o SSL gratuito (Let\'s Encrypt) no painel da hospedagem e mude os endereços em Configurações > Geral.' ),
		array( (bool) binii_core_opt( 'whatsapp_number' ), 'Número do WhatsApp configurado', 'Preencha em Binii Core > Configurações.' ),
		array( function_exists( 'WC' ) && 'BRL' === get_option( 'woocommerce_currency' ), 'Moeda em Real (R$)', 'Use Binii Core > Configurar loja.' ),
		array( binii_core_has_gateway(), 'Pelo menos um meio de pagamento ativo (Pix/cartão)', 'Instale o gateway escolhido (ex.: Mercado Pago, PagBank ou Pagar.me) e informe as credenciais reais em WooCommerce > Configurações > Pagamentos.' ),
		array( binii_core_has_shipping(), 'Frete configurado', 'Crie uma zona "Brasil" em WooCommerce > Configurações > Entrega e adicione um método (ex.: Melhor Envio ou Correios).' ),
		array( (bool) get_option( 'wp_page_for_privacy_policy' ), 'Política de privacidade definida', 'Use Binii Core > Páginas e revise o texto com os dados reais.' ),
		array( (bool) binii_core_opt( 'cnpj' ) || (bool) binii_core_opt( 'company_name' ), 'Dados legais (razão social/CNPJ) preenchidos', 'O Código de Defesa do Consumidor e o Decreto 7.962/2013 exigem identificação do vendedor em lojas online.' ),
		array( '/%postname%/' === get_option( 'permalink_structure' ), 'URLs amigáveis ativas', 'Use Binii Core > Configurar loja.' ),
		array( defined( 'WPSEO_VERSION' ) || defined( 'RANK_MATH_VERSION' ), 'Plugin de SEO instalado (opcional)', 'O Binii Core já gera meta descriptions básicas; Rank Math ou Yoast adicionam sitemap e controle fino.' ),
	);
	echo '<h2>Antes de abrir a loja</h2><table class="widefat striped"><tbody>';
	foreach ( $checks as $c ) {
		echo '<tr><td style="width:28px">' . ( $c[0] ? '✅' : '⬜' ) . '</td><td><strong>' . esc_html( $c[1] ) . '</strong>' . ( $c[0] ? '' : '<br><span class="description">' . esc_html( $c[2] ) . '</span>' ) . '</td></tr>';
	}
	echo '</tbody></table><p class="description">Backups e atualizações: ative backup diário na hospedagem (ou UpdraftPlus) e mantenha WordPress, tema e plugins atualizados.</p>';
}

function binii_core_has_gateway() {
	if ( ! function_exists( 'WC' ) || ! WC()->payment_gateways() ) {
		return false;
	}
	foreach ( WC()->payment_gateways()->payment_gateways() as $g ) {
		if ( 'yes' === $g->enabled && ! in_array( $g->id, array( 'cod', 'cheque' ), true ) ) {
			return true;
		}
	}
	return false;
}

function binii_core_has_shipping() {
	if ( ! class_exists( 'WC_Shipping_Zones' ) ) {
		return false;
	}
	foreach ( WC_Shipping_Zones::get_zones() as $z ) {
		if ( ! empty( $z['shipping_methods'] ) ) {
			return true;
		}
	}
	return false;
}
