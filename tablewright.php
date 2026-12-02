<?php
/**
 * Plugin Name:       Tablewright
 * Plugin URI:        https://webacetechs.in/products/tablewright/
 * Description:       Build fully styled, responsive tables with a visual editor: per-cell styling, merged cells, Google Fonts, icons, sorting, search, and phone-friendly layouts.
 * Version:           1.4.2
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Quick Launch Studio
 * Author URI:        https://quicklaunchstudio.in/
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       tablewright
 */

defined( 'ABSPATH' ) || exit;

define( 'TABLEWRIGHT_VERSION', '1.4.2' );
define( 'TABLEWRIGHT_FILE', __FILE__ );
define( 'TABLEWRIGHT_DIR', plugin_dir_path( __FILE__ ) );
define( 'TABLEWRIGHT_URL', plugin_dir_url( __FILE__ ) );

// Where "Get Pro" links point: Quick Launch Studio redirects this to wherever Pro is sold now, so the shop can
// change without a plugin release (quick-launch-studio studio/src/lib/advisories/go-links.ts).
if ( ! defined( 'TABLEWRIGHT_PRO_URL' ) ) {
	define( 'TABLEWRIGHT_PRO_URL', 'https://quicklaunchstudio.in/api/go/tablewright-pro' );
}

require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-data.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-fonts.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-render.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-admin.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-more-tools.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-plugin.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-stats.php';
require_once TABLEWRIGHT_DIR . 'includes/class-tablewright-upgrade.php';

Tablewright_Upgrade::init();
Tablewright_Plugin::instance();
Tablewright_Stats::init();

register_activation_hook( __FILE__, array( 'Tablewright_Plugin', 'activate' ) );
register_deactivation_hook(
	__FILE__,
	function () {
		wp_clear_scheduled_hook( Tablewright_Stats::CRON );
	}
);
