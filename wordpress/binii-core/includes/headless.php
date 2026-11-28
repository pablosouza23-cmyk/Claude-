<?php
/**
 * Integração com o site da Netlify (frontend separado):
 * - API pública e somente leitura do catálogo: /wp-json/binii/v1/catalog
 * - Passagem do carrinho do site para o checkout do WooCommerce: /?binii_cart=ID:QTD:cor,...
 * - Gatilho de nova publicação na Netlify quando produtos mudam (build hook).
 * Nenhuma chave ou senha é exposta: a API só entrega dados que já são públicos na loja.
 */
defined( 'ABSPATH' ) || exit;

/* ---------------- API do catálogo ---------------- */
add_action( 'rest_api_init', function () {
	register_rest_route( 'binii/v1', '/catalog', array(
		'methods'             => 'GET',
		'permission_callback' => '__return_true',
		'callback'            => 'binii_headless_catalog',
	) );
} );

/* CORS: o catálogo é público; o site da Netlify (ou qualquer origem) pode ler. */
add_filter( 'rest_pre_serve_request', function ( $served, $result, $request ) {
	if ( 0 === strpos( $request->get_route(), '/binii/v1/' ) ) {
		header( 'Access-Control-Allow-Origin: *' );
		header( 'Access-Control-Allow-Methods: GET, OPTIONS' );
		header( 'Cache-Control: public, max-age=120' );
	}
	return $served;
}, 10, 3 );

function binii_headless_illustrative_ids() {
	$map = get_option( 'binii_catalog_media', array() );
	return array_map( 'intval', array_values( is_array( $map ) ? $map : array() ) );
}

function binii_headless_price( $v ) {
	return '' === (string) $v ? null : round( (float) $v, 2 );
}

