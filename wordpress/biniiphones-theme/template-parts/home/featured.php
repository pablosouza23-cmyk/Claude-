<?php
defined( 'ABSPATH' ) || exit;
$items = binii_query_products( 'featured', 4 );
?>
<section class="section">
	<div class="wrap">
		<div class="section-head">
			<div><h2 class="section-title">Em destaque</h2><p class="section-lead">Selecionados pela equipe. Confira armazenamento, cor e condição antes de comprar.</p></div>
			<a class="link-more" href="<?php echo esc_url( binii_cat_link( 'iphones' ) ); ?>">Todos os iPhones</a>
		</div>
		<?php if ( $items ) : binii_products_grid( $items ); elseif ( current_user_can( 'manage_woocommerce' ) ) : ?>
			<div class="empty-state">Nenhum produto publicado ainda. Importe o catálogo inicial em <strong>Binii Core &gt; Catálogo</strong> e publique os modelos que a loja tem. (Só administradores veem este aviso.)</div>
		<?php endif; ?>
	</div>
</section>
