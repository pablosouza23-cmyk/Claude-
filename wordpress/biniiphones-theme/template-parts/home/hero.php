<?php
defined( 'ABSPATH' ) || exit;
$fallback = binii_media_url( 'binii_hero_image' );
if ( ! $fallback ) {
	$fallback = BINII_THEME_URI . '/assets/img/hero-fallback.webp';
}
$btn1 = binii_mod( 'binii_hero_btn1_url' ) ? binii_mod( 'binii_hero_btn1_url' ) : binii_cat_link( 'iphones' );
?>
<section class="hero" aria-label="Destaque">
	<div class="hero__sticky">
		<div class="hero__light"></div><div class="hero__beam"></div>
		<div class="wrap hero__grid">
			<div class="hero__copy">
				<h1 class="display hero__title" data-in="1">
					<?php foreach ( array( 'binii_hero_line1', 'binii_hero_line2', 'binii_hero_line3' ) as $k ) : if ( binii_mod( $k ) ) : ?><span><?php echo esc_html( binii_mod( $k ) ); ?></span><?php endif; endforeach; ?>
				</h1>
				<p class="hero__sub" data-in="2"><?php echo esc_html( binii_mod( 'binii_hero_sub' ) ); ?></p>
				<div class="hero__ctas" data-in="3">
					<a class="btn btn--light" href="<?php echo esc_url( $btn1 ); ?>"><?php echo esc_html( binii_mod( 'binii_hero_btn1' ) ); ?></a>
					<a class="btn btn--ghost-light" href="<?php echo esc_url( binii_mod( 'binii_hero_btn2_url' ) ); ?>"><?php echo esc_html( binii_mod( 'binii_hero_btn2' ) ); ?></a>
				</div>
			</div>
			<div class="hero__stage" data-hero-3d data-layout="<?php echo esc_attr( binii_mod( 'binii_hero_layout' ) ); ?>" data-color="<?php echo esc_attr( binii_mod( 'binii_hero_color' ) ); ?>">
				<canvas role="img" aria-label="<?php echo esc_attr( binii_mod( 'binii_hero_caption' ) . ' em 3D. Arraste para girar.' ); ?>"></canvas>
				<img class="hero__fallback" data-fallback hidden src="<?php echo esc_url( $fallback ); ?>" alt="<?php echo esc_attr( binii_mod( 'binii_hero_caption' ) ); ?>" fetchpriority="high">
				<noscript><img class="hero__fallback" src="<?php echo esc_url( $fallback ); ?>" alt=""></noscript>
				<?php if ( binii_mod( 'binii_hero_caption' ) ) : ?>
					<div class="hero__caption" data-in="4"><i style="background:<?php echo esc_attr( binii_mod( 'binii_hero_color' ) ); ?>"></i><?php echo esc_html( binii_mod( 'binii_hero_caption' ) ); ?></div>
				<?php endif; ?>
			</div>
		</div>
		<div class="hero__scroll" aria-hidden="true">Role para ver a traseira</div>
	</div>
</section>