function binii_headless_product( $p, $illus ) {
	$id   = $p->get_id();
	$cats = wp_get_post_terms( $id, 'product_cat', array( 'fields' => 'all' ) );
	$slugs = array();
	foreach ( (array) $cats as $t ) {
		$slugs[] = $t->slug;
		foreach ( get_ancestors( $t->term_id, 'product_cat' ) as $a ) {
			$at = get_term( $a, 'product_cat' );
			if ( $at && ! is_wp_error( $at ) ) {
				$slugs[] = $at->slug;
			}
		}
	}
	$layout   = $p->get_meta( '_binii_layout' );
	$is_phone = $layout || in_array( 'iphones', $slugs, true );
	$cond     = $p->get_meta( '_binii_condition' );
	if ( $is_phone && in_array( $cond, array( 'novo', 'seminovo', 'usado' ), true ) ) {
		$slugs[] = 'iphones';
		$slugs[] = 'iphones-' . ( 'novo' === $cond ? 'novos' : ( 'seminovo' === $cond ? 'seminovos' : 'usados' ) );
	}
	$colors = array();
	foreach ( (array) wc_get_product_terms( $id, 'pa_cor', array( 'fields' => 'all' ) ) as $t ) {
		$colors[] = array( 'name' => $t->name, 'slug' => $t->slug, 'hex' => get_term_meta( $t->term_id, 'binii_hex', true ) ?: '#888888' );
	}
	$storage = wc_get_product_terms( $id, 'pa_armazenamento', array( 'fields' => 'names', 'orderby' => 'menu_order' ) );

	// Fotos reais (as ilustrações importadas ficam de fora: o site usa os renders 3D dele)
	$img_ids = array_values( array_filter( array_merge( array( (int) $p->get_image_id() ), array_map( 'intval', $p->get_gallery_image_ids() ) ) ) );
	$real    = array_values( array_diff( $img_ids, $illus ) );
	$images  = null;
	if ( $real ) {
		$gallery = array();
		foreach ( $real as $i => $aid ) {
			$gallery[] = array( 'src' => wp_get_attachment_image_url( $aid, 'large' ), 'label' => get_post_meta( $aid, '_wp_attachment_image_alt', true ) ?: sprintf( 'Foto %d', $i + 1 ) );
		}
		$images = array( 'main' => $gallery[0]['src'], 'alt' => isset( $gallery[1] ) ? $gallery[1]['src'] : '', 'gallery' => $gallery, 'colors' => array(), 'illustrative' => false );
	}

	$n_default = absint( binii_core_opt( 'installments_default', 0 ) );
	$n         = absint( $p->get_meta( '_binii_installments' ) ) ?: $n_default;
	$variations = array();
	if ( $p->is_type( 'variable' ) ) {
		foreach ( $p->get_available_variations( 'objects' ) as $v ) {
			$attrs = $v->get_attributes();
			$color = '';
			if ( ! empty( $attrs['pa_cor'] ) ) {
				$ct    = get_term_by( 'slug', $attrs['pa_cor'], 'pa_cor' );
				$color = $ct ? $ct->name : '';
			}
			$st = '';
			if ( ! empty( $attrs['pa_armazenamento'] ) ) {
				$sterm = get_term_by( 'slug', $attrs['pa_armazenamento'], 'pa_armazenamento' );
				$st    = $sterm ? $sterm->name : '';
			}
			$tot          = (float) $v->get_meta( '_binii_installment_total' );
			$variations[] = array(
				'id'           => $v->get_id(),
				'storage'      => $st,
				'color'        => $color,
				'price'        => binii_headless_price( $v->get_price() ),
				'regular'      => binii_headless_price( $v->get_regular_price() ),
				'sale'         => $v->is_on_sale(),
				'stock'        => $v->get_stock_status(),
				'qty'          => $v->managing_stock() ? (int) $v->get_stock_quantity() : null,
				'installments' => $n > 1 ? array( 'n' => $n, 'total' => $tot ?: null ) : null,
			);
		}
	}
	$price  = binii_headless_price( $p->get_price() );
	$from   = $p->is_type( 'variable' ) && $p->get_variation_price( 'min' ) !== $p->get_variation_price( 'max' );
	$total  = (float) $p->get_meta( '_binii_installment_total' );
	$line   = preg_match( '/iPhone\s+(\d+)/i', $p->get_name(), $m ) ? 'iPhone ' . $m[1] : '';
	return array(
		'slug'         => $p->get_slug(),
		'catalog_slug' => $p->get_meta( '_binii_catalog_slug' ),
		'name'         => $p->get_name(),
		'type'         => $is_phone ? 'iphone' : 'simple',
		'line'         => $line,
		'layout'       => $layout,
		'cc'           => (bool) $p->get_meta( '_binii_camera_control' ),
		'condition'    => $cond,
		'battery'      => $p->get_meta( '_binii_battery' ) ? (int) $p->get_meta( '_binii_battery' ) : null,
		'warranty'     => (string) $p->get_meta( '_binii_warranty' ),
		'specs'        => is_array( $p->get_meta( '_binii_specs' ) ) ? array_values( $p->get_meta( '_binii_specs' ) ) : array(),
		'storage'      => array_values( (array) $storage ),
		'colors'       => $colors,
		'cats'         => array_values( array_unique( $slugs ) ),
		'images'       => $images,
		'price'        => $price,
		'regular'      => binii_headless_price( $p->is_type( 'variable' ) ? $p->get_variation_regular_price( 'min' ) : $p->get_regular_price() ),
		'sale'         => $p->is_on_sale(),
		'priceFrom'    => $from,
		'installments' => $n > 1 ? array( 'n' => $n, 'total' => $total ?: null ) : null,
		'stock'        => $p->get_stock_status(),
		'qty'          => $p->managing_stock() ? (int) $p->get_stock_quantity() : null,
		'variations'   => $variations,
		'short'        => wp_strip_all_tags( $p->get_short_description() ),
		'desc'         => wp_kses_post( wpautop( $p->get_description() ) ),
		'featured'     => $p->is_featured(),
		'date'         => $p->get_date_created() ? $p->get_date_created()->date( 'c' ) : '',
		'sales'        => (int) $p->get_total_sales(),
		'wcId'         => $p->is_type( 'variable' ) ? null : $id,
	);
}

function binii_headless_catalog() {
	$cached = get_transient( 'binii_headless_catalog' );
	if ( $cached ) {
		return rest_ensure_response( $cached );
	}
	$illus    = binii_headless_illustrative_ids();
	$products = array();
	foreach ( wc_get_products( array( 'status' => 'publish', 'limit' => -1, 'visibility' => 'catalog' ) ) as $p ) {
		$products[] = binii_headless_product( $p, $illus );
	}
	$gateways = array();
	foreach ( WC()->payment_gateways()->payment_gateways() as $g ) {
		if ( 'yes' === $g->enabled ) {
			$gateways[] = wp_strip_all_tags( $g->get_title() );
		}
	}
	$reviews = array();
	foreach ( get_comments( array( 'post_type' => 'product', 'status' => 'approve', 'type' => 'review', 'number' => 6, 'meta_query' => array( array( 'key' => 'rating', 'value' => array( 4, 5 ), 'compare' => 'IN' ) ) ) ) as $r ) { // phpcs:ignore
		$reviews[] = array(
			'author'   => $r->comment_author,
			'rating'   => (int) get_comment_meta( $r->comment_ID, 'rating', true ),
			'text'     => wp_trim_words( wp_strip_all_tags( $r->comment_content ), 45 ),
			'product'  => get_the_title( $r->comment_post_ID ),
			'verified' => wc_review_is_from_verified_owner( $r->comment_ID ),
		);
	}
	$o        = get_option( 'binii_core', array() );
	$public   = array( 'whatsapp_number', 'whatsapp_message_general', 'whatsapp_message_product', 'installments_default', 'installments_interest_free', 'ask_price_label', 'store_name', 'company_name', 'cnpj', 'store_address', 'store_email', 'store_phone', 'store_hours', 'instagram_url', 'warranty_default', 'shipping_note', 'returns_days' );
	$settings = array_intersect_key( is_array( $o ) ? $o : array(), array_flip( $public ) );
	$why      = array();
	for ( $i = 1; $i <= 4; $i++ ) {
		if ( ! empty( $o[ "why{$i}_title" ] ) ) {
			$why[] = array( 'icon' => array( 1 => 'chat', 2 => 'battery', 3 => 'card', 4 => 'shield' )[ $i ], 'title' => $o[ "why{$i}_title" ], 'text' => isset( $o[ "why{$i}_text" ] ) ? $o[ "why{$i}_text" ] : '' );
		}
	}
	$settings['why'] = $why;
	$data            = array( 'generated' => gmdate( 'c' ), 'products' => $products, 'gateways' => array_values( array_unique( $gateways ) ), 'reviews' => $reviews, 'settings' => $settings );
	set_transient( 'binii_headless_catalog', $data, 2 * MINUTE_IN_SECONDS );
	return rest_ensure_response( $data );
}

