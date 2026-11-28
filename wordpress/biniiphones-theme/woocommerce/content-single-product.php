<?php
/**
 * Página individual do produto — layout BiniiPhones.
 */
defined( 'ABSPATH' ) || exit;
global $product;

do_action( 'woocommerce_before_single_product' );
if ( post_password_required() ) {
	echo get_the_password_form(); // phpcs:ignore
	return;
}
$name     = $product->get_name();
$cond     = binii_condition( $product );
$sale     = binii_sale_percent( $product );
$colors   = binii_product_colors( $product );
$storage  = binii_product_storage( $product );
$specs    = binii_product_specs( $product );
$battery  = absint( $product->get_meta( '_binii_battery' ) );
$warranty = $product->get_meta( '_binii_warranty' ) ?: binii_opt( 'warranty_default', '' );
$images   = array_filter( array_merge( array( $product->get_image_id() ), $product->get_gallery_image_ids() ) );
$priced   = binii_has_price( $product );
$buyable  = $priced && $product->is_purchasable() && $product->is_in_stock();
?>
<div id="product-<?php the_ID(); ?>" <?php wc_product_class( '', $product ); ?>>
	<div class="product-layout">
		<div class="gallery">
			<div class="gallery__main">
				<?php
				if ( $images ) {
					echo wp_get_attachment_image( $images[0], 'woocommerce_single', false, array( 'alt' => $name, 'fetchpriority' => 'high' ) );
				} else {
					echo wc_placeholder_img( 'woocommerce_single' ); // phpcs:ignore
				}
				?>
				<div class="pcard__badges">
					<?php if ( $cond ) : ?><span class="cond cond--<?php echo esc_attr( $cond ); ?>"><?php echo esc_html( binii_condition_label( $cond ) ); ?></span><?php else : ?><span></span><?php endif; ?>
					<?php if ( $sale ) : ?><span class="sale-tag">-<?php echo (int) $sale; ?>%</span><?php endif; ?>
				</div>
			</div>
			<?php if ( count( $images ) > 1 ) : ?>
				<div class="gallery__thumbs" role="group" aria-label="Fotos do produto">
					<?php foreach ( $images as $i => $img ) : ?>
						<button type="button" data-full="<?php echo esc_url( wp_get_attachment_image_url( $img, 'woocommerce_single' ) ); ?>" aria-current="<?php echo 0 === $i ? 'true' : 'false'; ?>" aria-label="<?php echo esc_attr( sprintf( 'Foto %d', $i + 1 ) ); ?>">
							<?php echo wp_get_attachment_image( $img, 'thumbnail', false, array( 'alt' => '', 'loading' => 'lazy' ) ); ?>
						</button>
					<?php endforeach; ?>
				</div>
			<?php endif; ?>
		</div>

		<div class="summary entry-summary">
			<h1 class="product_title entry-title"><?php echo esc_html( $name ); ?></h1>
			<?php if ( $product->get_short_description() ) : ?>
				<div class="lede"><?php echo wp_kses_post( wpautop( $product->get_short_description() ) ); ?></div>
			<?php endif; ?>

			<div class="price-block">
				<?php echo binii_price_html( $product, 'single' ); // phpcs:ignore ?>
				<?php echo binii_stock_line( $product ); // phpcs:ignore ?>
			</div>

			<dl class="facts">
				<div><dt>Condição</dt><dd><?php echo esc_html( $cond ? binii_condition_label( $cond ) : 'Consultar' ); ?></dd></div>
				<?php if ( $storage ) : ?><div><dt>Armazenamento</dt><dd><?php echo esc_html( binii_storage_range( $product ) ); ?></dd></div><?php endif; ?>
				<?php if ( $battery && in_array( $cond, array( 'seminovo', 'usado' ), true ) ) : ?>
					<div><dt>Saúde da bateria</dt><dd><span class="battery"><span class="battery__bar"><i style="width:<?php echo (int) $battery; ?>%"></i></span><?php echo (int) $battery; ?>%</span></dd></div>
				<?php elseif ( $warranty ) : ?>
					<div><dt>Garantia</dt><dd><?php echo esc_html( wp_trim_words( $warranty, 6 ) ); ?></dd></div>
				<?php endif; ?>
			</dl>

			<div id="comprar">
				<?php if ( $buyable ) : ?>
					<div data-option-pills></div>
					<?php woocommerce_template_single_add_to_cart(); ?>
				<?php else : ?>
					<?php if ( $storage ) : ?>
						<div class="opt-group"><p>Armazenamento: <span>opções do modelo</span></p><div class="opt-pills"><?php foreach ( $storage as $s ) : ?><button type="button" disabled style="text-decoration:none;opacity:1;cursor:default"><?php echo esc_html( $s ); ?></button><?php endforeach; ?></div></div>
					<?php endif; ?>
					<?php if ( $colors ) : ?>
						<div class="opt-group"><p>Cores do modelo: <span><?php echo esc_html( implode( ', ', wp_list_pluck( $colors, 'name' ) ) ); ?></span></p><div class="opt-pills is-color"><?php foreach ( $colors as $c ) : ?><button type="button" disabled style="opacity:1;cursor:default;background:<?php echo esc_attr( $c['hex'] ); ?>" aria-label="<?php echo esc_attr( $c['name'] ); ?>"></button><?php endforeach; ?></div></div>
					<?php endif; ?>
					<p class="section-lead" style="font-size:.95rem;margin:0 0 6px">Fale com a gente para confirmar preço, cor e disponibilidade deste aparelho.</p>
				<?php endif; ?>
				<div class="buy-actions">
					<a class="btn btn--wa btn--block" data-wa-product="<?php echo esc_attr( $name ); ?>" href="<?php echo esc_url( binii_wa_product_url( $name ) ); ?>" target="_blank" rel="noopener"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?>Comprar pelo WhatsApp</a>
				</div>
			</div>

			<ul class="trust-list">
				<?php if ( $warranty ) : ?><li><?php echo binii_icon( 'shield' ); // phpcs:ignore ?><span><strong>Garantia:</strong> <?php echo esc_html( $warranty ); ?></span></li><?php endif; ?>
				<?php if ( binii_opt( 'shipping_note', '' ) ) : ?><li><?php echo binii_icon( 'truck' ); // phpcs:ignore ?><span><?php echo esc_html( binii_opt( 'shipping_note', '' ) ); ?></span></li><?php endif; ?>
				<li><?php echo binii_icon( 'card' ); // phpcs:ignore ?><span>Pagamento no checkout seguro. O frete é calculado pelo CEP no carrinho.</span></li>
			</ul>
			<?php
			if ( isset( WC()->structured_data ) ) {
				WC()->structured_data->generate_product_data( $product );
			}
			?>
		</div>
	</div>

	<div class="product-details">
		<div>
			<h2>Descrição</h2>
			<div class="entry-content"><?php the_content(); ?></div>
		</div>
		<div>
			<h2>Especificações</h2>
			<table class="spec-table">
				<tbody>
					<tr><th scope="row">Modelo</th><td><?php echo esc_html( $name ); ?></td></tr>
					<?php if ( $storage ) : ?><tr><th scope="row">Capacidade</th><td><?php echo esc_html( implode( ', ', $storage ) ); ?></td></tr><?php endif; ?>
					<?php if ( $colors ) : ?><tr><th scope="row">Cores</th><td><?php echo esc_html( implode( ', ', wp_list_pluck( $colors, 'name' ) ) ); ?></td></tr><?php endif; ?>
					<tr><th scope="row">Condição</th><td><?php echo esc_html( $cond ? binii_condition_label( $cond ) : 'Consultar' ); ?></td></tr>
					<?php if ( $battery && in_array( $cond, array( 'seminovo', 'usado' ), true ) ) : ?><tr><th scope="row">Saúde da bateria</th><td><?php echo (int) $battery; ?>%</td></tr><?php endif; ?>
					<?php if ( $warranty ) : ?><tr><th scope="row">Garantia</th><td><?php echo esc_html( $warranty ); ?></td></tr><?php endif; ?>
					<?php foreach ( $specs as $s ) : ?><tr><th scope="row"><?php echo esc_html( $s[0] ); ?></th><td><?php echo esc_html( $s[1] ); ?></td></tr><?php endforeach; ?>
					<?php if ( $product->get_sku() ) : ?><tr><th scope="row">Código</th><td><?php echo esc_html( $product->get_sku() ); ?></td></tr><?php endif; ?>
				</tbody>
			</table>
		</div>
	</div>

	<?php if ( comments_open() || get_comments_number() ) : ?>
		<div style="padding-bottom:40px;max-width:760px"><?php comments_template(); ?></div>
	<?php endif; ?>

	<?php woocommerce_output_related_products(); ?>

	<div class="sticky-buy">
		<div class="p"><?php echo esc_html( $name ); ?><strong><?php echo $priced ? wp_kses_post( wc_price( wc_get_price_to_display( $product ) ) ) : esc_html( binii_opt( 'ask_price_label', 'Consultar preço' ) ); ?></strong></div>
		<?php if ( $buyable ) : ?>
			<a class="btn btn--accent" href="#comprar">Comprar</a>
		<?php else : ?>
			<a class="btn btn--wa" data-wa-product="<?php echo esc_attr( $name ); ?>" href="<?php echo esc_url( binii_wa_product_url( $name ) ); ?>" target="_blank" rel="noopener"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?>Consultar</a>
		<?php endif; ?>
	</div>
</div>
<?php
do_action( 'woocommerce_after_single_product' );
