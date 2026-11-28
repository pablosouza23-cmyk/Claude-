<?php
defined( 'ABSPATH' ) || exit;
$profile = binii_opt( 'instagram_url', 'https://www.instagram.com/biniiphones/' );
$tiles   = array();
for ( $i = 1; $i <= 6; $i++ ) {
	$img = binii_media_url( "binii_insta_{$i}", 'medium_large' );
	if ( $img ) {
		$tiles[] = array( $img, get_theme_mod( "binii_insta_{$i}_url", '' ) ?: $profile );
	}
}
?>
<section class="section section--paper">
	<div class="wrap">
		<div class="section-head">
			<div><h2 class="section-title"><?php echo esc_html( binii_mod( 'binii_insta_title' ) ); ?></h2><p class="section-lead"><?php echo esc_html( binii_mod( 'binii_insta_text' ) ); ?></p></div>
			<a class="btn btn--ghost" href="<?php echo esc_url( $profile ); ?>" target="_blank" rel="noopener"><?php echo binii_icon( 'instagram' ); // phpcs:ignore ?>Seguir no Instagram</a>
		</div>
		<?php if ( $tiles ) : ?>
			<div class="insta"><?php foreach ( $tiles as $t ) : ?><a href="<?php echo esc_url( $t[1] ); ?>" target="_blank" rel="noopener"><img src="<?php echo esc_url( $t[0] ); ?>" alt="Publicação do Instagram da BiniiPhones" loading="lazy"></a><?php endforeach; ?></div>
		<?php elseif ( current_user_can( 'edit_theme_options' ) ) : ?>
			<div class="empty-state">Envie fotos das publicações em Aparência &gt; Personalizar &gt; BiniiPhones &gt; Instagram.</div>
		<?php endif; ?>
	</div>
</section>
