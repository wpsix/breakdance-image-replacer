<?php
/*
Plugin Name: Image Replace
Description: Drag and drop to replace existing images on any page. Simply drop a new image onto an existing one to replace it.
Author: Bence Boruzs
Version: 1.0.4
Author URI: https://wpsix.com
Text Domain: image-replace
*/

// Do not load directly.
if ( ! defined( 'ABSPATH' ) ) {
	die();
}

define( 'IMAGE_REPLACE_VERSION', '1.0.4' );
define( 'IMAGE_REPLACE_PATH', plugin_dir_path( __FILE__ ) );
define( 'IMAGE_REPLACE_URL', plugin_dir_url( __FILE__ ) );

require_once IMAGE_REPLACE_PATH . 'inc/helper.php';
