<?php
/**
 * Personalizar (Aparência > Personalizar > BiniiPhones).
 * Textos do banner, iPhone 3D, vitrine, ofertas, benefícios, Instagram e rodapé.
 */
defined( 'ABSPATH' ) || exit;

function binii_mod( $key ) {
	$d = binii_mod_defaults();
	return get_theme_mod( $key, isset( $d[ $key ] ) ? $d[ $key ] : '' );
}

function binii_mod_defaults() {
	return array(
		'binii_hero_line1'     => 'Tecnologia',
		'binii_hero_line2'     => 'que define',
		'binii_hero_line3'     => 'seu estilo.',
		'binii_hero_sub'       => 'Descubra uma nova experiência com os melhores dispositivos Apple na BiniiPhones.',
		'binii_hero_btn1'      => 'Explorar iPhones',
		'binii_hero_btn1_url'  => '',
		'binii_hero_btn2'      => 'Conhecer ofertas',
		'binii_hero_btn2_url'  => '#ofertas',
		'binii_hero_layout'    => 'plateau',
		'binii_hero_color'     => '#5c1f2a',
		'binii_hero_caption'   => 'iPhone 18 Pro em Bordô',
		'binii_hero_image'     => '',
		'binii_showcase_title' => "DESIGN.\nPOTÊNCIA.\nPERFEIÇÃO.",
		'binii_showcase_ids'   => '',
		'binii_offer_title'    => 'SEU PRÓXIMO IPHONE ESTÁ AQUI.',
		'binii_offer_text'     => 'Encontre tecnologia, qualidade e condições especiais na BiniiPhones.',
		'binii_offer_btn'      => 'Conferir produtos',
		'binii_offer_url'      => '',
		'binii_offer_img1'     => '',
		'binii_offer_img2'     => '',
		'binii_b1_title'       => 'Atendimento no WhatsApp',
		'binii_b1_text'        => 'Tire dúvidas sobre modelo, cor e estado do aparelho antes de comprar.',
		'binii_b2_title'       => 'Pix e cartão',
		'binii_b2_text'        => 'Pague como preferir, com parcelamento quando disponível.',
		'binii_b3_title'       => 'Compra protegida',
		'binii_b3_text'        => 'Site com SSL e seus dados tratados conforme a LGPD.',
		'binii_b4_title'       => 'Acompanhe o pedido',
		'binii_b4_text'        => 'Status e código de rastreio na sua conta.',
		'binii_insta_title'    => '@biniiphones',
		'binii_insta_text'     => 'Lançamentos, chegadas e bastidores no nosso Instagram.',
		'binii_footer_about'   => 'iPhones novos e seminovos, Apple Watch, AirPods e acessórios, com atendimento direto pelo WhatsApp.',
	);
}

