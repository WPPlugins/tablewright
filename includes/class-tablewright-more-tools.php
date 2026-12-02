<?php
/**
 * "More tools" screen: our other products, our website services and a newsletter signup.
 *
 * The same file ships in every product (only the class name, prefix and text domain differ). It makes no
 * outside request when the screen is opened: the list below is bundled with the plugin. The only outside
 * request is the newsletter signup, sent to MailerLite after the admin types an email, ticks the consent box
 * and clicks Subscribe (listed under "External services" in readme.txt).
 *
 * When a free plugin is approved on WordPress.org, set its 'wporg' value to true in products() in EVERY copy
 * of this file (see docs: "More tools page" in WORDPRESS-ORG.md). Its "Install free" button then opens
 * Plugins > Add New searched for it, instead of the product page.
 *
 * @package Tablewright
 */

defined( 'ABSPATH' ) || exit;

/**
 * Renders the "More tools" screen and handles its newsletter form.
 */
final class Tablewright_More_Tools {

	/** Product this copy ships in: svm, tablewright, sab or qls. */
	public const SELF = 'tablewright';

	/** Source tag added to links (?ref=) so the shop can see which product sent a visitor. */
	public const REF = 'tablewright';

	/**
	 * Tab to reopen after the newsletter form (for screens that pick their tab from the URL hash), or ''.
	 *
	 * @var string
	 */
	private static $return_hash = '';

	/** The admin-post action of the newsletter form. */
	public const ACTION = 'tablewright_more_tools_subscribe';

	/**
	 * Where the newsletter signup goes ('' hides the newsletter box): Webace products post to the Webace MailerLite
	 * embedded form (as webacetechs.in does), Quick Launch products to quicklaunchstudio.in's own signup, which adds
	 * the address to the Quick Launch Studio MailerLite group.
	 *
	 * @var string
	 */
	private static $newsletter_url = 'https://assets.mailerlite.com/jsonp/2738544/forms/202212391030621758/subscribe';

	/** Hooks the newsletter form handler. Call once while the plugin loads. */
	public static function register(): void {
		add_action( 'admin_post_' . self::ACTION, array( self::class, 'subscribe' ) );
	}

	/** Loads the screen's stylesheet. Call from the screen's own admin_enqueue_scripts check. */
	public static function enqueue(): void {
		wp_enqueue_style( 'tablewright-more-tools', TABLEWRIGHT_URL . 'assets/admin/more-tools.css', array(), TABLEWRIGHT_VERSION );
	}

	/**
	 * Products in display order. 'wporg' is true once the free plugin is listed on WordPress.org.
	 *
	 * @return array<string,array<string,mixed>>
	 */
	private static function products(): array {
		return array(
			'svm'         => array(
				'name'      => 'Quick Launch Migrate',
				'mark'      => 'QM',
				'line'      => __( 'Backups and migrations that finish, even on cheap shared hosting.', 'tablewright' ),
				'editions'  => __( 'Free, Pro and White-Label', 'tablewright' ),
				'url'       => 'https://quicklaunchstudio.in/quick-launch-migrate',
				'buy'       => __( 'Get Pro', 'tablewright' ),
				'slug'      => 'quick-launch-migrate',
				'wporg'     => true,
				'installed' => defined( 'QLMIG_VERSION' ) || defined( 'SVM_VERSION' ),
				'pro'       => defined( 'QLMIGP_VERSION' ) || defined( 'SVMP_VERSION' ),
			),
			'tablewright' => array(
				'name'      => 'Tablewright',
				'mark'      => 'Tw',
				'line'      => __( 'Beautiful, responsive tables with a visual editor.', 'tablewright' ),
				'editions'  => __( 'Free and Pro', 'tablewright' ),
				'url'       => 'https://webacetechs.in/products/tablewright/',
				'buy'       => __( 'Get Pro', 'tablewright' ),
				'slug'      => 'tablewright',
				'wporg'     => false,
				'installed' => defined( 'TABLEWRIGHT_VERSION' ),
				'pro'       => defined( 'TWRP_VERSION' ),
			),
			'sab'         => array(
				'name'      => 'Safe AI Bridge',
				'mark'      => 'AI',
				'line'      => __( 'Let AI work on your WordPress site, with you in control.', 'tablewright' ),
				'editions'  => __( 'Free and Pro', 'tablewright' ),
				'url'       => 'https://quicklaunchstudio.in/safe-ai-bridge',
				'buy'       => __( 'Get Pro', 'tablewright' ),
				'slug'      => 'safe-ai-bridge',
				'wporg'     => false,
				'installed' => defined( 'SAB_VERSION' ),
				'pro'       => defined( 'SABP_VERSION' ),
			),
			'qls'         => array(
				'name'      => 'Quick Launch Studio',
				'mark'      => 'QL',
				'line'      => __( 'Your website, built with AI and made for your business.', 'tablewright' ),
				'editions'  => __( 'AI site, Designed for you, Full Pro setup', 'tablewright' ),
				'url'       => 'https://quicklaunchstudio.in/',
				'buy'       => __( 'See plans', 'tablewright' ),
				'slug'      => '',
				'wporg'     => false,
				'installed' => 'quicklaunch-starter' === get_template(),
				'pro'       => false,
			),
		);
	}

