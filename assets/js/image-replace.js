/**
 * Image Replace - Drag & Drop Functionality
 */
(function() {
	'use strict';

	const ImageReplace = {

		isAdmin: document.body.classList.contains('wp-admin') || (typeof imageReplaceData !== 'undefined' && imageReplaceData.isAdmin),

		init: function() {
			this.bindEvents();
			this.observeDOM();
			this.processImages();
		},

		/**
		 * Extract attachment ID from image element
		 */
		getAttachmentId: function(img) {
			if (img.getAttribute('data-ir-attachment-id')) {
				return parseInt(img.getAttribute('data-ir-attachment-id'), 10);
			}

			const classList = img.className || '';
			const classMatch = classList.match(/wp-image-(\d+)/);
			if (classMatch) {
				return parseInt(classMatch[1], 10);
			}

			const dataId = img.getAttribute('data-attachment-id') ||
			               img.getAttribute('data-id') ||
			               img.getAttribute('data-image-id');
			if (dataId) {
				return parseInt(dataId, 10);
			}

			const parent = img.closest('[data-attachment-id], [data-id], [data-image-id]');
			if (parent) {
				const parentId = parent.getAttribute('data-attachment-id') ||
				                 parent.getAttribute('data-id') ||
				                 parent.getAttribute('data-image-id');
				if (parentId) {
					return parseInt(parentId, 10);
				}
			}

			const src = img.src || '';
			const srcMatch = src.match(/attachment_id=(\d+)/);
			if (srcMatch) {
				return parseInt(srcMatch[1], 10);
			}

			if (src.includes('/wp-content/uploads/')) {
				return 'lookup:' + src;
			}

			return null;
		},

		/**
		 * Create overlay element
		 */
		createOverlay: function() {
			const overlay = document.createElement('div');
			overlay.className = 'image-replace-overlay';
			overlay.innerHTML = `
				<div class="image-replace-overlay-icon">
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 48 48">
						<g fill="none" stroke="#FFF" stroke-linecap="round" stroke-linejoin="round" stroke-width="4">
							<path d="M11.6777 20.271C7.27476 21.3181 4 25.2766 4 30C4 35.5228 8.47715 40 14 40C14.9474 40 15.864 39.8683 16.7325 39.6221" />
							<path d="M36.0547 20.271C40.4577 21.3181 43.7324 25.2766 43.7324 30C43.7324 35.5228 39.2553 40 33.7324 40C32.785 40 31.8684 39.8683 30.9999 39.6221" />
							<path d="M36 20C36 13.3726 30.6274 8 24 8C17.3726 8 12 13.3726 12 20" />
							<path d="M17.0654 27.8812L23.9999 20.9238L31.1318 28.0002" />
							<path d="M24 38.0001V24.4619" />
						</g>
					</svg>
				</div>
				<div class="image-replace-overlay-badge">
					<div class="image-replace-badge-spinner"></div>
					<span class="image-replace-badge-icon image-replace-icon-success">
						<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
							<path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
					</span>
					<span class="image-replace-badge-icon image-replace-icon-error">
						<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
							<path d="M18 6L6 18M6 6l12 12" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
					</span>
					<span class="image-replace-badge-text">${imageReplaceData.i18n.uploading}</span>
				</div>
				<div class="image-replace-progress-bar">
					<div class="image-replace-progress-fill"></div>
				</div>
				<div class="image-replace-overlay-text">${imageReplaceData.i18n.dropToReplace}</div>
			`;
			return overlay;
		},

		/**
		 * Setup image as drop zone
		 */
		setupImage: function(img) {
			if (img.classList.contains('image-replace-dropzone')) {
				return;
			}

			const attachmentId = this.getAttachmentId(img);
			if (!attachmentId) {
				return;
			}

			if (typeof attachmentId === 'string' && attachmentId.startsWith('lookup:')) {
				this.lookupAndSetup(img, attachmentId.replace('lookup:', ''));
				return;
			}

			this.applyDropZone(img, attachmentId);
		},

		/**
		 * Lookup attachment ID by URL
		 */
		lookupAndSetup: function(img, url) {
			const self = this;

			if (img.getAttribute('data-lookup-pending')) {
				return;
			}
			img.setAttribute('data-lookup-pending', '1');

			const formData = new FormData();
			formData.append('action', 'image_replace_lookup');
			formData.append('nonce', imageReplaceData.nonce);
			formData.append('url', url);

			fetch(imageReplaceData.ajaxUrl, {
				method: 'POST',
				body: formData,
				credentials: 'same-origin'
			})
			.then(response => response.json())
			.then(response => {
				img.removeAttribute('data-lookup-pending');
				if (response.success && response.data.attachment_id) {
					self.applyDropZone(img, response.data.attachment_id);
				}
			})
			.catch(() => {
				img.removeAttribute('data-lookup-pending');
			});
		},

		/**
		 * Apply drop zone to image
		 */
		applyDropZone: function(img, attachmentId) {
			if (img.classList.contains('image-replace-dropzone')) {
				return;
			}

			// Add class and data to image
			img.classList.add('image-replace-dropzone');
			img.setAttribute('data-ir-attachment-id', attachmentId);
			img.setAttribute('draggable', 'false');

			// Create overlay and append to body (not as sibling)
			const overlay = this.createOverlay();
			document.body.appendChild(overlay);

			// Store reference
			img._irOverlay = overlay;

			// Bind events
			this.bindDropZone(img, overlay);
		},

		/**
		 * Position overlay over image using absolute positioning
		 */
		positionOverlay: function(img, overlay) {
			const rect = img.getBoundingClientRect();
			const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
			const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

			overlay.style.top = (rect.top + scrollTop) + 'px';
			overlay.style.left = (rect.left + scrollLeft) + 'px';
			overlay.style.width = rect.width + 'px';
			overlay.style.height = rect.height + 'px';
		},

		/**
		 * Process all images on page
		 */
		processImages: function() {
			const self = this;

			const allImages = document.querySelectorAll('img');

			allImages.forEach(img => {
				if (img.classList.contains('image-replace-dropzone') || img.getAttribute('data-lookup-pending')) {
					return;
				}

				const src = img.src || '';
				const hasAttachmentData = img.className.match(/wp-image-\d+/) ||
				                          img.getAttribute('data-attachment-id') ||
				                          img.getAttribute('data-id') ||
				                          src.includes('/wp-content/uploads/');

				if (hasAttachmentData) {
					self.setupImage(img);
				}
			});
		},

		/**
		 * Bind drag and drop events
		 */
		bindDropZone: function(img, overlay) {
			const self = this;
			let isDragging = false;

			img.addEventListener('dragenter', function(e) {
				e.preventDefault();
				e.stopPropagation();
				if (!isDragging) {
					isDragging = true;
					self.positionOverlay(img, overlay);
					overlay.classList.add('visible');
				}
			});

			img.addEventListener('dragover', function(e) {
				e.preventDefault();
				e.stopPropagation();
				e.dataTransfer.dropEffect = 'copy';
			});

			img.addEventListener('dragleave', function(e) {
				e.preventDefault();
				e.stopPropagation();
				// Check if we're leaving to the overlay
				if (e.relatedTarget !== overlay && !overlay.contains(e.relatedTarget)) {
					isDragging = false;
					overlay.classList.remove('visible');
				}
			});

			img.addEventListener('drop', function(e) {
				e.preventDefault();
				e.stopPropagation();
				isDragging = false;

				const files = e.dataTransfer.files;
				if (files.length > 0) {
					const file = files[0];
					if (file.type.startsWith('image/')) {
						self.uploadAndReplace(img, overlay, file);
					} else {
						overlay.classList.remove('visible');
						self.showToast(imageReplaceData.i18n.error + ': Invalid file type', 'error');
					}
				}
			});

			// Overlay drag events
			overlay.addEventListener('dragenter', function(e) {
				e.preventDefault();
				e.stopPropagation();
			});

			overlay.addEventListener('dragover', function(e) {
				e.preventDefault();
				e.stopPropagation();
				e.dataTransfer.dropEffect = 'copy';
			});

			overlay.addEventListener('dragleave', function(e) {
				e.preventDefault();
				e.stopPropagation();
				// Only hide if leaving overlay entirely (not to child elements or back to image)
				if (e.relatedTarget !== img && !img.contains(e.relatedTarget) && !overlay.contains(e.relatedTarget)) {
					isDragging = false;
					overlay.classList.remove('visible');
				}
			});

			overlay.addEventListener('drop', function(e) {
				e.preventDefault();
				e.stopPropagation();
				isDragging = false;

				const files = e.dataTransfer.files;
				if (files.length > 0) {
					const file = files[0];
					if (file.type.startsWith('image/')) {
						self.uploadAndReplace(img, overlay, file);
					} else {
						overlay.classList.remove('visible');
						self.showToast(imageReplaceData.i18n.error + ': Invalid file type', 'error');
					}
				}
			});

			// Alt+click to select file
			img.addEventListener('click', function(e) {
				if (!self.isAdmin && !e.altKey) {
					return;
				}

				e.preventDefault();
				e.stopPropagation();

				const input = document.createElement('input');
				input.type = 'file';
				input.accept = 'image/*';
				input.onchange = function() {
					if (this.files.length > 0) {
						self.positionOverlay(img, overlay);
						self.uploadAndReplace(img, overlay, this.files[0]);
					}
				};
				input.click();
			});
		},

		/**
		 * Upload file and replace attachment
		 */
		uploadAndReplace: function(img, overlay, file) {
			const self = this;
			const attachmentId = img.getAttribute('data-ir-attachment-id');
			const overlayText = overlay.querySelector('.image-replace-overlay-text');
			const progressFill = overlay.querySelector('.image-replace-progress-fill');
			const badgeText = overlay.querySelector('.image-replace-badge-text');

			if (!attachmentId) {
				this.showToast(imageReplaceData.i18n.error + ': No attachment ID', 'error');
				return;
			}

			// Show instant local preview behind overlay
			var originalSrc = img.src;
			var originalSrcset = img.srcset || '';
			var previewUrl = URL.createObjectURL(file);
			if (img.srcset) {
				img.removeAttribute('srcset');
			}

			// Keep overlay visible with upload progress
			overlay.classList.add('visible', 'uploading');
			overlay.classList.remove('success', 'error');
			badgeText.textContent = imageReplaceData.i18n.uploading;
			progressFill.style.width = '0%';

			// Swap src and reposition overlay once the new image loads
			img.onload = function() {
				self.positionOverlay(img, overlay);
			};
			img.src = previewUrl;

			const formData = new FormData();
			formData.append('action', 'image_replace');
			formData.append('nonce', imageReplaceData.nonce);
			formData.append('attachment_id', attachmentId);
			formData.append('file', file);

			const xhr = new XMLHttpRequest();

			xhr.upload.addEventListener('progress', function(e) {
				if (e.lengthComputable) {
					// Upload is 0-80%, server processing is 80-100%
					const percent = Math.round((e.loaded / e.total) * 80);
					progressFill.style.width = percent + '%';
					badgeText.textContent = imageReplaceData.i18n.uploading + ' ' + percent + '%';
				}
			});

			var processingInterval;

			xhr.upload.addEventListener('load', function() {
				// Upload finished, now waiting for server processing
				progressFill.style.width = '80%';
				badgeText.textContent = imageReplaceData.i18n.processing || 'Processing...';
				// Animate progress from 80% to 95% while waiting for server
				processingInterval = setInterval(function() {
					const current = parseFloat(progressFill.style.width) || 80;
					if (current < 95) {
						progressFill.style.width = (current + 0.5) + '%';
					}
				}, 200);
			});

			xhr.addEventListener('load', function() {
				clearInterval(processingInterval);
				URL.revokeObjectURL(previewUrl);

				let response;
				try {
					response = JSON.parse(xhr.responseText);
				} catch (e) {
					console.error('[Image Replace] Parse error:', e);
					self.handleUploadError(img, overlay, overlayText, progressFill, originalSrc, originalSrcset);
					return;
				}

				if (response.success) {
					progressFill.style.width = '100%';

					const newUrl = response.data.url + '?v=' + response.data.timestamp;

					// Swap from local preview to server URL
					img.src = newUrl;

					// Update srcset
					if (response.data.sizes) {
						let newSrcset = [];
						for (const [size, sizeUrl] of Object.entries(response.data.sizes)) {
							newSrcset.push(sizeUrl + '?v=' + response.data.timestamp + ' ' + size);
						}
						if (newSrcset.length) {
							img.srcset = newSrcset.join(', ');
						}
					}

					// Update overlay size after image loads with new dimensions
					img.onload = function() {
						self.positionOverlay(img, overlay);
					};

					overlay.classList.remove('uploading');
					overlay.classList.add('success');
					badgeText.textContent = imageReplaceData.i18n.success;
					self.showToast(response.data.message, 'success');

					setTimeout(function() {
						overlay.classList.remove('visible', 'success');
						badgeText.textContent = imageReplaceData.i18n.uploading;
						overlayText.textContent = imageReplaceData.i18n.dropToReplace;
						progressFill.style.width = '0%';
					}, 1500);

					if (typeof wp !== 'undefined' && wp.media && wp.media.frame) {
						wp.media.frame.content.get().collection.fetch();
					}

				} else {
					console.error('[Image Replace] Error:', response.data);
					self.handleUploadError(img, overlay, overlayText, progressFill, originalSrc, originalSrcset, response.data.message);
				}
			});

			xhr.addEventListener('error', function() {
				clearInterval(processingInterval);
				URL.revokeObjectURL(previewUrl);
				console.error('[Image Replace] XHR error');
				self.handleUploadError(img, overlay, overlayText, progressFill, originalSrc, originalSrcset);
			});

			xhr.open('POST', imageReplaceData.ajaxUrl, true);
			xhr.withCredentials = true;
			xhr.send(formData);
		},

		/**
		 * Handle upload error — revert to original image
		 */
		handleUploadError: function(img, overlay, overlayText, progressFill, originalSrc, originalSrcset, message) {
			// Revert image to original
			img.src = originalSrc;
			if (originalSrcset) {
				img.srcset = originalSrcset;
			}

			var errorMsg = message || imageReplaceData.i18n.error;
			var badgeText = overlay.querySelector('.image-replace-badge-text');
			overlay.classList.remove('uploading');
			overlay.classList.add('visible', 'error');
			badgeText.textContent = errorMsg;
			progressFill.style.width = '100%';
			this.positionOverlay(img, overlay);
			this.showToast(errorMsg, 'error');

			setTimeout(function() {
				overlay.classList.remove('visible', 'error');
				badgeText.textContent = imageReplaceData.i18n.uploading;
				overlayText.textContent = imageReplaceData.i18n.dropToReplace;
				progressFill.style.width = '0%';
			}, 2000);
		},

		/**
		 * Show toast notification
		 */
		showToast: function(message, type) {
			const existing = document.querySelector('.image-replace-toast');
			if (existing) {
				existing.remove();
			}

			const toast = document.createElement('div');
			toast.className = 'image-replace-toast ' + (type || '');
			toast.textContent = message;
			document.body.appendChild(toast);

			setTimeout(function() {
				toast.remove();
			}, 3000);
		},

		/**
		 * Observe DOM for dynamically added images
		 */
		observeDOM: function() {
			const self = this;
			const observer = new MutationObserver(function(mutations) {
				let shouldProcess = false;
				mutations.forEach(function(mutation) {
					if (mutation.addedNodes.length) {
						mutation.addedNodes.forEach(function(node) {
							if (node.nodeType === 1) {
								if (node.tagName === 'IMG' || (node.querySelector && node.querySelector('img'))) {
									shouldProcess = true;
								}
							}
						});
					}
				});
				if (shouldProcess) {
					clearTimeout(self.processTimeout);
					self.processTimeout = setTimeout(function() {
						self.processImages();
					}, 500);
				}
			});

			observer.observe(document.body, {
				childList: true,
				subtree: true
			});
		},

		/**
		 * Bind global events
		 */
		bindEvents: function() {
			const self = this;

			document.addEventListener('dragover', function(e) {
				e.preventDefault();
			});

			document.addEventListener('drop', function(e) {
				e.preventDefault();
			});

			if (typeof wp !== 'undefined' && wp.data) {
				wp.data.subscribe(function() {
					clearTimeout(self.editorTimeout);
					self.editorTimeout = setTimeout(function() {
						self.processImages();
					}, 1000);
				});
			}
		}
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', function() {
			ImageReplace.init();
		});
	} else {
		ImageReplace.init();
	}

	window.addEventListener('load', function() {
		setTimeout(function() {
			ImageReplace.processImages();
		}, 500);
	});

})();
