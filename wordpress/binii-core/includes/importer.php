<?php
/**
 * Importador do catálogo inicial (iPhones 14 a 18, Apple Watch, AirPods e acessórios).
 * Cria categorias, atributos (Armazenamento e Cor), produtos variáveis SEM PREÇO
 * ("Consultar preço") e imagens ilustrativas. Roda em lotes para não estourar o tempo limite.
 */
defined( 'ABSPATH' ) || exit;

function binii_catalog_data() {
	$json = file_get_contents( BINII_CORE_DIR . 'data/catalog.json' ); // phpcs:ignore
	return json_decode( $json, true );
}

function binii_core_render_catalog() {
	$data     = binii_catalog_data();
	$total    = count( $data['products'] );
	$imported = count( get_posts( array( 'post_type' => 'product', 'post_status' => 'any', 'meta_key' => '_binii_catalog_slug', 'fields' => 'ids', 'posts_per_page' => -1 ) ) ); // phpcs:ignore
	?>
	<h2>Catálogo inicial</h2>
	<p><?php echo esc_html( $total ); ?> produtos: iPhone 18 Pro e Pro Max, linha 17 (17, 17 Pro, 17 Pro Max, 17e), linha 16 (16, 16 Plus, 16 Pro, 16 Pro Max, 16e), linha 15, linha 14, Apple Watch, AirPods e acessórios.</p>
	<ul style="list-style:disc;padding-left:20px">
		<li>Os iPhones entram como produtos variáveis, com <strong>Armazenamento</strong> e <strong>Cor</strong> de cada modelo.</li>
		<li><strong>Nenhum preço é cadastrado.</strong> Sem preço, o site mostra "Consultar preço" e o botão do WhatsApp. Ao informar o preço (em cada variação), aparecem Comprar agora e Adicionar ao carrinho.</li>
		<li>Condição inicial: Novo. Para vender seminovos, duplique o produto, mude a condição e informe a saúde da bateria.</li>
		<li>As imagens são ilustrações geradas do modelo 3D. Troque pelas fotos reais dos aparelhos.</li>
		<li>Produtos já importados são ignorados (pode rodar de novo sem duplicar).</li>
	</ul>
	<p>Já importados: <strong><?php echo (int) $imported; ?> de <?php echo (int) $total; ?></strong>.</p>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<input type="hidden" name="action" value="binii_import">
		<?php wp_nonce_field( 'binii_import' ); ?>
		<p><label><input type="radio" name="status" value="draft" checked> Importar como <strong>rascunho</strong> (recomendado: você publica só o que tem disponível)</label><br>
		<label><input type="radio" name="status" value="publish"> Importar já <strong>publicado</strong> (todos aparecem como "Consultar preço")</label></p>
		<?php submit_button( 'Importar catálogo', 'primary', 'submit', false ); ?>
	</form>
	<?php
}

add_action( 'admin_post_binii_import', function () {
	if ( ! current_user_can( 'manage_woocommerce' ) ) {
		wp_die( 'Sem permissão.' );
	}
	check_admin_referer( 'binii_import' );
	@set_time_limit( 120 ); // phpcs:ignore
	$status = ( isset( $_REQUEST['status'] ) && 'publish' === $_REQUEST['status'] ) ? 'publish' : 'draft';
	$offset = isset( $_REQUEST['offset'] ) ? absint( $_REQUEST['offset'] ) : 0;
	$data   = binii_catalog_data();
	$batch  = 3;

	if ( 0 === $offset ) {
		binii_import_attributes( $data );
		binii_import_categories( $data );
	} else {
		binii_register_attribute_taxonomies();
	}
	$slice = array_slice( $data['products'], $offset, $batch );
	foreach ( $slice as $item ) {
		binii_import_product( $item, $status );
	}
	$next  = $offset + $batch;
	$total = count( $data['products'] );
	if ( $next < $total ) {
		$url = wp_nonce_url( admin_url( 'admin-post.php?action=binii_import&status=' . $status . '&offset=' . $next ), 'binii_import' );
		header( 'Content-Type: text/html; charset=utf-8' );
		echo '<!doctype html><meta http-equiv="refresh" content="0;url=' . esc_url( $url ) . '"><body style="font-family:sans-serif;padding:40px">Importando catálogo: ' . (int) $next . ' de ' . (int) $total . '… não feche esta página.</body>';
		exit;
	}
	binii_import_category_images();
	delete_transient( 'wc_term_counts' );
	wc_delete_product_transients();
	wp_safe_redirect( admin_url( 'admin.php?page=binii-core&tab=catalog&binii_msg=' . rawurlencode( 'Catálogo importado. Revise os produtos, informe preços e publique os modelos disponíveis.' ) ) );
	exit;
} );