	/** Adds the source tag to one of our links. */
	private static function link( string $url ): string {
		return add_query_arg( 'ref', self::REF, $url );
	}

	/**
	 * Prints the screen's content (no <div class="wrap">, so each product can place it in its own layout).
	 *
	 * @param bool $with_heading Print the "More from us" heading (false when the screen already has one).
	 */
	public static function render( bool $with_heading = true ): void {
		$products = self::products();
		$self     = 'Tablewright';
		?>
		<div class="twr-mt">
			<?php if ( $with_heading ) : ?>
				<h2 class="twr-mt__title"><?php esc_html_e( 'More from us', 'tablewright' ); ?></h2>
			<?php endif; ?>
			<p class="twr-mt__lead">
				<?php
				/* translators: %s: product name, such as Tablewright. */
				echo esc_html( sprintf( __( 'Other tools and services from the team that makes %s. Our plugins have free versions, and paid upgrades are sold on our site.', 'tablewright' ), $self ) );
				?>
			</p>

			<div class="twr-mt__grid">
				<?php foreach ( $products as $key => $p ) : ?>
					<?php self::card( $key, $p ); ?>
				<?php endforeach; ?>
			</div>

			<div class="twr-mt__row">
				<div class="twr-mt__box">
					<h3><?php esc_html_e( 'Need a hand with your site?', 'tablewright' ); ?></h3>
					<p><?php esc_html_e( 'We fix and look after WordPress, Shopify, Wix, Squarespace, Webflow and custom-built sites.', 'tablewright' ); ?></p>
					<ul class="twr-mt__chips">
						<li><?php esc_html_e( 'Hacked site repair', 'tablewright' ); ?></li>
						<li><?php esc_html_e( 'Speed fixes', 'tablewright' ); ?></li>
						<li><?php esc_html_e( 'Bug fixing', 'tablewright' ); ?></li>
						<li><?php esc_html_e( 'Maintenance', 'tablewright' ); ?></li>
						<li><?php esc_html_e( 'WordPress upgrades', 'tablewright' ); ?></li>
						<li><?php esc_html_e( 'Custom plugins', 'tablewright' ); ?></li>
					</ul>
					<p><a class="button" href="<?php echo esc_url( self::link( 'https://webacetechs.in/services/' ) ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'See our services', 'tablewright' ); ?></a></p>
				</div>
				<?php self::newsletter(); ?>
			</div>
		</div>
		<?php
	}

	/**
	 * One product card.
	 *
	 * @param string              $key Product key.
	 * @param array<string,mixed> $p   Product.
	 */
	private static function card( string $key, array $p ): void {
		$installed = ( self::SELF === $key ) || ! empty( $p['installed'] );
		?>
		<div class="twr-mt__card">
			<span class="twr-mt__mark twr-mt__mark--<?php echo esc_attr( $key ); ?>" aria-hidden="true"><?php echo esc_html( $p['mark'] ); ?></span>
			<div class="twr-mt__body">
				<h3>
					<?php echo esc_html( $p['name'] ); ?>
					<?php if ( $installed ) : ?>
						<span class="twr-mt__tag"><?php esc_html_e( 'Installed', 'tablewright' ); ?></span>
					<?php endif; ?>
					<?php if ( ! empty( $p['pro'] ) ) : ?>
						<span class="twr-mt__tag"><?php esc_html_e( 'Pro active', 'tablewright' ); ?></span>
					<?php endif; ?>
				</h3>
				<p><?php echo esc_html( $p['line'] ); ?></p>
				<p class="twr-mt__editions"><?php echo esc_html( $p['editions'] ); ?></p>
				<p class="twr-mt__actions">
					<?php if ( ! $installed && '' !== $p['slug'] ) : ?>
						<?php if ( $p['wporg'] && current_user_can( 'install_plugins' ) ) : ?>
							<a class="button" href="<?php echo esc_url( admin_url( 'plugin-install.php?tab=search&type=term&s=' . rawurlencode( $p['slug'] ) ) ); ?>"><?php esc_html_e( 'Install free', 'tablewright' ); ?></a>
						<?php else : ?>
							<a class="button" href="<?php echo esc_url( self::link( $p['url'] ) ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Free version', 'tablewright' ); ?></a>
						<?php endif; ?>
					<?php endif; ?>
					<?php if ( empty( $p['pro'] ) ) : ?>
						<a class="button button-primary" href="<?php echo esc_url( self::link( $p['url'] ) ); ?>" target="_blank" rel="noopener"><?php echo esc_html( ( 'qls' === $key && $installed ) ? __( 'Visit Quick Launch Studio', 'tablewright' ) : $p['buy'] ); ?></a>
					<?php endif; ?>
				</p>
			</div>
		</div>
		<?php
	}

