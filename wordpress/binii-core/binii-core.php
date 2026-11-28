<?php
/**
 * Plugin Name: Binii Core
 * Description: Funcionalidades da loja BiniiPhones: API do catálogo e checkout para o site da Netlify, WhatsApp configurável, condição/bateria/garantia/parcelamento nos produtos, importador do catálogo inicial, páginas institucionais, configuração do WooCommerce para o Brasil, SEO e segurança básicos.
 * Version: 1.1.0
 * Author: BiniiPhones
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * WC requires at least: 8.0
 * Text Domain: binii-core
 * License: GPLv2 or later
 */
defined( 'ABSPATH' ) || exit;

define( 'BINII_CORE_VERSION', '1.1.0' );
define( 'BINII_CORE_FILE', __FILE__ );
define( 'BINII_CORE_DIR', plugin_dir_path( __FILE__ ) );
define( 'BINII_CORE_URL', plugin_dir_url( __FILE__ ) );

/** Declara compatibilidade com o armazenamento de pedidos de alto desempenho (HPOS). */
add_action( 'before_woocommerce_init', function () {
	if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
	}
} );

function binii_core_opt( $key, $default = '' ) {
	$o = get_option( 'binii_core', array() );
	return ( is_array( $o ) && isset( $o[ $key ] ) && '' !== $o[ $key ] ) ? $o[ $key ] : $default;
}

require BINII_CORE_DIR . 'includes/settings.php';
require BINII_CORE_DIR . 'includes/pages.php';
require BINII_CORE_DIR . 'includes/frontend.php';
require BINII_CORE_DIR . 'includes/security.php';

add_action( 'plugins_loaded', function () {
	if ( ! class_exists( 'WooCommerce' ) ) {
		add_action( 'admin_notices', function () {
			echo '<div class="notice notice-error"><p><strong>Binii Core:</strong> instale e ative o WooCommerce para usar a loja.</p></div>';
		} );
		return;
	}
	require BINII_CORE_DIR . 'includes/product-fields.php';
	require BINII_CORE_DIR . 'includes/importer.php';
	require BINII_CORE_DIR . 'includes/setup.php';
	require BINII_CORE_DIR . 'includes/headless.php';
} );

register_activation_hook( __FILE__, function () {
	if ( ! get_option( 'binii_core' ) ) {
		add_option( 'binii_core', binii_core_default_settings() );
	}
	set_transient( 'binii_core_welcome', 1, 60 );
} );

add_action( 'admin_notices', function () {
	if ( get_transient( 'binii_core_welcome' ) ) {
		delete_transient( 'binii_core_welcome' );
		echo '<div class="notice notice-success is-dismissible"><p><strong>Binii Core ativado.</strong> Próximo passo: <a href="' . esc_url( admin_url( 'admin.php?page=binii-core&tab=setup' ) ) . '">configurar a loja em 1 clique</a>.</p></div>';
	}
} );
