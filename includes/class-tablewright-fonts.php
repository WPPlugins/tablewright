<?php
/**
 * Google Fonts: collects the families a table uses and loads them either from
 * Google or from self-hosted copies in uploads/tablewright/fonts (GDPR-friendly).
 */

defined( 'ABSPATH' ) || exit;

class Tablewright_Fonts {

	/** Families that are never fetched from Google. */
	public static function system_fonts() {
		return array( 'System UI', 'Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Courier New' );
	}

	public static function css_stack( $family ) {
		$map = array(
			'System UI'       => 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
			'Arial'           => 'Arial, Helvetica, sans-serif',
			'Helvetica'       => 'Helvetica, Arial, sans-serif',
			'Georgia'         => 'Georgia, serif',
			'Times New Roman' => '"Times New Roman", Times, serif',
			'Verdana'         => 'Verdana, sans-serif',
			'Tahoma'          => 'Tahoma, sans-serif',
			'Trebuchet MS'    => '"Trebuchet MS", sans-serif',
			'Courier New'     => '"Courier New", monospace',
		);
		if ( isset( $map[ $family ] ) ) {
			return $map[ $family ];
		}
		$meta     = self::meta( $family );
		$fallback = 'sans-serif';
		if ( $meta ) {
			$fb       = array( 'r' => 'serif', 'm' => 'monospace', 'h' => 'cursive' );
			$fallback = isset( $fb[ $meta[1] ] ) ? $fb[ $meta[1] ] : 'sans-serif';
		}
		return '"' . $family . '", ' . $fallback;
	}

