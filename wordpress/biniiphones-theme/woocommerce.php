<?php
/**
 * Moldura das páginas do WooCommerce (loja, categorias e produto).
 */
defined( 'ABSPATH' ) || exit;
get_header();
?>
<main id="conteudo" class="page-shell"><div class="wrap">
	<?php
	woocommerce_breadcrumb();
	if ( is_singular( 'product' ) ) {
		woocommerce_content();
	} else {
		?>
		<h1 class="woocommerce-products-header__title"><?php echo ! empty( $_GET['ofertas'] ) ? 'Ofertas' : esc_html( woocommerce_page_title( false ) ); // phpcs:ignore ?></h1>
		<?php
		do_action( 'woocommerce_archive_description' );
		if ( woocommerce_product_loop() ) {
			do_action( 'woocommerce_before_shop_loop' );
			echo '<ul class="products products-grid reveal-seq">';
			while ( have_posts() ) {
				the_post();
				binii_product_card( wc_get_product( get_the_ID() ) );
			}
			echo '</ul>';
			do_action( 'woocommerce_after_shop_loop' );
		} else {
			echo '<div class="empty-state">Nenhum produto disponível aqui no momento. Fale com a gente pelo <a href="' . esc_url( binii_wa_url() ) . '">WhatsApp</a> para saber das próximas chegadas.</div>';
		}
	}
	?>
</div></main>
<?php
get_footer();