function binii_register_attribute_taxonomies() {
	foreach ( array( 'armazenamento' => 'Armazenamento', 'cor' => 'Cor' ) as $slug => $label ) {
		if ( ! taxonomy_exists( 'pa_' . $slug ) ) {
			register_taxonomy( 'pa_' . $slug, array( 'product' ), array( 'hierarchical' => false, 'label' => $label, 'query_var' => true, 'rewrite' => false ) );
		}
	}
}

function binii_import_attributes( $data ) {
	foreach ( array( 'armazenamento' => 'Armazenamento', 'cor' => 'Cor' ) as $slug => $label ) {
		if ( ! wc_attribute_taxonomy_id_by_name( 'pa_' . $slug ) ) {
			wc_create_attribute( array( 'name' => $label, 'slug' => $slug, 'type' => 'select', 'order_by' => 'menu_order', 'has_archives' => false ) );
		}
	}
	delete_transient( 'wc_attribute_taxonomies' );
	binii_register_attribute_taxonomies();

	$order = array( '128 GB', '256 GB', '512 GB', '1 TB', '2 TB' );
	foreach ( $order as $i => $name ) {
		$t = term_exists( $name, 'pa_armazenamento' );
		if ( ! $t ) {
			$t = wp_insert_term( $name, 'pa_armazenamento' );
		}
		if ( ! is_wp_error( $t ) ) {
			update_term_meta( (int) $t['term_id'], 'order', $i );
		}
	}
	foreach ( $data['products'] as $p ) {
		if ( empty( $p['colors'] ) ) {
			continue;
		}
		foreach ( $p['colors'] as $c ) {
			$t = term_exists( $c['name'], 'pa_cor' );
			if ( ! $t ) {
				$t = wp_insert_term( $c['name'], 'pa_cor' );
			}
			if ( ! is_wp_error( $t ) && ! get_term_meta( (int) $t['term_id'], 'binii_hex', true ) ) {
				update_term_meta( (int) $t['term_id'], 'binii_hex', $c['hex'] );
			}
		}
	}
}

function binii_import_categories( $data ) {
	foreach ( $data['categories'] as $c ) {
		if ( get_term_by( 'slug', $c['slug'], 'product_cat' ) ) {
			continue;
		}
		$args = array( 'slug' => $c['slug'] );
		if ( ! empty( $c['parent'] ) ) {
			$parent = get_term_by( 'slug', $c['parent'], 'product_cat' );
			if ( $parent ) {
				$args['parent'] = $parent->term_id;
			}
		}
		wp_insert_term( $c['name'], 'product_cat', $args );
	}
}

function binii_term_ids( $names, $tax ) {
	$ids = array();
	foreach ( $names as $n ) {
		$t = get_term_by( 'name', $n, $tax );
		if ( $t ) {
			$ids[] = (int) $t->term_id;
		}
	}
	return $ids;
}

function binii_cat_ids( $slugs ) {
	$ids = array();
	foreach ( $slugs as $s ) {
		$t = get_term_by( 'slug', $s, 'product_cat' );
		if ( $t ) {
			$ids[] = (int) $t->term_id;
		}
	}
	return $ids;
}

/** Copia uma imagem do plugin para a Biblioteca de mídia (uma vez só). */
function binii_import_image( $file, $title ) {
	$map = get_option( 'binii_catalog_media', array() );
	if ( isset( $map[ $file ] ) && get_post( $map[ $file ] ) ) {
		return (int) $map[ $file ];
	}
	$path = BINII_CORE_DIR . 'assets/catalog/' . $file;
	if ( ! file_exists( $path ) ) {
		return 0;
	}
	$up = wp_upload_bits( $file, null, file_get_contents( $path ) ); // phpcs:ignore
	if ( ! empty( $up['error'] ) ) {
		return 0;
	}
	require_once ABSPATH . 'wp-admin/includes/image.php';
	$id = wp_insert_attachment( array( 'post_mime_type' => 'image/webp', 'post_title' => $title, 'post_status' => 'inherit' ), $up['file'] );
	if ( is_wp_error( $id ) || ! $id ) {
		return 0;
	}
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $up['file'] ) );
	update_post_meta( $id, '_wp_attachment_image_alt', $title );
	$map[ $file ] = $id;
	update_option( 'binii_catalog_media', $map, false );
	return (int) $id;
}

