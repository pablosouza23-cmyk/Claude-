<?php
/**
 * BiniiPhones — funções do tema.
 */
defined( 'ABSPATH' ) || exit;

define( 'BINII_THEME_VERSION', '1.0.0' );
define( 'BINII_THEME_URI', get_template_directory_uri() );
define( 'BINII_THEME_DIR', get_template_directory() );

require BINII_THEME_DIR . '/inc/icons.php';
require BINII_THEME_DIR . '/inc/helpers.php';
require BINII_THEME_DIR . '/inc/customizer.php';
if ( class_exists( 'WooCommerce' ) ) {
	require BINII_THEME_DIR . '/inc/woocommerce.php';
}

add_action( 'after_setup_theme', function () {
	load_theme_textdomain( 'biniiphones', BINII_THEME_DIR . '/languages' );
	add_theme_support( 'title-tag' );
	add_theme_support( 'post-thumbnails' );
	add_theme_support( 'responsive-embeds' );
	add_theme_support( 'html5', array( 'search-form', 'gallery', 'caption', 'style', 'script', 'navigation-widgets' ) );
	add_theme_support( 'custom-logo', array( 'height' => 80, 'width' => 260, 'flex-height' => true, 'flex-width' => true ) );
	add_theme_support( 'woocommerce', array(
		'thumbnail_image_width' => 600,
		'single_image_width'    => 1100,
		'product_grid'          => array( 'default_columns' => 4, 'default_rows' => 4 ),
	) );
	register_nav_menus( array(
		'primary'         => __( 'Menu principal', 'biniiphones' ),
		'footer_cats'     => __( 'Rodapé: categorias', 'biniiphones' ),
		'footer_help'     => __( 'Rodapé: atendimento', 'biniiphones' ),
		'footer_policies' => __( 'Rodapé: políticas', 'biniiphones' ),
	) );
} );

/** Fontes, estilos e scripts. */
add_action( 'wp_enqueue_scripts', function () {
	if ( get_theme_mod( 'binii_google_fonts', true ) ) {
		wp_enqueue_style( 'binii-fonts', 'https://fonts.googleapis.com/css2?family=Archivo+Black&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap', array(), null );
	}
	wp_enqueue_style( 'binii-main', BINII_THEME_URI . '/assets/css/main.css', array(), BINII_THEME_VERSION );
	$accent = sanitize_hex_color( get_theme_mod( 'binii_accent', '#a7822e' ) );
	if ( $accent ) {
		wp_add_inline_style( 'binii-main', ':root{--accent:' . $accent . ';--accent-hi:' . binii_shade( $accent, 1.3 ) . ';}' );
	}

	$needs_3d = is_front_page() || ( function_exists( 'is_product' ) && is_product() && get_theme_mod( 'binii_3d_product', false ) );
	if ( $needs_3d && 'off' !== get_theme_mod( 'binii_3d_mode', 'auto' ) ) {
		wp_enqueue_script( 'binii-3d', BINII_THEME_URI . '/assets/js/binii-3d.js', array(), BINII_THEME_VERSION, true );
	}
	wp_enqueue_script( 'binii-main', BINII_THEME_URI . '/assets/js/main.js', array(), BINII_THEME_VERSION, true );
	wp_localize_script( 'binii-main', 'BINII', array(
		'ajaxUrl'    => admin_url( 'admin-ajax.php' ),
		'nonce'      => wp_create_nonce( 'binii_search' ),
		'mode3d'     => get_theme_mod( 'binii_3d_mode', 'auto' ),
		'accent'     => $accent ? $accent : '#a7822e',
		'brand'      => strtoupper( get_bloginfo( 'name' ) ),
		'today'      => date_i18n( 'l, j \d\e F' ),
		'waNumber'   => binii_wa_number(),
		'waTemplate' => binii_opt( 'whatsapp_message_product', binii_default_wa_product_message() ),
		'colors'     => binii_color_map(),
	) );
} );

/** Pré-conexão com o Google Fonts. */
add_filter( 'wp_resource_hints', function ( $urls, $type ) {
	if ( 'preconnect' === $type && get_theme_mod( 'binii_google_fonts', true ) ) {
		$urls[] = array( 'href' => 'https://fonts.gstatic.com', 'crossorigin' );
	}
	return $urls;
}, 10, 2 );

/** Scripts do tema não bloqueiam a renderização. */
add_filter( 'script_loader_tag', function ( $tag, $handle ) {
	if ( in_array( $handle, array( 'binii-main', 'binii-3d' ), true ) && false === strpos( $tag, ' defer' ) ) {
		$tag = str_replace( ' src=', ' defer src=', $tag );
	}
	return $tag;
}, 10, 2 );

/** Remove emojis (peso desnecessário). */
add_action( 'init', function () {
	remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
	remove_action( 'wp_print_styles', 'print_emoji_styles' );
} );

add_filter( 'body_class', function ( $classes ) {
	if ( is_front_page() ) {
		$classes[] = 'home';
	}
	return $classes;
} );
