<?php
defined( 'ABSPATH' ) || exit;
get_header();
?>
<main id="conteudo" class="page-shell"><div class="wrap" style="text-align:center;padding-top:8vh">
	<h1 class="display" style="font-size:clamp(4rem,14vw,10rem)">404</h1>
	<p class="section-lead" style="margin-inline:auto">Esta página não existe ou mudou de endereço. Procure o aparelho pelo nome ou volte para a loja.</p>
	<p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:24px">
		<button class="btn" type="button" data-search-open>Pesquisar produtos</button>
		<a class="btn btn--ghost" href="<?php echo esc_url( home_url( '/' ) ); ?>">Ir para a página inicial</a>
	</p>
</div></main>
<?php
get_footer();