function binii_import_product( $item, $status ) {
	$exists = get_posts( array( 'post_type' => 'product', 'post_status' => 'any', 'meta_key' => '_binii_catalog_slug', 'meta_value' => $item['slug'], 'fields' => 'ids', 'posts_per_page' => 1 ) ); // phpcs:ignore
	if ( $exists ) {
		return;
	}
	if ( 'iphone' === $item['type'] ) {
		$p       = new WC_Product_Variable();
		$storage = binii_term_ids( $item['storage'], 'pa_armazenamento' );
		$colors  = binii_term_ids( wp_list_pluck( $item['colors'], 'name' ), 'pa_cor' );
		$a1      = new WC_Product_Attribute();
		$a1->set_id( wc_attribute_taxonomy_id_by_name( 'pa_armazenamento' ) );
		$a1->set_name( 'pa_armazenamento' );
		$a1->set_options( $storage );
		$a1->set_position( 0 );
		$a1->set_visible( true );
		$a1->set_variation( true );
		$a2 = new WC_Product_Attribute();
		$a2->set_id( wc_attribute_taxonomy_id_by_name( 'pa_cor' ) );
		$a2->set_name( 'pa_cor' );
		$a2->set_options( $colors );
		$a2->set_position( 1 );
		$a2->set_visible( true );
		$a2->set_variation( true );
		$p->set_attributes( array( $a1, $a2 ) );
		$p->set_category_ids( binii_cat_ids( array( 'iphones', 'iphones-novos' ) ) );
		$range = 1 === count( $item['storage'] ) ? $item['storage'][0] : reset( $item['storage'] ) . ' a ' . end( $item['storage'] );
		$p->set_short_description( sprintf( '%s com armazenamento de %s. Cores do modelo: %s.', $item['name'], $range, implode( ', ', wp_list_pluck( $item['colors'], 'name' ) ) ) );
		$desc = '<p>' . esc_html( $item['name'] ) . ', da linha ' . esc_html( $item['line'] ) . '.</p><ul>';
		foreach ( $item['specs'] as $s ) {
			$desc .= '<li><strong>' . esc_html( $s[0] ) . ':</strong> ' . esc_html( $s[1] ) . '</li>';
		}
		$p->set_description( $desc . '</ul>' );
		$p->update_meta_data( '_binii_layout', $item['layout'] );
		$p->update_meta_data( '_binii_camera_control', $item['camera_control'] ? 'yes' : '' );
		$p->update_meta_data( '_binii_specs', $item['specs'] );
		$img1 = binii_import_image( $item['slug'] . '-1.webp', $item['name'] );
		$img2 = binii_import_image( $item['slug'] . '-2.webp', $item['name'] . ' (frente)' );
		if ( $img1 ) {
			$p->set_image_id( $img1 );
		}
		if ( $img2 ) {
			$p->set_gallery_image_ids( array( $img2 ) );
		}
	} else {
		$p    = new WC_Product_Simple();
		$file = 'acc-' . $item['icon'] . '.webp';
		$p->set_category_ids( binii_cat_ids( array( $item['category'] ) ) );
		$img = binii_import_image( $file, $item['name'] );
		if ( $img ) {
			$p->set_image_id( $img );
		}
		$p->set_short_description( 'Informe aqui o modelo exato, a compatibilidade e o que acompanha o produto.' );
	}
	$p->set_name( $item['name'] );
	$p->set_slug( $item['slug'] );
	$p->set_status( $status );
	$p->set_catalog_visibility( 'visible' );
	$p->set_reviews_allowed( true );
	$p->update_meta_data( '_binii_condition', 'novo' );
	$p->update_meta_data( '_binii_catalog_slug', $item['slug'] );
	$id = $p->save();

	if ( 'iphone' === $item['type'] && $id ) {
		foreach ( $item['storage'] as $i => $name ) {
			$term = get_term_by( 'name', $name, 'pa_armazenamento' );
			if ( ! $term ) {
				continue;
			}
			$v = new WC_Product_Variation();
			$v->set_parent_id( $id );
			$v->set_attributes( array( 'pa_armazenamento' => $term->slug, 'pa_cor' => '' ) );
			$v->set_menu_order( $i );
			$v->set_status( 'publish' );
			$v->save();
		}
		WC_Product_Variable::sync( $id );
	}
}

function binii_import_category_images() {
	$map = array(
		'iphones'           => 'iphone-17-pro-1.webp',
		'iphones-novos'     => 'iphone-18-pro-1.webp',
		'iphones-seminovos' => 'iphone-15-pro-1.webp',
		'apple-watch'       => 'acc-watch.webp',
		'airpods'           => 'acc-airpods.webp',
		'acessorios'        => 'acc-charger.webp',
	);
	foreach ( $map as $slug => $file ) {
		$t = get_term_by( 'slug', $slug, 'product_cat' );
		if ( $t && ! get_term_meta( $t->term_id, 'thumbnail_id', true ) ) {
			$id = binii_import_image( $file, $t->name );
			if ( $id ) {
				update_term_meta( $t->term_id, 'thumbnail_id', $id );
			}
		}
	}
}
