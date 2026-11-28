<?php
/**
 * Integração WooCommerce: cards, preço/parcelamento, condição, Comprar agora,
 * carrinho animado, pesquisa inteligente e filtros da loja.
 */
defined( 'ABSPATH' ) || exit;

/* ---------- Estilos do WooCommerce: mantém layout, troca o visual ---------- */
add_filter( 'woocommerce_enqueue_styles', function ( $styles ) {
	unset( $styles['woocommerce-general'] );
	return $styles;
} );

add_filter( 'loop_shop_columns', function () { return 4; } );
add_filter( 'loop_shop_per_page', function () { return 16; } );
add_filter( 'woocommerce_output_related_products_args', function ( $a ) {
	$a['posts_per_page'] = 4;
	$a['columns']        = 4;
	return $a;
} );
add_filter( 'woocommerce_breadcrumb_defaults', function ( $d ) {
	$d['delimiter']   = ' / ';
	$d['wrap_before'] = '<nav class="woocommerce-breadcrumb" aria-label="Você está em">';
	$d['home']        = 'Início';
	return $d;
} );
remove_action( 'woocommerce_before_main_content', 'woocommerce_breadcrumb', 20 );
remove_action( 'woocommerce_before_shop_loop', 'woocommerce_output_all_notices', 10 );
add_action( 'woocommerce_before_shop_loop', 'woocommerce_output_all_notices', 1 );

/* ---------- Dados do produto ---------- */
function binii_parent( $product ) {
	if ( $product && $product->is_type( 'variation' ) ) {
		return wc_get_product( $product->get_parent_id() );
	}
	return $product;
}

/** Condição: novo, seminovo ou usado (campo do Binii Core). */
function binii_condition( $product ) {
	$p = binii_parent( $product );
	if ( ! $p ) {
		return '';
	}
	$c = $p->get_meta( '_binii_condition' );
	return in_array( $c, array( 'novo', 'seminovo', 'usado' ), true ) ? $c : '';
}
function binii_condition_label( $c ) {
	$l = array( 'novo' => 'Novo', 'seminovo' => 'Seminovo', 'usado' => 'Usado' );
	return isset( $l[ $c ] ) ? $l[ $c ] : '';
}

/** Cores do atributo "Cor" com o hexadecimal cadastrado. */
function binii_product_colors( $product ) {
	$out = array();
	$p   = binii_parent( $product );
	if ( ! $p ) {
		return $out;
	}
	$terms = wc_get_product_terms( $p->get_id(), 'pa_cor', array( 'fields' => 'all' ) );
	foreach ( (array) $terms as $t ) {
		$out[] = array( 'name' => $t->name, 'slug' => $t->slug, 'hex' => get_term_meta( $t->term_id, 'binii_hex', true ) ?: '#cccccc' );
	}
	return $out;
}

function binii_product_storage( $product ) {
	$p = binii_parent( $product );
	return $p ? wc_get_product_terms( $p->get_id(), 'pa_armazenamento', array( 'fields' => 'names', 'orderby' => 'menu_order' ) ) : array();
}

function binii_storage_range( $product ) {
	$s = binii_product_storage( $product );
	if ( ! $s ) {
		return '';
	}
	return 1 === count( $s ) ? $s[0] : reset( $s ) . ' a ' . end( $s );
}

/** Especificações técnicas: lista [rótulo, valor]. */
function binii_product_specs( $product ) {
	$p     = binii_parent( $product );
	$specs = $p ? $p->get_meta( '_binii_specs' ) : array();
	return is_array( $specs ) ? array_values( array_filter( $specs, function ( $r ) { return is_array( $r ) && ! empty( $r[0] ) && isset( $r[1] ) && '' !== $r[1]; } ) ) : array();
}

function binii_has_price( $product ) {
	return $product && '' !== (string) $product->get_price();
}

