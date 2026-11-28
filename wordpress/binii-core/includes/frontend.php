<?php
/**
 * Shortcodes, formulário de contato, dados estruturados e meta description.
 */
defined( 'ABSPATH' ) || exit;

/* [binii_info campo="cnpj" vazio="texto"] */
add_shortcode( 'binii_info', function ( $a ) {
	$a = shortcode_atts( array( 'campo' => '', 'vazio' => '' ), $a );
	$v = binii_core_opt( sanitize_key( $a['campo'] ), '' );
	if ( '' === $v && 'store_name' === $a['campo'] ) {
		$v = get_bloginfo( 'name' );
	}
	return esc_html( '' !== $v ? $v : $a['vazio'] );
} );

/* [binii_se campo="cnpj"]…[/binii_se] — só mostra se o dado estiver preenchido */
add_shortcode( 'binii_se', function ( $a, $content = '' ) {
	$a = shortcode_atts( array( 'campo' => '' ), $a );
	return '' !== binii_core_opt( sanitize_key( $a['campo'] ), '' ) ? do_shortcode( $content ) : '';
} );

/* [binii_url p=minha-conta] */
add_shortcode( 'binii_url', function ( $a ) {
	$a    = shortcode_atts( array( 'p' => '' ), $a );
	$slug = sanitize_title( $a['p'] );
	if ( 'minha-conta' === $slug && function_exists( 'wc_get_page_permalink' ) ) {
		return esc_url( wc_get_page_permalink( 'myaccount' ) );
	}
	$page = get_page_by_path( $slug );
	return esc_url( $page ? get_permalink( $page ) : home_url( '/' . $slug . '/' ) );
} );

/* [binii_whatsapp texto="Chamar" estilo="botao|link" mensagem=""] */
add_shortcode( 'binii_whatsapp', function ( $a ) {
	$a   = shortcode_atts( array( 'texto' => 'Falar no WhatsApp', 'estilo' => 'botao', 'mensagem' => '' ), $a );
	$n   = preg_replace( '/\D+/', '', binii_core_opt( 'whatsapp_number' ) );
	$msg = $a['mensagem'] ? $a['mensagem'] : binii_core_opt( 'whatsapp_message_general', 'Olá! Vim pelo site da BiniiPhones.' );
	if ( ! $n ) {
		return current_user_can( 'manage_options' ) ? '<mark class="fill-me">Configure o número do WhatsApp em Binii Core</mark>' : '';
	}
	$url = 'https://wa.me/' . $n . '?text=' . rawurlencode( $msg );
	return '<a class="' . ( 'link' === $a['estilo'] ? '' : 'btn btn--wa' ) . '" href="' . esc_url( $url ) . '" target="_blank" rel="noopener">' . esc_html( $a['texto'] ) . '</a>';
} );

/* [binii_pagamentos] — lista os meios de pagamento realmente ativos */
add_shortcode( 'binii_pagamentos', function () {
	$names = array();
	if ( function_exists( 'WC' ) && WC()->payment_gateways() ) {
		foreach ( WC()->payment_gateways()->payment_gateways() as $g ) {
			if ( 'yes' === $g->enabled ) {
				$names[] = wp_strip_all_tags( $g->get_title() );
			}
		}
	}
	return $names ? esc_html( 'Aceitamos: ' . implode( ', ', array_unique( $names ) ) . '. As opções aparecem no checkout.' ) : esc_html( 'As formas de pagamento disponíveis aparecem no checkout.' );
} );

/* [binii_contato] — formulário com proteção contra spam (honeypot, nonce e limite por IP) */
add_shortcode( 'binii_contato', function () {
	ob_start();
	if ( isset( $_GET['enviado'] ) ) { // phpcs:ignore
		echo '<div class="woocommerce-message" role="status">Mensagem enviada. Respondemos pelo e-mail ou telefone informado.</div>';
	}
	if ( isset( $_GET['erro'] ) ) { // phpcs:ignore
		echo '<div class="woocommerce-error" role="alert">Não foi possível enviar. Confira os campos obrigatórios e o consentimento, ou chame no WhatsApp.</div>';
	}
	?>
	<form class="binii-contact woocommerce" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:grid;gap:14px;max-width:560px">
		<input type="hidden" name="action" value="binii_contact">
		<?php wp_nonce_field( 'binii_contact', '_bn' ); ?>
		<p class="form-row" style="position:absolute;left:-9999px" aria-hidden="true"><label>Não preencha<input type="text" name="website" tabindex="-1" autocomplete="off"></label></p>
		<p class="form-row"><label for="bc-nome">Nome *</label><input class="input-text" id="bc-nome" name="nome" required autocomplete="name"></p>
		<p class="form-row"><label for="bc-email">E-mail *</label><input class="input-text" id="bc-email" type="email" name="email" required autocomplete="email"></p>
		<p class="form-row"><label for="bc-tel">WhatsApp ou telefone</label><input class="input-text" id="bc-tel" type="tel" name="telefone" autocomplete="tel"></p>
		<p class="form-row"><label for="bc-msg">Mensagem *</label><textarea class="input-text" id="bc-msg" name="mensagem" rows="5" required></textarea></p>
		<p class="form-row"><label style="font-weight:400"><input type="checkbox" name="lgpd" value="1" required> Concordo com o uso dos meus dados para responder este contato, conforme a <a href="<?php echo esc_url( get_privacy_policy_url() ); ?>">Política de privacidade</a>.</label></p>
		<p><button class="btn" type="submit">Enviar mensagem</button></p>
	</form>
	<?php
	return ob_get_clean();
} );

