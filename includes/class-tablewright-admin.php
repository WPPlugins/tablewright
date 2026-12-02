<?php
/**
 * Admin screens: table list tweaks, visual editor, new-table screen, settings, AJAX.
 */

defined( 'ABSPATH' ) || exit;

class Tablewright_Admin {

	private static $instance;

	public static function instance() {
		if ( ! self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {
		add_action( 'admin_menu', array( $this, 'menu' ) );
		add_filter( 'parent_file', array( $this, 'menu_highlight' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'assets' ) );
		add_action( 'load-post-new.php', array( $this, 'redirect_core_screens' ) );
		add_action( 'load-post.php', array( $this, 'redirect_core_screens' ) );
		add_filter( 'get_edit_post_link', array( $this, 'edit_link' ), 10, 2 );
		add_filter( 'manage_' . Tablewright_Plugin::CPT . '_posts_columns', array( $this, 'columns' ) );
		add_action( 'manage_' . Tablewright_Plugin::CPT . '_posts_custom_column', array( $this, 'column_content' ), 10, 2 );
		add_filter( 'post_row_actions', array( $this, 'row_actions' ), 10, 2 );
		add_action( 'admin_action_tablewright_duplicate', array( $this, 'duplicate' ) );
		add_action( 'admin_init', array( $this, 'register_settings' ) );
		add_action( 'admin_post_tablewright_purge_fonts', array( $this, 'purge_fonts' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( TABLEWRIGHT_FILE ), array( $this, 'plugin_links' ) );
		Tablewright_More_Tools::register();

		foreach ( array( 'save', 'create', 'preview' ) as $a ) {
			add_action( 'wp_ajax_tablewright_' . $a, array( $this, 'ajax_' . $a ) );
		}
	}

	/* ------------------------------------------------------------------ */
	/* Menus & routing                                                     */
	/* ------------------------------------------------------------------ */

	public function menu() {
		$parent = 'edit.php?post_type=' . Tablewright_Plugin::CPT;
		add_menu_page( 'Tablewright', 'Tablewright', 'edit_posts', $parent, '', 'dashicons-editor-table', 26 );
		add_submenu_page( $parent, __( 'All tables', 'tablewright' ), __( 'All tables', 'tablewright' ), 'edit_posts', $parent );
		add_submenu_page( $parent, __( 'Add new table', 'tablewright' ), __( 'Add new', 'tablewright' ), 'edit_posts', 'tablewright-new', array( $this, 'page_new' ) );
		$editor = add_submenu_page( '', __( 'Edit table', 'tablewright' ), '', 'edit_posts', 'tablewright-editor', array( $this, 'page_editor' ) );
		// A page without a menu entry has no title for WordPress to show in the browser tab (null, which PHP 8.1+ reports
		// as deprecated in admin-header.php), so give it one.
		add_action(
			'load-' . $editor,
			static function () {
				$GLOBALS['title'] = __( 'Edit table', 'tablewright' ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- WordPress reads the page title from this global.
			}
		);
		add_submenu_page( $parent, __( 'Tablewright settings', 'tablewright' ), __( 'Settings', 'tablewright' ), 'manage_options', 'tablewright-settings', array( $this, 'page_settings' ) );
		if ( ! Tablewright_Data::is_pro() ) {
			add_submenu_page( $parent, __( 'Tablewright Pro', 'tablewright' ), '<span style="color:#f0b849">' . esc_html__( 'Upgrade to Pro', 'tablewright' ) . '</span>', 'edit_posts', 'tablewright-pro', array( $this, 'page_pro' ) );
		}
		add_submenu_page( $parent, __( 'More from us', 'tablewright' ), __( 'More tools', 'tablewright' ), 'manage_options', 'tablewright-more', array( $this, 'page_more' ) );
	}

	/** Where "Get Pro" buttons point (TABLEWRIGHT_PRO_URL, a Studio redirect; filter tablewright_pro_url to change it). */
	public static function pro_url() {
		$url = defined( 'TABLEWRIGHT_PRO_URL' ) ? TABLEWRIGHT_PRO_URL : '';
		return (string) apply_filters( 'tablewright_pro_url', $url );
	}

	public static function pro_features() {
		return array(
			__( 'Accordion, compare-columns, hide-columns and pinned-column layouts for phones', 'tablewright' ),
			__( 'Separate layouts for tablets and phones', 'tablewright' ),
			__( 'Button and image cells', 'tablewright' ),
			__( '2,800+ Font Awesome icons, including brand logos', 'tablewright' ),
			__( 'Pagination and a header that stays visible while scrolling', 'tablewright' ),
			__( 'Save your own styles and templates, plus 4 extra styles and 2 extra templates', 'tablewright' ),
		);
	}

	/** Our other products, services and newsletter (links only; see Tablewright_More_Tools). */
	public function page_more() {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'More from us', 'tablewright' ); ?></h1>
			<?php Tablewright_More_Tools::render( false ); ?>
		</div>
		<?php
	}

	public function page_pro() {
		$url = self::pro_url();
		?>
		<div class="wrap twr-pro-page">
			<h1><?php esc_html_e( 'Tablewright Pro', 'tablewright' ); ?></h1>
			<p class="twr-pro-lead"><?php esc_html_e( 'Pro is an add-on that runs alongside this plugin. Your tables stay exactly as they are; Pro adds:', 'tablewright' ); ?></p>
			<ul class="twr-pro-list">
				<?php foreach ( self::pro_features() as $f ) : ?>
					<li><?php echo esc_html( $f ); ?></li>
				<?php endforeach; ?>
			</ul>
			<?php if ( $url ) : ?>
				<p><a class="button button-primary button-hero" href="<?php echo esc_url( $url ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Get Tablewright Pro', 'tablewright' ); ?></a></p>
			<?php endif; ?>
			<h2><?php esc_html_e( "I've bought it", 'tablewright' ); ?></h2>
			<ol>
				<li><?php esc_html_e( 'Download Tablewright Pro from your order email (it is also under My account → Downloads in the shop).', 'tablewright' ); ?></li>
				<li><?php esc_html_e( 'Upload it under Plugins → Add New → Upload Plugin and activate it. Keep Tablewright active too.', 'tablewright' ); ?></li>
				<li><?php esc_html_e( 'Open Tablewright → Licence and type your order number and the email you bought with (or paste your licence key).', 'tablewright' ); ?></li>
			</ol>
			<?php if ( current_user_can( 'install_plugins' ) ) : ?>
				<p><a class="button" href="<?php echo esc_url( admin_url( 'plugin-install.php?tab=upload' ) ); ?>"><?php esc_html_e( 'Upload Pro', 'tablewright' ); ?></a></p>
			<?php endif; ?>
		</div>
		<?php
	}

	/** Keep the Tablewright menu highlighted while in the editor. */
	public function menu_highlight( $parent_file ) {
		global $plugin_page, $submenu_file;
		if ( 'tablewright-editor' === $plugin_page ) {
			$submenu_file = 'edit.php?post_type=' . Tablewright_Plugin::CPT; // phpcs:ignore WordPress.WP.GlobalVariablesOverride
			return 'edit.php?post_type=' . Tablewright_Plugin::CPT;
		}
		return $parent_file;
	}

	public function plugin_links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'admin.php?page=tablewright-settings' ) ) . '">' . esc_html__( 'Settings', 'tablewright' ) . '</a>' );
		if ( ! Tablewright_Data::is_pro() && self::pro_url() ) {
			$links[] = '<a href="' . esc_url( self::pro_url() ) . '" target="_blank" rel="noopener" style="font-weight:600">' . esc_html__( 'Get Pro', 'tablewright' ) . '</a>';
		}
		return $links;
	}

	public function redirect_core_screens() {
		global $typenow;
		// phpcs:disable WordPress.Security.NonceVerification
		$post_id = isset( $_GET['post'] ) ? absint( wp_unslash( $_GET['post'] ) ) : 0; // Only decides where to redirect; the editor checks access.
		$type    = $post_id ? get_post_type( $post_id ) : $typenow;
		// phpcs:enable
		if ( Tablewright_Plugin::CPT !== $type ) {
			return;
		}
		wp_safe_redirect( $post_id ? admin_url( 'admin.php?page=tablewright-editor&table=' . $post_id ) : admin_url( 'admin.php?page=tablewright-new' ) );
		exit;
	}

	public function edit_link( $link, $post_id ) {
		if ( Tablewright_Plugin::CPT === get_post_type( $post_id ) ) {
			return admin_url( 'admin.php?page=tablewright-editor&table=' . (int) $post_id );
		}
		return $link;
	}

	public function columns( $cols ) {
		$new = array();
		foreach ( $cols as $k => $v ) {
			$new[ $k ] = $v;
			if ( 'title' === $k ) {
				$new['tablewright_shortcode'] = __( 'Shortcode', 'tablewright' );
				$new['tablewright_size']      = __( 'Size', 'tablewright' );
			}
		}
		return $new;
	}

	public function column_content( $col, $post_id ) {
		if ( 'tablewright_shortcode' === $col ) {
			echo '<code style="user-select:all">[tablewright id="' . (int) $post_id . '"]</code>';
		} elseif ( 'tablewright_size' === $col ) {
			$d = Tablewright_Data::get( $post_id );
			if ( $d ) {
				/* translators: 1: rows, 2: columns */
				printf( esc_html__( '%1$d rows × %2$d columns', 'tablewright' ), count( $d['cells'] ), count( $d['cells'][0] ) );
			}
		}
	}

	public function row_actions( $actions, $post ) {
		if ( Tablewright_Plugin::CPT !== $post->post_type ) {
			return $actions;
		}
		unset( $actions['inline hide-if-no-js'] );
		$url                = wp_nonce_url( admin_url( 'admin.php?action=tablewright_duplicate&post=' . $post->ID ), 'tablewright_dup_' . $post->ID );
		$actions['tablewright_dup'] = '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Duplicate', 'tablewright' ) . '</a>';
		return $actions;
	}

	public function duplicate() {
		$id = isset( $_GET['post'] ) ? absint( wp_unslash( $_GET['post'] ) ) : 0;
		check_admin_referer( 'tablewright_dup_' . $id );
		if ( ! $id || Tablewright_Plugin::CPT !== get_post_type( $id ) || ! current_user_can( 'edit_post', $id ) || ! current_user_can( 'edit_posts' ) ) {
			wp_die( esc_html__( 'You are not allowed to duplicate this table.', 'tablewright' ) );
		}
		$src = get_post( $id );
		$new = wp_insert_post(
			array(
				'post_type'   => Tablewright_Plugin::CPT,
				'post_status' => 'publish',
				/* translators: %s: table title */
				'post_title'  => sprintf( __( '%s (copy)', 'tablewright' ), $src->post_title ),
			)
		);
		if ( $new && ! is_wp_error( $new ) ) {
			Tablewright_Data::save( $new, Tablewright_Data::get( $id ) );
		}
		wp_safe_redirect( admin_url( 'edit.php?post_type=' . Tablewright_Plugin::CPT ) );
		exit;
	}

	/* ------------------------------------------------------------------ */
	/* Assets                                                              */
	/* ------------------------------------------------------------------ */

	public function assets() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which admin page's scripts to load; nothing is changed.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';
		if ( 'tablewright-more' === $page ) {
			Tablewright_More_Tools::enqueue();
			return;
		}
		if ( ! in_array( $page, array( 'tablewright-editor', 'tablewright-new', 'tablewright-pro' ), true ) ) {
			return;
		}
		wp_enqueue_style( 'tablewright-admin', TABLEWRIGHT_URL . 'assets/admin/editor.css', array(), TABLEWRIGHT_VERSION );
		wp_enqueue_style( 'tablewright-frontend' );
		if ( 'tablewright-new' === $page ) {
			// Template previews: their CSS goes with the admin stylesheet (the cards are printed by page_new()).
			foreach ( Tablewright_Data::builtin_templates() as $tpl ) {
				$tuid = 'twr-tpl-' . sanitize_html_class( $tpl['id'] );
				wp_add_inline_style( 'tablewright-admin', Tablewright_Render::esc_css( Tablewright_Render::table_css( $tuid, Tablewright_Data::sanitize_table( $tpl['data'] ) ) ) );
			}
			wp_enqueue_script( 'tablewright-new', TABLEWRIGHT_URL . 'assets/admin/new-table.js', array(), TABLEWRIGHT_VERSION, true );
			wp_localize_script(
				'tablewright-new',
				'TABLEWRIGHT_NEW',
				array(
					'ajax'  => admin_url( 'admin-ajax.php' ),
					'nonce' => wp_create_nonce( 'tablewright_editor' ),
				)
			);
		}
		if ( 'tablewright-editor' !== $page ) {
			return;
		}

		wp_enqueue_media();
		wp_enqueue_style( 'tablewright-pickr', TABLEWRIGHT_URL . 'assets/vendor/pickr/nano.min.css', array(), '1.10.2' );
		wp_enqueue_script( 'tablewright-pickr', TABLEWRIGHT_URL . 'assets/vendor/pickr/pickr.min.js', array(), '1.10.2', true );
		wp_enqueue_script( 'tablewright-editor', TABLEWRIGHT_URL . 'assets/admin/editor.js', array( 'tablewright-pickr' ), TABLEWRIGHT_VERSION, true );

		$id   = self::requested_table();
		$data = $id ? Tablewright_Data::get( $id ) : null;
		$post = $data ? get_post( $id ) : null;
		if ( ! $data ) {
			$id = 0;
		}

		wp_localize_script(
			'tablewright-editor',
			'TABLEWRIGHT_EDITOR',
			array(
				'ajax'        => admin_url( 'admin-ajax.php' ),
				'nonce'       => wp_create_nonce( 'tablewright_editor' ),
				'id'          => $id,
				'title'       => $post ? $post->post_title : '',
				'data'        => $data,
				'defaults'    => Tablewright_Data::default_settings(),
				'presets'     => Tablewright_Data::builtin_presets(),
				'fontsUrl'    => TABLEWRIGHT_URL . 'assets/data/google-fonts.json?v=' . TABLEWRIGHT_VERSION,
				'iconsUrl'    => TABLEWRIGHT_URL . 'assets/data/icons-lucide.json?v=' . TABLEWRIGHT_VERSION,
				'pro'         => Tablewright_Data::is_pro(),
				'proUrl'      => self::pro_url() ? self::pro_url() : admin_url( 'admin.php?page=tablewright-pro' ),
				'layouts'     => Tablewright_Data::layouts(),
				'systemFonts' => Tablewright_Fonts::system_fonts(),
				'listUrl'     => admin_url( 'edit.php?post_type=' . Tablewright_Plugin::CPT ),
				'breakpoint'  => (int) Tablewright_Plugin::get_settings()['breakpoint'],
				'breakpointT' => (int) Tablewright_Plugin::get_settings()['breakpoint_t'],
				'fontMode'    => Tablewright_Plugin::get_settings()['font_mode'],
			)
		);
	}

	/* ------------------------------------------------------------------ */
	/* Pages                                                               */
	/* ------------------------------------------------------------------ */

	public function page_new() {
		$templates = Tablewright_Data::builtin_templates();
		?>
		<div class="wrap twr-new">
			<h1><?php esc_html_e( 'New table', 'tablewright' ); ?></h1>
			<form class="twr-new-form" id="twr-new-form">
				<label class="twr-new-field">
					<span><?php esc_html_e( 'Table name', 'tablewright' ); ?></span>
					<input type="text" name="title" placeholder="<?php esc_attr_e( 'e.g. Membership prices', 'tablewright' ); ?>">
				</label>

				<h2><?php esc_html_e( 'Start blank', 'tablewright' ); ?></h2>
				<p class="description"><?php esc_html_e( 'Pick a size. You can add or remove rows and columns any time.', 'tablewright' ); ?></p>
				<div class="twr-size-picker" id="twr-size-picker"></div>
				<p class="twr-size-label" id="twr-size-label" aria-live="polite"></p>
				<input type="hidden" name="rows" value="4"><input type="hidden" name="cols" value="4">
				<p><button type="submit" class="button button-primary button-hero" name="tpl" value=""><?php esc_html_e( 'Create blank table', 'tablewright' ); ?></button></p>

				<h2><?php esc_html_e( 'Or start from your data', 'tablewright' ); ?></h2>
				<p class="description"><?php esc_html_e( 'Copy cells in Excel or Google Sheets, or copy CSV text, and paste them here. The table is made to fit.', 'tablewright' ); ?></p>
				<div class="twr-new-paste">
					<textarea id="twr-new-paste" rows="7" spellcheck="false" aria-describedby="twr-new-paste-status" placeholder="<?php esc_attr_e( "Day	Time	Class
Monday	09:00	Beginners", 'tablewright' ); ?>"></textarea>
					<p id="twr-new-paste-status" class="twr-paste-status" aria-live="polite"></p>
					<label class="twr-check"><input type="checkbox" id="twr-new-paste-head" checked> <?php esc_html_e( 'First row is the heading row', 'tablewright' ); ?></label>
					<div id="twr-new-paste-preview" class="twr-paste-preview"></div>
					<p><button type="submit" class="button button-primary" id="twr-new-paste-go" name="tpl" value="__paste" disabled><?php esc_html_e( 'Create table from data', 'tablewright' ); ?></button></p>
				</div>

				<h2><?php esc_html_e( 'Or start from a template', 'tablewright' ); ?></h2>
				<div class="twr-tpl-grid">
					<?php
					foreach ( $templates as $tpl ) :
						$tdata = Tablewright_Data::sanitize_table( $tpl['data'] );
						$tuid  = 'twr-tpl-' . sanitize_html_class( $tpl['id'] );
						?>
						<div class="twr-tpl">
							<div class="twr-tpl-preview" aria-hidden="true">
								<?php echo Tablewright_Render::table_html( $tuid, $tdata ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- table_html() escapes every attribute and runs cell text through wp_kses(). ?>
							</div>
							<div class="twr-tpl-foot">
								<strong><?php echo esc_html( $tpl['name'] ); ?></strong>
								<?php if ( empty( $tpl['builtin'] ) ) : ?>
									<button type="button" class="button-link twr-tpl-del" data-id="<?php echo esc_attr( $tpl['id'] ); ?>"><?php esc_html_e( 'Delete', 'tablewright' ); ?></button>
								<?php endif; ?>
								<button type="submit" class="button" name="tpl" value="<?php echo esc_attr( $tpl['id'] ); ?>"><?php esc_html_e( 'Use template', 'tablewright' ); ?></button>
							</div>
						</div>
					<?php endforeach; ?>
					<?php if ( ! Tablewright_Data::is_pro() ) : ?>
						<div class="twr-tpl twr-tpl--pro">
							<div class="twr-tpl-pro-body">
								<span class="twr-badge">Pro</span>
								<p><?php esc_html_e( 'Pricing comparison and weekly timetable templates, and saving your own tables as templates.', 'tablewright' ); ?></p>
								<a href="<?php echo esc_url( admin_url( 'admin.php?page=tablewright-pro' ) ); ?>"><?php esc_html_e( 'See what Pro adds', 'tablewright' ); ?></a>
							</div>
						</div>
					<?php endif; ?>
				</div>
			</form>
		</div>
		<?php
	}

	/**
	 * The table the editor page was opened for (?table=ID), or 0 when it is missing, not a Tablewright table, or one
	 * the current user may not edit. Opening the editor only reads; saving goes through ajax_save() with a nonce.
	 *
	 * @return int
	 */
	private static function requested_table() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only page view; access is checked below with current_user_can().
		$id = isset( $_GET['table'] ) ? absint( wp_unslash( $_GET['table'] ) ) : 0;
		if ( ! $id || Tablewright_Plugin::CPT !== get_post_type( $id ) || ! current_user_can( 'edit_post', $id ) ) {
			return 0;
		}
		return $id;
	}

	public function page_editor() {
		$id = self::requested_table();
		if ( ! $id || ! Tablewright_Data::get( $id ) ) {
			echo '<div class="wrap"><h1>' . esc_html__( 'Table not found', 'tablewright' ) . '</h1><p><a href="' . esc_url( admin_url( 'admin.php?page=tablewright-new' ) ) . '">' . esc_html__( 'Create a new table', 'tablewright' ) . '</a></p></div>';
			return;
		}
		echo '<div id="twr-app" class="twr-app"><p class="twr-loading">' . esc_html__( 'Loading editor…', 'tablewright' ) . '</p></div>';
	}

	/* ------------------------------------------------------------------ */
	/* Settings                                                            */
	/* ------------------------------------------------------------------ */

	public function register_settings() {
		register_setting(
			'tablewright_settings',
			'tablewright_settings',
			array(
				'sanitize_callback' => function ( $in ) {
					$d = Tablewright_Plugin::default_global_settings();
					return array(
						'font_mode'      => isset( $in['font_mode'] ) && in_array( $in['font_mode'], array( 'google', 'local', 'off' ), true ) ? $in['font_mode'] : $d['font_mode'],
						'default_preset' => isset( $in['default_preset'] ) ? sanitize_key( $in['default_preset'] ) : $d['default_preset'],
						'breakpoint'     => isset( $in['breakpoint'] ) ? max( 240, min( 2000, (int) $in['breakpoint'] ) ) : $d['breakpoint'],
						'breakpoint_t'   => isset( $in['breakpoint_t'] ) ? max( 320, min( 3000, (int) $in['breakpoint_t'] ) ) : $d['breakpoint_t'],
						'share_stats'    => empty( $in['share_stats'] ) ? 0 : 1,
					);
				},
			)
		);
	}

	public function page_settings() {
		$s       = Tablewright_Plugin::get_settings();
		$presets = Tablewright_Data::builtin_presets();
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Tablewright settings', 'tablewright' ); ?></h1>
			<?php if ( isset( $_GET['purged'] ) ) : // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only shows the "fonts removed" notice after purge_fonts() redirected here. ?>
				<div class="notice notice-success"><p><?php esc_html_e( 'Hosted font files cleared. They download again the next time a table is viewed.', 'tablewright' ); ?></p></div>
			<?php endif; ?>
			<form method="post" action="options.php">
				<?php settings_fields( 'tablewright_settings' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><?php esc_html_e( 'Google Fonts loading', 'tablewright' ); ?></th>
						<td>
							<fieldset>
								<label><input type="radio" name="tablewright_settings[font_mode]" value="google" <?php checked( $s['font_mode'], 'google' ); ?>> <?php esc_html_e( 'Load from Google', 'tablewright' ); ?></label><br>
								<label><input type="radio" name="tablewright_settings[font_mode]" value="local" <?php checked( $s['font_mode'], 'local' ); ?>> <?php esc_html_e( 'Host fonts on this site (recommended for UK/EU privacy compliance)', 'tablewright' ); ?></label><br>
								<label><input type="radio" name="tablewright_settings[font_mode]" value="off" <?php checked( $s['font_mode'], 'off' ); ?>> <?php esc_html_e( "Don't load fonts (the theme already loads them)", 'tablewright' ); ?></label>
							</fieldset>
							<p class="description"><?php esc_html_e( "Hosted fonts are downloaded once into uploads/tablewright/fonts, so visitors' browsers never contact Google.", 'tablewright' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="twr-dp"><?php esc_html_e( 'Style for new tables', 'tablewright' ); ?></label></th>
						<td>
							<select id="twr-dp" name="tablewright_settings[default_preset]">
								<?php foreach ( $presets as $p ) : ?>
									<option value="<?php echo esc_attr( $p['id'] ); ?>" <?php selected( $s['default_preset'], $p['id'] ); ?>><?php echo esc_html( $p['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Screen sizes', 'tablewright' ); ?></th>
						<td>
							<p><label for="twr-bp"><?php esc_html_e( 'Phone layouts apply up to', 'tablewright' ); ?></label>
							<input id="twr-bp" type="number" min="240" max="2000" name="tablewright_settings[breakpoint]" value="<?php echo esc_attr( $s['breakpoint'] ); ?>" class="small-text"> px</p>
							<p><label for="twr-bpt"><?php esc_html_e( 'Tablet layouts apply up to', 'tablewright' ); ?></label>
							<input id="twr-bpt" type="number" min="320" max="3000" name="tablewright_settings[breakpoint_t]" value="<?php echo esc_attr( $s['breakpoint_t'] ); ?>" class="small-text"> px
							<?php if ( ! Tablewright_Data::is_pro() ) : ?><span class="description"> <?php esc_html_e( '(tablet layouts need Pro)', 'tablewright' ); ?></span><?php endif; ?></p>
							<p class="description"><?php esc_html_e( 'Each table can override these.', 'tablewright' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Privacy', 'tablewright' ); ?></th>
						<td>
							<label><input type="checkbox" name="tablewright_settings[share_stats]" value="1" <?php checked( ! empty( $s['share_stats'] ) ); ?>> <?php esc_html_e( 'Share anonymous stats', 'tablewright' ); ?></label>
							<p class="description"><?php esc_html_e( 'Off unless you switch it on. Once a day Tablewright sends Quick Launch Studio a random number made on this site, your WordPress and PHP versions and whether Pro is on, so we know how many sites use it and in which countries. Never your address, email or content; the country is read from the request and your IP address is not kept.', 'tablewright' ); ?></p>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
			<hr>
			<h2><?php esc_html_e( 'Hosted font files', 'tablewright' ); ?></h2>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="tablewright_purge_fonts">
				<?php wp_nonce_field( 'tablewright_purge_fonts' ); ?>
				<p><?php esc_html_e( 'Clear downloaded font files if a font looks wrong.', 'tablewright' ); ?></p>
				<?php submit_button( __( 'Clear hosted fonts', 'tablewright' ), 'secondary', 'submit', false ); ?>
			</form>
			<p class="description" style="margin-top:2em"><?php esc_html_e( 'Icons: Lucide (ISC licence). Colour picker: Pickr (MIT).', 'tablewright' ); ?></p>
		</div>
		<?php
	}

	public function purge_fonts() {
		check_admin_referer( 'tablewright_purge_fonts' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die();
		}
		Tablewright_Fonts::purge_local();
		wp_safe_redirect( admin_url( 'admin.php?page=tablewright-settings&purged=1' ) );
		exit;
	}

	/* ------------------------------------------------------------------ */
	/* AJAX                                                                */
	/* ------------------------------------------------------------------ */

	private function guard() {
		check_ajax_referer( 'tablewright_editor' );
		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_send_json_error( __( 'You are not allowed to do that.', 'tablewright' ), 403 );
		}
	}

	private function json_param( $key ) {
		// Called only after guard() checked the nonce and capability. The JSON is decoded here and every value is
		// sanitized by Tablewright_Data::sanitize_table() before it is used or saved.
		$raw = isset( $_POST[ $key ] ) && is_string( $_POST[ $key ] ) ? wp_unslash( $_POST[ $key ] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
		$val = json_decode( $raw, true );
		return is_array( $val ) ? $val : null;
	}

	private function text_param( $key ) {
		return isset( $_POST[ $key ] ) ? sanitize_text_field( wp_unslash( $_POST[ $key ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing -- Called only after guard() checked the nonce.
	}

	public function ajax_create() {
		$this->guard();
		$title = $this->text_param( 'title' );
		$tpl   = sanitize_key( $this->text_param( 'tpl' ) );
		$data  = null;
		$name  = '';
		if ( $tpl ) {
			foreach ( Tablewright_Data::builtin_templates() as $t ) {
				if ( $t['id'] === $tpl ) {
					$data = $t['data'];
					$name = $t['name'];
				}
			}
		}
		$paste = $this->json_param( 'paste' );
		if ( ! $data && $paste ) {
			$data = $this->table_from_rows( $paste, '1' === $this->text_param( 'paste_head' ) );
			if ( ! $data ) {
				wp_send_json_error( __( 'No rows were found in the pasted data.', 'tablewright' ) );
			}
			$name = __( 'Pasted table', 'tablewright' );
		}
		if ( ! $data ) {
			$data = Tablewright_Data::blank( (int) $this->text_param( 'rows' ), (int) $this->text_param( 'cols' ) );
		}
		$id = wp_insert_post(
			array(
				'post_type'   => Tablewright_Plugin::CPT,
				'post_status' => 'publish',
				'post_title'  => $title ? $title : ( $name ? $name : __( 'Untitled table', 'tablewright' ) ),
			),
			true
		);
		if ( is_wp_error( $id ) ) {
			wp_send_json_error( $id->get_error_message() );
		}
		Tablewright_Data::save( $id, $data );
		wp_send_json_success( array( 'id' => $id, 'url' => admin_url( 'admin.php?page=tablewright-editor&table=' . $id ) ) );
	}

	/** Table data from pasted rows (plain text cells), styled like a new blank table. */
	private function table_from_rows( $rows, $head ) {
		$rows = array_slice( array_values( array_filter( (array) $rows, 'is_array' ) ), 0, Tablewright_Data::MAX_ROWS );
		if ( ! $rows ) {
			return null;
		}
		$ncols = 1;
		foreach ( $rows as $r ) {
			$ncols = max( $ncols, count( $r ) );
		}
		$ncols = min( Tablewright_Data::MAX_COLS, $ncols );
		$cells = array();
		foreach ( $rows as $r ) {
			$r   = array_values( $r );
			$row = array();
			for ( $c = 0; $c < $ncols; $c++ ) {
				$v     = isset( $r[ $c ] ) && is_scalar( $r[ $c ] ) ? (string) $r[ $c ] : '';
				$row[] = Tablewright_Data::cell( esc_html( trim( substr( $v, 0, 5000 ) ) ) );
			}
			$cells[] = $row;
		}
		$base                            = Tablewright_Data::blank( 1, 1 );
		$base['settings']['header_rows'] = $head ? 1 : 0;
		return array(
			'settings' => $base['settings'],
			'cells'    => $cells,
		);
	}

	public function ajax_save() {
		$this->guard();
		$id = (int) $this->text_param( 'id' );
		if ( ! $id || Tablewright_Plugin::CPT !== get_post_type( $id ) || ! current_user_can( 'edit_post', $id ) ) {
			wp_send_json_error( __( 'Table not found.', 'tablewright' ) );
		}
		$data = $this->json_param( 'data' );
		if ( ! $data || empty( $data['cells'] ) ) {
			wp_send_json_error( __( 'The table data was empty or corrupted, so nothing was saved.', 'tablewright' ) );
		}
		$title = $this->text_param( 'title' );
		if ( $title ) {
			wp_update_post( array( 'ID' => $id, 'post_title' => $title ) );
		}
		Tablewright_Data::save( $id, $data );
		wp_send_json_success();
	}

	/**
	 * Server-rendered preview of unsaved table data, for the editor's tablet and phone views.
	 * Returns a complete HTML document for an iframe.
	 */
	public function ajax_preview() {
		$this->guard();
		$data = $this->json_param( 'data' );
		if ( ! $data || empty( $data['cells'] ) ) {
			wp_die( esc_html__( 'Nothing to preview.', 'tablewright' ) );
		}
		$data = Tablewright_Data::sanitize_table( $data );
		$html = Tablewright_Render::render_data( $data, 'twr-preview' );

		header( 'Content-Type: text/html; charset=utf-8' );
		echo '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
		wp_add_inline_style( 'tablewright-frontend', 'html{background:#fff}body{margin:0;padding:16px;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2933}' );
		wp_print_styles();
		echo '</head><body>' . $html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Built by Tablewright_Render from sanitized table data.
		wp_print_scripts();
		// Links in the preview must not navigate the preview frame away.
		wp_print_inline_script_tag( 'document.addEventListener("click",function(e){var a=e.target.closest("a");if(a)e.preventDefault();});' );
		echo '</body></html>';
		exit;
	}
}