/** Parcelamento: usa o "preço parcelado (total)" do produto ou o preço à vista. */
function binii_installments( $product ) {
	if ( ! binii_has_price( $product ) ) {
		return null;
	}
	$p = binii_parent( $product );
	$n = absint( $p->get_meta( '_binii_installments' ) );
	if ( ! $n ) {
		$n = absint( binii_opt( 'installments_default', 0 ) );
	}
	if ( $n < 2 ) {
		return null;
	}
	$total = (float) $product->get_meta( '_binii_installment_total' );
	if ( ! $total && $product !== $p ) {
		$total = (float) $p->get_meta( '_binii_installment_total' );
	}
	$base     = (float) wc_get_price_to_display( $product );
	$interest = $total && $total > $base;
	if ( ! $total ) {
		$total = $base;
	}
	if ( $product->is_type( 'variable' ) ) {
		$total = (float) $product->get_variation_price( 'min', true );
		$p_tot = (float) $p->get_meta( '_binii_installment_total' );
		if ( $p_tot > $total ) {
			$total    = $p_tot;
			$interest = true;
		}
	}
	$value = $total / $n;
	$text  = sprintf( 'ou %1$dx de %2$s', $n, wc_price( $value ) );
	if ( ! $interest && binii_opt( 'installments_interest_free', '' ) ) {
		$text .= ' sem juros';
	}
	return array( 'n' => $n, 'value' => $value, 'total' => $total, 'text' => $text, 'interest' => $interest );
}

function binii_sale_percent( $product ) {
	if ( ! $product->is_on_sale() ) {
		return 0;
	}
	if ( $product->is_type( 'variable' ) ) {
		$max = 0;
		foreach ( $product->get_children() as $id ) {
			$v = wc_get_product( $id );
			if ( $v && $v->is_on_sale() && (float) $v->get_regular_price() > 0 ) {
				$max = max( $max, 1 - (float) $v->get_sale_price() / (float) $v->get_regular_price() );
			}
		}
		return (int) round( $max * 100 );
	}
	$r = (float) $product->get_regular_price();
	return $r > 0 ? (int) round( ( 1 - (float) $product->get_sale_price() / $r ) * 100 ) : 0;
}

/** Bloco de preço (à vista + parcelado) ou "Consultar preço". */
function binii_price_html( $product, $context = 'card' ) {
	if ( ! binii_has_price( $product ) ) {
		return '<div class="price-ask">' . esc_html( binii_opt( 'ask_price_label', 'Consultar preço' ) ) . '</div>';
	}
	$html  = '<div class="price-main">';
	$html .= $product->is_type( 'variable' ) && $product->get_variation_price( 'min' ) !== $product->get_variation_price( 'max' )
		? '<span style="font-size:.8rem;font-weight:500;color:var(--ink-2)">a partir de</span> ' . wc_price( $product->get_variation_price( 'min', true ) )
		: $product->get_price_html();
	$html .= '</div>';
	$inst  = binii_installments( $product );
	if ( $inst ) {
		$html .= '<div class="price-inst">' . wp_kses_post( $inst['text'] ) . '</div>';
	}
	if ( 'single' === $context && binii_opt( 'pix_label', '' ) ) {
		$html .= '<div class="price-pix">' . esc_html( binii_opt( 'pix_label', '' ) ) . '</div>';
	}
	return $html;
}