	/** The newsletter box, with the result of the last signup (if any). */
	private static function newsletter(): void {
		if ( '' === self::$newsletter_url ) {
			return;
		}
		$key    = 'tablewright_mt_nl_' . get_current_user_id();
		$status = (string) get_transient( $key );
		if ( '' !== $status ) {
			delete_transient( $key );
		}
		$notes = array(
			'yes'     => array( 'success', __( 'Nearly there. Check your inbox and confirm your email to finish signing up.', 'tablewright' ) ),
			'invalid' => array( 'error', __( 'Please enter a valid email address and tick the box to agree.', 'tablewright' ) ),
			'limit'   => array( 'error', __( 'Too many tries. Please try again in an hour.', 'tablewright' ) ),
			'failed'  => array( 'error', __( 'That did not work. Please try again in a few minutes.', 'tablewright' ) ),
		);
		?>
		<form class="twr-mt__box" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<h3><?php esc_html_e( 'Get our newsletter', 'tablewright' ); ?></h3>
			<p><?php esc_html_e( 'New releases, WordPress tips and the odd discount. About once a month.', 'tablewright' ); ?></p>
			<?php if ( isset( $notes[ $status ] ) ) : ?>
				<div class="notice notice-<?php echo esc_attr( $notes[ $status ][0] ); ?> inline"><p><?php echo esc_html( $notes[ $status ][1] ); ?></p></div>
			<?php endif; ?>
			<input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>">
			<?php wp_nonce_field( self::ACTION ); ?>
			<p class="twr-mt__nl">
				<label class="screen-reader-text" for="twr-mt-email"><?php esc_html_e( 'Email address', 'tablewright' ); ?></label>
				<input id="twr-mt-email" class="regular-text" type="email" name="email" autocomplete="email" maxlength="200" required placeholder="you@example.com">
				<button class="button button-primary" type="submit"><?php esc_html_e( 'Subscribe', 'tablewright' ); ?></button>
			</p>
			<p class="twr-mt__consent">
				<label><input type="checkbox" name="consent" value="1" required> <?php echo esc_html( sprintf( /* translators: %s: company name. */ __( 'I agree to get emails from %s. I can unsubscribe from any email.', 'tablewright' ), 'Web Ace Techs' ) ); ?></label>
			</p>
			<p class="twr-mt__fine"><?php esc_html_e( 'Clicking Subscribe sends this email address to MailerLite, our newsletter service. Nothing is sent before that.', 'tablewright' ); ?></p>
		</form>
		<?php
	}

	/** Handles the newsletter form: sends the email to MailerLite and returns to the screen. */
	public static function subscribe(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to do this.', 'tablewright' ), '', array( 'response' => 403 ) );
		}
		check_admin_referer( self::ACTION );

		$email   = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		$consent = ! empty( $_POST['consent'] );
		$user    = get_current_user_id();
		$tries   = (int) get_transient( 'tablewright_mt_nl_tries_' . $user );

		if ( '' === self::$newsletter_url ) {
			$status = 'failed';
		} elseif ( ! $consent || ! is_email( $email ) ) {
			$status = 'invalid';
		} elseif ( $tries >= 5 ) {
			$status = 'limit';
		} else {
			set_transient( 'tablewright_mt_nl_tries_' . $user, $tries + 1, HOUR_IN_SECONDS );
			$status = self::send( $email ) ? 'yes' : 'failed';
		}

		set_transient( 'tablewright_mt_nl_' . $user, $status, 5 * MINUTE_IN_SECONDS );
		$back = wp_get_referer() ? wp_get_referer() : admin_url();
		wp_safe_redirect( '' === self::$return_hash ? $back : $back . '#' . self::$return_hash );
		exit;
	}

	/** Sends one email address to the newsletter. True when the newsletter service accepted it. */
	private static function send( string $email ): bool {
		if ( 0 === strpos( self::$newsletter_url, 'https://assets.mailerlite.com/' ) ) {
			$args = array(
				'timeout' => 10,
				'body'    => array(
					'fields[email]' => $email,
					'ml-submit'     => '1',
					'anticsrf'      => 'true',
				),
			);
			$key  = 'success';
		} else {
			$args = array(
				'timeout' => 10,
				'headers' => array( 'Content-Type' => 'application/json' ),
				'body'    => (string) wp_json_encode( array( 'email' => $email ) ),
			);
			$key  = 'ok';
		}
		$response = wp_remote_post( self::$newsletter_url, $args );
		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return false;
		}
		$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		return is_array( $data ) && ! empty( $data[ $key ] );
	}
}
