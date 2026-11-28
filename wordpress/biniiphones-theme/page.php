<?php
defined( 'ABSPATH' ) || exit;
get_header();
$wide = function_exists( 'is_cart' ) && ( is_cart() || is_checkout() || is_account_page() );
?>
<main id="conteudo" class="page-shell"><div class="wrap">
	<?php while ( have_posts() ) : the_post(); ?>
		<h1 class="entry-title"><?php the_title(); ?></h1>
		<div class="<?php echo $wide ? 'woo-page' : 'entry-content'; ?>"><?php the_content(); ?></div>
	<?php endwhile; ?>
</div></main>
<?php
get_footer();
