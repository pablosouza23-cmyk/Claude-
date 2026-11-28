<?php
/**
 * Campos extras do produto (aba "BiniiPhones" nos Dados do produto),
 * campo de parcelamento nas variações e cor (hex) nos termos do atributo "Cor".
 */
defined( 'ABSPATH' ) || exit;

add_filter( 'woocommerce_product_data_tabs', function ( $tabs ) {
	$tabs['binii'] = array( 'label' => 'BiniiPhones', 'target' => 'binii_product_data', 'priority' => 15, 'class' => array() );
	return $tabs;
} );

add_action( 'woocommerce_product_data_panels', function () {
	global $post;
	$p = wc_get_product( $post->ID );
	echo '<div id="binii_product_data" class="panel woocommerce_options_panel">';
	woocommerce_wp_select( array(
		'id' => '_binii_condition', 'label' => 'Condição',
		'options' => array( '' => 'Não informar', 'novo' => 'Novo', 'seminovo' => 'Seminovo', 'usado' => 'Usado' ),
	) );
	woocommerce_wp_text_input( array( 'id' => '_binii_battery', 'label' => 'Saúde da bateria (%)', 'type' => 'number', 'custom_attributes' => array( 'min' => 0, 'max' => 100 ), 'description' => 'Exibida para seminovos e usados.', 'desc_tip' => true ) );
	woocommerce_wp_textarea_input( array( 'id' => '_binii_warranty', 'label' => 'Garantia', 'description' => 'Vazio = usa a garantia padrão das configurações (se houver).', 'desc_tip' => true ) );
	echo '<p class="form-field" style="padding-left:12px"><strong>Parcelamento</strong></p>';
	woocommerce_wp_text_input( array( 'id' => '_binii_installments', 'label' => 'Quantidade de parcelas', 'type' => 'number', 'custom_attributes' => array( 'min' => 0, 'max' => 24 ), 'description' => 'Vazio = padrão das configurações.', 'desc_tip' => true ) );
	woocommerce_wp_text_input( array( 'id' => '_binii_installment_total', 'label' => 'Preço parcelado total (R$)', 'data_type' => 'price', 'description' => 'Valor total no cartão parcelado. Vazio = igual ao preço à vista. Em produtos variáveis, cada variação também tem este campo.', 'desc_tip' => true ) );
	echo '<p class="form-field" style="padding-left:12px"><strong>iPhone 3D e especificações</strong></p>';
	woocommerce_wp_select( array(
		'id' => '_binii_layout', 'label' => 'Modelo 3D (câmeras)',
		'options' => array( '' => 'Não é iPhone', 'plateau' => '17 Pro / 18 Pro', 'triple' => '14 Pro a 16 Pro', 'vertical' => '16 / 17', 'diagonal' => '14 / 15', 'single' => '16e / 17e' ),
	) );
	woocommerce_wp_checkbox( array( 'id' => '_binii_camera_control', 'label' => 'Tem Controle da Câmera' ) );
	$specs = $p ? $p->get_meta( '_binii_specs' ) : array();
	$lines = '';
	if ( is_array( $specs ) ) {
		foreach ( $specs as $s ) {
			$lines .= $s[0] . ': ' . $s[1] . "\n";
		}
	}
	woocommerce_wp_textarea_input( array( 'id' => '_binii_specs_text', 'label' => 'Especificações técnicas', 'value' => trim( $lines ), 'placeholder' => "Tela: 6,3\" Super Retina XDR\nChip: A19 Pro", 'description' => 'Uma por linha, no formato Rótulo: valor.', 'desc_tip' => true, 'style' => 'height:140px' ) );
	echo '</div>';
} );

