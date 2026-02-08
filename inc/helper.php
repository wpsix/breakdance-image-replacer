<?php

// Do not load directly.
if ( ! defined( 'ABSPATH' ) ) {
	die();
}

/**
 * Enqueue scripts and styles.
 */
function image_replace_enqueue_assets() {
	// Only load for users who can upload files
	if ( ! current_user_can( 'upload_files' ) ) {
		return;
	}

	wp_enqueue_style(
		'image-replace-css',
		IMAGE_REPLACE_URL . 'assets/css/image-replace.css',
		array(),
		IMAGE_REPLACE_VERSION
	);

	wp_enqueue_script(
		'image-replace-js',
		IMAGE_REPLACE_URL . 'assets/js/image-replace.js',
		array(),
		IMAGE_REPLACE_VERSION,
		true
	);

	wp_localize_script( 'image-replace-js', 'imageReplaceData', array(
		'ajaxUrl'   => admin_url( 'admin-ajax.php' ),
		'nonce'     => wp_create_nonce( 'image_replace_nonce' ),
		'isAdmin'   => is_admin(),
		'i18n'      => array(
			'dropToReplace' => __( 'Drop to replace', 'image-replace' ),
			'uploading'     => __( 'Uploading...', 'image-replace' ),
			'processing'    => __( 'Processing...', 'image-replace' ),
			'success'       => __( 'Image replaced!', 'image-replace' ),
			'error'         => __( 'Error replacing image', 'image-replace' ),
		),
	) );
}
// Load on frontend and admin
add_action( 'wp_enqueue_scripts', 'image_replace_enqueue_assets' );
add_action( 'admin_enqueue_scripts', 'image_replace_enqueue_assets' );

/**
 * AJAX handler for image replacement.
 */
function image_replace_ajax_handler() {
	// Verify nonce
	if ( ! check_ajax_referer( 'image_replace_nonce', 'nonce', false ) ) {
		wp_send_json_error( array( 'message' => __( 'Security check failed.', 'image-replace' ) ) );
	}

	// Check capability
	if ( ! current_user_can( 'upload_files' ) ) {
		wp_send_json_error( array( 'message' => __( 'You do not have permission to upload files.', 'image-replace' ) ) );
	}

	// Validate attachment ID
	$attachment_id = isset( $_POST['attachment_id'] ) ? absint( $_POST['attachment_id'] ) : 0;
	if ( ! $attachment_id ) {
		wp_send_json_error( array( 'message' => __( 'Invalid attachment ID.', 'image-replace' ) ) );
	}

	// Check if attachment exists
	$attachment = get_post( $attachment_id );
	if ( ! $attachment || 'attachment' !== $attachment->post_type ) {
		wp_send_json_error( array( 'message' => __( 'Attachment not found.', 'image-replace' ) ) );
	}

	// Check if user can edit this attachment
	if ( ! current_user_can( 'edit_post', $attachment_id ) ) {
		wp_send_json_error( array( 'message' => __( 'You do not have permission to edit this attachment.', 'image-replace' ) ) );
	}

	// Check for uploaded file
	if ( empty( $_FILES['file'] ) ) {
		wp_send_json_error( array( 'message' => __( 'No file uploaded.', 'image-replace' ) ) );
	}

	// Validate file is an image
	$file_type = wp_check_filetype( $_FILES['file']['name'] );
	$allowed_types = array( 'jpg', 'jpeg', 'png', 'gif', 'webp' );

	if ( ! in_array( strtolower( $file_type['ext'] ), $allowed_types, true ) ) {
		wp_send_json_error( array( 'message' => __( 'Invalid file type. Only images are allowed.', 'image-replace' ) ) );
	}

	// Get the original file path
	$original_file = get_attached_file( $attachment_id );
	if ( ! $original_file ) {
		wp_send_json_error( array( 'message' => __( 'Original file not found.', 'image-replace' ) ) );
	}

	// Get upload directory info
	$upload_dir = wp_upload_dir();
	$original_dir = dirname( $original_file );

	// Keep original filename or use new one with same extension
	$original_ext = pathinfo( $original_file, PATHINFO_EXTENSION );
	$new_ext = $file_type['ext'];

	// If extensions match, keep original filename; otherwise create new one
	if ( strtolower( $original_ext ) === strtolower( $new_ext ) ) {
		$new_filename = basename( $original_file );
	} else {
		$new_filename = pathinfo( $original_file, PATHINFO_FILENAME ) . '.' . $new_ext;
	}

	$new_file_path = trailingslashit( $original_dir ) . $new_filename;

	// Delete old thumbnails before replacing
	$old_metadata = wp_get_attachment_metadata( $attachment_id );
	if ( ! empty( $old_metadata['sizes'] ) ) {
		foreach ( $old_metadata['sizes'] as $size => $size_info ) {
			$thumb_path = trailingslashit( $original_dir ) . $size_info['file'];
			if ( file_exists( $thumb_path ) ) {
				@unlink( $thumb_path );
			}
		}
	}

	// Delete original file if it exists
	if ( file_exists( $original_file ) ) {
		@unlink( $original_file );
	}

	// Move uploaded file to the attachment location
	if ( ! move_uploaded_file( $_FILES['file']['tmp_name'], $new_file_path ) ) {
		wp_send_json_error( array( 'message' => __( 'Failed to save the uploaded file.', 'image-replace' ) ) );
	}

	// Set proper file permissions
	chmod( $new_file_path, 0644 );

	// Update attachment file path if extension changed
	if ( $new_file_path !== $original_file ) {
		update_attached_file( $attachment_id, $new_file_path );
	}

	// Update attachment mime type if changed
	$new_mime_type = $file_type['type'];
	if ( $new_mime_type && $attachment->post_mime_type !== $new_mime_type ) {
		wp_update_post( array(
			'ID'             => $attachment_id,
			'post_mime_type' => $new_mime_type,
		) );
	}

	// Regenerate attachment metadata (thumbnails)
	$metadata = wp_generate_attachment_metadata( $attachment_id, $new_file_path );
	wp_update_attachment_metadata( $attachment_id, $metadata );

	// Get new image URLs
	$full_url = wp_get_attachment_url( $attachment_id );
	$sizes = array();

	$registered_sizes = get_intermediate_image_sizes();
	foreach ( $registered_sizes as $size ) {
		$image_data = wp_get_attachment_image_src( $attachment_id, $size );
		if ( $image_data ) {
			$sizes[ $size ] = $image_data[0];
		}
	}

	wp_send_json_success( array(
		'message'       => __( 'Image replaced successfully!', 'image-replace' ),
		'attachment_id' => $attachment_id,
		'url'           => $full_url,
		'sizes'         => $sizes,
		'timestamp'     => time(),
	) );
}
add_action( 'wp_ajax_image_replace', 'image_replace_ajax_handler' );

