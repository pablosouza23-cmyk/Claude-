<?php
defined( 'ABSPATH' ) || exit;
$models = binii_showcase_models();
if ( ! $models ) {
	return;
}
$m0    = $models[0];
$views = array( 'front' => 'Frente', 'back' => 'Traseira', 'camera' => 'Câmeras', 'screen' => 'Tela', 'side' => 'Lateral' );
?>
<section class="section section--stage showcase" data-showcase aria-label="Conheça o iPhone">
	<div class="wrap showcase__grid">
		<div class="showcase__stage">
			<canvas role="img" aria-label="iPhone em 3D. Arraste para girar."></canvas>
			<img data-fallback hidden src="<?php echo esc_url( $m0['image'] ); ?>" alt="" loading="lazy">
		</div>
		<div>
			<h2 class="display showcase__title"><?php echo nl2br( esc_html( binii_mod( 'binii_showcase_title' ) ) ); ?></h2>
			<?php if ( count( $models ) > 1 ) : ?>
				<div class="model-tabs" role="group" aria-label="Modelo">
					<?php foreach ( $models as $i => $m ) : ?><button type="button" data-i="<?php echo (int) $i; ?>" aria-pressed="<?php echo 0 === $i ? 'true' : 'false'; ?>"><?php echo esc_html( $m['name'] ); ?></button><?php endforeach; ?>
				</div>
			<?php else : ?><div style="height:24px"></div><?php endif; ?>
			<p class="ctrl-label">Cor</p><div class="color-picks"></div><p class="color-name"></p>
			<p class="ctrl-label">Ver</p>
			<div class="view-picks">
				<?php foreach ( $views as $v => $label ) : ?><button type="button" data-view="<?php echo esc_attr( $v ); ?>" aria-pressed="<?php echo 'front' === $v ? 'true' : 'false'; ?>"><?php echo binii_icon( $v ); // phpcs:ignore ?><?php echo esc_html( $label ); ?></button><?php endforeach; ?>
			</div>
			<dl class="specs"><?php foreach ( $m0['specs'] as $s ) : ?><div><dt><?php echo esc_html( $s[0] ); ?></dt><dd><?php echo esc_html( $s[1] ); ?></dd></div><?php endforeach; ?></dl>
			<div class="showcase__cta"><a class="btn btn--light" href="<?php echo esc_url( $m0['url'] ); ?>" data-showcase-link>Ver <?php echo esc_html( $m0['name'] ); ?></a><span class="showcase__price"><?php echo esc_html( $m0['price'] ); ?></span></div>
		</div>
		<script type="application/json"><?php echo wp_json_encode( $models ); ?></script>
	</div>
</section>
