class ClipMetadata {
	static formatTime(seconds) {
		const total = Math.max(0, Math.floor(seconds || 0))
		const h = Math.floor(total / 3600)
		const m = Math.floor((total % 3600) / 60)
		const s = total % 60
		const parts = [
			m.toString().padStart(h ? 2 : 1, "0"),
			s.toString().padStart(2, "0"),
		]
		if (h) parts.unshift(h.toString())
		return parts.join("-")
	}

	static getTitle() {
		const selectors = [
			"h1.title.ytd-video-primary-info-renderer",
			"h1.ytd-watch-metadata",
			"#container h1.title",
			"h1.watch-title-container",
		]
		for (const selector of selectors) {
			const el = document.querySelector(selector)
			if (el && el.textContent.trim()) return el.textContent.trim()
		}
		return "clip"
	}

	static suggestName(video, format = "webm") {
		const base = ClipMetadata.getTitle()
			.replace(/[\\/:*?"<>|]+/g, " ")
			.replace(/\s+/g, " ")
			.trim()
		const stamp = ClipMetadata.formatTime(video?.currentTime || 0)
		const now = new Date()
		const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
			2,
			"0"
		)}-${String(now.getDate()).padStart(2, "0")}_${String(
			now.getHours()
		).padStart(2, "0")}-${String(now.getMinutes()).padStart(2, "0")}`
		const safe = base || "clip"
		const ext = format
		return `${safe}_${date}_${stamp}.${ext}`
	}
}

class StreamFactory {
	static getVideo() {
		return (
			document.querySelector("video.html5-main-video") ||
			document.querySelector("video")
		)
	}

	static async ensureReady(video) {
		if (!video) throw new Error("Video element not found")
		if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return
		await new Promise((resolve) => {
			const handler = () => {
				video.removeEventListener("loadeddata", handler)
				resolve()
			}
			video.addEventListener("loadeddata", handler, { once: true })
		})
	}

	static nativeStream(video) {
		const method = video.captureStream || video.mozCaptureStream
		if (!method) return null
		try {
			const stream = method.call(video)
			if (!stream || !stream.getVideoTracks().length) return null
			return {
				stream,
				cleanup: () => {
					stream.getTracks().forEach((track) => {
						if (track.readyState === "live") track.stop()
					})
				},
			}
		} catch (err) {
			console.warn("captureStream unavailable", err)
			return null
		}
	}

	static canvasStream(video) {
		const canvas = document.createElement("canvas")
		const ctx = canvas.getContext("2d", { alpha: false })
		const updateSize = () => {
			if (!video.videoWidth || !video.videoHeight) return
			if (
				canvas.width !== video.videoWidth ||
				canvas.height !== video.videoHeight
			) {
				canvas.width = video.videoWidth
				canvas.height = video.videoHeight
			}
		}
		updateSize()
		let raf = 0
		const draw = () => {
			updateSize()
			try {
				ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
			} catch (_) {}
			raf = requestAnimationFrame(draw)
		}
		raf = requestAnimationFrame(draw)
		const visual = canvas.captureStream(30)
		const stream = new MediaStream()
		visual.getVideoTracks().forEach((track) => stream.addTrack(track))
		const audioMethod = video.captureStream || video.mozCaptureStream
		if (audioMethod) {
			try {
				const audioStream = audioMethod.call(video)
				audioStream.getAudioTracks().forEach((track) => stream.addTrack(track))
			} catch (_) {}
		}
		return {
			stream,
			cleanup: () => {
				cancelAnimationFrame(raf)
				visual.getTracks().forEach((track) => track.stop())
				stream.getTracks().forEach((track) => track.stop())
				canvas.remove()
			},
		}
	}

	static async prepare(video) {
		const direct = StreamFactory.nativeStream(video)
		if (direct) return direct
		return StreamFactory.canvasStream(video)
	}
}

class RecorderSettings {
	static resolveRecorderOptions() {
		const preferred = "video/webm;codecs=vp9"
		if (window.MediaRecorder?.isTypeSupported?.(preferred))
			return { mimeType: preferred }
		const fallback = "video/webm;codecs=vp8"
		if (window.MediaRecorder?.isTypeSupported?.(fallback))
			return { mimeType: fallback }
		return {}
	}
}

class ClipSaver {
	static download(blob, filename) {
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = filename
		const root = document.body || document.documentElement
		root.appendChild(link)
		link.click()
		link.remove()
		URL.revokeObjectURL(url)
	}

	static async saveFile(blob, filename, mimeType) {
		if (typeof window.showSaveFilePicker === "function") {
			const accept = {}
			if (mimeType === "image/webp") {
				accept["image/webp"] = [".webp"]
			} else if (mimeType === "image/gif") {
				accept["image/gif"] = [".gif"]
			} else {
				accept["video/webm"] = [".webm"]
			}
			const handle = await showSaveFilePicker({
				multiple: false,
				suggestedName: filename,
				types: [
					{
						description: filename.split(".").pop().toUpperCase(),
						accept,
					},
				],
			})
			const writer = await handle.createWritable()
			await writer.write(blob)
			await writer.close()
		} else {
			ClipSaver.download(blob, filename)
		}
	}

	static async deliver(blob, video, format, controller) {
		const filename = ClipMetadata.suggestName(video, format)
		const mimeType =
			format === "webp"
				? "image/webp"
				: format === "gif"
				? "image/gif"
				: "video/webm"
		controller?.logVerbose("Saving clip to file:", filename)
		await ClipSaver.saveFile(blob, filename, mimeType)
		controller?.logVerbose("Clip saved to file successfully")
	}

	static captureScreenshot(video) {
		const canvas = document.createElement("canvas")
		canvas.width = video.videoWidth
		canvas.height = video.videoHeight
		const ctx = canvas.getContext("2d")
		ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
		return new Promise((resolve) => {
			canvas.toBlob(
				(blob) => {
					canvas.remove()
					resolve(blob)
				},
				"image/webp",
				0.9
			)
		})
	}
}

class RecorderController {
	constructor(config) {
		this.config = {
			debugLevel: config?.debugLevel ?? 0,
		}
		this.format = this.loadFormat()
		this.recorderOptions = RecorderSettings.resolveRecorderOptions()
		this.button = null
		this.tooltip = null
		this.recorder = null
		this.cleanupCallback = null
		this.isRecording = false
		this.chunks = []
		this.mimeType = "video/webm"
		this.gif = null
		this.gifCanvas = null
		this.gifCtx = null
		this.captureInterval = null
		this.videoEndedHandler = null
		this.gifWorkerBlobUrl = null
		this.gifProgressToast = null
		this.gifProgressBarFill = null
		this.gifProgressText = null
		this.recordIcon = `<svg viewBox="0 0 512 512" class="fa-solid fa-record-vinyl" aria-hidden="true"><circle cx="256" cy="256" r="248" fill="currentColor" opacity="0.36"></circle><circle cx="256" cy="256" r="160" fill="none" stroke="currentColor" stroke-width="48"></circle><circle cx="256" cy="256" r="48" fill="currentColor"></circle></svg>`
		this.stopIcon = `<svg viewBox="0 0 448 512" class="fa-solid fa-stop" aria-hidden="true"><rect x="64" y="96" width="320" height="320" rx="24" ry="24" fill="currentColor"></rect></svg>`
		this.attachButton = this.attachButton.bind(this)
		this.hideTooltipTimeout = null
	}

	loadFormat() {
		const saved = localStorage.getItem("yt-clipper-format")
		return saved === "webp" || saved === "gif" || saved === "webm"
			? saved
			: "webm"
	}

	saveFormat(format) {
		if (format === "webp" || format === "gif" || format === "webm") {
			this.format = format
			localStorage.setItem("yt-clipper-format", format)
			this.updateTooltip()
		}
	}

	logError(...args) {
		if (this.config.debugLevel >= 0) {
			// console.error(...args)
			if (
				typeof YT_CLIPPER_DEBUG_UI !== "undefined" &&
				YT_CLIPPER_DEBUG_UI.debug
			) {
				const isStringFirst = typeof args[0] === "string" && args.length > 1
				const value = isStringFirst
					? args.length === 2
						? args[1]
						: args.slice(1)
					: args[0]
				const description = isStringFirst ? args[0] : "Error"
				YT_CLIPPER_DEBUG_UI.debug(value, description, true)
			}
		}
	}

	logWarn(...args) {
		if (this.config.debugLevel >= 1) {
			// console.warn(...args)
			if (
				typeof YT_CLIPPER_DEBUG_UI !== "undefined" &&
				YT_CLIPPER_DEBUG_UI.debug
			) {
				const isStringFirst = typeof args[0] === "string" && args.length > 1
				const value = isStringFirst
					? args.length === 2
						? args[1]
						: args.slice(1)
					: args[0]
				const description = isStringFirst ? args[0] : "Warning"
				YT_CLIPPER_DEBUG_UI.debug(value, description, false)
			}
		}
	}

	logVerbose(...args) {
		if (this.config.debugLevel >= 2) {
			// console.log(...args)
			if (
				typeof YT_CLIPPER_DEBUG_UI !== "undefined" &&
				YT_CLIPPER_DEBUG_UI.debug
			) {
				const isStringFirst = typeof args[0] === "string" && args.length > 1
				const value = isStringFirst
					? args.length === 2
						? args[1]
						: args.slice(1)
					: args[0]
				const description = isStringFirst ? args[0] : "Verbose"
				YT_CLIPPER_DEBUG_UI.debug(value, description, false)
			}
		}
	}

	init() {
		if (
			typeof YT_CLIPPER_DEBUG_UI !== "undefined" &&
			YT_CLIPPER_DEBUG_UI.setDebugMode
		) {
			YT_CLIPPER_DEBUG_UI.setDebugMode(true)
			this.logVerbose("Debug UI enabled")
		}
		this.attachButton()
		this.observer = new MutationObserver(this.attachButton)
		this.observer.observe(document.documentElement, {
			childList: true,
			subtree: true,
		})
		window.addEventListener("yt-navigate-start", () => this.stop(true))
		window.addEventListener("beforeunload", () => this.stop(true))
	}

	toggleDebugUI() {
		const current = document.body.dataset.ytClipperDebugVisible === "true"
		document.body.dataset.ytClipperDebugVisible = current ? "false" : "true"
	}

	setButtonState(active) {
		if (!this.button) return
		this.button.classList.toggle("yt-clipper-active", active)
		this.button.innerHTML = active ? this.stopIcon : this.recordIcon
		this.button.title = active ? "Stop recording clip" : "Start recording clip"
		this.isRecording = active
	}

	createTooltip() {
		if (this.tooltip) return this.tooltip
		const tooltip = document.createElement("div")
		tooltip.className = "yt-clipper-tooltip"
		const formats = [
			{
				value: "webp",
				icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><!--! Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free (Icons: CC BY 4.0, Fonts: SIL OFL 1.1, Code: MIT License) Copyright 2025 Fonticons, Inc. --><path fill="currentColor" d="M64 32C28.7 32 0 60.7 0 96L0 416c0 35.3 28.7 64 64 64l320 0c35.3 0 64-28.7 64-64l0-320c0-35.3-28.7-64-64-64L64 32zm64 80a48 48 0 1 1 0 96 48 48 0 1 1 0-96zM272 224c8.4 0 16.1 4.4 20.5 11.5l88 144c4.5 7.4 4.7 16.7 .5 24.3S368.7 416 360 416L88 416c-8.9 0-17.2-5-21.3-12.9s-3.5-17.5 1.6-24.8l56-80c4.5-6.4 11.8-10.2 19.7-10.2s15.2 3.8 19.7 10.2l26.4 37.8 61.4-100.5c4.4-7.1 12.1-11.5 20.5-11.5z"/></svg>`,
				label: "WebP image",
			},
			{
				value: "gif",
				icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 512"><!--! Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free (Icons: CC BY 4.0, Fonts: SIL OFL 1.1, Code: MIT License) Copyright 2025 Fonticons, Inc. --><path fill="currentColor" d="M192 64c0-35.3 28.7-64 64-64L576 0c35.3 0 64 28.7 64 64l0 224c0 35.3-28.7 64-64 64l-320 0c-35.3 0-64-28.7-64-64l0-224zM320 96a32 32 0 1 0 -64 0 32 32 0 1 0 64 0zm156.5 11.5C472.1 100.4 464.4 96 456 96s-16.1 4.4-20.5 11.5l-54 88.3-17.9-25.6c-4.5-6.4-11.8-10.2-19.7-10.2s-15.2 3.8-19.7 10.2l-56 80c-5.1 7.3-5.8 16.9-1.6 24.8S279.1 288 288 288l256 0c8.7 0 16.7-4.7 20.9-12.3s4.1-16.8-.5-24.3l-88-144zM144 128l0 160c0 61.9 50.1 112 112 112l192 0 0 16c0 35.3-28.7 64-64 64L64 480c-35.3 0-64-28.7-64-64L0 192c0-35.3 28.7-64 64-64l80 0zM52 196l0 24c0 8.8 7.2 16 16 16l24 0c8.8 0 16-7.2 16-16l0-24c0-8.8-7.2-16-16-16l-24 0c-8.8 0-16 7.2-16 16zm16 80c-8.8 0-16 7.2-16 16l0 24c0 8.8 7.2 16 16 16l24 0c8.8 0 16-7.2 16-16l0-24c0-8.8-7.2-16-16-16l-24 0zm0 96c-8.8 0-16 7.2-16 16l0 24c0 8.8 7.2 16 16 16l24 0c8.8 0 16-7.2 16-16l0-24c0-8.8-7.2-16-16-16l-24 0z"/></svg>`,
				label: "GIF animation",
			},
			{
				value: "webm",
				icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><!--! Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free (Icons: CC BY 4.0, Fonts: SIL OFL 1.1, Code: MIT License) Copyright 2025 Fonticons, Inc. --><path fill="currentColor" d="M0 96C0 60.7 28.7 32 64 32l320 0c35.3 0 64 28.7 64 64l0 320c0 35.3-28.7 64-64 64L64 480c-35.3 0-64-28.7-64-64L0 96zM48 368l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-32 0c-8.8 0-16 7.2-16 16zm304-16c-8.8 0-16 7.2-16 16l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-32 0zM48 240l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-32 0c-8.8 0-16 7.2-16 16zm304-16c-8.8 0-16 7.2-16 16l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-32 0zM48 112l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16L64 96c-8.8 0-16 7.2-16 16zM352 96c-8.8 0-16 7.2-16 16l0 32c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-32 0z"/></svg>`,
				label: "WebM video",
			},
		]
		formats.forEach((fmt) => {
			const btn = document.createElement("button")
			btn.type = "button"
			btn.className = `yt-clipper-format-btn ${
				this.format === fmt.value ? "active" : ""
			}`
			btn.innerHTML = fmt.icon
			btn.title = fmt.label
			btn.dataset.format = fmt.value
			btn.addEventListener("click", (e) => {
				e.stopPropagation()
				this.saveFormat(fmt.value)
			})
			tooltip.appendChild(btn)
		})
		this.tooltip = tooltip
		return tooltip
	}

	updateTooltip() {
		if (!this.tooltip) return
		const buttons = this.tooltip.querySelectorAll(".yt-clipper-format-btn")
		buttons.forEach((btn) => {
			const format = btn.dataset.format
			btn.classList.toggle("active", this.format === format)
		})
	}

	updateTooltipPosition() {
		if (!this.tooltip || !this.button) return
		const rect = this.button.getBoundingClientRect()
		const tooltipWidth = this.tooltip.offsetWidth || 120
		const tooltipHeight = this.tooltip.offsetHeight || 40
		const gap = 4
		this.tooltip.style.left = `${rect.right - tooltipWidth}px`
		this.tooltip.style.top = `${rect.top - tooltipHeight - gap}px`
	}

	showTooltip() {
		if (!this.tooltip || this.isRecording) return
		if (this.hideTooltipTimeout) {
			clearTimeout(this.hideTooltipTimeout)
			this.hideTooltipTimeout = null
		}
		this.tooltip.style.display = "flex"
		requestAnimationFrame(() => {
			this.updateTooltipPosition()
		})
	}

	hideTooltip() {
		if (!this.tooltip) return
		if (this.hideTooltipTimeout) {
			clearTimeout(this.hideTooltipTimeout)
		}
		this.hideTooltipTimeout = setTimeout(() => {
			if (this.tooltip) {
				this.tooltip.style.display = "none"
			}
			this.hideTooltipTimeout = null
		}, 150)
	}

	createButton() {
		if (this.button) return this.button
		const btn = document.createElement("button")
		btn.type = "button"
		btn.className = "ytp-button yt-clipper-button"
		btn.title = "Start recording clip"
		btn.innerHTML = this.recordIcon
		btn.addEventListener("click", () => {
			if (this.isRecording) {
				this.stop()
			} else {
				this.start()
			}
		})
		btn.addEventListener("contextmenu", (e) => {
			e.preventDefault()
			e.stopPropagation()
			this.toggleDebugUI()
		})
		const tooltip = this.createTooltip()
		document.body.appendChild(tooltip)
		btn.addEventListener("mouseenter", () => {
			this.showTooltip()
		})
		btn.addEventListener("mouseleave", () => {
			this.hideTooltip()
		})
		tooltip.addEventListener("mouseenter", () => {
			this.showTooltip()
		})
		tooltip.addEventListener("mouseleave", () => {
			this.hideTooltip()
		})
		window.addEventListener("scroll", () => {
			if (this.tooltip.style.display === "flex") {
				this.updateTooltipPosition()
			}
		})
		window.addEventListener("resize", () => {
			if (this.tooltip.style.display === "flex") {
				this.updateTooltipPosition()
			}
		})
		this.button = btn
		return btn
	}

	async start() {
		if (this.isRecording) return
		const video = StreamFactory.getVideo()
		try {
			await StreamFactory.ensureReady(video)
			if (this.format === "webp") {
				this.logVerbose("Capturing screenshot (WebP)")
				this.setButtonState(true)
				const blob = await ClipSaver.captureScreenshot(video)
				await ClipSaver.deliver(blob, video, "webp", this)
				this.setButtonState(false)
				return
			}
			if (this.format === "gif") {
				await this.startGifRecording(video)
				return
			}
			if (!window.MediaRecorder) {
				this.logError("MediaRecorder is not available")
				return
			}
			if (video.paused) {
				this.logVerbose("Video is paused, resuming playback")
				await video.play().catch((err) => {
					this.logWarn("Failed to resume video playback", err)
				})
			}
			const bundle = await StreamFactory.prepare(video)
			this.logVerbose("Stream prepared, starting MediaRecorder")
			const recorder = new MediaRecorder(bundle.stream, this.recorderOptions)
			this.recorder = recorder
			this.cleanupCallback = bundle.cleanup
			this.chunks = []
			this.mimeType =
				recorder.mimeType || this.recorderOptions.mimeType || "video/webm"
			this.logVerbose("Recording started, mimeType:", this.mimeType)
			this.setButtonState(true)
			recorder.addEventListener("dataavailable", (event) => {
				if (!event.data || !event.data.size) return
				this.chunks.push(event.data)
				this.logVerbose("Data chunk received, size:", event.data.size)
			})
			recorder.addEventListener("stop", async () => {
				try {
					await this.finalize(video)
				} finally {
					this.reset()
				}
			})
			recorder.start(1000)
		} catch (err) {
			this.logError("Failed to start recording", err)
			try {
				if (this.cleanupCallback) this.cleanupCallback()
			} catch (_) {}
			this.reset()
		}
	}

	async startGifRecording(video) {
		if (typeof GIF === "undefined") {
			this.logError("GIF library is not available")
			return
		}
		if (video.paused) {
			this.logVerbose("Video is paused, resuming playback")
			await video.play().catch((err) => {
				this.logWarn("Failed to resume video playback", err)
			})
		}
		this.logVerbose("Starting GIF recording")
		this.setButtonState(true)
		const width = video.videoWidth
		const height = video.videoHeight
		const frameDelay = 150
		const maxDimension = 800
		let outputWidth = width
		let outputHeight = height
		if (width > maxDimension || height > maxDimension) {
			const scale = Math.min(maxDimension / width, maxDimension / height)
			outputWidth = Math.floor(width * scale)
			outputHeight = Math.floor(height * scale)
			this.logVerbose(
				`Scaling GIF from ${width}x${height} to ${outputWidth}x${outputHeight}`
			)
		}
		if (!this.gifCanvas) {
			this.gifCanvas = document.createElement("canvas")
			this.gifCanvas.width = outputWidth
			this.gifCanvas.height = outputHeight
			this.gifCtx = this.gifCanvas.getContext("2d")
		} else {
			this.gifCanvas.width = outputWidth
			this.gifCanvas.height = outputHeight
		}
		try {
			const workerUrl = chrome.runtime.getURL("deps/gif.worker.js")
			const response = await fetch(workerUrl)
			const workerCode = await response.text()
			const blob = new Blob([workerCode], { type: "application/javascript" })
			this.gifWorkerBlobUrl = URL.createObjectURL(blob)
		} catch (err) {
			this.logError("Failed to load GIF worker script", err)
			this.reset()
			return
		}
		this.gif = new GIF({
			workers: 4,
			quality: 20,
			width: outputWidth,
			height: outputHeight,
			workerScript: this.gifWorkerBlobUrl,
		})
		this.gif.on("progress", (p) => {
			const percent = Math.round(p * 100)
			this.logVerbose("GIF rendering progress:", percent + "%")
			this.updateGifProgressToast(percent)
		})
		this.gif.on("finished", async (blob) => {
			this.logVerbose("GIF rendering finished, size:", blob.size)
			this.hideGifProgressToast()
			await ClipSaver.deliver(blob, video, "gif", this)
			this.reset()
		})
		this.gif.on("abort", () => {
			this.hideGifProgressToast()
		})
		const captureFrame = () => {
			if (!this.isRecording) return
			this.gifCtx.drawImage(video, 0, 0, outputWidth, outputHeight)
			this.gif.addFrame(this.gifCtx, { copy: true, delay: frameDelay })
		}
		this.captureInterval = setInterval(captureFrame, frameDelay)
		this.videoEndedHandler = () => {
			this.stop()
		}
		video.addEventListener("ended", this.videoEndedHandler)
	}

	stop(silent = false) {
		if (this.format === "gif" && this.gif) {
			this.logVerbose("Stopping GIF recording")
			if (this.captureInterval) {
				clearInterval(this.captureInterval)
				this.captureInterval = null
			}
			const video = StreamFactory.getVideo()
			if (video && !video.paused) {
				video.pause()
				this.logVerbose("Video paused after stopping recording")
			}
			this.setButtonState(false)
			if (this.gif.frames.length === 0) {
				this.logWarn("No frames captured, aborting GIF")
				this.gif.abort()
				this.reset()
				return
			}
			this.logVerbose("Rendering GIF with", this.gif.frames.length, "frames")
			this.showGifProgressToast()
			this.gif.render()
			return
		}
		if (!this.recorder) {
			if (!silent) this.setButtonState(false)
			return
		}
		if (this.recorder.state === "inactive") {
			this.logVerbose("Recorder already inactive")
			if (!silent) this.setButtonState(false)
			return
		}
		this.logVerbose("Stopping recording")
		const video = StreamFactory.getVideo()
		if (video && !video.paused) {
			video.pause()
			this.logVerbose("Video paused after stopping recording")
		}
		this.setButtonState(false)
		this.recorder.stop()
	}

	async finalize(video) {
		const format = this.format === "gif" ? "gif" : "webm"
		if (this.format === "gif") {
			await this.finalizeGif(video)
			return
		}
		const blob = new Blob(this.chunks, { type: this.mimeType || "video/webm" })
		this.chunks = []
		if (blob.size === 0) {
			this.logError("Recorded blob is empty")
			throw new Error("Recorded blob is empty")
		}
		this.logVerbose(
			"Finalizing recording, blob size:",
			blob.size,
			"format:",
			format
		)
		await ClipSaver.deliver(blob, video, format, this)
	}

	async finalizeGif(video) {
		// GIF rendering is handled in gif.on('finished') callback
		// This method is kept for compatibility but shouldn't be called for GIF format
		this.logWarn("finalizeGif called but GIF rendering is handled separately")
	}

	reset() {
		if (this.cleanupCallback) {
			try {
				this.cleanupCallback()
			} catch (err) {
				this.logError("Cleanup failed", err)
			}
		}
		if (this.captureInterval) {
			clearInterval(this.captureInterval)
			this.captureInterval = null
		}
		if (this.videoEndedHandler) {
			const video = StreamFactory.getVideo()
			if (video) {
				video.removeEventListener("ended", this.videoEndedHandler)
			}
			this.videoEndedHandler = null
		}
		if (this.gif) {
			this.gif.abort()
			this.gif = null
		}
		if (this.gifWorkerBlobUrl) {
			URL.revokeObjectURL(this.gifWorkerBlobUrl)
			this.gifWorkerBlobUrl = null
		}
		this.hideGifProgressToast()
		this.recorder = null
		this.cleanupCallback = null
		this.chunks = []
		this.mimeType = "video/webm"
		this.setButtonState(false)
		this.logVerbose("Recorder state reset")
	}

	showGifProgressToast() {
		if (typeof Toastify === "undefined") return
		if (this.gifProgressToast) {
			this.hideGifProgressToast()
		}
		const progressBar = document.createElement("div")
		progressBar.style.cssText =
			"width: 100%; height: 4px; background: rgba(255,255,255,0.2); border-radius: 2px; margin-top: 8px; overflow: hidden;"
		const progressFill = document.createElement("div")
		progressFill.style.cssText =
			"width: 0%; height: 100%; background: #ff4444; border-radius: 2px; transition: width 0.3s ease;"
		progressBar.appendChild(progressFill)
		const textDiv = document.createElement("div")
		textDiv.textContent = "Rendering GIF... 0%"
		textDiv.className = "yt-clipper-gif-progress-text"
		const container = document.createElement("div")
		container.appendChild(textDiv)
		container.appendChild(progressBar)
		this.gifProgressToast = Toastify({
			node: container,
			duration: -1,
			gravity: "top",
			position: "right",
			stopOnFocus: false,
			className: "yt-clipper-gif-progress",
		})
		this.gifProgressToast.showToast()
		this.gifProgressBarFill = progressFill
		this.gifProgressText = textDiv
	}

	updateGifProgressToast(percent) {
		if (this.gifProgressBarFill) {
			this.gifProgressBarFill.style.width = percent + "%"
		}
		if (this.gifProgressText) {
			this.gifProgressText.textContent = `Rendering GIF... ${percent}%`
		}
	}

	hideGifProgressToast() {
		if (this.gifProgressToast) {
			try {
				const toastElement = document.querySelector(
					".toastify.yt-clipper-gif-progress"
				)
				if (toastElement) {
					toastElement.remove()
				}
			} catch (e) {}
			this.gifProgressToast = null
			this.gifProgressBarFill = null
			this.gifProgressText = null
		}
	}

	attachButton() {
		const controls = document.querySelector(".ytp-right-controls")
		if (!controls) return
		const btn = this.createButton()
		if (!controls.contains(btn)) controls.prepend(btn)
	}
}

;(() => {
	const controller = new RecorderController({
		debugLevel: 2, // 0: error, 1: warn, 2: verbose
	})
	controller.init()
})()