/**
 * AJAX handler to lookup attachment ID by URL.
 */
function image_replace_lookup_handler() {
	// Verify nonce
	if ( ! check_ajax_referer( 'image_replace_nonce', 'nonce', false ) ) {
		wp_send_json_error( array( 'message' => __( 'Security check failed.', 'image-replace' ) ) );
	}

	// Check capability
	if ( ! current_user_can( 'upload_files' ) ) {
		wp_send_json_error( array( 'message' => __( 'Permission denied.', 'image-replace' ) ) );
	}

	$url = isset( $_POST['url'] ) ? esc_url_raw( $_POST['url'] ) : '';
	if ( empty( $url ) ) {
		wp_send_json_error( array( 'message' => __( 'No URL provided.', 'image-replace' ) ) );
	}

	// Try to get attachment ID from URL
	$attachment_id = attachment_url_to_postid( $url );

	// If not found, try without size suffix (e.g., -300x200)
	if ( ! $attachment_id ) {
		// Remove size suffix from URL
		$url_without_size = preg_replace( '/-\d+x\d+(\.[a-zA-Z]+)$/', '$1', $url );
		if ( $url_without_size !== $url ) {
			$attachment_id = attachment_url_to_postid( $url_without_size );
		}
	}

	// Try by extracting filename and searching
	if ( ! $attachment_id ) {
		$filename = basename( parse_url( $url, PHP_URL_PATH ) );
		// Remove size suffix
		$filename = preg_replace( '/-\d+x\d+(\.[a-zA-Z]+)$/', '$1', $filename );

		global $wpdb;
		$attachment_id = $wpdb->get_var( $wpdb->prepare(
			"SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key = '_wp_attached_file' AND meta_value LIKE %s LIMIT 1",
			'%' . $wpdb->esc_like( $filename )
		) );
	}

	if ( $attachment_id ) {
		wp_send_json_success( array( 'attachment_id' => (int) $attachment_id ) );
	} else {
		wp_send_json_error( array( 'message' => __( 'Attachment not found.', 'image-replace' ) ) );
	}
}
add_action( 'wp_ajax_image_replace_lookup', 'image_replace_lookup_handler' );
