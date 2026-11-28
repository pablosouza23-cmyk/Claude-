<?php
/**
 * "Configurar loja em 1 clique": ajustes do WooCommerce para o Brasil.
 */
defined( 'ABSPATH' ) || exit;

function binii_core_setup_items() {
	return array(
		'Moeda Real (R$), separadores brasileiros e país Brasil',
		'URLs amigáveis (/produto/iphone-16-pro/, /categoria/iphones/)',
		'Controle de estoque ligado',
		'Avaliações somente de compradores verificados (avaliações reais)',
		'Checkout com cadastro de conta e acompanhamento de pedidos',
		'Páginas institucionais e página inicial estática',
		'Menu principal com as categorias',
	);
}

function binii_core_render_setup() {
	echo '<h2>Configurar loja</h2><p>Aplica de uma vez:</p><ul style="list-style:disc;padding-left:20px">';
	foreach ( binii_core_setup_items() as $i ) {
		echo '<li>' . esc_html( $i ) . '</li>';
	}
	echo '</ul><p>Pagamentos (Pix e cartão) e frete dependem das suas contas nesses serviços. Veja a aba Checklist de lançamento e o LEIA-ME.</p>';
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="binii_setup">';
	wp_nonce_field( 'binii_setup' );
	submit_button( 'Configurar loja agora' );
	echo '</form>';
}

add_action( 'admin_post_binii_setup', function () {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'Sem permissão.' );
	}
	check_admin_referer( 'binii_setup' );
	$opts = array(
		'woocommerce_currency'                         => 'BRL',
		'woocommerce_currency_pos'                     => 'left_space',
		'woocommerce_price_thousand_sep'               => '.',
		'woocommerce_price_decimal_sep'                => ',',
		'woocommerce_price_num_decimals'               => '2',
		'woocommerce_default_country'                  => get_option( 'woocommerce_default_country' ) && 0 === strpos( get_option( 'woocommerce_default_country' ), 'BR' ) ? get_option( 'woocommerce_default_country' ) : 'BR',
		'woocommerce_allowed_countries'                => 'specific',
		'woocommerce_specific_allowed_countries'       => array( 'BR' ),
		'woocommerce_ship_to_countries'                => '',
		'woocommerce_manage_stock'                     => 'yes',
		'woocommerce_enable_reviews'                   => 'yes',
		'woocommerce_review_rating_verification_label' => 'yes',
		'woocommerce_review_rating_verification_required' => 'yes',
		'woocommerce_enable_review_rating'             => 'yes',
		'woocommerce_review_rating_required'           => 'yes',
		'woocommerce_enable_signup_and_login_from_checkout' => 'yes',
		'woocommerce_enable_myaccount_registration'    => 'yes',
		'woocommerce_enable_ajax_add_to_cart'          => 'yes',
		'woocommerce_enable_shipping_calc'             => 'yes',
		'woocommerce_shipping_cost_requires_address'   => 'no',
		'woocommerce_weight_unit'                      => 'kg',
		'woocommerce_dimension_unit'                   => 'cm',
		'woocommerce_calc_taxes'                       => 'no',
	);
	foreach ( $opts as $k => $v ) {
		update_option( $k, $v );
	}
	global $wp_rewrite;
	update_option( 'permalink_structure', '/%postname%/' );
	update_option( 'woocommerce_permalinks', array( 'product_base' => 'produto', 'category_base' => 'categoria', 'tag_base' => 'etiqueta', 'attribute_base' => '', 'use_verbose_page_rules' => false ) );
	binii_create_pages();
	binii_create_menu();
	$wp_rewrite->set_permalink_structure( '/%postname%/' );
	flush_rewrite_rules();
	wp_safe_redirect( admin_url( 'admin.php?page=binii-core&tab=checklist&binii_msg=' . rawurlencode( 'Loja configurada. Agora importe o catálogo e conclua o checklist.' ) ) );
	exit;
} );

function binii_create_menu() {
	$name = 'Menu principal BiniiPhones';
	if ( wp_get_nav_menu_object( $name ) ) {
		return;
	}
	$menu_id = wp_create_nav_menu( $name );
	if ( is_wp_error( $menu_id ) ) {
		return;
	}
	$add = function ( $title, $url ) use ( $menu_id ) {
		wp_update_nav_menu_item( $menu_id, 0, array( 'menu-item-title' => $title, 'menu-item-url' => $url, 'menu-item-status' => 'publish', 'menu-item-type' => 'custom' ) );
	};
	$cat = function ( $slug ) {
		$t = get_term_by( 'slug', $slug, 'product_cat' );
		return $t ? get_term_link( $t ) : home_url( '/categoria/' . $slug . '/' );
	};
	$add( 'Início', home_url( '/' ) );
	$add( 'iPhones', $cat( 'iphones' ) );
	$add( 'Smartphones', $cat( 'outros-smartphones' ) );
	$add( 'Acessórios', $cat( 'acessorios' ) );
	$add( 'Apple Watch', $cat( 'apple-watch' ) );
	$add( 'Ofertas', add_query_arg( 'ofertas', '1', wc_get_page_permalink( 'shop' ) ) );
	$add( 'Contato', home_url( '/contato/' ) );
	$locations            = get_theme_mod( 'nav_menu_locations', array() );
	$locations['primary'] = $menu_id;
	set_theme_mod( 'nav_menu_locations', $locations );
}