	/** [family, category, "100,400,...", hasItalic] or null. */
	public static function meta( $family ) {
		static $index = null;
		if ( null === $index ) {
			$index = array();
			$raw   = file_get_contents( TABLEWRIGHT_DIR . 'assets/data/google-fonts.json' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Local file shipped with the plugin.
			foreach ( (array) json_decode( $raw, true ) as $row ) {
				$index[ $row[0] ] = $row;
			}
		}
		return isset( $index[ $family ] ) ? $index[ $family ] : null;
	}

	/** Collect family => ['w' => [weight => true], 'i' => bool]. */
	public static function collect( $data ) {
		$s    = $data['settings'];
		$need = array();
		$add  = function ( $fam, $w = '400', $italic = false ) use ( &$need ) {
			if ( ! $fam ) {
				return;
			}
			$need[ $fam ]['w'][ (string) $w ] = true;
			$need[ $fam ]['w']['400']         = true;
			$need[ $fam ]['w']['700']         = true; // bold text inside cells.
			if ( $italic ) {
				$need[ $fam ]['i'] = true;
			}
		};
		$add( $s['ff'] );
		$add( $s['h_ff'] ? $s['h_ff'] : $s['ff'], $s['h_fw'] );
		$styles = array();
		foreach ( $data['rows'] as $r ) {
			$styles[] = (array) $r['s'];
		}
		foreach ( $data['cols'] as $c ) {
			$styles[] = (array) $c['s'];
		}
		foreach ( $data['cells'] as $row ) {
			foreach ( $row as $cell ) {
				if ( ! empty( $cell['s'] ) ) {
					$styles[] = (array) $cell['s'];
				}
			}
		}
		foreach ( $styles as $st ) {
			$italic = isset( $st['fst'] ) && 'italic' === $st['fst'];
			if ( ! empty( $st['ff'] ) || ! empty( $st['fw'] ) || $italic ) {
				$add( ! empty( $st['ff'] ) ? $st['ff'] : $s['ff'], ! empty( $st['fw'] ) ? $st['fw'] : '400', $italic );
			}
		}
		foreach ( array_keys( $need ) as $fam ) {
			if ( in_array( $fam, self::system_fonts(), true ) || ! self::meta( $fam ) ) {
				unset( $need[ $fam ] );
			}
		}
		return $need;
	}

	public static function build_url( $need ) {
		if ( ! $need ) {
			return '';
		}
		ksort( $need );
		$parts = array();
		foreach ( $need as $fam => $info ) {
			$meta      = self::meta( $fam );
			$available = array_map( 'strval', array_filter( explode( ',', $meta[2] ) ) );
			$weights   = array_values( array_intersect( array_map( 'strval', array_keys( $info['w'] ) ), $available ) );
			if ( ! $weights ) {
				$weights = array( $available ? $available[0] : '400' );
			}
			sort( $weights, SORT_NUMERIC );
			$fam_q = str_replace( ' ', '+', $fam );
			if ( ! empty( $info['i'] ) && ! empty( $meta[3] ) ) {
				$tuples = array();
				foreach ( array( 0, 1 ) as $ital ) {
					foreach ( $weights as $w ) {
						$tuples[] = $ital . ',' . $w;
					}
				}
				$parts[] = 'family=' . $fam_q . ':ital,wght@' . implode( ';', $tuples );
			} elseif ( count( $available ) > 1 ) {
				$parts[] = 'family=' . $fam_q . ':wght@' . implode( ';', $weights );
			} else {
				$parts[] = 'family=' . $fam_q;
			}
		}
		return 'https://fonts.googleapis.com/css2?' . implode( '&', $parts ) . '&display=swap';
	}

	public static function enqueue_for( $data ) {
		$mode = Tablewright_Plugin::get_settings()['font_mode'];
		if ( 'off' === $mode ) {
			return;
		}
		$url = self::build_url( self::collect( $data ) );
		if ( ! $url ) {
			return;
		}
		$handle = 'tablewright-fonts-' . substr( md5( $url ), 0, 10 );
		if ( wp_style_is( $handle, 'enqueued' ) || wp_style_is( $handle, 'done' ) ) {
			return;
		}
		if ( 'local' === $mode ) {
			$local = self::local_css_url( $url );
			if ( $local ) {
				wp_enqueue_style( $handle, $local, array(), null ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion
			}
			// If the download failed we deliberately do NOT fall back to Google (privacy).
			return;
		}
		wp_enqueue_style( $handle, $url, array(), null ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion
	}

	/* ------------------------------------------------------------------ */
	/* Self-hosting                                                        */
	/* ------------------------------------------------------------------ */

	/** Font files we accept from fonts.gstatic.com. */
	const FONT_TYPES = array( 'woff2', 'woff', 'ttf', 'otf' );

	/** Folder for hosted fonts: uploads/tablewright/fonts (named after the plugin's slug). */
	public static function local_dir() {
		$up = wp_upload_dir( null, false );
		return array(
			'root' => trailingslashit( $up['basedir'] ) . 'tablewright',
			'path' => trailingslashit( $up['basedir'] ) . 'tablewright/fonts',
			'url'  => trailingslashit( $up['baseurl'] ) . 'tablewright/fonts',
		);
	}

	/** Creates the font folders, each with an empty index.php so no server lists them. */
	public static function ensure_dirs( $dir ) {
		foreach ( array( $dir['root'], $dir['path'], $dir['path'] . '/files' ) as $d ) {
			if ( ! is_dir( $d ) && ! wp_mkdir_p( $d ) ) {
				return false;
			}
			if ( ! file_exists( $d . '/index.php' ) && ! self::write( $d . '/index.php', "<?php\n// Silence is golden.\n" ) ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Writes a whole file or nothing: the bytes go to a temporary file first, which is
	 * renamed into place only after every byte was written, so a full disk never leaves
	 * a half-written font or stylesheet that visitors would be served.
	 */
	private static function write( $file, $bytes ) {
		$tmp = $file . '.' . wp_generate_password( 12, false ) . '.tmp';
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- Small file in our own uploads folder; the result is checked below.
		$n = file_put_contents( $tmp, $bytes, LOCK_EX );
		if ( strlen( $bytes ) !== $n ) {
			wp_delete_file( $tmp );
			return false;
		}
		// phpcs:ignore WordPress.WP.AlternativeFunctions.rename_rename -- Atomic replace inside our own uploads folder.
		if ( ! rename( $tmp, $file ) ) {
			wp_delete_file( $tmp );
			return false;
		}
		return true;
	}

	/** Remembers for an hour that a download failed, so pages do not retry on every view. */
	private static function fail( $key ) {
		set_transient( 'tablewright_font_fail_' . $key, 1, HOUR_IN_SECONDS );
		return false;
	}

	public static function local_css_url( $google_url ) {
		$key  = md5( $google_url );
		$dir  = self::local_dir();
		$file = $dir['path'] . '/' . $key . '.css';
		if ( file_exists( $file ) ) {
			return $dir['url'] . '/' . $key . '.css';
		}
		if ( 0 !== strpos( $google_url, 'https://fonts.googleapis.com/css2?' ) || get_transient( 'tablewright_font_fail_' . $key ) ) {
			return false;
		}
		// A modern UA makes Google return woff2.
		$ua  = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
		$res = wp_safe_remote_get(
			$google_url,
			array(
				'timeout'             => 15,
				'user-agent'          => $ua,
				'limit_response_size' => 512 * KB_IN_BYTES,
			)
		);
		if ( is_wp_error( $res ) || 200 !== wp_remote_retrieve_response_code( $res ) ) {
			return self::fail( $key );
		}
		$css = (string) wp_remote_retrieve_body( $res );
		if ( '' === $css || false !== stripos( $css, '<' ) || ! self::ensure_dirs( $dir ) ) {
			return self::fail( $key );
		}
		preg_match_all( '#url\((https://fonts\.gstatic\.com/[A-Za-z0-9/_.~-]+)\)#', $css, $m );
		if ( ! $m[1] ) {
			return self::fail( $key );
		}
		foreach ( array_unique( $m[1] ) as $remote ) {
			$ext = strtolower( (string) pathinfo( (string) wp_parse_url( $remote, PHP_URL_PATH ), PATHINFO_EXTENSION ) );
			if ( ! in_array( $ext, self::FONT_TYPES, true ) ) {
				return self::fail( $key );
			}
			$name  = md5( $remote ) . '.' . $ext;
			$local = $dir['path'] . '/files/' . $name;
			if ( ! file_exists( $local ) ) {
				$fr = wp_safe_remote_get(
					$remote,
					array(
						'timeout'             => 20,
						'limit_response_size' => 5 * MB_IN_BYTES,
					)
				);
				$body = is_wp_error( $fr ) ? '' : (string) wp_remote_retrieve_body( $fr );
				if ( '' === $body || 200 !== wp_remote_retrieve_response_code( $fr ) || ! self::write( $local, $body ) ) {
					return self::fail( $key );
				}
			}
			$css = str_replace( $remote, 'files/' . $name, $css );
		}
		// The stylesheet is written last, so it only exists once every font file it points to does.
		if ( ! self::write( $file, $css ) ) {
			return self::fail( $key );
		}
		return $dir['url'] . '/' . $key . '.css';
	}

	public static function purge_local() {
		self::purge_dir( self::local_dir()['path'] );
	}

	/** Deletes hosted font files and stylesheets from a fonts folder, then the folder if it is empty. */
	public static function purge_dir( $dir ) {
		if ( ! is_dir( $dir ) || is_link( $dir ) ) {
			return;
		}
		foreach ( array_merge( (array) glob( $dir . '/files/*' ), (array) glob( $dir . '/*.css' ), (array) glob( $dir . '/*.tmp' ) ) as $f ) {
			if ( is_file( $f ) && ! is_link( $f ) && 'index.php' !== basename( $f ) ) {
				wp_delete_file( $f );
			}
		}
	}
}
