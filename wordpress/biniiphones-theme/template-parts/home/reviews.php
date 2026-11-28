<?php
/**
 * Avaliações reais: somente avaliações aprovadas de produtos do WooCommerce.
 * Sem avaliações, a seção não aparece para visitantes.
 */
defined( 'ABSPATH' ) || exit;
$reviews = get_comments( array( 'post_type' => 'product', 'status' => 'approve', 'type' => 'review', 'number' => 3, 'meta_query' => array( array( 'key' => 'rating', 'value' => array( 4, 5 ), 'compare' => 'IN' ) ) ) ); // phpcs:ignore
if ( ! $reviews && ! current_user_can( 'manage_woocommerce' ) ) {
	return;
}
?>
<section class="section">
	<div class="wrap">
		<div class="section-head"><h2 class="section-title">Quem comprou, avalia</h2></div>
		<?php if ( $reviews ) : ?>
			<div class="reviews">
				<?php foreach ( $reviews as $r ) :
					$rating   = (int) get_comment_meta( $r->comment_ID, 'rating', true );
					$verified = wc_review_is_from_verified_owner( $r->comment_ID );
					?>
					<figure class="review">
						<div class="stars" aria-label="<?php echo esc_attr( $rating . ' de 5 estrelas' ); ?>"><?php echo esc_html( str_repeat( '★', $rating ) . str_repeat( '☆', 5 - $rating ) ); ?></div>
						<blockquote><?php echo esc_html( wp_trim_words( $r->comment_content, 40 ) ); ?></blockquote>
						<footer><strong><?php echo esc_html( $r->comment_author ); ?></strong><?php echo esc_html( get_the_title( $r->comment_post_ID ) ); ?><?php echo $verified ? ', compra verificada' : ''; ?></footer>
					</figure>
				<?php endforeach; ?>
			</div>
		<?php else : ?>
			<div class="empty-state">As avaliações aparecem aqui automaticamente quando clientes avaliarem produtos comprados na loja. Visitantes não veem esta seção enquanto não houver avaliações.</div>
		<?php endif; ?>
	</div>
</section>
