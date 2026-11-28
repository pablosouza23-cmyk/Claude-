<?php
defined( 'ABSPATH' ) || exit;
$insta = binii_opt( 'instagram_url', 'https://www.instagram.com/biniiphones/' );
?>
<footer class="site-footer">
	<div class="wrap">
		<div class="footer-top">
			<div class="footer-brand">
				<?php echo binii_wordmark(); // phpcs:ignore ?>
				<p><?php echo esc_html( binii_mod( 'binii_footer_about' ) ); ?></p>
				<div class="social">
					<?php if ( $insta ) : ?><a href="<?php echo esc_url( $insta ); ?>" target="_blank" rel="noopener" aria-label="Instagram"><?php echo binii_icon( 'instagram' ); // phpcs:ignore ?></a><?php endif; ?>
					<a href="<?php echo esc_url( binii_wa_url() ); ?>" target="_blank" rel="noopener" aria-label="WhatsApp"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?></a>
				</div>
			</div>
			<div>
				<h4>Categorias</h4>
				<?php
				binii_footer_menu( 'footer_cats', array(
					'iPhones novos'      => binii_cat_link( 'iphones-novos' ),
					'iPhones seminovos'  => binii_cat_link( 'iphones-seminovos' ),
					'Apple Watch'        => binii_cat_link( 'apple-watch' ),
					'AirPods'            => binii_cat_link( 'airpods' ),
					'Acessórios'         => binii_cat_link( 'acessorios' ),
					'Outros smartphones' => binii_cat_link( 'outros-smartphones' ),
				) );
				?>
			</div>
			<div>
				<h4>Atendimento</h4>
				<?php
				binii_footer_menu( 'footer_help', array(
					'WhatsApp'               => binii_wa_url(),
					'Contato'                => binii_page_link( 'contato' ),
					'Acompanhar pedido'      => binii_page_link( 'acompanhar-pedido' ),
					'Perguntas frequentes'   => binii_page_link( 'perguntas-frequentes' ),
					'Informações de entrega' => binii_page_link( 'informacoes-de-entrega' ),
				) );
				$hours = binii_opt( 'store_hours', '' );
				$email = binii_opt( 'store_email', '' );
				if ( $hours || $email ) {
					echo '<p style="margin-top:14px;font-size:.86rem">' . ( $hours ? esc_html( $hours ) . '<br>' : '' ) . ( $email ? '<a href="mailto:' . esc_attr( $email ) . '">' . esc_html( $email ) . '</a>' : '' ) . '</p>';
				}
				?>
			</div>
			<div>
				<h4>Políticas</h4>
				<?php
				binii_footer_menu( 'footer_policies', array(
					'Sobre a BiniiPhones'           => binii_page_link( 'sobre' ),
					'Trocas e devoluções'           => binii_page_link( 'trocas-e-devolucoes' ),
					'Política de privacidade'       => get_privacy_policy_url() ? get_privacy_policy_url() : binii_page_link( 'politica-de-privacidade' ),
					'Termos de uso'                 => binii_page_link( 'termos-de-uso' ),
				) );
				?>
			</div>
		</div>
		<?php
		$gateways = array();
		if ( class_exists( 'WooCommerce' ) && WC()->payment_gateways() ) {
			foreach ( WC()->payment_gateways()->payment_gateways() as $g ) {
				if ( 'yes' === $g->enabled ) {
					$gateways[] = wp_strip_all_tags( $g->get_title() );
				}
			}
		}
		if ( $gateways ) :
			?>
			<div class="footer-pay"><span class="label">Formas de pagamento</span>
				<?php foreach ( array_unique( $gateways ) as $g ) : ?><span class="pay-chip"><?php echo esc_html( $g ); ?></span><?php endforeach; ?>
			</div>
		<?php endif; ?>
		<div class="footer-legal">
			<span>© <?php echo esc_html( gmdate( 'Y' ) ); ?> <?php echo esc_html( binii_opt( 'store_name', get_bloginfo( 'name' ) ) ); ?>. Todos os direitos reservados.</span>
			<?php
			$legal = array_filter( array(
				binii_opt( 'company_name', '' ),
				binii_opt( 'cnpj', '' ) ? 'CNPJ ' . binii_opt( 'cnpj', '' ) : '',
				binii_opt( 'store_address', '' ),
			) );
			if ( $legal ) {
				echo '<span>' . esc_html( implode( ', ', $legal ) ) . '</span>';
			}
			?>
		</div>
	</div>
