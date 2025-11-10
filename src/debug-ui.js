// https://github.com/ggoodkey/debugmode fork

"use strict"
var YT_CLIPPER_DEBUG_UI
;(function (YT_CLIPPER_DEBUG_UI) {
	function changeDebugMode(e) {
		if (e) e.stopPropagation()
		if (YT_CLIPPER_DEBUG_MODE === true) {
			YT_CLIPPER_DEBUG_UI.debug("Debug Mode turned off")
			YT_CLIPPER_DEBUG_UI.setDebugMode(false)
		} else {
			YT_CLIPPER_DEBUG_UI.setDebugMode(true)
			YT_CLIPPER_DEBUG_UI.debug("Debug Mode turned on")
		}
	}
	function moveDebugWindow() {
		layout()
		YT_CLIPPER_DEBUG_DIV.className = /yt-clipper-debug-right/.test(
			YT_CLIPPER_DEBUG_DIV.className
		)
			? ""
			: "yt-clipper-debug-right"
	}
	function timeStamp(d) {
		var m = d.getMinutes(),
			s = d.getSeconds(),
			x = d.getMilliseconds(),
			m1,
			s1,
			x1
		YT_CLIPPER_DEBUG_COUNT++
		YT_CLIPPER_DEBUG_TIME = d.getTime()
		/* add a zero in front of numbers<10 */
		m1 = m < 10 ? "0" + m : m.toString()
		s1 = s < 10 ? "0" + s : s.toString()
		x1 = x < 10 ? "0" + x : x.toString()
		x1 = x < 100 ? "0" + x1 : x1
		return m1 + ":" + s1 + ":" + x1
	}
	function _debug(timestamp, code, description, severity) {
		function span(clas, contents, title) {
			var str = '<span class="yt-clipper-debug-'
			str += clas
			str += '"'
			if (title) {
				str += ' title="'
				str += title
				str += '"'
			}
			str += ">"
			str += contents.toString()
			str += "</span>"
			return str
		}
		function print_Val(val, ancestors = []) {
			var str = ""
			if (val instanceof Function) str = span("function", "function() {...}")
			else if (typeof val === "number" && val > 16e11 && val < 2e12) {
				//a number in this range could be a date
				str = span("number", val, new Date(val).toString())
			} else if (typeof val === "bigint")
				str = span(typeof val, val.toString() + "n")
			else if (val === null) str = span("error", "null")
			else if (typeof val === "undefined") str = span("error", "undefined")
			else if (typeof val === "string") {
				if (val === "") str = span("error", 'Empty string: ("")')
				else if (val === " ") str = span("error", 'A space: (" ")')
				else {
					//disarm character codes and html tags
					val = val.replace(/[\u00A0-\u9999<>\&]/gim, function (i) {
						return "&#" + i.charCodeAt(0) + ";"
					})
					val = val.replace(/\r\n|\r|\n/g, span("text", "NL") + "<br />")
					str = span("string", val)
				}
				if (str.length > 5007)
					str =
						str.slice(0, 5000) +
						"</span>" +
						span("text", "...etc. etc. " + str.length / 5000 + " times")
			} else if (typeof val === "object") {
				if (val instanceof Date) str = span("date", val)
				else if (val instanceof Array) str = print_Array(val, ancestors)
				else if (val instanceof Error)
					str = span("error", val.name + ": " + val.message, val.stack)
				else if (val instanceof RegExp) str = span("regexp", val.toString())
				else if (val instanceof Symbol) str = span("symbol", val.toString())
				else str = span("object", "{ " + print_Obj(val, ancestors) + " }")
			} else str = span(typeof val, val)
			val = null
			return str
		}
		function print_Array(arr, ancestors = []) {
			var values = [],
				len = arr.length
			if (len === 0)
				return span("array", "[ " + span("error", "Empty array") + " ]")
			for (var i = 0; i < len; i++) values[i] = print_Val(arr[i], ancestors)
			var str = span("array", "[ " + values.join(", ") + " ]")
			values = null
			arr = null
			return str
		}
		function to_Readable_JSON(str) {
			function enter() {
				out += "<br />"
				for (a = 0; a < tabDepth; a++) {
					out += "&nbsp;&nbsp;&nbsp;"
				}
			}
			function getArrayDepth(position) {
				//look ahead from 'position' to see how deep the array is
				//if 2d or 3d array, add extra whitespace
				position++
				for (let depth = 1, len = str.length; position < len; position++) {
					if (str[position] === "[") {
						depth++
						if (depth > arrayDepth) arrayDepth = depth
					}
					if (str[position] === "]") {
						depth--
						if (depth === 0) {
							//end of array
							if (arrayDepth > 0) {
								arrayEnd = position //set the end of the array position
								tabDepth++
								enter()
							}
							return arrayDepth
						}
					}
				}
				return 0
			}
			var quote = false,
				tabDepth = 0,
				prevChar,
				out = "",
				a = 0,
				array = 0,
				arrayDepth = 0,
				arrayEnd = 0
			for (let c = 0, len = str.length; c < len; c++) {
				if ((str[c] === "}" || (str[c] === "]" && c === arrayEnd)) && !quote) {
					tabDepth--
					enter()
				}
				out += str[c]
				if (str[c] === '"' && prevChar !== "\\") quote = !quote
				else if (!quote) {
					if (str[c] === "," && (array === 0 || array < arrayDepth)) {
						enter()
						if (str[c + 1] === " ") c++ //skip space
					} else if (str[c] === "[") {
						if (c > arrayEnd) getArrayDepth(c)
						array++
					} else if (str[c] === "]") {
						array--
						if (array === 0) arrayDepth = 0
					} else if (str[c] === "{") {
						tabDepth++
						enter()
						if (str[c + 1] === " ") c++ //skip space
					}
				}
				prevChar = str[c]
			}
			return out
		}
		function print_Obj(obj, ancestors = []) {
			var _a, _b
			var pairs = [],
				a = 0,
				val
			if (ancestors.indexOf(obj) !== -1)
				return span("error", "Circular reference")
			ancestors.push(obj)
			for (let key in obj) {
				val = obj[key]
				if (
					typeof ((_a = Object.getOwnPropertyDescriptor(obj, key)) === null ||
					_a === void 0
						? void 0
						: _a.get) === "function" ||
					typeof ((_b = Object.getOwnPropertyDescriptor(obj, key)) === null ||
					_b === void 0
						? void 0
						: _b.set) === "function"
				) {
					pairs[a] =
						key +
						" (getter/setter): " +
						span("function", print_Val(val, ancestors))
				} else pairs[a] = key + ": " + print_Val(val, ancestors)
				a++
				if (a > 25) {
					pairs[a] = "continued...."
					break
				}
			}
			a = null
			obj = null
			val = null
			ancestors.pop()
			return pairs.join(",")
		}
		function toDebugDiv() {
			if (!/yt-clipper-debugmode-on/.test(YT_CLIPPER_DEBUG_HTML_TAG.className))
				YT_CLIPPER_DEBUG_HTML_TAG.className =
					YT_CLIPPER_DEBUG_HTML_TAG.className + " yt-clipper-debugmode-on"
			var debugmessage = "<span class='yt-clipper-debug-timestamp'>"
			debugmessage += timestamp
			debugmessage += "</span><br />&nbsp;&nbsp;"
			if (description) {
				if (severity || /error/i.test(description))
					debugmessage += span("error", description + " " + code)
				else debugmessage += description + " " + code
			} else debugmessage += code
			debugmessage += "<br />"
			debugmessage += YT_CLIPPER_DEBUG_MESSAGE_DIV.innerHTML
			YT_CLIPPER_DEBUG_MESSAGE_DIV.innerHTML = debugmessage
			debugmessage = null
		}
		function toConsole(code) {
			if (description) console.log(timestamp, description, code)
			else console.log(timestamp, code)
		}
		if (
			YT_CLIPPER_DEBUG_TO_CONSOLE === true &&
			(severity || (description && /error/i.test(description)))
		) {
			YT_CLIPPER_DEBUG_UI.setDebugMode(true)
		}
		if (YT_CLIPPER_DEBUG_TO_CONSOLE === true && console) toConsole(code)
		if (YT_CLIPPER_DEBUG_MODE === true) {
			if (code instanceof Array) code = to_Readable_JSON(print_Array(code))
			else if (code instanceof Function)
				code = span("function", "function() {...}")
			else if (code instanceof Date) code = span("date", code)
			else if (code === null || code === undefined) code = print_Val(code)
			else if (code instanceof Error)
				code = span("error", code.name + ": " + code.message, code.stack)
			else if (typeof code === "object")
				code = span("object", "{ " + to_Readable_JSON(print_Obj(code)) + " }")
			else code = print_Val(code)
			toDebugDiv()
		}
		code = null
		description = null
	}
	function trim(str) {
		str = String(str)
		while (/\s\s/g.test(str)) str = str.replace(/\s\s/g, " ")
		if (str === " ") return ""
		return str.replace(/^\s+|\s+$/gm, "")
	}
	function layout() {
		var width =
				window.innerWidth !== null
					? window.innerWidth
					: document.body !== null && document.body.clientWidth !== null
					? document.body.clientWidth
					: window.screen !== null
					? window.screen.availWidth
					: 0,
			type = "yt-clipper-debug-show-large "
		if (width <= 640) type = "yt-clipper-debug-show-small "
		YT_CLIPPER_DEBUG_HTML_TAG.className = trim(
			type +
				YT_CLIPPER_DEBUG_HTML_TAG.className.replace(
					/yt-clipper-debug-show-large|yt-clipper-debug-show-small/g,
					""
				)
		)
	}
	function init() {
		YT_CLIPPER_DEBUG_BUTTONS = document.createElement("div")
		YT_CLIPPER_DEBUG_BUTTONS.id = "yt-clipper-debug-buttons"
		YT_CLIPPER_DEBUG_CLEAR_BUTTON = document.createElement("button")
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.className = "yt-clipper-debug-button"
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.id = "yt-clipper-debug-clear"
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.type = "button"
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.title = "Clear logs"
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><!--!Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free Copyright 2025 Fonticons, Inc.--><path d="M232.7 69.9C237.1 56.8 249.3 48 263.1 48L377 48C390.8 48 403 56.8 407.4 69.9L416 96L512 96C529.7 96 544 110.3 544 128C544 145.7 529.7 160 512 160L128 160C110.3 160 96 145.7 96 128C96 110.3 110.3 96 128 96L224 96L232.7 69.9zM128 208L512 208L512 512C512 547.3 483.3 576 448 576L192 576C156.7 576 128 547.3 128 512L128 208zM216 272C202.7 272 192 282.7 192 296L192 488C192 501.3 202.7 512 216 512C229.3 512 240 501.3 240 488L240 296C240 282.7 229.3 272 216 272zM320 272C306.7 272 296 282.7 296 296L296 488C296 501.3 306.7 512 320 512C333.3 512 344 501.3 344 488L344 296C344 282.7 333.3 272 320 272zM424 272C410.7 272 400 282.7 400 296L400 488C400 501.3 410.7 512 424 512C437.3 512 448 501.3 448 488L448 296C448 282.7 437.3 272 424 272z"/></svg>`

		YT_CLIPPER_DEBUG_EXPAND_BUTTON = document.createElement("button")
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.className = "yt-clipper-debug-button"
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.id = "yt-clipper-debug-expand"
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.type = "button"
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.title = "Toggle fullscreen"
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><!--!Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free Copyright 2025 Fonticons, Inc.--><path d="M128 96C110.3 96 96 110.3 96 128L96 224C96 241.7 110.3 256 128 256C145.7 256 160 241.7 160 224L160 160L224 160C241.7 160 256 145.7 256 128C256 110.3 241.7 96 224 96L128 96zM160 416C160 398.3 145.7 384 128 384C110.3 384 96 398.3 96 416L96 512C96 529.7 110.3 544 128 544L224 544C241.7 544 256 529.7 256 512C256 494.3 241.7 480 224 480L160 480L160 416zM416 96C398.3 96 384 110.3 384 128C384 145.7 398.3 160 416 160L480 160L480 224C480 241.7 494.3 256 512 256C529.7 256 544 241.7 544 224L544 128C544 110.3 529.7 96 512 96L416 96zM544 416C544 398.3 529.7 384 512 384C494.3 384 480 398.3 480 416L480 480L416 480C398.3 480 384 494.3 384 512C384 529.7 398.3 544 416 544L512 544C529.7 544 544 529.7 544 512L544 416z"/></svg>`

		YT_CLIPPER_DEBUG_HIDE_BUTTON = document.createElement("button")
		YT_CLIPPER_DEBUG_HIDE_BUTTON.id = "yt-clipper-debug-hide"
		YT_CLIPPER_DEBUG_HIDE_BUTTON.className = "yt-clipper-debug-button"
		YT_CLIPPER_DEBUG_HIDE_BUTTON.type = "button"
		YT_CLIPPER_DEBUG_HIDE_BUTTON.title = "Close Debug Window"
		YT_CLIPPER_DEBUG_HIDE_BUTTON.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><!--!Font Awesome Free 7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free Copyright 2025 Fonticons, Inc.--><path d="M183.1 137.4C170.6 124.9 150.3 124.9 137.8 137.4C125.3 149.9 125.3 170.2 137.8 182.7L275.2 320L137.9 457.4C125.4 469.9 125.4 490.2 137.9 502.7C150.4 515.2 170.7 515.2 183.2 502.7L320.5 365.3L457.9 502.6C470.4 515.1 490.7 515.1 503.2 502.6C515.7 490.1 515.7 469.8 503.2 457.3L365.8 320L503.1 182.6C515.6 170.1 515.6 149.8 503.1 137.3C490.6 124.8 470.3 124.8 457.8 137.3L320.5 274.7L183.1 137.4z"/></svg>`

		YT_CLIPPER_DEBUG_MESSAGE_DIV = document.createElement("div")
		YT_CLIPPER_DEBUG_MESSAGE_DIV.id = "yt-clipper-debug-msg"
		YT_CLIPPER_DEBUG_DIV = document.createElement("div")
		YT_CLIPPER_DEBUG_DIV.id = "yt-clipper-debug"
		YT_CLIPPER_DEBUG_BUTTONS.appendChild(YT_CLIPPER_DEBUG_EXPAND_BUTTON)
		YT_CLIPPER_DEBUG_BUTTONS.appendChild(YT_CLIPPER_DEBUG_CLEAR_BUTTON)
		YT_CLIPPER_DEBUG_BUTTONS.appendChild(YT_CLIPPER_DEBUG_HIDE_BUTTON)
		YT_CLIPPER_DEBUG_DIV.appendChild(YT_CLIPPER_DEBUG_BUTTONS)
		YT_CLIPPER_DEBUG_DIV.appendChild(YT_CLIPPER_DEBUG_MESSAGE_DIV)
		layout()
		window.document.body.insertBefore(
			YT_CLIPPER_DEBUG_DIV,
			window.document.body.firstChild
		)
		YT_CLIPPER_DEBUG_HIDE_BUTTON.addEventListener("click", () => {
			document.body.dataset.ytClipperDebugVisible = "false"
		})
		YT_CLIPPER_DEBUG_EXPAND_BUTTON.addEventListener("click", expandDebugWindow)
		YT_CLIPPER_DEBUG_CLEAR_BUTTON.addEventListener("click", clearDebug)
		// YT_CLIPPER_DEBUG_DIV.addEventListener("click", moveDebugWindow)
		YT_CLIPPER_DEBUG_INITIATED = true
	}
	function expandDebugWindow(e) {
		if (e) e.stopPropagation()
		if (!YT_CLIPPER_DEBUG_HTML_TAG) return
		if (/yt-clipper-debug-expanded/.test(YT_CLIPPER_DEBUG_HTML_TAG.className))
			YT_CLIPPER_DEBUG_HTML_TAG.className = trim(
				YT_CLIPPER_DEBUG_HTML_TAG.className.replace(
					/yt-clipper-debug-expanded/g,
					""
				)
			)
		else
			YT_CLIPPER_DEBUG_HTML_TAG.className = trim(
				"yt-clipper-debug-expanded " + YT_CLIPPER_DEBUG_HTML_TAG.className
			)
	}
	function clearDebug(e) {
		if (e) e.stopPropagation()
		YT_CLIPPER_DEBUG_MESSAGE_DIV.innerHTML = ""
	}
	function destroy() {
		if (YT_CLIPPER_DEBUG_HIDE_BUTTON)
			YT_CLIPPER_DEBUG_HIDE_BUTTON.removeEventListener("click", changeDebugMode)
		if (YT_CLIPPER_DEBUG_EXPAND_BUTTON)
			YT_CLIPPER_DEBUG_EXPAND_BUTTON.removeEventListener(
				"click",
				expandDebugWindow
			)
		if (YT_CLIPPER_DEBUG_CLEAR_BUTTON)
			YT_CLIPPER_DEBUG_CLEAR_BUTTON.removeEventListener("click", clearDebug)
		if (YT_CLIPPER_DEBUG_DIV) {
			// YT_CLIPPER_DEBUG_DIV.removeEventListener("click", moveDebugWindow)
			window.document.body.removeChild(YT_CLIPPER_DEBUG_DIV)
		}
		if (YT_CLIPPER_DEBUG_HTML_TAG)
			YT_CLIPPER_DEBUG_HTML_TAG.className = trim(
				YT_CLIPPER_DEBUG_HTML_TAG.className.replace(
					/yt-clipper-debugmode-on|yt-clipper-debug-show-large|yt-clipper-debug-show-small/g,
					""
				)
			)
	}
	var YT_CLIPPER_DEBUG_COUNT = 0,
		YT_CLIPPER_DEBUG_TIME = new Date().getTime(),
		YT_CLIPPER_DEBUG_STOP = false,
		YT_CLIPPER_DEBUG_MODE = false,
		YT_CLIPPER_DEBUG_TO_CONSOLE = false,
		YT_CLIPPER_DEBUG_ERROR_CACHE = [],
		YT_CLIPPER_DEBUG_CACHE_MSG_INDEX = 0,
		YT_CLIPPER_DEBUG_INITIATED = false,
		YT_CLIPPER_DEBUG_BUTTONS,
		YT_CLIPPER_DEBUG_HIDE_BUTTON,
		YT_CLIPPER_DEBUG_EXPAND_BUTTON,
		YT_CLIPPER_DEBUG_CLEAR_BUTTON,
		YT_CLIPPER_DEBUG_DIV,
		YT_CLIPPER_DEBUG_MESSAGE_DIV,
		YT_CLIPPER_DEBUG_HTML_TAG = document.getElementsByTagName("html")[0]
	/** toggles debugmode on or off
	 * @param { boolean } debugMode true = on, false = off
	 * @returns { boolean } the set value of DEBUG_MODE
	 */
	function setDebugMode(debugMode) {
		if (debugMode === true) {
			if (!YT_CLIPPER_DEBUG_INITIATED) init()
			YT_CLIPPER_DEBUG_MODE = debugMode
			while (YT_CLIPPER_DEBUG_CACHE_MSG_INDEX-- > 0) {
				_debug.apply(
					null,
					YT_CLIPPER_DEBUG_ERROR_CACHE[YT_CLIPPER_DEBUG_CACHE_MSG_INDEX]
				)
			}
			YT_CLIPPER_DEBUG_ERROR_CACHE = []
		} else if (debugMode === false) {
			destroy()
			YT_CLIPPER_DEBUG_INITIATED = false
			YT_CLIPPER_DEBUG_MODE = debugMode
		} else {
			YT_CLIPPER_DEBUG_MODE = true
			YT_CLIPPER_DEBUG_UI.debug(
				debugMode,
				"Error: Cannot set DebugMode to",
				true
			)
		}
		return YT_CLIPPER_DEBUG_MODE
	}
	YT_CLIPPER_DEBUG_UI.setDebugMode = setDebugMode
	/** toggles debugging to the console on or off
	 * @param { boolean } debugMode true = on, false = off
	 * @returns { boolean } the set value of DEBUG_TO_CONSOLE
	 */
	function setDebugToConsole(debugMode) {
		if (debugMode === true) {
			if (!YT_CLIPPER_DEBUG_INITIATED) init()
			YT_CLIPPER_DEBUG_TO_CONSOLE = debugMode
			while (YT_CLIPPER_DEBUG_CACHE_MSG_INDEX-- > 0) {
				_debug.apply(
					null,
					YT_CLIPPER_DEBUG_ERROR_CACHE[YT_CLIPPER_DEBUG_CACHE_MSG_INDEX]
				)
			}
			YT_CLIPPER_DEBUG_ERROR_CACHE = []
		} else if (debugMode === false) {
			YT_CLIPPER_DEBUG_TO_CONSOLE = debugMode
			if (YT_CLIPPER_DEBUG_MODE === false) {
				destroy()
				YT_CLIPPER_DEBUG_INITIATED = false
			}
		} else {
			YT_CLIPPER_DEBUG_TO_CONSOLE = true
			YT_CLIPPER_DEBUG_UI.debug(
				debugMode,
				"Error: Cannot set DebugToConsole to",
				true
			)
		}
		return YT_CLIPPER_DEBUG_TO_CONSOLE
	}
	YT_CLIPPER_DEBUG_UI.setDebugToConsole = setDebugToConsole
	/** cache a debug message to be displayed later, if and when debugmode is turned on
	 * @param { any } code the item to inspect, can be of any type
	 * @param { string } [description] a name or description of the item being inspected
	 * @param { boolean } [severity] whether or not this is an error message
	 * @returns { void }
	 */
	function cacheMsg(code, description, severity) {
		if (YT_CLIPPER_DEBUG_MODE === true)
			YT_CLIPPER_DEBUG_UI.debug(code, description, severity)
		else {
			YT_CLIPPER_DEBUG_ERROR_CACHE[YT_CLIPPER_DEBUG_CACHE_MSG_INDEX] = [
				timeStamp(new Date()),
				code,
				description,
				severity,
			]
			YT_CLIPPER_DEBUG_CACHE_MSG_INDEX++
		}
	}
	YT_CLIPPER_DEBUG_UI.cacheMsg = cacheMsg
	/** display the contents of a variable, object, number, string, array, function etc., on screen and/or to the console
	 * @param { any } code the item to inspect, can be of any type
	 * @param { string } [description] a name or description of the item being inspected
	 * @param { boolean } [severity] whether or not this is an error message
	 * @returns { void }
	 */
	function debug(code, description, severity) {
		if (!YT_CLIPPER_DEBUG_INITIATED) return
		var d = new Date()
		if (
			YT_CLIPPER_DEBUG_STOP === true &&
			d.getTime() - YT_CLIPPER_DEBUG_TIME > 5000
		) {
			YT_CLIPPER_DEBUG_COUNT = 0
			YT_CLIPPER_DEBUG_STOP = false
		}
		if (
			YT_CLIPPER_DEBUG_STOP === false &&
			YT_CLIPPER_DEBUG_COUNT > 250 &&
			d.getTime() < YT_CLIPPER_DEBUG_TIME + 1000
		) {
			var debugmessage = "<br />--TOO MANY MESSAGES LOGGED--<br /><br />"
			debugmessage += YT_CLIPPER_DEBUG_MESSAGE_DIV.innerHTML
			YT_CLIPPER_DEBUG_MESSAGE_DIV.innerHTML = debugmessage
			debugmessage = null
			YT_CLIPPER_DEBUG_STOP = true
		}
		if (YT_CLIPPER_DEBUG_STOP === false) {
			_debug(timeStamp(d), code, description, severity)
		}
		d = null
	}
	YT_CLIPPER_DEBUG_UI.debug = debug
})(YT_CLIPPER_DEBUG_UI || (YT_CLIPPER_DEBUG_UI = {}))
//# sourceMappingURL=debugmode.js.map