add_action( 'customize_register', function ( WP_Customize_Manager $wp ) {
	$d = binii_mod_defaults();
	$wp->add_panel( 'binii', array( 'title' => 'BiniiPhones', 'priority' => 20 ) );

	$text = function ( $section, $key, $label, $type = 'text', $desc = '' ) use ( $wp, $d ) {
		$wp->add_setting( $key, array(
			'default'           => isset( $d[ $key ] ) ? $d[ $key ] : '',
			'sanitize_callback' => 'url' === $type ? 'esc_url_raw' : ( 'textarea' === $type ? 'sanitize_textarea_field' : 'sanitize_text_field' ),
			'transport'         => 'refresh',
		) );
		$wp->add_control( $key, array( 'section' => $section, 'label' => $label, 'type' => 'url' === $type ? 'text' : $type, 'description' => $desc ) );
	};
	$image = function ( $section, $key, $label, $desc = '' ) use ( $wp ) {
		$wp->add_setting( $key, array( 'default' => '', 'sanitize_callback' => 'absint' ) );
		$wp->add_control( new WP_Customize_Media_Control( $wp, $key, array( 'section' => $section, 'label' => $label, 'mime_type' => 'image', 'description' => $desc ) ) );
	};

	// Identidade
	$wp->add_section( 'binii_brand', array( 'title' => 'Cores e fontes', 'panel' => 'binii' ) );
	$wp->add_setting( 'binii_accent', array( 'default' => '#a7822e', 'sanitize_callback' => 'sanitize_hex_color' ) );
	$wp->add_control( new WP_Customize_Color_Control( $wp, 'binii_accent', array( 'section' => 'binii_brand', 'label' => 'Cor de destaque' ) ) );
	$wp->add_setting( 'binii_google_fonts', array( 'default' => true, 'sanitize_callback' => 'wp_validate_boolean' ) );
	$wp->add_control( 'binii_google_fonts', array( 'section' => 'binii_brand', 'type' => 'checkbox', 'label' => 'Carregar fontes Archivo Black e DM Sans do Google Fonts', 'description' => 'Desmarque se preferir hospedar as fontes localmente (ver LEIA-ME).' ) );

	// Banner principal
	$wp->add_section( 'binii_hero', array( 'title' => 'Banner principal (iPhone 3D)', 'panel' => 'binii' ) );
	$text( 'binii_hero', 'binii_hero_line1', 'Título, linha 1' );
	$text( 'binii_hero', 'binii_hero_line2', 'Título, linha 2' );
	$text( 'binii_hero', 'binii_hero_line3', 'Título, linha 3' );
	$text( 'binii_hero', 'binii_hero_sub', 'Texto de apoio', 'textarea' );
	$text( 'binii_hero', 'binii_hero_btn1', 'Botão 1' );
	$text( 'binii_hero', 'binii_hero_btn1_url', 'Link do botão 1', 'url', 'Vazio = categoria iPhones.' );
	$text( 'binii_hero', 'binii_hero_btn2', 'Botão 2' );
	$text( 'binii_hero', 'binii_hero_btn2_url', 'Link do botão 2', 'url' );
	$wp->add_setting( 'binii_hero_layout', array( 'default' => 'plateau', 'sanitize_callback' => 'sanitize_key' ) );
	$wp->add_control( 'binii_hero_layout', array( 'section' => 'binii_hero', 'type' => 'select', 'label' => 'Modelo do iPhone 3D', 'choices' => binii_layout_choices() ) );
	$wp->add_setting( 'binii_hero_color', array( 'default' => '#5c1f2a', 'sanitize_callback' => 'sanitize_hex_color' ) );
	$wp->add_control( new WP_Customize_Color_Control( $wp, 'binii_hero_color', array( 'section' => 'binii_hero', 'label' => 'Cor do iPhone 3D' ) ) );
	$text( 'binii_hero', 'binii_hero_caption', 'Legenda abaixo do aparelho' );
	$image( 'binii_hero', 'binii_hero_image', 'Imagem alternativa (sem 3D)', 'Usada em celulares de baixo desempenho ou com o 3D desligado. PNG/WebP com fundo transparente.' );
	$wp->add_setting( 'binii_3d_mode', array( 'default' => 'auto', 'sanitize_callback' => 'sanitize_key' ) );
	$wp->add_control( 'binii_3d_mode', array(
		'section' => 'binii_hero', 'type' => 'radio', 'label' => 'Efeitos 3D',
		'choices' => array( 'auto' => 'Automático: desliga em aparelhos fracos ou com economia de dados (recomendado)', 'always' => 'Sempre ligado', 'off' => 'Desligado: usa a imagem alternativa' ),
	) );

	// Conheça o iPhone
	$wp->add_section( 'binii_showcase', array( 'title' => 'Seção "Conheça o iPhone"', 'panel' => 'binii' ) );
	$text( 'binii_showcase', 'binii_showcase_title', 'Título', 'textarea' );
	$text( 'binii_showcase', 'binii_showcase_ids', 'IDs dos produtos (até 4, separados por vírgula)', 'text', 'Vazio = os 4 iPhones publicados mais recentes. As cores e especificações vêm do cadastro de cada produto.' );

	// Ofertas
	$wp->add_section( 'binii_offer', array( 'title' => 'Banner de ofertas', 'panel' => 'binii' ) );
	$text( 'binii_offer', 'binii_offer_title', 'Título' );
	$text( 'binii_offer', 'binii_offer_text', 'Texto', 'textarea' );
	$text( 'binii_offer', 'binii_offer_btn', 'Botão' );
	$text( 'binii_offer', 'binii_offer_url', 'Link do botão', 'url', 'Vazio = loja filtrada por ofertas.' );
	$image( 'binii_offer', 'binii_offer_img1', 'Imagem 1 (aparelho em destaque)' );
	$image( 'binii_offer', 'binii_offer_img2', 'Imagem 2 (opcional)' );

	// Benefícios
	$wp->add_section( 'binii_benefits', array( 'title' => 'Benefícios da loja', 'panel' => 'binii', 'description' => 'Descreva apenas o que a loja realmente oferece.' ) );
	for ( $i = 1; $i <= 4; $i++ ) {
		$text( 'binii_benefits', "binii_b{$i}_title", "Benefício $i: título" );
		$text( 'binii_benefits', "binii_b{$i}_text", "Benefício $i: texto", 'textarea' );
	}

	// Instagram
	$wp->add_section( 'binii_insta', array( 'title' => 'Instagram', 'panel' => 'binii', 'description' => 'O link do perfil fica em Binii Core > Configurações. Envie até 6 imagens de publicações.' ) );
	$text( 'binii_insta', 'binii_insta_title', 'Título' );
	$text( 'binii_insta', 'binii_insta_text', 'Texto', 'textarea' );
	for ( $i = 1; $i <= 6; $i++ ) {
		$image( 'binii_insta', "binii_insta_{$i}", "Imagem $i" );
		$text( 'binii_insta', "binii_insta_{$i}_url", "Link da publicação $i", 'url' );
	}

	// Seções da home
	$wp->add_section( 'binii_home', array( 'title' => 'Seções da página inicial', 'panel' => 'binii' ) );
	foreach ( array( 'cats' => 'Categorias', 'featured' => 'Em destaque', 'showcase' => 'Conheça o iPhone', 'offers' => 'Ofertas', 'shelf' => 'Vitrine (mais vendidos, novidades, Apple)', 'benefits' => 'Benefícios', 'reviews' => 'Avaliações', 'insta' => 'Instagram' ) as $k => $label ) {
		$wp->add_setting( "binii_show_$k", array( 'default' => true, 'sanitize_callback' => 'wp_validate_boolean' ) );
		$wp->add_control( "binii_show_$k", array( 'section' => 'binii_home', 'type' => 'checkbox', 'label' => $label ) );
	}

	// Rodapé
	$wp->add_section( 'binii_footer', array( 'title' => 'Rodapé', 'panel' => 'binii' ) );
	$text( 'binii_footer', 'binii_footer_about', 'Texto sobre a loja', 'textarea' );
} );

function binii_layout_choices() {
	return array(
		'plateau'  => 'iPhone 17 Pro / 18 Pro (platô de câmeras)',
		'triple'   => 'iPhone 14 Pro a 16 Pro (três câmeras)',
		'vertical' => 'iPhone 16 / 17 (duas câmeras na vertical)',
		'diagonal' => 'iPhone 14 / 15 (duas câmeras na diagonal)',
		'single'   => 'iPhone 16e / 17e (câmera única)',
	);
}

function binii_media_url( $key, $size = 'large' ) {
	$id = absint( get_theme_mod( $key, 0 ) );
	return $id ? wp_get_attachment_image_url( $id, $size ) : '';
}