/* Limpa o cache da API quando algo muda na loja */
foreach ( array( 'woocommerce_update_product', 'woocommerce_new_product', 'woocommerce_product_set_stock', 'woocommerce_variation_set_stock', 'woocommerce_save_product_variation', 'comment_post', 'wp_set_comment_status', 'update_option_binii_core' ) as $binii_hook ) {
	add_action( $binii_hook, function () {
		delete_transient( 'binii_headless_catalog' );
	} );
}

/* ---------------- Carrinho do site -> checkout do WooCommerce ---------------- */
add_action( 'template_redirect', function () {
	if ( empty( $_GET['binii_cart'] ) || ! function_exists( 'WC' ) || ! WC()->cart ) { // phpcs:ignore WordPress.Security.NonceVerification
		return;
	}
	$raw = sanitize_text_field( wp_unslash( $_GET['binii_cart'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
	if ( WC()->session && ! WC()->session->has_session() ) {
		WC()->session->set_customer_session_cookie( true );
	}
	WC()->cart->empty_cart();
	$added = 0;
	foreach ( array_slice( explode( ',', $raw ), 0, 20 ) as $chunk ) {
		$parts = explode( ':', $chunk );
		$pid   = absint( $parts[0] );
		$qty   = max( 1, min( 10, absint( isset( $parts[1] ) ? $parts[1] : 1 ) ) );
		$color = isset( $parts[2] ) ? sanitize_title( $parts[2] ) : '';
		$prod  = $pid ? wc_get_product( $pid ) : null;
		if ( ! $prod || 'publish' !== get_post_status( $prod->is_type( 'variation' ) ? $prod->get_parent_id() : $pid ) ) {
			continue;
		}
		if ( $prod->is_type( 'variation' ) ) {
			$attrs = array();
			foreach ( $prod->get_variation_attributes() as $k => $v ) {
				$attrs[ $k ] = ( '' === $v && 'attribute_pa_cor' === $k ) ? $color : $v;
			}
			$ok = WC()->cart->add_to_cart( $prod->get_parent_id(), $qty, $pid, $attrs );
		} else {
			$ok = WC()->cart->add_to_cart( $pid, $qty );
		}
		$added += $ok ? 1 : 0;
	}
	wp_safe_redirect( $added ? wc_get_checkout_url() : wc_get_cart_url() );
	exit;
} );

/* ---------------- Gatilho de publicação na Netlify ---------------- */
function binii_headless_schedule_build() {
	if ( binii_core_opt( 'netlify_build_hook' ) && ! wp_next_scheduled( 'binii_netlify_build' ) ) {
		wp_schedule_single_event( time() + 90, 'binii_netlify_build' );
	}
}
foreach ( array( 'woocommerce_update_product', 'woocommerce_new_product', 'woocommerce_delete_product', 'woocommerce_trash_product', 'update_option_binii_core' ) as $binii_hook ) {
	add_action( $binii_hook, 'binii_headless_schedule_build' );
}
add_action( 'binii_netlify_build', function () {
	$hook = binii_core_opt( 'netlify_build_hook' );
	if ( $hook && 0 === strpos( $hook, 'https://api.netlify.com/build_hooks/' ) ) {
		wp_remote_post( $hook, array( 'timeout' => 10, 'blocking' => false ) );
	}
} );

/* Volta ao site da Netlify depois do pedido concluído (link na página de obrigado) */
add_action( 'woocommerce_thankyou', function () {
	$front = binii_core_opt( 'frontend_url' );
	if ( $front ) {
		echo '<p style="margin-top:24px"><a class="button" href="' . esc_url( $front ) . '">Voltar para a BiniiPhones</a></p>';
	}
}, 30 );
