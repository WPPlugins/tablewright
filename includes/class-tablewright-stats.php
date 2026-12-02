<?php
/**
 * Anonymous usage stats, OFF until the site owner says yes (WordPress.org guideline 7: no tracking without
 * consent). Tablewright's own screens ask once; Tablewright → Settings → "Share anonymous stats" changes it later.
 *
 * When it is on, a daily event sends one small request to Quick Launch Studio with a random id this site made
 * for itself and coarse facts: WordPress and PHP as major.minor, whether Pro is active and whether the id is
 * less than 30 days old. Never the site's address, name, email or content. The studio keeps the id only as a
 * hash with a salt that changes every day, and reads the country from the request without keeping the address.
 * Listed under "External services" in readme.txt.
 */

defined( 'ABSPATH' ) || exit;

class Tablewright_Stats {

	const INSTALL_ID = 'tablewright_install_id';

	const INSTALL_SINCE = 'tablewright_install_since';

	/** Set once the owner has answered, either way. */
	const ASKED = 'tablewright_stats_asked';

	const CRON = 'tablewright_stats_daily';

	public static function init() {
		add_action( self::CRON, array( __CLASS__, 'send' ) );
		add_action( 'admin_init', array( __CLASS__, 'schedule' ) );
		add_action( 'admin_notices', array( __CLASS__, 'ask' ) );
		add_action( 'admin_post_tablewright_stats_choice', array( __CLASS__, 'handle_choice' ) );
		add_action( 'update_option_tablewright_settings', array( __CLASS__, 'settings_saved' ), 10, 2 );
	}

	public static function enabled() {
		$s = Tablewright_Plugin::get_settings();
		return ! empty( $s['share_stats'] ) && (bool) apply_filters( 'tablewright_share_stats', true );
	}

	/** The endpoint, https only. Tests point it elsewhere with the tablewright_stats_url filter. */
	public static function url() {
		$url = (string) apply_filters( 'tablewright_stats_url', 'https://quicklaunchstudio.in/api/stats/v1/tablewright' );
		return 0 === strpos( $url, 'https://' ) ? $url : '';
	}

	public static function schedule() {
		$next = wp_next_scheduled( self::CRON );
		if ( self::enabled() && ! $next ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', self::CRON );
		} elseif ( ! self::enabled() && $next ) {
			wp_clear_scheduled_hook( self::CRON );
		}
	}

	public static function install_id() {
		$id = (string) get_option( self::INSTALL_ID, '' );
		if ( ! preg_match( '/^[0-9a-f]{32}$/', $id ) ) {
			$id = bin2hex( random_bytes( 16 ) );
			update_option( self::INSTALL_ID, $id, false );
			update_option( self::INSTALL_SINCE, time(), false );
		}
		return $id;
	}

	/** Coarse facts sent with the id. Nothing that names the site or its content. */
	public static function site_info() {
		$wp    = preg_match( '/^(\d+)\.(\d+)/', (string) get_bloginfo( 'version' ), $m ) ? $m[1] . '.' . $m[2] : '';
		$since = (int) get_option( self::INSTALL_SINCE, 0 );
		return sprintf(
			'wp=%s; php=%d.%d; pro=%d; new=%d',
			$wp,
			PHP_MAJOR_VERSION,
			PHP_MINOR_VERSION,
			Tablewright_Data::is_pro() ? 1 : 0,
			$since > 0 && time() - $since < 30 * DAY_IN_SECONDS ? 1 : 0
		);
	}

	/** The daily count, only while the owner has said yes. Returns whether a request was sent. */
	public static function send() {
		$url = self::url();
		if ( ! self::enabled() || '' === $url ) {
			return false;
		}
		wp_safe_remote_post(
			$url,
			array(
				'timeout'             => 5,
				'redirection'         => 0,
				'limit_response_size' => 4096,
				// The default user agent includes the site URL; send nothing that identifies the site.
				'user-agent'          => 'Tablewright/' . TABLEWRIGHT_VERSION,
				'headers'             => array(
					'X-Install-Id' => self::install_id(),
					'X-Site-Info'  => self::site_info(),
				),
				'body'                => '',
			)
		);
		return true;
	}

	/** Whether the current admin screen is one of Tablewright's own. */
	private static function own_screen() {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen ) {
			return false;
		}
		return Tablewright_Plugin::CPT === $screen->post_type || false !== strpos( (string) $screen->id, 'tablewright' );
	}

	/** The question, once, on Tablewright's own screens only, until the owner answers. */
	public static function ask() {
		if ( ! current_user_can( 'manage_options' ) || false !== get_option( self::ASKED ) || ! self::own_screen() ) {
			return;
		}
		$link = function ( $choice ) {
			return wp_nonce_url( admin_url( 'admin-post.php?action=tablewright_stats_choice&choice=' . $choice ), 'tablewright_stats_choice' );
		};
		printf(
			'<div class="notice notice-info"><p><strong>%s</strong> %s</p><p><a class="button button-primary" href="%s">%s</a> <a class="button" href="%s">%s</a></p></div>',
			esc_html__( 'Help improve Tablewright?', 'tablewright' ),
			esc_html__( 'Share anonymous stats once a day: a random number made on this site, your WordPress and PHP versions (like 6.8 and 8.3) and whether Pro is on. Never your address, email or content. Quick Launch Studio sees which country the request comes from but does not keep your IP address. You can change this any time under Tablewright → Settings.', 'tablewright' ),
			esc_url( $link( 'yes' ) ),
			esc_html__( 'Yes, share anonymous stats', 'tablewright' ),
			esc_url( $link( 'no' ) ),
			esc_html__( 'No thanks', 'tablewright' )
		);
	}

	public static function handle_choice() {
		check_admin_referer( 'tablewright_stats_choice' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You are not allowed to do that.', 'tablewright' ), 403 );
		}
		$yes = isset( $_GET['choice'] ) && 'yes' === sanitize_key( wp_unslash( $_GET['choice'] ) );
		$s   = Tablewright_Plugin::get_settings();
		$s['share_stats'] = $yes ? 1 : 0;
		update_option( 'tablewright_settings', $s );
		self::choose( $yes );
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'edit.php?post_type=' . Tablewright_Plugin::CPT ) );
		exit;
	}

	/** Settings → "Share anonymous stats" saved: remember the answer. */
	public static function settings_saved( $old, $new ) {
		$was = is_array( $old ) && ! empty( $old['share_stats'] );
		$now = is_array( $new ) && ! empty( $new['share_stats'] );
		if ( $was !== $now || false === get_option( self::ASKED ) ) {
			self::choose( $now );
		}
	}

	/** Store the answer; switching off forgets the random id. */
	public static function choose( $yes ) {
		update_option( self::ASKED, $yes ? 'yes' : 'no', false );
		if ( ! $yes ) {
			delete_option( self::INSTALL_ID );
			delete_option( self::INSTALL_SINCE );
			wp_clear_scheduled_hook( self::CRON );
		}
	}
}
