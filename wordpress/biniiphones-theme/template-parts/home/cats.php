<?php
defined( 'ABSPATH' ) || exit;
$slugs = array( 'iphones', 'iphones-novos', 'iphones-seminovos', 'apple-watch', 'airpods', 'acessorios', 'outros-smartphones' );
$cards = array();
foreach ( $slugs as $s ) {
	$t = get_term_by( 'slug', $s, 'product_cat' );
	if ( $t && ! is_wp_error( $t ) ) {
		$cards[] = $t;
	}
}
if ( ! $cards ) {
	return;
}
?>
<section class="section section--alu">
	<div class="wrap">
		<div class="section-head"><h2 class="section-title">Escolha por categoria</h2><a class="link-more" href="<?php echo esc_url( wc_get_page_permalink( 'shop' ) ); ?>">Ver loja completa</a></div>
		<div class="cats">
			<?php foreach ( $cards as $t ) :
				$thumb = get_term_meta( $t->term_id, 'thumbnail_id', true );
				?>
				<a class="cat" href="<?php echo esc_url( get_term_link( $t ) ); ?>">
					<span class="cat__img"><?php echo $thumb ? wp_get_attachment_image( $thumb, 'medium', false, array( 'alt' => '', 'loading' => 'lazy' ) ) : '<span style="width:64px;color:var(--ink-3)">' . binii_icon( 'phone' ) . '</span>'; // phpcs:ignore ?></span>
					<span><span class="cat__name"><?php echo esc_html( $t->name ); ?></span><br><span class="cat__count"><?php echo esc_html( sprintf( _n( '%d produto', '%d produtos', $t->count, 'biniiphones' ), $t->count ) ); ?></span></span>
				</a>
			<?php endforeach; ?>
		</div>
	</div>
</section>
