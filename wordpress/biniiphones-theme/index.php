<?php
defined( 'ABSPATH' ) || exit;
get_header();
?>
<main id="conteudo" class="page-shell"><div class="wrap">
	<h1 class="entry-title"><?php echo is_search() ? esc_html( sprintf( 'Resultados para “%s”', get_search_query() ) ) : ( is_home() ? 'Novidades' : esc_html( wp_strip_all_tags( get_the_archive_title() ) ) ); ?></h1>
	<?php if ( have_posts() ) : ?>
		<div class="entry-content">
			<?php while ( have_posts() ) : the_post(); ?>
				<article <?php post_class(); ?> style="padding:18px 0;border-bottom:1px solid var(--line)">
					<h2 style="font-size:1.3rem"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2>
					<?php the_excerpt(); ?>
				</article>
			<?php endwhile; ?>
			<?php the_posts_pagination(); ?>
		</div>
	<?php else : ?>
		<div class="empty-state">Nada encontrado por aqui. Tente outra busca ou <a href="<?php echo esc_url( home_url( '/' ) ); ?>">volte para a página inicial</a>.</div>
	<?php endif; ?>
</div></main>
<?php
get_footer();
