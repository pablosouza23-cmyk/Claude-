<?php
defined( 'ABSPATH' ) || exit;
$sale = binii_query_products( 'sale', 4 );
$url  = binii_mod( 'binii_offer_url' ) ? binii_mod( 'binii_offer_url' ) : add_query_arg( 'ofertas', '1', wc_get_page_permalink( 'shop' ) );
$img1 = binii_media_url( 'binii_offer_img1' );
$img2 = binii_media_url( 'binii_offer_img2' );
if ( ! $img1 ) {
	$src = $sale ? $sale : binii_query_products( 'iphones', 2 );
	if ( isset( $src[0] ) ) {
		$img1 = wp_get_attachment_image_url( $src[0]->get_image_id(), 'large' );
	}
	if ( ! $img2 && isset( $src[1] ) ) {
		$g    = $src[1]->get_gallery_image_ids();
		$img2 = wp_get_attachment_image_url( $g ? $g[0] : $src[1]->get_image_id(), 'large' );
	}
}
?>
<section class="section" id="ofertas">
	<div class="wrap">
		<div class="offer-banner">
			<div class="offer-banner__copy">
				<h2 class="display offer-banner__title"><?php echo esc_html( binii_mod( 'binii_offer_title' ) ); ?></h2>
				<p><?php echo esc_html( binii_mod( 'binii_offer_text' ) ); ?></p>
				<a class="btn btn--light" href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( binii_mod( 'binii_offer_btn' ) ); ?></a>
			</div>
			<div class="offer-banner__media">
				<?php if ( $img1 ) : ?><img src="<?php echo esc_url( $img1 ); ?>" alt="" loading="lazy"><?php endif; ?>
				<?php if ( $img2 ) : ?><img src="<?php echo esc_url( $img2 ); ?>" alt="" loading="lazy"><?php endif; ?>
			</div>
		</div>
		<?php if ( $sale ) : ?>
			<div class="section-head"><h2 class="section-title">Ofertas especiais</h2><a class="link-more" href="<?php echo esc_url( $url ); ?>">Ver todas as ofertas</a></div>
			<?php binii_products_grid( $sale ); ?>
		<?php endif; ?>
	</div>
</section>
