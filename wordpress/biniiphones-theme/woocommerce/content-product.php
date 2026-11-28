<?php
/**
 * Card de produto (usado em produtos relacionados, shortcodes e blocos clássicos).
 */
defined( 'ABSPATH' ) || exit;
global $product;
if ( empty( $product ) || ! $product->is_visible() ) {
	return;
}
binii_product_card( $product );
