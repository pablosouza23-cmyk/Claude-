<?php
/**
 * Página inicial da BiniiPhones.
 * Defina em Configurações > Leitura: "Uma página estática" (o plugin faz isso ao configurar a loja).
 */
defined( 'ABSPATH' ) || exit;
get_header();
echo '<main id="conteudo">';
get_template_part( 'template-parts/home/hero' );
if ( class_exists( 'WooCommerce' ) ) {
	foreach ( array( 'cats', 'featured', 'showcase', 'offers', 'shelf', 'benefits', 'reviews', 'insta' ) as $part ) {
		if ( get_theme_mod( "binii_show_$part", true ) ) {
			get_template_part( 'template-parts/home/' . $part );
		}
	}
} elseif ( current_user_can( 'activate_plugins' ) ) {
	echo '<section class="section"><div class="wrap"><div class="empty-state">Instale e ative o WooCommerce e o plugin Binii Core para exibir a loja.</div></div></section>';
}
echo '</main>';
get_footer();