function binii_contact_handler() {
	$back = wp_get_referer() ? wp_get_referer() : home_url( '/contato/' );
	$back = remove_query_arg( array( 'enviado', 'erro' ), $back );
	$ip   = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
	$key  = 'binii_ct_' . md5( $ip );
	// phpcs:disable WordPress.Security.NonceVerification
	$ok = isset( $_POST['_bn'] ) && wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['_bn'] ) ), 'binii_contact' )
		&& empty( $_POST['website'] ) && ! empty( $_POST['lgpd'] ) && ! get_transient( $key )
		&& ! empty( $_POST['nome'] ) && ! empty( $_POST['mensagem'] ) && is_email( wp_unslash( $_POST['email'] ?? '' ) );
	if ( ! $ok ) {
		wp_safe_redirect( add_query_arg( 'erro', '1', $back ) );
		exit;
	}
	$nome  = sanitize_text_field( wp_unslash( $_POST['nome'] ) );
	$email = sanitize_email( wp_unslash( $_POST['email'] ) );
	$tel   = sanitize_text_field( wp_unslash( $_POST['telefone'] ?? '' ) );
	$msg   = sanitize_textarea_field( wp_unslash( $_POST['mensagem'] ) );
	// phpcs:enable
	$to = binii_core_opt( 'store_email', get_option( 'admin_email' ) );
	wp_mail( $to, 'Contato pelo site: ' . $nome, "Nome: $nome\nE-mail: $email\nTelefone: $tel\n\n$msg", array( 'Reply-To: ' . $nome . ' <' . $email . '>' ) );
	set_transient( $key, 1, MINUTE_IN_SECONDS );
	wp_safe_redirect( add_query_arg( 'enviado', '1', $back ) );
	exit;
}
add_action( 'admin_post_binii_contact', 'binii_contact_handler' );
add_action( 'admin_post_nopriv_binii_contact', 'binii_contact_handler' );

/* Dados estruturados: condição do aparelho (Novo/Usado/Recondicionado) */
add_filter( 'woocommerce_structured_data_product', function ( $markup, $product ) {
	$c   = $product->get_meta( '_binii_condition' );
	$map = array( 'novo' => 'https://schema.org/NewCondition', 'seminovo' => 'https://schema.org/RefurbishedCondition', 'usado' => 'https://schema.org/UsedCondition' );
	if ( isset( $map[ $c ] ) ) {
		$markup['itemCondition'] = $map[ $c ];
		if ( isset( $markup['offers'][0] ) ) {
			$markup['offers'][0]['itemCondition'] = $map[ $c ];
		}
	}
	$markup['brand'] = array( '@type' => 'Brand', 'name' => preg_match( '/iphone|apple|airpods/i', $product->get_name() ) ? 'Apple' : get_bloginfo( 'name' ) );
	return $markup;
}, 10, 2 );

/* Meta description e Open Graph básicos (desligados se houver Yoast ou Rank Math) */
add_action( 'wp_head', function () {
	if ( defined( 'WPSEO_VERSION' ) || defined( 'RANK_MATH_VERSION' ) || defined( 'SEOPRESS_VERSION' ) ) {
		return;
	}
	$desc  = get_bloginfo( 'description' );
	$image = '';
	if ( function_exists( 'is_product' ) && is_product() ) {
		$p = wc_get_product( get_queried_object_id() );
		if ( $p ) {
			$desc  = $p->get_short_description() ? $p->get_short_description() : $p->get_description();
			$image = wp_get_attachment_image_url( $p->get_image_id(), 'large' );
		}
	} elseif ( is_tax( 'product_cat' ) ) {
		$desc = term_description() ? term_description() : single_term_title( '', false ) . ' na ' . get_bloginfo( 'name' ) . '.';
	} elseif ( is_singular() ) {
		$desc = get_the_excerpt();
	} elseif ( is_front_page() ) {
		$desc = 'iPhones novos e seminovos, Apple Watch, AirPods e acessórios na ' . get_bloginfo( 'name' ) . '. Compre pelo site ou pelo WhatsApp.';
	}
	$desc = wp_trim_words( wp_strip_all_tags( (string) $desc ), 28, '…' );
	if ( $desc ) {
		echo '<meta name="description" content="' . esc_attr( $desc ) . '">' . "\n";
		echo '<meta property="og:description" content="' . esc_attr( $desc ) . '">' . "\n";
	}
	echo '<meta property="og:title" content="' . esc_attr( wp_get_document_title() ) . '">' . "\n";
	echo '<meta property="og:site_name" content="' . esc_attr( get_bloginfo( 'name' ) ) . '">' . "\n";
	echo '<meta property="og:locale" content="pt_BR">' . "\n";
	if ( $image ) {
		echo '<meta property="og:image" content="' . esc_url( $image ) . '">' . "\n";
	}
}, 2 );
