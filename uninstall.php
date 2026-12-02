<?php
/**
 * Remove Tablewright data on uninstall.
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

/**
 * Delete tables, settings, saved styles/templates and hosted font files.
 * Names from before 1.4.0 (twr_…) are removed too, for a site that never ran the upgrade.
 */
function tablewright_uninstall_cleanup() {
	foreach ( array( 'tablewright_table', 'twr_table' ) as $tablewright_type ) {
		$tablewright_ids = get_posts(
			array(
				'post_type'   => $tablewright_type,
				'post_status' => 'any',
				'numberposts' => -1,
				'fields'      => 'ids',
			)
		);
		foreach ( $tablewright_ids as $tablewright_id ) {
			wp_delete_post( $tablewright_id, true );
		}
	}
	foreach ( array( 'settings', 'presets', 'templates', 'install_id', 'install_since', 'stats_asked' ) as $tablewright_name ) {
		delete_option( 'tablewright_' . $tablewright_name );
		delete_option( 'twr_' . $tablewright_name );
	}
	delete_option( 'tablewright_db_version' );
	wp_clear_scheduled_hook( 'tablewright_stats_daily' );
	wp_clear_scheduled_hook( 'twr_stats_daily' );
	// Left by 1.2.0 and older, which updated from Quick Launch Studio.
	delete_site_transient( 'twr_update_tablewright' );
	delete_site_transient( 'twr_update_tablewright-pro' );

	$tablewright_up = wp_upload_dir( null, false );
	$tablewright_base = trailingslashit( $tablewright_up['basedir'] );
	foreach ( array( $tablewright_base . 'tablewright/fonts', $tablewright_base . 'tablewright-fonts' ) as $tablewright_dir ) {
		if ( ! is_dir( $tablewright_dir ) || is_link( $tablewright_dir ) ) {
			continue;
		}
		$tablewright_files = array_merge(
			(array) glob( $tablewright_dir . '/files/*' ),
			(array) glob( $tablewright_dir . '/*.css' ),
			(array) glob( $tablewright_dir . '/*.tmp' ),
			(array) glob( $tablewright_dir . '/files/index.php' ),
			(array) glob( $tablewright_dir . '/index.php' )
		);
		foreach ( $tablewright_files as $tablewright_file ) {
			if ( is_file( $tablewright_file ) && ! is_link( $tablewright_file ) ) {
				wp_delete_file( $tablewright_file );
			}
		}
		@rmdir( $tablewright_dir . '/files' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_rmdir -- Our own folder, removed only when empty.
		@rmdir( $tablewright_dir ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_rmdir -- Our own folder, removed only when empty.
	}
	if ( file_exists( $tablewright_base . 'tablewright/index.php' ) ) {
		wp_delete_file( $tablewright_base . 'tablewright/index.php' );
	}
	@rmdir( $tablewright_base . 'tablewright' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_rmdir -- Our own folder, removed only when empty.
}

tablewright_uninstall_cleanup();
