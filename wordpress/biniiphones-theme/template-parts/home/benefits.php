<?php
defined( 'ABSPATH' ) || exit;
$icons = array( 1 => 'chat', 2 => 'card', 3 => 'shield', 4 => 'truck' );
?>
<section class="section section--alu">
	<div class="wrap"><div class="benefits">
		<?php for ( $i = 1; $i <= 4; $i++ ) : if ( ! binii_mod( "binii_b{$i}_title" ) ) { continue; } ?>
			<div class="benefit"><?php echo binii_icon( $icons[ $i ] ); // phpcs:ignore ?><div><h3><?php echo esc_html( binii_mod( "binii_b{$i}_title" ) ); ?></h3><p><?php echo esc_html( binii_mod( "binii_b{$i}_text" ) ); ?></p></div></div>
		<?php endfor; ?>
	</div></div>
</section>