add_action( 'woocommerce_admin_process_product_object', function ( $product ) {
	// phpcs:disable WordPress.Security.NonceVerification -- o WooCommerce já valida o nonce do formulário do produto.
	$cond = isset( $_POST['_binii_condition'] ) ? sanitize_key( $_POST['_binii_condition'] ) : '';
	$product->update_meta_data( '_binii_condition', in_array( $cond, array( 'novo', 'seminovo', 'usado' ), true ) ? $cond : '' );
	$bat = isset( $_POST['_binii_battery'] ) && '' !== $_POST['_binii_battery'] ? min( 100, absint( $_POST['_binii_battery'] ) ) : '';
	$product->update_meta_data( '_binii_battery', $bat );
	$product->update_meta_data( '_binii_warranty', isset( $_POST['_binii_warranty'] ) ? sanitize_textarea_field( wp_unslash( $_POST['_binii_warranty'] ) ) : '' );
	$product->update_meta_data( '_binii_installments', isset( $_POST['_binii_installments'] ) && '' !== $_POST['_binii_installments'] ? absint( $_POST['_binii_installments'] ) : '' );
	$product->update_meta_data( '_binii_installment_total', isset( $_POST['_binii_installment_total'] ) ? wc_format_decimal( wp_unslash( $_POST['_binii_installment_total'] ) ) : '' );
	$layout = isset( $_POST['_binii_layout'] ) ? sanitize_key( $_POST['_binii_layout'] ) : '';
	if ( $layout ) {
		$product->update_meta_data( '_binii_layout', $layout );
	} else {
		$product->delete_meta_data( '_binii_layout' );
	}
	$product->update_meta_data( '_binii_camera_control', ! empty( $_POST['_binii_camera_control'] ) ? 'yes' : '' );
	$specs = array();
	$raw   = isset( $_POST['_binii_specs_text'] ) ? sanitize_textarea_field( wp_unslash( $_POST['_binii_specs_text'] ) ) : '';
	foreach ( preg_split( '/\r?\n/', $raw ) as $line ) {
		$parts = explode( ':', $line, 2 );
		if ( 2 === count( $parts ) && trim( $parts[0] ) && trim( $parts[1] ) ) {
			$specs[] = array( trim( $parts[0] ), trim( $parts[1] ) );
		}
	}
	$product->update_meta_data( '_binii_specs', $specs );
	// phpcs:enable
} );

/* Parcelado total por variação */
add_action( 'woocommerce_variation_options_pricing', function ( $loop, $data, $variation ) {
	woocommerce_wp_text_input( array(
		'id'            => "_binii_installment_total_{$loop}",
		'name'          => "_binii_installment_total[{$loop}]",
		'value'         => get_post_meta( $variation->ID, '_binii_installment_total', true ),
		'label'         => 'Preço parcelado total (R$)',
		'data_type'     => 'price',
		'wrapper_class' => 'form-row form-row-full',
		'description'   => 'Vazio = igual ao preço à vista.',
		'desc_tip'      => true,
	) );
}, 10, 3 );
add_action( 'woocommerce_save_product_variation', function ( $variation_id, $i ) {
	// phpcs:ignore WordPress.Security.NonceVerification
	$v = isset( $_POST['_binii_installment_total'][ $i ] ) ? wc_format_decimal( wp_unslash( $_POST['_binii_installment_total'][ $i ] ) ) : '';
	update_post_meta( $variation_id, '_binii_installment_total', $v );
}, 10, 2 );

/* Cor (hexadecimal) nos termos do atributo "Cor" */
add_action( 'pa_cor_add_form_fields', function () {
	echo '<div class="form-field"><label for="binii_hex">Cor (hexadecimal)</label><input type="color" name="binii_hex" id="binii_hex" value="#2b2c2e"><p>Usada nas bolinhas de cor do site e no iPhone 3D.</p></div>';
} );
add_action( 'pa_cor_edit_form_fields', function ( $term ) {
	$v = get_term_meta( $term->term_id, 'binii_hex', true ) ?: '#2b2c2e';
	echo '<tr class="form-field"><th><label for="binii_hex">Cor (hexadecimal)</label></th><td><input type="color" name="binii_hex" id="binii_hex" value="' . esc_attr( $v ) . '"><p class="description">Usada nas bolinhas de cor do site e no iPhone 3D.</p></td></tr>';
} );
$binii_save_hex = function ( $term_id ) {
	// phpcs:ignore WordPress.Security.NonceVerification
	if ( isset( $_POST['binii_hex'] ) && current_user_can( 'manage_product_terms' ) ) {
		update_term_meta( $term_id, 'binii_hex', sanitize_hex_color( wp_unslash( $_POST['binii_hex'] ) ) ); // phpcs:ignore
	}
};
add_action( 'created_pa_cor', $binii_save_hex );
add_action( 'edited_pa_cor', $binii_save_hex );

/* Coluna "Condição" na lista de produtos */
add_filter( 'manage_edit-product_columns', function ( $cols ) {
	$new = array();
	foreach ( $cols as $k => $v ) {
		$new[ $k ] = $v;
		if ( 'name' === $k ) {
			$new['binii_condition'] = 'Condição';
		}
	}
	return $new;
} );
add_action( 'manage_product_posts_custom_column', function ( $col, $id ) {
	if ( 'binii_condition' === $col ) {
		$c = get_post_meta( $id, '_binii_condition', true );
		echo esc_html( $c ? ucfirst( $c ) : '—' );
	}
}, 10, 2 );
