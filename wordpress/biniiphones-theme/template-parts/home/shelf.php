<?php
defined( 'ABSPATH' ) || exit;
$tabs = array_filter( array(
	'Mais vendidos'   => binii_query_products( 'best', 4 ),
	'Novidades'       => binii_query_products( 'new', 4 ),
	'Produtos Apple'  => binii_query_products( 'apple', 4 ),
) );
if ( ! $tabs ) {
	return;
}
$i = 0;
?>
<section class="section section--paper">
	<div class="wrap" data-tabs>
		<div class="section-head">
			<h2 class="section-title">Vitrine</h2>
			<div class="tabs" role="tablist">
				<?php foreach ( array_keys( $tabs ) as $k => $label ) : ?><button type="button" role="tab" id="shelf-tab-<?php echo (int) $k; ?>" aria-selected="<?php echo 0 === $k ? 'true' : 'false'; ?>" aria-controls="shelf-<?php echo (int) $k; ?>"><?php echo esc_html( $label ); ?></button><?php endforeach; ?>
			</div>
		</div>
		<?php foreach ( $tabs as $label => $list ) : ?>
			<div class="tabpanel" id="shelf-<?php echo (int) $i; ?>" role="tabpanel" aria-labelledby="shelf-tab-<?php echo (int) $i; ?>" <?php echo $i ? 'hidden' : ''; ?>><?php binii_products_grid( $list ); ?></div>
			<?php $i++; ?>
		<?php endforeach; ?>
	</div>
</section>
