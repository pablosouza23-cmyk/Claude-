<?php defined( 'ABSPATH' ) || exit; ?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<a class="skip-link screen-reader-text" href="#conteudo">Pular para o conteúdo</a>
<header class="site-header" id="top">
	<div class="wrap header-inner">
		<a class="brand" href="<?php echo esc_url( home_url( '/' ) ); ?>" aria-label="<?php echo esc_attr( get_bloginfo( 'name' ) ); ?>, página inicial">
			<?php
			if ( has_custom_logo() ) {
				echo wp_get_attachment_image( get_theme_mod( 'custom_logo' ), 'medium', false, array( 'alt' => get_bloginfo( 'name' ) ) );
			} else {
				echo binii_wordmark(); // phpcs:ignore
			}
			?>
		</a>
		<nav class="main-nav" aria-label="Principal">
			<?php
			wp_nav_menu( array(
				'theme_location' => 'primary',
				'container'      => false,
				'depth'          => 2,
				'fallback_cb'    => 'binii_fallback_menu',
			) );
			?>
		</nav>
		<div class="header-actions">
			<button class="icon-btn" type="button" data-search-open aria-label="Pesquisar produtos"><?php echo binii_icon( 'search' ); // phpcs:ignore ?></button>
			<?php if ( class_exists( 'WooCommerce' ) ) : ?>
				<a class="icon-btn" href="<?php echo esc_url( wc_get_page_permalink( 'myaccount' ) ); ?>" aria-label="Minha conta"><?php echo binii_icon( 'user' ); // phpcs:ignore ?></a>
				<a class="icon-btn" href="<?php echo esc_url( wc_get_cart_url() ); ?>" aria-label="Carrinho" data-cart-icon><?php echo binii_icon( 'bag' ); // phpcs:ignore ?><?php echo binii_cart_count_html(); // phpcs:ignore ?></a>
			<?php endif; ?>
			<a class="btn btn--wa btn--sm header-wa" href="<?php echo esc_url( binii_wa_url() ); ?>" target="_blank" rel="noopener"><?php echo binii_icon( 'wa' ); // phpcs:ignore ?>WhatsApp</a>
			<button class="icon-btn menu-toggle" type="button" data-drawer-open aria-controls="drawer" aria-expanded="false" aria-label="Abrir menu"><?php echo binii_icon( 'menu' ); // phpcs:ignore ?></button>
		</div>
	</div>
</header>