/* ---------- Card de produto ---------- */
function binii_product_card( $product ) {
	if ( ! $product ) {
		return;
	}
	$id     = $product->get_id();
	$url    = get_permalink( $id );
	$name   = $product->get_name();
	$cond   = binii_condition( $product );
	$sale   = binii_sale_percent( $product );
	$img_id = $product->get_image_id();
	$gal    = $product->get_gallery_image_ids();
	$alt_id = $gal ? $gal[0] : 0;
	$colors = binii_product_colors( $product );
	$range  = binii_storage_range( $product );
	?>
	<li <?php wc_product_class( 'pcard', $product ); ?>>
		<a class="pcard__media skeleton" href="<?php echo esc_url( $url ); ?>" tabindex="-1" aria-hidden="true">
			<?php
			if ( $img_id ) {
				echo wp_get_attachment_image( $img_id, 'woocommerce_thumbnail', false, array( 'class' => $alt_id ? 'has-alt-main' : '', 'alt' => $name, 'loading' => 'lazy', 'decoding' => 'async' ) );
				if ( $alt_id ) {
					echo wp_get_attachment_image( $alt_id, 'woocommerce_thumbnail', false, array( 'class' => 'is-alt', 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async' ) );
				}
			} else {
				echo wc_placeholder_img( 'woocommerce_thumbnail' ); // phpcs:ignore
			}
			?>
		</a>
		<div class="pcard__badges">
			<?php if ( $cond ) : ?><span class="cond cond--<?php echo esc_attr( $cond ); ?>"><?php echo esc_html( binii_condition_label( $cond ) ); ?></span><?php else : ?><span></span><?php endif; ?>
			<?php if ( $sale ) : ?><span class="sale-tag">-<?php echo (int) $sale; ?>%</span><?php elseif ( ! $product->is_in_stock() ) : ?><span class="cond cond--usado">Esgotado</span><?php endif; ?>
		</div>
		<div class="pcard__body">
			<h3 class="pcard__title"><a href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( $name ); ?></a></h3>
			<?php if ( $range || $colors ) : ?>
				<div class="pcard__meta">
					<?php if ( $range ) : ?><span><?php echo esc_html( $range ); ?></span><?php endif; ?>
					<?php if ( $colors ) : ?>
						<span class="swatches"><?php foreach ( $colors as $c ) : ?><i style="background:<?php echo esc_attr( $c['hex'] ); ?>" title="<?php echo esc_attr( $c['name'] ); ?>"></i><?php endforeach; ?></span>
					<?php endif; ?>
				</div>
			<?php endif; ?>
			<div class="pcard__price"><?php echo binii_price_html( $product ); // phpcs:ignore ?></div>
			<div class="pcard__actions">
				<?php if ( binii_has_price( $product ) && $product->is_purchasable() && $product->is_in_stock() && $product->is_type( 'simple' ) ) : ?>
					<a href="<?php echo esc_url( $product->add_to_cart_url() ); ?>" data-quantity="1" data-product_id="<?php echo (int) $id; ?>" data-product_sku="<?php echo esc_attr( $product->get_sku() ); ?>" class="btn btn--sm add_to_cart_button ajax_add_to_cart" rel="nofollow" aria-label="<?php echo esc_attr( 'Adicionar ' . $name . ' ao carrinho' ); ?>">Comprar</a>
				<?php elseif ( binii_has_price( $product ) && $product->is_in_stock() ) : ?>
					<a href="<?php echo esc_url( $url ); ?>" class="btn btn--sm">Comprar</a>
				<?php else : ?>
					<a href="<?php echo esc_url( $url ); ?>" class="btn btn--sm btn--ghost">Ver opções</a>
				<?php endif; ?>
				<a class="btn btn-wa-icon" href="<?php echo esc_url( binii_wa_product_url( $name ) ); ?>" target="_blank" rel="noopener" aria-label="<?php echo esc_attr( 'Consultar ' . $name . ' pelo WhatsApp' ); ?>"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?></a>
			</div>
		</div>
	</li>
	<?php
}

function binii_products_grid( $products ) {
	if ( ! $products ) {
		return;
	}
	echo '<ul class="products-grid reveal-seq">';
	foreach ( $products as $p ) {
		binii_product_card( $p );
	}
	echo '</ul>';
}

/* ---------- Consultas da página inicial ---------- */
function binii_query_products( $type, $limit = 4 ) {
	$args = array( 'status' => 'publish', 'limit' => $limit, 'visibility' => 'catalog' );
	switch ( $type ) {
		case 'featured':
			$args['featured'] = true;
			break;
		case 'sale':
			$ids = wc_get_product_ids_on_sale();
			if ( ! $ids ) {
				return array();
			}
			$args['include'] = $ids;
			break;
		case 'best':
			$args['orderby'] = 'popularity';
			break;
		case 'new':
			$args['orderby'] = 'date';
			$args['order']   = 'DESC';
			break;
		case 'apple':
			$args['category'] = array( 'iphones', 'apple-watch', 'airpods' );
			$args['orderby']  = 'rand';
			break;
		case 'iphones':
			$args['category'] = array( 'iphones' );
			break;
	}
	$list = wc_get_products( $args );
	if ( ! $list && 'featured' === $type ) {
		return binii_query_products( 'new', $limit );
	}
	return $list;
}

/* ---------- Página da loja: filtro de ofertas e categorias ---------- */
add_action( 'woocommerce_product_query', function ( $q ) {
	if ( ! empty( $_GET['ofertas'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		$ids = wc_get_product_ids_on_sale();
		$q->set( 'post__in', $ids ? $ids : array( 0 ) );
	}
} );

add_action( 'woocommerce_before_shop_loop', function () {
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => true, 'parent' => 0, 'exclude' => array( (int) get_option( 'default_product_cat' ) ) ) );
	$cur   = is_product_category() ? get_queried_object_id() : 0;
	echo '<div class="shop-toolbar"><div class="shop-cats">';
	echo '<a class="chip' . ( is_shop() && empty( $_GET['ofertas'] ) ? ' is-current' : '' ) . '" href="' . esc_url( wc_get_page_permalink( 'shop' ) ) . '">Tudo</a>'; // phpcs:ignore
	if ( ! is_wp_error( $terms ) ) {
		foreach ( $terms as $t ) {
			echo '<a class="chip' . ( $cur === $t->term_id ? ' is-current' : '' ) . '" href="' . esc_url( get_term_link( $t ) ) . '">' . esc_html( $t->name ) . '</a>';
		}
	}
	echo '<a class="chip' . ( ! empty( $_GET['ofertas'] ) ? ' is-current' : '' ) . '" href="' . esc_url( add_query_arg( 'ofertas', '1', wc_get_page_permalink( 'shop' ) ) ) . '">Ofertas</a>'; // phpcs:ignore
	echo '</div>';
}, 5 );
add_action( 'woocommerce_before_shop_loop', function () { echo '</div>'; }, 40 );
remove_action( 'woocommerce_before_shop_loop', 'woocommerce_result_count', 20 );

/* ---------- Comprar agora ---------- */
add_filter( 'woocommerce_product_single_add_to_cart_text', function () { return 'Adicionar ao carrinho'; } );
add_action( 'woocommerce_after_add_to_cart_button', function () {
	global $product;
	if ( ! $product ) {
		return;
	}
	if ( $product->is_type( 'simple' ) ) {
		echo '<input type="hidden" name="add-to-cart" value="' . (int) $product->get_id() . '">';
	}
	echo '<button type="submit" name="binii_buy_now" value="1" class="single_add_to_cart_button btn btn--accent btn--block binii-buy-now">Comprar agora</button>';
} );
add_filter( 'woocommerce_add_to_cart_redirect', function ( $url ) {
	if ( ! empty( $_REQUEST['binii_buy_now'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		return wc_get_checkout_url();
	}
	return $url;
}, 20 );

/* ---------- Contador do carrinho (atualiza sem recarregar) ---------- */
function binii_cart_count_html() {
	$n = WC()->cart ? WC()->cart->get_cart_contents_count() : 0;
	return '<span class="cart-count" data-count="' . (int) $n . '">' . ( $n ? (int) $n : '' ) . '</span>';
}
add_filter( 'woocommerce_add_to_cart_fragments', function ( $f ) {
	$f['span.cart-count'] = binii_cart_count_html();
	return $f;
} );

/* ---------- Pesquisa inteligente (AJAX) ---------- */
function binii_ajax_search() {
	if ( ! check_ajax_referer( 'binii_search', 'nonce', false ) ) {
		wp_send_json_error( array(), 403 );
	}
	$q = isset( $_GET['q'] ) ? sanitize_text_field( wp_unslash( $_GET['q'] ) ) : '';
	if ( mb_strlen( $q ) < 2 ) {
		wp_send_json_success( array() );
	}
	$found = wc_get_products( array( 'status' => 'publish', 'limit' => 8, 's' => $q, 'visibility' => 'search' ) );
	if ( ! $found && preg_match( '/\d/', $q ) ) {
		$found = wc_get_products( array( 'status' => 'publish', 'limit' => 8, 's' => 'iPhone ' . $q, 'visibility' => 'search' ) );
	}
	$out = array();
	foreach ( $found as $p ) {
		$out[] = array(
			'title' => $p->get_name(),
			'url'   => get_permalink( $p->get_id() ),
			'img'   => wp_get_attachment_image_url( $p->get_image_id(), 'thumbnail' ) ?: wc_placeholder_img_src( 'thumbnail' ),
			'price' => binii_has_price( $p ) ? wp_kses_post( wc_price( wc_get_price_to_display( $p ) ) ) : esc_html( binii_opt( 'ask_price_label', 'Consultar preço' ) ),
		);
	}
	wp_send_json_success( $out );
}
add_action( 'wp_ajax_binii_search', 'binii_ajax_search' );
add_action( 'wp_ajax_nopriv_binii_search', 'binii_ajax_search' );

/* ---------- Disponibilidade ---------- */
function binii_stock_line( $product ) {
	if ( ! binii_has_price( $product ) ) {
		return '<span class="stock-line is-ask">Consulte a disponibilidade</span>';
	}
	$status = $product->get_stock_status();
	if ( 'outofstock' === $status ) {
		return '<span class="stock-line is-out">Esgotado</span>';
	}
	if ( 'onbackorder' === $status ) {
		return '<span class="stock-line is-ask">Sob encomenda</span>';
	}
	$qty = $product->managing_stock() ? (int) $product->get_stock_quantity() : 0;
	return '<span class="stock-line">' . ( $qty && $qty <= 3 ? sprintf( 'Em estoque: últimas %d unidades', $qty ) : 'Em estoque' ) . '</span>';
}

/* ---------- Dados para a seção "Conheça o iPhone" ---------- */
function binii_showcase_models() {
	$ids = array_filter( array_map( 'absint', explode( ',', (string) binii_mod( 'binii_showcase_ids' ) ) ) );
	if ( $ids ) {
		$list = array_filter( array_map( 'wc_get_product', array_slice( $ids, 0, 4 ) ) );
	} else {
		$list = wc_get_products( array( 'status' => 'publish', 'limit' => 4, 'category' => array( 'iphones' ), 'orderby' => 'date', 'order' => 'DESC', 'meta_key' => '_binii_layout', 'meta_compare' => 'EXISTS' ) ); // phpcs:ignore
	}
	$out = array();
	foreach ( $list as $p ) {
		$colors = binii_product_colors( $p );
		if ( ! $colors ) {
			$colors = array( array( 'name' => 'Preto', 'hex' => '#2b2c2e' ) );
		}
		$specs = binii_product_specs( $p );
		$st    = binii_product_storage( $p );
		if ( $st ) {
			array_unshift( $specs, array( 'Armazenamento', implode( ' / ', $st ) ) );
		}
		$inst  = binii_installments( $p );
		$out[] = array(
			'name'           => $p->get_name(),
			'layout'         => $p->get_meta( '_binii_layout' ) ?: 'plateau',
			'camera_control' => (bool) $p->get_meta( '_binii_camera_control' ),
			'colors'         => array_map( function ( $c ) { return array( 'name' => $c['name'], 'hex' => $c['hex'] ); }, $colors ),
			'specs'          => $specs,
			'url'            => get_permalink( $p->get_id() ),
			'price'          => binii_has_price( $p ) ? wp_strip_all_tags( wc_price( wc_get_price_to_display( $p ) ) ) . ( $inst ? ' ' . wp_strip_all_tags( $inst['text'] ) : '' ) : binii_opt( 'ask_price_label', 'Consultar preço' ),
			'image'          => wp_get_attachment_image_url( $p->get_image_id(), 'large' ),
		);
	}
	return $out;
}
