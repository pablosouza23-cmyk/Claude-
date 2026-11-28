<?php
/**
 * Funções auxiliares. Lê as configurações salvas pelo plugin Binii Core
 * (opção "binii_core"), então o tema funciona mesmo sem o plugin ativo.
 */
defined( 'ABSPATH' ) || exit;

function binii_opt( $key, $default = '' ) {
	$o = get_option( 'binii_core', array() );
	return ( is_array( $o ) && isset( $o[ $key ] ) && '' !== $o[ $key ] ) ? $o[ $key ] : $default;
}

function binii_default_wa_product_message() {
	return 'Olá! Tenho interesse no {produto} disponível na BiniiPhones. Poderia me passar mais informações?';
}

function binii_wa_number() {
	return preg_replace( '/\D+/', '', (string) binii_opt( 'whatsapp_number', '' ) );
}

/** Link do WhatsApp com mensagem pronta. Sem número configurado, leva à página de contato. */
function binii_wa_url( $message = '' ) {
	$n = binii_wa_number();
	if ( ! $n ) {
		$contact = get_page_by_path( 'contato' );
		return $contact ? get_permalink( $contact ) : home_url( '/' );
	}
	if ( '' === $message ) {
		$message = binii_opt( 'whatsapp_message_general', 'Olá! Vim pelo site da BiniiPhones e gostaria de atendimento.' );
	}
	return 'https://wa.me/' . $n . '?text=' . rawurlencode( $message );
}

function binii_wa_product_url( $product_name ) {
	$tpl = binii_opt( 'whatsapp_message_product', binii_default_wa_product_message() );
	return binii_wa_url( str_replace( '{produto}', $product_name, $tpl ) );
}

/** Escurece/clareia uma cor hexadecimal. */
function binii_shade( $hex, $f ) {
	$hex = ltrim( $hex, '#' );
	if ( 3 === strlen( $hex ) ) {
		$hex = $hex[0] . $hex[0] . $hex[1] . $hex[1] . $hex[2] . $hex[2];
	}
	$out = '#';
	for ( $i = 0; $i < 3; $i++ ) {
		$c    = (int) round( min( 255, max( 0, hexdec( substr( $hex, $i * 2, 2 ) ) * $f ) ) );
		$out .= str_pad( dechex( $c ), 2, '0', STR_PAD_LEFT );
	}
	return $out;
}

/** Mapa nome/slug da cor => hexadecimal (termos do atributo "Cor"). */
function binii_color_map() {
	$map = array();
	if ( ! taxonomy_exists( 'pa_cor' ) ) {
		return $map;
	}
	$terms = get_terms( array( 'taxonomy' => 'pa_cor', 'hide_empty' => false ) );
	if ( is_wp_error( $terms ) ) {
		return $map;
	}
	foreach ( $terms as $t ) {
		$hex = get_term_meta( $t->term_id, 'binii_hex', true );
		if ( $hex ) {
			$map[ $t->slug ] = $hex;
			$map[ $t->name ] = $hex;
		}
	}
	return $map;
}

/** Link de página por slug (as páginas são criadas pelo Binii Core). */
function binii_page_link( $slug, $fallback = '' ) {
	$p = get_page_by_path( $slug );
	return $p ? get_permalink( $p ) : ( $fallback ? $fallback : home_url( '/' . $slug . '/' ) );
}

function binii_cat_link( $slug ) {
	$t = get_term_by( 'slug', $slug, 'product_cat' );
	if ( $t && ! is_wp_error( $t ) ) {
		$l = get_term_link( $t );
		if ( ! is_wp_error( $l ) ) {
			return $l;
		}
	}
	return function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' );
}

/** Menu de reserva enquanto o administrador não monta um em Aparência > Menus. */
function binii_fallback_menu( $args = array() ) {
	$on_sale = function_exists( 'wc_get_page_permalink' ) ? add_query_arg( 'ofertas', '1', wc_get_page_permalink( 'shop' ) ) : home_url( '/' );
	$items   = array(
		__( 'Início', 'biniiphones' )      => home_url( '/' ),
		__( 'iPhones', 'biniiphones' )     => binii_cat_link( 'iphones' ),
		__( 'Smartphones', 'biniiphones' ) => binii_cat_link( 'outros-smartphones' ),
		__( 'Acessórios', 'biniiphones' )  => binii_cat_link( 'acessorios' ),
		__( 'Apple Watch', 'biniiphones' ) => binii_cat_link( 'apple-watch' ),
		__( 'Ofertas', 'biniiphones' )     => $on_sale,
		__( 'Contato', 'biniiphones' )     => binii_page_link( 'contato' ),
	);
	$out = '<ul>';
	foreach ( $items as $label => $url ) {
		$out .= '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
	}
	echo $out . '</ul>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

function binii_footer_menu( $location, $fallback ) {
	if ( has_nav_menu( $location ) ) {
		wp_nav_menu( array( 'theme_location' => $location, 'container' => false, 'depth' => 1 ) );
		return;
	}
	echo '<ul>';
	foreach ( $fallback as $label => $url ) {
		echo '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
	}
	echo '</ul>';
}

function binii_wordmark() {
	$name  = get_bloginfo( 'name' );
	$parts = preg_split( '/\s+/', trim( $name ? $name : 'BINII PHONES' ), 2 );
	if ( 1 === count( $parts ) && stripos( $parts[0], 'phones' ) ) {
		$parts = array( str_ireplace( 'phones', '', $parts[0] ), 'PHONES' );
	}
	return '<span class="wordmark">' . esc_html( strtoupper( $parts[0] ) ) . ( isset( $parts[1] ) ? '<small>' . esc_html( strtoupper( $parts[1] ) ) . '</small>' : '' ) . '</span>';
}