</footer>

<div class="drawer" id="drawer" aria-hidden="true">
	<div class="drawer__scrim" data-drawer-close></div>
	<div class="drawer__panel" role="dialog" aria-modal="true" aria-label="Menu">
		<div class="drawer__top"><?php echo binii_wordmark(); // phpcs:ignore ?><button class="icon-btn" type="button" data-drawer-close aria-label="Fechar menu"><?php echo binii_icon( 'close' ); // phpcs:ignore ?></button></div>
		<nav aria-label="Menu mobile"><?php wp_nav_menu( array( 'theme_location' => 'primary', 'container' => false, 'depth' => 2, 'fallback_cb' => 'binii_fallback_menu' ) ); ?></nav>
		<div class="drawer__foot">
			<a class="btn btn--wa btn--block" href="<?php echo esc_url( binii_wa_url() ); ?>" target="_blank" rel="noopener"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?>Falar no WhatsApp</a>
			<?php if ( class_exists( 'WooCommerce' ) ) : ?><a class="btn btn--ghost-light btn--block" href="<?php echo esc_url( wc_get_page_permalink( 'myaccount' ) ); ?>">Minha conta</a><?php endif; ?>
		</div>
	</div>
</div>

<div class="search-panel" id="search-panel" role="dialog" aria-modal="true" aria-label="Pesquisar produtos">
	<div class="search-box">
		<form role="search" method="get" action="<?php echo esc_url( home_url( '/' ) ); ?>">
			<span><?php echo binii_icon( 'search' ); // phpcs:ignore ?></span>
			<input type="search" name="s" placeholder="Busque por modelo, cor ou acessório" aria-label="Buscar produtos" autocomplete="off">
			<input type="hidden" name="post_type" value="product">
			<button type="button" class="icon-btn" aria-label="Fechar pesquisa" onclick="document.getElementById('search-panel').classList.remove('is-open');document.body.style.overflow=''"><?php echo binii_icon( 'close' ); // phpcs:ignore ?></button>
		</form>
		<div class="search-results" aria-live="polite"></div>
		<p class="search-hint">Buscas comuns</p>
		<div class="search-chips">
			<?php foreach ( array( 'iPhone 17 Pro', 'iPhone 16', 'Seminovo', 'AirPods', 'Carregador' ) as $chip ) : ?>
				<a class="chip" href="<?php echo esc_url( add_query_arg( array( 's' => $chip, 'post_type' => 'product' ), home_url( '/' ) ) ); ?>"><?php echo esc_html( $chip ); ?></a>
			<?php endforeach; ?>
		</div>
	</div>
</div>

<?php if ( binii_opt( 'whatsapp_float', '1' ) ) : ?>
	<a class="wa-float" href="<?php echo esc_url( binii_wa_url() ); ?>" target="_blank" rel="noopener" aria-label="Falar no WhatsApp"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?><span><?php echo esc_html( binii_opt( 'whatsapp_float_label', 'Fale com a gente' ) ); ?></span></a>
<?php endif; ?>

<?php if ( class_exists( 'WooCommerce' ) ) : ?>
	<div class="toast" id="cart-toast" role="status" aria-live="polite">
		<img alt="" hidden>
		<div><strong data-toast-name></strong><div style="font-size:.84rem;opacity:.7">Adicionado ao carrinho</div></div>
		<a class="btn btn--light btn--sm" href="<?php echo esc_url( wc_get_cart_url() ); ?>">Ver carrinho</a>
	</div>
<?php endif; ?>
<?php wp_footer(); ?>
</body>
</html>
