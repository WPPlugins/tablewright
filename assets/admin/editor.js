/* Tablewright visual editor. Vanilla JS, no build step.
 * Rendering mirrors includes/class-tablewright-render.php so the canvas is WYSIWYG. */
(function () {
	'use strict';

	var T = window.TABLEWRIGHT_EDITOR;
	var root = document.getElementById('twr-app');

	/* Add-ons (Tablewright Pro) call TablewrightEditor.register(fn); fn(api) runs before the first render. */
	var X = window.TablewrightEditor = window.TablewrightEditor || {};
	X.ext = X.ext || [];
	X.register = function (fn) { X.ext.push(fn); };

	if (!T || !root || !T.data) return;

	/* Extension points. */
	var HK = {
		cellTypes: [],        // { id, label, panel(body, ctx), render(cell) => html, replacesText }
		iconSets: [{ id: 'lucide', label: 'Outline', url: T.iconsUrl }],
		toolbar: [],          // { icon, label, run() }
		stylesPanel: [],      // fn(groupBody) – after the style gallery
		behaviourPanel: [],   // fn(groupBody) – inside "Visitor tools"
		layoutOptions: {},    // layoutId: fn(body, device)
		tabletPanel: null,    // fn(groupBody) – the tablet layout controls (added by an add-on)
		tabletLayout: function () { return ''; }, // fn(settings) => the layout tablets use
		icons: {}             // extra toolbar icon paths
	};
	function cellType(id) { for (var i = 0; i < HK.cellTypes.length; i++) if (HK.cellTypes[i].id === id) return HK.cellTypes[i]; return null; }

	/* ================================================================== */
	/* Utilities                                                           */
	/* ================================================================== */

	function h(tag, attrs) {
		var el = document.createElement(tag);
		if (attrs) {
			Object.keys(attrs).forEach(function (k) {
				var v = attrs[k];
				if (v === null || v === undefined || v === false) return;
				if (k === 'class') el.className = v;
				else if (k === 'text') el.textContent = v;
				else if (k === 'html') el.innerHTML = v;
				else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
				else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
				else if (k === 'value') el.value = v;
				else el.setAttribute(k, v === true ? '' : v);
			});
		}
		for (var i = 2; i < arguments.length; i++) {
			var c = arguments[i];
			if (c === null || c === undefined || c === false) continue;
			(Array.isArray(c) ? c : [c]).forEach(function (x) {
				if (x === null || x === undefined || x === false) return;
				el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
			});
		}
		return el;
	}
	function clone(o) { return JSON.parse(JSON.stringify(o)); }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function obj(o) { return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
	function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
	function stripTags(html) { var d = document.createElement('div'); d.innerHTML = html || ''; return (d.textContent || '').trim(); }
	function post(action, fields) {
		var fd = new FormData();
		fd.append('action', action);
		fd.append('_ajax_nonce', T.nonce);
		Object.keys(fields || {}).forEach(function (k) { fd.append(k, fields[k]); });
		return fetch(T.ajax, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function (r) { return r.json(); });
	}
	var store = {
		get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
		set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
	};
	var toastTimer;
	function toast(msg, isError) {
		var t = document.querySelector('.twr-toast') || document.body.appendChild(h('div', { class: 'twr-toast', role: 'status' }));
		t.textContent = msg;
		t.classList.toggle('is-error', !!isError);
		t.classList.add('is-on');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
	}

	/* ================================================================== */
	/* State & history                                                     */
	/* ================================================================== */

	function prepare(d) {
		d = clone(d);
		d.settings = Object.assign({}, T.defaults, obj(d.settings));
		d.cells = d.cells.map(function (row) { return row.map(function (c) { c = obj(c); if (c.s) c.s = obj(c.s); return c; }); });
		d.rows = (d.rows || []).map(function (r) { return { s: obj(r && r.s), h: (r && r.h) || 0 }; });
		d.cols = (d.cols || []).map(function (c) { return { s: obj(c && c.s), w: (c && c.w) || 0 }; });
		while (d.rows.length < d.cells.length) d.rows.push({ s: {}, h: 0 });
		while (d.cols.length < d.cells[0].length) d.cols.push({ s: {}, w: 0 });
		return d;
	}

	var S = {
		data: prepare(T.data),
		title: T.title || '',
		sel: { kind: 'cells', r1: 0, c1: 0, r2: 0, c2: 0 },
		tab: 'content',
		lastTab: null,
		dirty: false,
		editing: null,
		device: 'desktop',
		presets: (T.presets || []).slice()
	};
	function D() { return S.data; }
	function nR() { return S.data.cells.length; }
	function nC() { return S.data.cells[0].length; }

	var hist = { stack: [JSON.stringify(S.data)], i: 0 };
	var softTimer = null;
	function pushHistory() {
		clearTimeout(softTimer);
		var snap = JSON.stringify(S.data);
		if (snap === hist.stack[hist.i]) return;
		hist.stack = hist.stack.slice(0, hist.i + 1);
		hist.stack.push(snap);
		if (hist.stack.length > 150) hist.stack.shift();
		hist.i = hist.stack.length - 1;
		updateUndo();
	}
	/* soft: typing/slider drags — merged into one undo step. */
	function changed(opts) {
		opts = opts || {};
		markDirty(true);
		renderCanvas();
		clearTimeout(softTimer);
		if (opts.soft) softTimer = setTimeout(pushHistory, 500);
		else pushHistory();
		if (opts.inspector) renderInspector();
		if (S.device !== 'desktop') schedulePreview();
	}
	function undo() { pushHistory(); if (hist.i > 0) { hist.i--; restore(); } }
	function redo() { if (hist.i < hist.stack.length - 1) { hist.i++; restore(); } }
	function restore() {
		S.data = JSON.parse(hist.stack[hist.i]);
		clampSel();
		markDirty(true);
		Fonts.useAllInData();
		renderAll();
	}

	/* ================================================================== */
	/* Fonts                                                               */
	/* ================================================================== */

	var SYS_STACKS = {
		'System UI': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'Arial': 'Arial, Helvetica, sans-serif',
		'Helvetica': 'Helvetica, Arial, sans-serif', 'Georgia': 'Georgia, serif', 'Times New Roman': '"Times New Roman", Times, serif',
		'Verdana': 'Verdana, sans-serif', 'Tahoma': 'Tahoma, sans-serif', 'Trebuchet MS': '"Trebuchet MS", sans-serif', 'Courier New': '"Courier New", monospace'
	};
	var Fonts = {
		list: [], index: {}, loaded: {}, previewed: {},
		load: function () {
			return fetch(T.fontsUrl).then(function (r) { return r.json(); }).then(function (rows) {
				Fonts.list = rows;
				rows.forEach(function (r) { Fonts.index[r[0]] = r; });
			}).catch(function () { toast('The Google Fonts list could not be loaded.', true); });
		},
		isSystem: function (f) { return !!SYS_STACKS[f]; },
		stack: function (f) {
			if (SYS_STACKS[f]) return SYS_STACKS[f];
			var m = Fonts.index[f], fb = 'sans-serif';
			if (m) fb = { r: 'serif', m: 'monospace', h: 'cursive' }[m[1]] || 'sans-serif';
			return '"' + f + '", ' + fb;
		},
		weights: function (f) {
			var m = Fonts.index[f];
			if (m && m[2]) return m[2].split(',');
			return ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
		},
		/* Whole family, for the canvas. */
		use: function (f) {
			if (!f || Fonts.isSystem(f) || Fonts.loaded[f] || !Fonts.index[f]) return;
			Fonts.loaded[f] = 1;
			var m = Fonts.index[f], w = m[2] ? m[2].split(',') : [];
			var spec = '';
			if (w.length > 1) {
				spec = m[3]
					? ':ital,wght@' + [0, 1].map(function (i) { return w.map(function (x) { return i + ',' + x; }).join(';'); }).join(';')
					: ':wght@' + w.join(';');
			}
			document.head.appendChild(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + spec + '&display=swap' }));
		},
		/* Tiny subset that only draws the font's own name in the picker. */
		preview: function (f) {
			if (!f || Fonts.isSystem(f) || Fonts.previewed[f] || Fonts.loaded[f]) return;
			Fonts.previewed[f] = 1;
			document.head.appendChild(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + '&text=' + encodeURIComponent(f) + '&display=swap' }));
		},
		useAllInData: function () {
			var d = S.data, s = d.settings;
			Fonts.use(s.ff); Fonts.use(s.h_ff);
			d.rows.concat(d.cols).forEach(function (x) { Fonts.use(x.s.ff); });
			d.cells.forEach(function (row) { row.forEach(function (c) { if (c.s) Fonts.use(c.s.ff); }); });
		}
	};

	/* ================================================================== */
	/* Rendering (mirror of class-tablewright-render.php)                          */
	/* ================================================================== */

	function styleToCss(st) {
		st = obj(st);
		var css = '';
		var map = { bg: 'background-color', color: 'color', fw: 'font-weight', fst: 'font-style', tt: 'text-transform', tdec: 'text-decoration', ta: 'text-align', va: 'vertical-align', ws: 'white-space' };
		Object.keys(map).forEach(function (k) { if (st[k] !== undefined && st[k] !== '') css += map[k] + ':' + st[k] + ';'; });
		if (st.ff) css += 'font-family:' + Fonts.stack(st.ff) + ';';
		if (st.fs) css += 'font-size:' + parseInt(st.fs, 10) + 'px;';
		if (st.lh !== undefined && st.lh !== '') css += 'line-height:' + parseFloat(st.lh) + ';';
		if (st.ls !== undefined && st.ls !== '') css += 'letter-spacing:' + parseFloat(st.ls) + 'px;';
		[['pt', 'padding-top'], ['pr', 'padding-right'], ['pb', 'padding-bottom'], ['pl', 'padding-left']].forEach(function (p) {
			if (st[p[0]] !== undefined && st[p[0]] !== '') css += p[1] + ':' + parseInt(st[p[0]], 10) + 'px;';
		});
		if (st.bs || st.bc || (st.bw !== undefined && st.bw !== '')) {
			var bw = st.bw !== undefined && st.bw !== '' ? parseInt(st.bw, 10) : 1;
			css += 'border:' + bw + 'px ' + (st.bs || 'solid') + ' ' + (st.bc || 'var(--twr-bc)') + ';';
		}
		return css;
	}

	function tableCss(uid, d) {
		var s = d.settings, sel = '#' + uid;
		var v = {
			'--twr-ff': s.ff ? Fonts.stack(s.ff) : 'inherit',
			'--twr-hff': s.h_ff ? Fonts.stack(s.h_ff) : 'var(--twr-ff)',
			'--twr-fs': s.fs + 'px', '--twr-lh': s.lh,
			'--twr-c': s.color || 'inherit', '--twr-bg': s.bg || 'transparent',
			'--twr-hbg': s.h_bg || 'transparent', '--twr-hc': s.h_color || 'inherit', '--twr-hfw': s.h_fw,
			'--twr-hfs': s.h_fs ? s.h_fs + 'px' : 'inherit', '--twr-htt': s.h_tt,
			'--twr-fbg': s.f_bg || 'transparent', '--twr-fc': s.f_color || 'inherit',
			'--twr-stripe': s.stripe_bg || 'transparent', '--twr-hover': s.hover_bg || 'transparent',
			'--twr-bc': s.bc || 'transparent', '--twr-bw': s.bw + 'px', '--twr-r': s.radius + 'px',
			'--twr-pv': s.pv + 'px', '--twr-ph': s.ph + 'px', '--twr-ta': s.ta, '--twr-va': s.va,
			'--twr-btn-bg': s.btn_bg || '#1f6feb', '--twr-btn-c': s.btn_color || '#fff', '--twr-btn-r': s.btn_radius + 'px'
		};
		var css = sel + '{';
		Object.keys(v).forEach(function (k) { css += k + ':' + v[k] + ';'; });
		if (s.max_w) css += 'max-width:' + parseInt(s.max_w, 10) + 'px;';
		css += '}';
		d.cols.forEach(function (col, c) {
			if (col.w) css += sel + ' .twr-col-' + c + '{width:' + parseInt(col.w, 10) + 'px}';
			var r = styleToCss(col.s);
			if (r) css += sel + ' .twr-table .twr-c-' + c + '{' + r + '}';
		});
		d.rows.forEach(function (row, i) {
			if (row.h) css += sel + ' .twr-tr-' + i + '{height:' + parseInt(row.h, 10) + 'px}';
			var r = styleToCss(row.s);
			if (r) css += sel + ' .twr-table .twr-cell.twr-r-' + i + '{' + r + '}';
		});
		d.cells.forEach(function (row, r) {
			row.forEach(function (cell, c) {
				if (!cell.m && cell.s) {
					var rule = styleToCss(cell.s), k = '.twr-x-' + r + '-' + c;
					if (rule) css += sel + ' .twr-table .twr-cell' + k + k + '{' + rule + '}';
				}
			});
		});
		return css;
	}

	function iconHtml(ic) {
		var st = 'font-size:' + (parseInt(ic.size, 10) || 18) + 'px;' + (ic.color ? 'color:' + ic.color + ';' : '');
		return '<span class="twr-ico" style="' + esc(st) + '">' + String(ic.svg).replace(/<svg\b/, '<svg aria-hidden="true" focusable="false"') + '</span>';
	}

	/* Mirrors Tablewright_Render::text_with_icon(). */
	function textWithIcon(cell, wrap) {
		var v = cell.v || '', ic = cell.ic && cell.ic.svg ? cell.ic : null;
		if (!ic) return v;
		var pos = ic.pos || 'before', icn = iconHtml(ic);
		var label = v ? '<span class="twr-tx">' + v + '</span>' : '';
		if (pos === 'only') label = v ? '<span class="twr-sr">' + esc(stripTags(v)) + '</span>' : '';
		var inner = pos === 'after' ? label + icn : icn + label;
		return wrap === false ? inner : '<span class="twr-cv twr-cv--' + pos + '">' + inner + '</span>';
	}

	function cellHtml(cell) {
		var t = cell.t || 'text';
		if (t !== 'text') {
			var ct = cellType(t);
			if (ct && ct.render) return ct.render(cell);
		}
		var inner = textWithIcon(cell);
		if (cell.url) inner = '<a class="twr-link" href="' + esc(cell.url) + '">' + inner + '</a>';
		return inner;
	}

	/* ================================================================== */
	/* Grid model operations                                               */
	/* ================================================================== */

	function blankCell() { return { t: 'text', v: '' }; }

	function normalize() {
		var cells = D().cells, nr = cells.length, nc = cells[0].length, cov = {};
		cells.forEach(function (row) { row.forEach(function (c) { delete c.m; }); });
		for (var r = 0; r < nr; r++) {
			for (var c = 0; c < nc; c++) {
				if (cov[r + ',' + c]) { cells[r][c] = { t: 'text', v: '', m: 1 }; continue; }
				var cell = cells[r][c];
				var cs = Math.max(1, Math.min(cell.cs || 1, nc - c));
				var rs = Math.max(1, Math.min(cell.rs || 1, nr - r));
				for (var k = 1; k < cs; k++) if (cov[r + ',' + (c + k)]) { cs = k; break; }
				delete cell.cs; delete cell.rs;
				if (cs > 1) cell.cs = cs;
				if (rs > 1) cell.rs = rs;
				for (var rr = 0; rr < rs; rr++) for (var cc = 0; cc < cs; cc++) if (rr || cc) cov[(r + rr) + ',' + (c + cc)] = 1;
			}
		}
	}

	function masterOf(r, c) {
		var cells = D().cells;
		for (var rr = r; rr >= 0; rr--) {
			for (var cc = c; cc >= 0; cc--) {
				var x = cells[rr][cc];
				if (x.m) continue;
				if (rr + (x.rs || 1) > r && cc + (x.cs || 1) > c) return [rr, cc];
			}
		}
		return [r, c];
	}

	function rect() {
		var s = S.sel;
		var R = { top: Math.min(s.r1, s.r2), bottom: Math.max(s.r1, s.r2), left: Math.min(s.c1, s.c2), right: Math.max(s.c1, s.c2) };
		if (s.kind === 'row') { R.left = 0; R.right = nC() - 1; }
		if (s.kind === 'col') { R.top = 0; R.bottom = nR() - 1; }
		return R;
	}

	/* Grow a rect until it fully contains every merged cell it touches. */
	function expandRect(R) {
		var grew = true, cells = D().cells;
		while (grew) {
			grew = false;
			for (var r = R.top; r <= R.bottom; r++) {
				for (var c = R.left; c <= R.right; c++) {
					var m = masterOf(r, c), x = cells[m[0]][m[1]];
					var b = m[0] + (x.rs || 1) - 1, rt = m[1] + (x.cs || 1) - 1;
					if (m[0] < R.top) { R.top = m[0]; grew = true; }
					if (m[1] < R.left) { R.left = m[1]; grew = true; }
					if (b > R.bottom) { R.bottom = b; grew = true; }
					if (rt > R.right) { R.right = rt; grew = true; }
				}
			}
		}
		return R;
	}

	function selectedMasters() {
		var R = rect(), seen = {}, out = [];
		for (var r = R.top; r <= R.bottom; r++) for (var c = R.left; c <= R.right; c++) {
			var m = masterOf(r, c), k = m.join(',');
			if (!seen[k]) { seen[k] = 1; out.push(D().cells[m[0]][m[1]]); }
		}
		return out;
	}
	function activeCell() { var m = masterOf(S.sel.r1, S.sel.c1); return D().cells[m[0]][m[1]]; }

	function clampSel() {
		var s = S.sel, mr = nR() - 1, mc = nC() - 1;
		s.r1 = Math.min(s.r1, mr); s.r2 = Math.min(s.r2, mr);
		s.c1 = Math.min(s.c1, mc); s.c2 = Math.min(s.c2, mc);
	}

	function insertRow(at) {
		var d = D(), nc = nC();
		d.cells.forEach(function (row, r) {
			row.forEach(function (x) { if (!x.m && x.rs > 1 && r < at && r + x.rs > at) x.rs++; });
		});
		var row = [];
		for (var c = 0; c < nc; c++) row.push(blankCell());
		d.cells.splice(at, 0, row);
		d.rows.splice(at, 0, { s: {}, h: 0 });
		normalize();
	}
	function insertCol(at) {
		var d = D();
		d.cells.forEach(function (row) {
			row.forEach(function (x, c) { if (!x.m && x.cs > 1 && c < at && c + x.cs > at) x.cs++; });
		});
		d.cells.forEach(function (row) { row.splice(at, 0, blankCell()); });
		d.cols.splice(at, 0, { s: {}, w: 0 });
		normalize();
	}
	function deleteRows(from, to) {
		var d = D(), count = to - from + 1;
		if (count >= nR()) { toast('A table needs at least one row.', true); return false; }
		for (var k = 0; k < count; k++) {
			d.cells.forEach(function (row, r) {
				row.forEach(function (x, c) {
					if (x.m || !(x.rs > 1)) return;
					if (r < from && r + x.rs > from) x.rs--;
					else if (r === from) { var moved = clone(x); moved.rs = x.rs - 1; d.cells[r + 1][c] = moved; }
				});
			});
			d.cells.splice(from, 1);
			d.rows.splice(from, 1);
			normalize();
		}
		return true;
	}
	function deleteCols(from, to) {
		var d = D(), count = to - from + 1;
		if (count >= nC()) { toast('A table needs at least one column.', true); return false; }
		for (var k = 0; k < count; k++) {
			d.cells.forEach(function (row) {
				row.forEach(function (x, c) {
					if (x.m || !(x.cs > 1)) return;
					if (c < from && c + x.cs > from) x.cs--;
					else if (c === from) { var moved = clone(x); moved.cs = x.cs - 1; row[c + 1] = moved; }
				});
			});
			d.cells.forEach(function (row) { row.splice(from, 1); });
			d.cols.splice(from, 1);
			normalize();
		}
		return true;
	}
	function moveRow(from, dir) {
		var to = from + dir, d = D();
		if (to < 0 || to >= nR()) return false;
		var merged = d.cells[from].concat(d.cells[to]).some(function (x) { return x.m || x.rs > 1; });
		if (merged) { toast('Unmerge cells in these rows before moving them.', true); return false; }
		var t = d.cells[from]; d.cells[from] = d.cells[to]; d.cells[to] = t;
		t = d.rows[from]; d.rows[from] = d.rows[to]; d.rows[to] = t;
		return true;
	}
	function moveCol(from, dir) {
		var to = from + dir, d = D();
		if (to < 0 || to >= nC()) return false;
		var merged = d.cells.some(function (row) { return [row[from], row[to]].some(function (x) { return x.m || x.cs > 1; }); });
		if (merged) { toast('Unmerge cells in these columns before moving them.', true); return false; }
		d.cells.forEach(function (row) { var t = row[from]; row[from] = row[to]; row[to] = t; });
		var t = d.cols[from]; d.cols[from] = d.cols[to]; d.cols[to] = t;
		return true;
	}
	function mergeSelection() {
		var R = expandRect(rect());
		if (R.top === R.bottom && R.left === R.right) { toast('Select two or more cells to merge.', true); return; }
		var s = D().settings, nr = nR();
		var crosses = function (line) { return line > 0 && R.top < line && R.bottom >= line; };
		if (crosses(s.header_rows) || crosses(nr - s.footer_rows)) { toast("Merged cells can't cross the header or footer edge.", true); return; }
		var cells = D().cells, master = cells[R.top][R.left], parts = [];
		for (var r = R.top; r <= R.bottom; r++) for (var c = R.left; c <= R.right; c++) {
			if (r === R.top && c === R.left) continue;
			var x = cells[r][c];
			if (!x.m && x.v) parts.push(x.v);
			cells[r][c] = { t: 'text', v: '', m: 1 };
		}
		if (parts.length) master.v = [master.v].concat(parts).filter(Boolean).join(' ');
		master.cs = R.right - R.left + 1;
		master.rs = R.bottom - R.top + 1;
		normalize();
		S.sel = { kind: 'cells', r1: R.top, c1: R.left, r2: R.top, c2: R.left };
		changed({ inspector: true });
	}
	function unmergeSelection() {
		var any = false;
		selectedMasters().forEach(function (x) { if (x.cs > 1 || x.rs > 1) { delete x.cs; delete x.rs; any = true; } });
		if (!any) { toast('No merged cells in the selection.'); return; }
		normalize();
		changed({ inspector: true });
	}

	/* ================================================================== */
	/* Shell                                                               */
	/* ================================================================== */

	var els = {};
	var pickrs = [];

	var ICONS = {
		undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
		redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
		rowAbove: '<rect x="3" y="12" width="18" height="8" rx="1"/><path d="M12 3v6M9 6h6"/>',
		rowBelow: '<rect x="3" y="4" width="18" height="8" rx="1"/><path d="M12 15v6M9 18h6"/>',
		colLeft: '<rect x="12" y="3" width="8" height="18" rx="1"/><path d="M3 12h6M6 9v6"/>',
		colRight: '<rect x="4" y="3" width="8" height="18" rx="1"/><path d="M15 12h6M18 9v6"/>',
		delRow: '<rect x="3" y="8" width="18" height="8" rx="1"/><path d="m10 10 4 4M14 10l-4 4"/>',
		delCol: '<rect x="8" y="3" width="8" height="18" rx="1"/><path d="m10 10 4 4M14 10l-4 4"/>',
		merge: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M8 12h8M13 9l3 3-3 3M11 9l-3 3 3 3"/>',
		split: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14"/>',
		up: '<path d="M12 19V5M5 12l7-7 7 7"/>', down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
		left: '<path d="M19 12H5M12 19l-7-7 7-7"/>', right: '<path d="M5 12h14M12 5l7 7-7 7"/>',
		eraser: '<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/><path d="M22 21H7M5 11l9 9"/>',
		upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
		download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
		tablet: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/>',
		paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/>',
		bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
		desktop: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
		mobile: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
		back: '<path d="m12 19-7-7 7-7M19 12H5"/>',
		copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
		x: '<path d="M18 6 6 18M6 6l12 12"/>',
		alignL: '<path d="M3 6h18M3 12h12M3 18h16"/>', alignC: '<path d="M3 6h18M6 12h12M4 18h16"/>', alignR: '<path d="M3 6h18M9 12h12M5 18h16"/>', alignJ: '<path d="M3 6h18M3 12h18M3 18h18"/>',
		vTop: '<path d="M4 3h16M12 7v14M8 11l4-4 4 4"/>', vMid: '<path d="M4 12h16M12 3v5M12 16v5M9 6l3 2 3-2M9 18l3-2 3 2"/>', vBot: '<path d="M4 21h16M12 3v14M8 13l4 4 4-4"/>'
	};
	function icon(name) {
		return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || HK.icons[name] || '') + '</svg>';
	}
	function tool(name, label, fn, extra) {
		return h('button', Object.assign({ type: 'button', class: 'twr-tool', title: label, 'aria-label': label, html: icon(name), onclick: function () { commitEdit(); fn(); } }, extra || {}));
	}

	function buildShell() {
		root.innerHTML = '';
		var shortcode = '[tablewright id="' + T.id + '"]';
		els.title = h('input', { type: 'text', class: 'twr-title', value: S.title, 'aria-label': 'Table name', placeholder: 'Untitled table', oninput: function () { S.title = els.title.value; markDirty(true); } });
		els.status = h('span', { class: 'twr-status', 'aria-live': 'polite' }, 'All changes saved');
		els.save = h('button', { type: 'button', class: 'button button-primary twr-save', onclick: save }, 'Save');
		root.appendChild(h('header', { class: 'twr-top' },
			h('a', { class: 'twr-back', href: T.listUrl, title: 'All tables', 'aria-label': 'All tables', html: icon('back') }),
			els.title,
			h('button', {
				type: 'button', class: 'twr-shortcode', title: 'Copy shortcode', onclick: function () {
					if (navigator.clipboard) navigator.clipboard.writeText(shortcode).then(function () { toast('Shortcode copied'); });
				}
			}, h('code', { text: shortcode }), h('span', { html: icon('copy') })),
			h('div', { class: 'twr-top-end' }, els.status, els.save)
		));

		els.undo = tool('undo', 'Undo (Ctrl+Z)', undo);
		els.redo = tool('redo', 'Redo (Ctrl+Shift+Z)', redo);
		function sep() { return h('span', { class: 'twr-sep', 'aria-hidden': 'true' }); }
		els.csvInput = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv', hidden: true, onchange: importCsv });
		els.dev = {};
		[['desktop', 'Edit (desktop)'], ['tablet', 'Tablet preview'], ['phone', 'Phone preview']].forEach(function (d) {
			els.dev[d[0]] = tool(d[0] === 'phone' ? 'mobile' : d[0], d[1], function () { setDevice(d[0]); }, { 'aria-pressed': String(d[0] === 'desktop') });
		});
		root.appendChild(h('div', { class: 'twr-bar', role: 'toolbar', 'aria-label': 'Table tools' },
			els.undo, els.redo, sep(),
			tool('rowAbove', 'Insert row above', function () { var t = rect().top; insertRow(t); S.sel = { kind: 'cells', r1: t, c1: S.sel.c1, r2: t, c2: S.sel.c1 }; changed({ inspector: true }); }),
			tool('rowBelow', 'Insert row below', function () { var b = expandRect(rect()).bottom + 1; insertRow(b); S.sel = { kind: 'cells', r1: b, c1: S.sel.c1, r2: b, c2: S.sel.c1 }; changed({ inspector: true }); }),
			tool('colLeft', 'Insert column left', function () { var l = rect().left; insertCol(l); S.sel = { kind: 'cells', r1: S.sel.r1, c1: l, r2: S.sel.r1, c2: l }; changed({ inspector: true }); }),
			tool('colRight', 'Insert column right', function () { var r = expandRect(rect()).right + 1; insertCol(r); S.sel = { kind: 'cells', r1: S.sel.r1, c1: r, r2: S.sel.r1, c2: r }; changed({ inspector: true }); }),
			sep(),
			tool('delRow', 'Delete selected rows', function () {
				var R = rect();
				if (deleteRows(R.top, R.bottom)) { var r = Math.min(R.top, nR() - 1); S.sel = { kind: 'cells', r1: r, c1: 0, r2: r, c2: 0 }; changed({ inspector: true }); }
			}),
			tool('delCol', 'Delete selected columns', function () {
				var R = rect();
				if (deleteCols(R.left, R.right)) { var c = Math.min(R.left, nC() - 1); S.sel = { kind: 'cells', r1: 0, c1: c, r2: 0, c2: c }; changed({ inspector: true }); }
			}),
			sep(),
			tool('up', 'Move row up', function () { var r = rect().top; if (moveRow(r, -1)) { S.sel = { kind: S.sel.kind === 'row' ? 'row' : 'cells', r1: r - 1, r2: r - 1, c1: S.sel.c1, c2: S.sel.c1 }; changed(); } }),
			tool('down', 'Move row down', function () { var r = rect().top; if (moveRow(r, 1)) { S.sel = { kind: S.sel.kind === 'row' ? 'row' : 'cells', r1: r + 1, r2: r + 1, c1: S.sel.c1, c2: S.sel.c1 }; changed(); } }),
			tool('left', 'Move column left', function () { var c = rect().left; if (moveCol(c, -1)) { S.sel = { kind: S.sel.kind === 'col' ? 'col' : 'cells', r1: S.sel.r1, r2: S.sel.r1, c1: c - 1, c2: c - 1 }; changed(); } }),
			tool('right', 'Move column right', function () { var c = rect().left; if (moveCol(c, 1)) { S.sel = { kind: S.sel.kind === 'col' ? 'col' : 'cells', r1: S.sel.r1, r2: S.sel.r1, c1: c + 1, c2: c + 1 }; changed(); } }),
			sep(),
			tool('merge', 'Merge cells', mergeSelection),
			tool('split', 'Unmerge cells', unmergeSelection),
			tool('eraser', 'Clear styles from selection', clearStyles),
			sep(),
			tool('paste', 'Paste data from Excel, Sheets or CSV', function () { openPasteDialog(''); }),
			tool('upload', 'Import CSV file', function () { els.csvInput.click(); }),
			tool('download', 'Export CSV', exportCsv),
			HK.toolbar.map(function (t) { return tool(t.icon, t.label, t.run); }),
			els.csvInput,
			h('span', { class: 'twr-bar-end' }, els.dev.desktop, els.dev.tablet, els.dev.phone)
		));

		els.stage = h('div', { class: 'twr-stage' });
		els.canvas = h('div', { class: 'twr-canvas' }, els.stage);
		els.side = h('aside', { class: 'twr-side', 'aria-label': 'Inspector' });
		root.appendChild(h('div', { class: 'twr-main' }, els.canvas, els.side));
		document.body.classList.add('twr-editor-open');
		bindCanvas();
	}

	function updateUndo() {
		if (!els.undo) return;
		els.undo.disabled = hist.i <= 0 && !softTimer;
		els.redo.disabled = hist.i >= hist.stack.length - 1;
	}

	function markDirty(v) {
		S.dirty = v;
		if (!els.status) return;
		els.status.textContent = v ? 'Unsaved changes' : 'All changes saved';
		els.status.classList.toggle('is-dirty', v);
	}

	/* ================================================================== */
	/* Canvas                                                              */
	/* ================================================================== */

	var UID = 'twr-ed-prev';

	function setDevice(dev) {
		commitEdit();
		S.device = dev;
		Object.keys(els.dev).forEach(function (k) { els.dev[k].setAttribute('aria-pressed', String(k === dev)); });
		els.preview = null;
		renderCanvas();
	}

	/* Tablet and phone views are rendered by the server, exactly as visitors will see them. */
	var previewTimer = null, previewSeq = 0;
	function schedulePreview() {
		clearTimeout(previewTimer);
		previewTimer = setTimeout(loadPreview, 350);
	}
	function loadPreview() {
		if (S.device === 'desktop' || !els.preview) return;
		var seq = ++previewSeq, frame = els.preview.frame;
		els.preview.box.classList.add('is-loading');
		var fd = new FormData();
		fd.append('action', 'tablewright_preview');
		fd.append('_ajax_nonce', T.nonce);
		fd.append('data', JSON.stringify(S.data));
		fetch(T.ajax, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
			if (seq !== previewSeq || !els.preview || els.preview.frame !== frame) return;
			var y = 0;
			try { y = frame.contentWindow.scrollY; } catch (e) { /* not loaded yet */ }
			frame.onload = function () { try { frame.contentWindow.scrollTo(0, y); } catch (e) { /* ignore */ } };
			frame.srcdoc = html;
			els.preview.box.classList.remove('is-loading');
		}).catch(function () { toast('The preview could not be loaded.', true); });
	}
	function layoutName(id) {
		var lays = T.layouts || {};
		return id && lays[id] ? lays[id][0] : 'Same as desktop';
	}
	function renderPreviewShell() {
		var s = D().settings, dev = S.device;
		var w = dev === 'phone' ? 390 : 820;
		var bp = s.bp || T.breakpoint, bpt = Math.max(s.bp_t || T.breakpointT, bp + 1);
		var lay = dev === 'phone' ? s.resp : HK.tabletLayout(s);
		var name = layoutName(lay);
		if (dev === 'tablet' && (w > bpt || w <= bp)) name = 'Not a tablet width with your breakpoints (' + (bp + 1) + '–' + bpt + 'px)';
		if (dev === 'phone' && w > bp) name = 'Desktop (phone layouts start at ' + bp + 'px)';
		var frame = h('iframe', { class: 'twr-device-frame', title: dev + ' preview', style: { width: w + 'px' } });
		var box = h('div', { class: 'twr-device twr-device--' + dev },
			h('div', { class: 'twr-device-bar' },
				h('strong', { text: (dev === 'phone' ? 'Phone' : 'Tablet') + ', ' + w + 'px wide' }),
				h('span', { text: 'Layout: ' + name }),
				h('button', { type: 'button', class: 'button-link', text: 'Change', onclick: function () { S.tab = 'behaviour'; renderInspector(); var g = els.side.querySelector('[data-group="screens"]'); if (g) { g.open = true; g.scrollIntoView({ block: 'start' }); } } })
			),
			frame,
			h('p', { class: 'twr-device-note', text: 'Live preview: sorting, search, accordions and tabs work as on the site. Switch back to Edit to change cells.' })
		);
		els.stage.innerHTML = '';
		els.stage.appendChild(box);
		els.stage.classList.add('is-preview');
		els.preview = { frame: frame, box: box, key: dev + '|' + lay };
		loadPreview();
	}

	function renderCanvas() {
		if (S.device !== 'desktop') {
			var s0 = D().settings, key = S.device + '|' + (S.device === 'phone' ? s0.resp : HK.tabletLayout(s0));
			if (!els.preview || els.preview.key !== key) renderPreviewShell();
			updateUndo();
			return;
		}
		els.preview = null;
		els.stage.classList.remove('is-preview');
		var d = D(), s = d.settings, cells = d.cells, nr = nR(), nc = nC();
		var hr = Math.min(s.header_rows, nr), fr = Math.min(s.footer_rows, nr - hr);
		var R = rect(), am = masterOf(S.sel.r1, S.sel.c1);
		var labels = [];
		if (hr) for (var lc = 0; lc < nc; lc++) { var lm = masterOf(hr - 1, lc); labels[lc] = stripTags(cells[lm[0]][lm[1]].v); }

		var cls = ['twr-wrap', 'twr--b-' + s.border_mode, 'twr--align-' + s.align];
		if (s.stripe) cls.push('twr--stripe');
		if (s.hover) cls.push('twr--hover');
		if (s.shadow) cls.push('twr--shadow');
		if (s.first_col_bold) cls.push('twr--fcb');

		var html = '<style>' + tableCss(UID, d) + '</style><div id="' + UID + '" class="' + cls.join(' ') + '"><div class="twr-scroll"><table class="twr-table">';
		if (s.caption) html += '<caption class="twr-caption twr-caption--' + s.caption_pos + '">' + esc(s.caption) + '</caption>';
		html += '<colgroup>';
		for (var c0 = 0; c0 < nc; c0++) html += '<col class="twr-col-' + c0 + '">';
		html += '</colgroup>';
		[['thead', 0, hr], ['tbody', hr, nr - fr], ['tfoot', nr - fr, nr]].forEach(function (sec) {
			if (sec[1] >= sec[2]) return;
			html += '<' + sec[0] + '>';
			for (var r = sec[1]; r < sec[2]; r++) {
				html += '<tr class="twr-tr-' + r + (sec[0] === 'tbody' && (r - sec[1]) % 2 ? ' twr-alt' : '') + '">';
				cells[r].forEach(function (cell, c) {
					if (cell.m) return;
					var cs = cell.cs || 1, rs = cell.rs || 1, tag = sec[0] === 'thead' ? 'th' : 'td';
					var cc = 'twr-cell twr-c-' + c + ' twr-r-' + r + ' twr-x-' + r + '-' + c;
					if (c + cs >= nc) cc += ' twr-lc';
					if (r + rs >= nr) cc += ' twr-lr';
					if (r <= R.bottom && r + rs - 1 >= R.top && c <= R.right && c + cs - 1 >= R.left) cc += ' twr-ed-sel';
					if (r === am[0] && c === am[1]) cc += ' twr-ed-active';
					html += '<' + tag + ' class="' + cc + '" data-r="' + r + '" data-c="' + c + '"' +
						(cs > 1 ? ' colspan="' + cs + '"' : '') + (rs > 1 ? ' rowspan="' + rs + '"' : '') +
						(tag === 'td' && labels[c] ? ' data-label="' + esc(labels[c]) + '"' : '') + '>' + cellHtml(cell) + '</' + tag + '>';
				});
				html += '</tr>';
			}
			html += '</' + sec[0] + '>';
		});
		html += '</table></div></div><div class="twr-handles-c"></div><div class="twr-handles-r"></div>';

		els.stage.innerHTML = html;
		requestAnimationFrame(placeHandles);
		updateUndo();
	}

	function placeHandles() {
		var stage = els.stage, sb = stage.getBoundingClientRect();
		var hc = stage.querySelector('.twr-handles-c'), hrw = stage.querySelector('.twr-handles-r');
		if (!hc) return;
		hc.innerHTML = '';
		hrw.innerHTML = '';
		var R = rect(), s = S.sel;
		/* Column edges from un-spanned cells (col elements report 0 width in some browsers). */
		var edges = [];
		for (var c = 0; c < nC(); c++) {
			var probe = stage.querySelector('.twr-table [data-c="' + c + '"]:not([colspan])');
			if (probe) { var b = probe.getBoundingClientRect(); edges[c] = [b.left - sb.left, b.width]; }
		}
		edges.forEach(function (e, c) {
			if (!e) return;
			var on = s.kind === 'col' && c >= R.left && c <= R.right;
			hc.appendChild(h('button', { type: 'button', tabindex: '-1', class: 'twr-hc' + (on ? ' is-on' : ''), 'data-c': c, text: colName(c), title: 'Select column ' + colName(c) + ' (Shift-click to extend)', style: { left: e[0] + 'px', width: e[1] + 'px' } }));
		});
		stage.querySelectorAll('.twr-table tr[class*="twr-tr-"]').forEach(function (tr) {
			var r = parseInt((tr.className.match(/twr-tr-(\d+)/) || [])[1], 10);
			var b = tr.getBoundingClientRect();
			var on = s.kind === 'row' && r >= R.top && r <= R.bottom;
			hrw.appendChild(h('button', { type: 'button', tabindex: '-1', class: 'twr-hr' + (on ? ' is-on' : ''), 'data-r': r, text: String(r + 1), title: 'Select row ' + (r + 1) + ' (Shift-click to extend)', style: { top: (b.top - sb.top) + 'px', height: b.height + 'px' } }));
		});
	}

	var drag = null;
	function bindCanvas() {
		els.stage.addEventListener('mousedown', function (e) {
			var hc = e.target.closest('.twr-hc'), hr = e.target.closest('.twr-hr');
			if (hc || hr) {
				e.preventDefault();
				commitEdit();
				if (hc) {
					var c = +hc.dataset.c;
					if (e.shiftKey && S.sel.kind === 'col') S.sel.c2 = c; else S.sel = { kind: 'col', r1: 0, r2: nR() - 1, c1: c, c2: c };
					drag = { kind: 'col' };
				} else {
					var r = +hr.dataset.r;
					if (e.shiftKey && S.sel.kind === 'row') S.sel.r2 = r; else S.sel = { kind: 'row', r1: r, r2: r, c1: 0, c2: nC() - 1 };
					drag = { kind: 'row' };
				}
				if (S.tab === 'content') S.tab = 'style';
				selectionChanged();
				return;
			}
			var td = e.target.closest('td[data-r],th[data-r]');
			if (!td) return;
			if (S.editing && S.editing.td === td) return;
			e.preventDefault();
			var rr = +td.dataset.r, cc = +td.dataset.c;
			if (e.detail >= 2 && !e.shiftKey) { startEdit(td); return; }
			commitEdit();
			if (e.shiftKey) { S.sel.kind = 'cells'; S.sel.r2 = rr; S.sel.c2 = cc; }
			else S.sel = { kind: 'cells', r1: rr, c1: cc, r2: rr, c2: cc };
			drag = { kind: 'cells' };
			selectionChanged(true);
			root.focus({ preventScroll: true });
		});
		els.stage.addEventListener('mouseover', function (e) {
			if (!drag) return;
			if (drag.kind === 'cells') {
				var td = e.target.closest('td[data-r],th[data-r]');
				if (!td) return;
				var r = +td.dataset.r, c = +td.dataset.c;
				if (r !== S.sel.r2 || c !== S.sel.c2) { S.sel.r2 = r; S.sel.c2 = c; drag.moved = true; selectionChanged(true); }
			} else if (drag.kind === 'col') {
				var hc = e.target.closest('.twr-hc');
				if (hc && +hc.dataset.c !== S.sel.c2) { S.sel.c2 = +hc.dataset.c; selectionChanged(true); }
			} else if (drag.kind === 'row') {
				var hr = e.target.closest('.twr-hr');
				if (hr && +hr.dataset.r !== S.sel.r2) { S.sel.r2 = +hr.dataset.r; selectionChanged(true); }
			}
		});
		document.addEventListener('mouseup', function () { if (drag) { drag = null; renderInspector(); } });
		els.stage.addEventListener('click', function (e) { if (e.target.closest('a')) e.preventDefault(); });
		window.addEventListener('resize', function () { requestAnimationFrame(placeHandles); });
	}

	function selectionChanged(skipInspector) {
		renderCanvas();
		if (!skipInspector) renderInspector();
	}

	/* ---------- Inline editing ---------- */

	function cleanHtml(html) {
		var box = document.createElement('div');
		box.innerHTML = String(html)
			.replace(/<div><br\s*\/?><\/div>/gi, '<br>').replace(/<\/div>\s*<div>/gi, '<br>').replace(/<div>/gi, '<br>').replace(/<\/div>/gi, '')
			.replace(/<\/p>\s*<p>/gi, '<br>').replace(/<\/?p>/gi, '');
		var allowed = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, BR: 1, A: 1, SUP: 1, SUB: 1, SMALL: 1, MARK: 1, CODE: 1 };
		(function walk(node) {
			Array.prototype.slice.call(node.childNodes).forEach(function (n) {
				if (n.nodeType === 1) {
					walk(n);
					if (!allowed[n.tagName]) {
						while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n);
						n.parentNode.removeChild(n);
					} else {
						Array.prototype.slice.call(n.attributes).forEach(function (a) {
							if (!(n.tagName === 'A' && /^(href|target|rel)$/.test(a.name))) n.removeAttribute(a.name);
						});
					}
				} else if (n.nodeType !== 3) n.parentNode.removeChild(n);
			});
		})(box);
		return box.innerHTML.replace(/^(<br>)+|(<br>)+$/gi, '').replace(/&nbsp;/g, ' ').trim();
	}

	function startEdit(td, initialText) {
		var r = +td.dataset.r, c = +td.dataset.c, cell = D().cells[r][c];
		commitEdit();
		S.sel = { kind: 'cells', r1: r, c1: c, r2: r, c2: c };
		if (cell.t === 'image') { S.tab = 'content'; selectionChanged(); return; }
		renderCanvas();
		td = els.stage.querySelector('[data-r="' + r + '"][data-c="' + c + '"]');
		var ed = h('div', { class: 'twr-ed-edit', contenteditable: 'true', spellcheck: 'true', role: 'textbox', 'aria-label': 'Cell ' + colName(c) + (r + 1) });
		ed.innerHTML = initialText !== undefined ? esc(initialText) : (cell.v || '');
		td.innerHTML = '';
		if (cell.t === 'button') { var wrapB = h('span', { class: 'twr-btn twr-btn--' + (obj(cell.b).size || 'md') }); wrapB.appendChild(ed); td.appendChild(wrapB); }
		else td.appendChild(ed);
		td.classList.add('twr-ed-editing');
		S.editing = { td: td, r: r, c: c, el: ed, orig: cell.v || '' };
		ed.focus();
		var range = document.createRange();
		range.selectNodeContents(ed);
		range.collapse(false);
		var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
		ed.addEventListener('keydown', function (e) {
			if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(); moveSel(1, 0); }
			else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
			else if (e.key === 'Tab') { e.preventDefault(); commitEdit(); moveSel(0, e.shiftKey ? -1 : 1); }
			e.stopPropagation();
		});
		ed.addEventListener('paste', function (e) {
			e.preventDefault();
			document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
		});
		ed.addEventListener('blur', function () { setTimeout(function () { if (S.editing && S.editing.el === ed) commitEdit(); }, 0); });
	}
	function commitEdit() {
		if (!S.editing) return;
		var e = S.editing;
		S.editing = null;
		var v = cleanHtml(e.el.innerHTML);
		var cell = D().cells[e.r] && D().cells[e.r][e.c];
		if (cell && v !== e.orig) { cell.v = v; changed({ inspector: S.tab === 'content' }); }
		else renderCanvas();
	}
	function cancelEdit() { S.editing = null; renderCanvas(); }

	function moveSel(dr, dc) {
		var m = masterOf(S.sel.r1, S.sel.c1), x = D().cells[m[0]][m[1]];
		var r = dr > 0 ? m[0] + (x.rs || 1) : dr < 0 ? m[0] - 1 : m[0];
		var c = dc > 0 ? m[1] + (x.cs || 1) : dc < 0 ? m[1] - 1 : m[1];
		r = Math.max(0, Math.min(nR() - 1, r));
		c = Math.max(0, Math.min(nC() - 1, c));
		var t = masterOf(r, c);
		S.sel = { kind: 'cells', r1: t[0], c1: t[1], r2: t[0], c2: t[1] };
		selectionChanged();
		var td = activeTd();
		if (td) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}
	function activeTd() {
		var m = masterOf(S.sel.r1, S.sel.c1);
		return els.stage.querySelector('[data-r="' + m[0] + '"][data-c="' + m[1] + '"]');
	}

	/* ---------- Keyboard & clipboard ---------- */

	function inUiField(t) { return t && t.closest && t.closest('input,textarea,select,[contenteditable],.pcr-app,.twr-modal,.twr-font-pop'); }

	function bindKeys() {
		root.tabIndex = -1;
		document.addEventListener('keydown', function (e) {
			var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
			if (mod && k === 's') { e.preventDefault(); commitEdit(); save(); return; }
			if (inUiField(e.target) || S.editing) return;
			if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
			if (mod && k === 'y') { e.preventDefault(); redo(); return; }
			if (!(e.target === document.body || e.target === root || (e.target.closest && e.target.closest('.twr-canvas')))) return;
			if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1, 0); }
			else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1, 0); }
			else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); moveSel(0, 1); }
			else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); moveSel(0, -1); }
			else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); var td = activeTd(); if (td) startEdit(td); }
			else if (e.key === 'Delete' || e.key === 'Backspace') {
				e.preventDefault();
				selectedMasters().forEach(function (x) { x.v = ''; });
				changed({ inspector: true });
			} else if (e.key.length === 1 && !mod && !e.altKey) {
				var td2 = activeTd();
				if (td2 && activeCell().t !== 'image') { e.preventDefault(); startEdit(td2, e.key); }
			}
		});
		document.addEventListener('copy', function (e) {
			if (S.editing || inUiField(e.target) || String(window.getSelection())) return;
			var R = rect(), lines = [];
			for (var r = R.top; r <= R.bottom; r++) {
				var cols = [];
				for (var c = R.left; c <= R.right; c++) { var x = D().cells[r][c]; cols.push(x.m ? '' : stripTags(x.v).replace(/[\t\n]/g, ' ')); }
				lines.push(cols.join('\t'));
			}
			e.clipboardData.setData('text/plain', lines.join('\n'));
			e.preventDefault();
			toast('Copied ' + (R.bottom - R.top + 1) + ' × ' + (R.right - R.left + 1) + ' cells');
		});
		document.addEventListener('paste', function (e) {
			if (S.editing || inUiField(e.target)) return;
			var text = (e.clipboardData || window.clipboardData).getData('text/plain');
			if (!text) return;
			e.preventDefault();
			var rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(function (l) { return l.split('\t'); });
			var R = rect();
			var needR = Math.min(2000, R.top + rows.length), needC = Math.min(60, R.left + Math.max.apply(null, rows.map(function (r) { return r.length; })));
			while (nR() < needR) insertRow(nR());
			while (nC() < needC) insertCol(nC());
			rows.forEach(function (row, i) {
				row.forEach(function (val, j) {
					var rr = R.top + i, cc = R.left + j;
					if (rr >= nR() || cc >= nC()) return;
					var x = D().cells[rr][cc];
					if (!x.m) x.v = esc(val.trim());
				});
			});
			changed({ inspector: true });
			toast('Pasted ' + rows.length + (rows.length === 1 ? ' row' : ' rows'));
		});
		window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
	}

	/* ================================================================== */
	/* Controls                                                            */
	/* ================================================================== */

	function field(label, control) {
		return h('div', { class: 'twr-field' }, h('span', { class: 'twr-label' }, label), control);
	}
	var groupState = store.get('twr_groups', {});
	function group(title, openDefault, id) {
		var key = S.tab + ':' + title;
		var open = groupState[key] !== undefined ? groupState[key] : openDefault !== false;
		var body = h('div', { class: 'twr-group-body' });
		var det = h('details', { class: 'twr-group', open: open ? true : null, 'data-group': id || null }, h('summary', {}, title), body);
		det.addEventListener('toggle', function () { groupState[key] = det.open; store.set('twr_groups', groupState); });
		det.body = body;
		return det;
	}

	function numberControl(value, onChange, opts) {
		opts = opts || {};
		var empty = value === '' || value === undefined || value === null;
		var wrap = h('div', { class: 'twr-num' });
		var range = opts.range ? h('input', { type: 'range', min: opts.min || 0, max: opts.max || 100, step: opts.step || 1, value: empty ? (parseFloat(opts.placeholder) || opts.min || 0) : value, 'aria-hidden': 'true', tabindex: '-1' }) : null;
		var input = h('input', { type: 'number', min: opts.min, max: opts.max, step: opts.step || 1, value: empty ? '' : value, placeholder: opts.placeholder !== undefined ? opts.placeholder : '' });
		if (opts.label) input.setAttribute('aria-label', opts.label);
		function emit(v, src) {
			if (src !== input) input.value = v;
			if (range && src !== range && v !== '') range.value = v;
			onChange(v === '' ? '' : (opts.step && opts.step < 1 ? parseFloat(v) : parseInt(v, 10)));
		}
		if (range) range.addEventListener('input', function () { emit(range.value, range); });
		input.addEventListener('input', function () { emit(input.value, input); });
		if (range) wrap.appendChild(range);
		wrap.appendChild(input);
		if (opts.unit) wrap.appendChild(h('span', { class: 'twr-unit', text: opts.unit }));
		return wrap;
	}

	function selectControl(value, options, onChange) {
		var sel = h('select', { onchange: function () { onChange(sel.value); } });
		options.forEach(function (o) { sel.appendChild(h('option', { value: o[0], selected: String(value) === String(o[0]) ? true : null }, o[1])); });
		return sel;
	}

	/* options: [value, text, title, iconName, deselectable] */
	function segmented(value, options, onChange, label) {
		var wrap = h('div', { class: 'twr-seg', role: 'radiogroup', 'aria-label': label || '' });
		options.forEach(function (o) {
			wrap.appendChild(h('button', {
				type: 'button', role: 'radio', 'aria-checked': String(String(value) === String(o[0])), title: o[2] || o[1], 'aria-label': o[2] || o[1],
				html: o[3] ? icon(o[3]) : esc(o[1]),
				onclick: function () {
					var next = String(value) === String(o[0]) && o[4] ? '' : o[0];
					value = next;
					wrap.querySelectorAll('button').forEach(function (x, i) { x.setAttribute('aria-checked', String(String(options[i][0]) === String(next))); });
					onChange(next);
				}
			}));
		});
		return wrap;
	}

	function toggle(value, onChange, label) {
		var input = h('input', { type: 'checkbox', checked: value ? true : null, onchange: function () { onChange(input.checked ? 1 : 0); } });
		return h('label', { class: 'twr-toggle' }, input, h('span', { class: 'twr-toggle-ui', 'aria-hidden': 'true' }), h('span', {}, label));
	}

	/* "Pro" marker on locked options. inline=true for use inside another button. */
	function proBadge(inline) {
		if (inline) return h('span', { class: 'twr-badge', text: 'Pro' });
		return h('a', { class: 'twr-badge', href: T.proUrl, target: '_blank', rel: 'noopener', title: 'Available in Tablewright Pro', text: 'Pro' });
	}
	function lockedRow(label) {
		return h('div', { class: 'twr-locked' }, h('span', { text: label }), proBadge());
	}

	/* ---------- Colour picker ---------- */

	function rememberColor(c) {
		if (!c || c === 'transparent') return;
		var list = store.get('twr_recent_colors', []).filter(function (x) { return x !== c; });
		list.unshift(c);
		store.set('twr_recent_colors', list.slice(0, 14));
	}
	function paletteColors() {
		var s = D().settings;
		var all = store.get('twr_recent_colors', []).concat([s.color, s.bg, s.h_bg, s.h_color, s.stripe_bg, s.bc, s.btn_bg], ['#ffffff', '#000000', '#1f6feb', '#1a7f4b', '#b42318', '#f79009', '#7a5af8']);
		var seen = {};
		return all.filter(function (c) { if (!c || c === 'transparent' || seen[c]) return false; seen[c] = 1; return true; }).slice(0, 21);
	}

	function colorControl(value, onChange, opts) {
		opts = opts || {};
		var current = value || '';
		var chip = h('span', { class: 'twr-swatch-chip' });
		var txt = h('span', { class: 'twr-swatch-val' });
		var btn = h('button', { type: 'button', class: 'twr-swatch', 'aria-label': (opts.label || 'Colour') + ' – open colour picker' }, chip, txt);
		var clear = h('button', { type: 'button', class: 'twr-swatch-clear', title: 'Reset colour', 'aria-label': 'Reset colour', html: icon('x') });
		function paint() {
			chip.style.background = current && current !== 'transparent' ? current : '';
			chip.classList.toggle('is-empty', !current || current === 'transparent');
			txt.textContent = current ? (current === 'transparent' ? 'None' : current.toUpperCase()) : (opts.emptyLabel || 'Default');
			clear.hidden = !current;
		}
		paint();
		var pickr = null, committed = current;
		function set(v, final) { current = v; paint(); onChange(v, final); }
		btn.addEventListener('click', function () {
			if (pickr) { pickr.show(); return; }
			pickr = window.Pickr.create({
				el: btn, theme: 'nano', useAsButton: true,
				default: current && current !== 'transparent' ? current : '#3b82f6',
				defaultRepresentation: 'HEXA', swatches: paletteColors(), position: 'left-start', closeWithKey: 'Escape',
				components: { preview: true, opacity: true, hue: true, interaction: { hex: true, rgba: true, hsla: true, input: true, clear: false, save: true } },
				i18n: { 'btn:save': 'Done' }
			});
			pickrs.push(pickr);
			function toHex(color) {
				var hx = color.toHEXA().toString().toLowerCase();
				return hx.length === 9 && hx.slice(7) === 'ff' ? hx.slice(0, 7) : hx;
			}
			pickr.on('change', function (color) { if (color) set(toHex(color), false); });
			pickr.on('swatchselect', function (color) { if (color) set(toHex(color), false); });
			pickr.on('save', function () { pickr.hide(); });
			pickr.on('hide', function () {
				if (current !== committed) { committed = current; rememberColor(current); onChange(current, true); }
			});
			pickr.on('init', function () { pickr.show(); });
		});
		clear.addEventListener('click', function () { committed = ''; set('', true); });
		return h('div', { class: 'twr-color' }, btn, clear);
	}

	/* ---------- Font picker ---------- */

	var fontPop = null;
	function closeFontPop() { if (fontPop) { fontPop.remove(); fontPop = null; document.removeEventListener('mousedown', fontOutside, true); } }
	function fontOutside(e) { if (fontPop && !fontPop.contains(e.target) && !e.target.closest('.twr-font-btn')) closeFontPop(); }

	function fontControl(value, onChange, opts) {
		opts = opts || {};
		var btn = h('button', { type: 'button', class: 'twr-font-btn', 'aria-haspopup': 'listbox' });
		function paint() {
			btn.textContent = value || (opts.emptyLabel || 'Inherit');
			btn.style.fontFamily = value ? Fonts.stack(value) : '';
			if (value) Fonts.preview(value);
		}
		paint();
		btn.addEventListener('click', function () {
			if (fontPop) { closeFontPop(); return; }
			openFontPop(btn, value, function (f) { value = f; paint(); Fonts.use(f); onChange(f); }, opts);
		});
		return btn;
	}

	function openFontPop(anchor, value, pick, opts) {
		var cat = '', q = '', shown = 0, matches = [];
		var CATS = [['', 'All'], ['s', 'Sans'], ['r', 'Serif'], ['d', 'Display'], ['h', 'Handwriting'], ['m', 'Mono']];
		var SUBS = { s: 'Sans serif', r: 'Serif', d: 'Display', h: 'Handwriting', m: 'Monospace' };
		var search = h('input', { type: 'search', class: 'twr-font-search', placeholder: 'Search ' + (Fonts.list.length || '') + ' Google Fonts', 'aria-label': 'Search fonts' });
		var cats = h('div', { class: 'twr-font-cats' });
		CATS.forEach(function (c, i) {
			cats.appendChild(h('button', {
				type: 'button', 'aria-pressed': String(c[0] === cat), text: c[1], onclick: function () {
					cat = c[0];
					cats.querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-pressed', String(j === i)); });
					filter();
				}
			}));
		});
		var list = h('div', { class: 'twr-font-list', role: 'listbox', 'aria-label': 'Fonts' });
		fontPop = h('div', { class: 'twr-font-pop' }, search, cats, list);
		document.body.appendChild(fontPop);
		var b = anchor.getBoundingClientRect();
		fontPop.style.top = Math.max(8, Math.min(window.innerHeight - 440, b.bottom + 6)) + 'px';
		fontPop.style.left = Math.max(8, Math.min(window.innerWidth - 336, b.right - 320)) + 'px';
		document.addEventListener('mousedown', fontOutside, true);

		var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
			entries.forEach(function (en) { if (en.isIntersecting) { Fonts.preview(en.target.dataset.f); io.unobserve(en.target); } });
		}, { root: list }) : null;

		function item(f, label, sub) {
			var it = h('button', {
				type: 'button', role: 'option', class: 'twr-font-item' + (f === (value || '') ? ' is-on' : ''), 'aria-selected': String(f === (value || '')), 'data-f': f,
				onclick: function () { pick(f); closeFontPop(); }
			}, h('span', { class: 'twr-font-name', text: label || f, style: { fontFamily: f ? Fonts.stack(f) : '' } }), sub ? h('span', { class: 'twr-font-sub', text: sub }) : null);
			if (io && f && !Fonts.isSystem(f)) io.observe(it);
			return it;
		}
		function more() {
			var frag = document.createDocumentFragment();
			matches.slice(shown, shown + 60).forEach(function (m) { frag.appendChild(item(m[0], null, SUBS[m[1]])); });
			shown += 60;
			list.appendChild(frag);
		}
		function filter() {
			list.innerHTML = '';
			shown = 0;
			var ql = q.toLowerCase();
			if (!ql && !cat) {
				list.appendChild(item('', opts.emptyLabel || 'Inherit', ''));
				list.appendChild(h('div', { class: 'twr-font-head', text: 'System fonts' }));
				(T.systemFonts || []).forEach(function (f) { list.appendChild(item(f, null, 'No download')); });
				list.appendChild(h('div', { class: 'twr-font-head', text: 'Google Fonts' }));
			}
			matches = Fonts.list.filter(function (m) { return (!cat || m[1] === cat) && (!ql || m[0].toLowerCase().indexOf(ql) !== -1); });
			if (!matches.length) list.appendChild(h('p', { class: 'twr-font-empty', text: 'No fonts match "' + q + '". Check the spelling or try another category.' }));
			more();
		}
		list.addEventListener('scroll', function () { if (list.scrollTop + list.clientHeight > list.scrollHeight - 200 && shown < matches.length) more(); });
		var t;
		search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { q = search.value.trim(); filter(); }, 100); });
		fontPop.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeFontPop(); anchor.focus(); } });
		filter();
		search.focus();
	}

	/* ---------- Icon library ---------- */

	/* Each icon file holds one or more sets: { setId: { stroke, icons: { name: [...] } } }. */
	var Icons = { data: {}, loading: {} };
	function loadIcons(url) {
		if (!Icons.loading[url]) {
			Icons.loading[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (d) {
				Object.keys(d).forEach(function (k) { Icons.data[k] = d[k]; });
				return d;
			});
		}
		return Icons.loading[url];
	}
	function iconSvg(set, name) {
		var lib = Icons.data[set], ic = lib && lib.icons[name];
		if (!ic) return '';
		if (lib.stroke) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ic[0] + '</svg>';
		return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + ic[0] + '" fill="currentColor">' + ic[1].split('|').map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</svg>';
	}

	function openIconModal(onPick) {
		var sets = HK.iconSets, q = '', limit = 280;
		var set = store.get('twr_icon_set', 'lucide');
		if (!sets.some(function (x) { return x.id === set; })) set = sets[0].id;
		function setInfo(id) { for (var i = 0; i < sets.length; i++) if (sets[i].id === id) return sets[i]; return sets[0]; }
		var credits = [];
		sets.forEach(function (x) { if (x.credit && credits.indexOf(x.credit) === -1) credits.push(x.credit); });
		var search = h('input', { type: 'search', class: 'twr-icon-search', placeholder: 'Search icons, e.g. check, phone, star', 'aria-label': 'Search icons' });
		var tabs = h('div', { class: 'twr-icon-tabs', role: 'tablist', 'aria-label': 'Icon set' });
		var grid = h('div', { class: 'twr-icon-grid' }, h('p', { class: 'twr-muted', text: 'Loading icons…' }));
		var count = h('span', { class: 'twr-muted' });
		var close = h('button', { type: 'button', class: 'twr-modal-x', 'aria-label': 'Close', html: icon('x') });
		var opener = document.activeElement;
		var box = h('div', { class: 'twr-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose an icon' },
			h('div', { class: 'twr-modal-card' },
				h('div', { class: 'twr-modal-head' }, h('h2', { text: 'Choose an icon' }), close),
				h('div', { class: 'twr-modal-tools' }, search, tabs),
				grid,
				h('div', { class: 'twr-modal-foot' }, count, h('span', { class: 'twr-muted', text: ['Lucide (ISC)'].concat(credits).join(' · ') }))
			)
		);
		function shut() { box.remove(); document.removeEventListener('keydown', onKey, true); if (opener && opener.focus) opener.focus(); }
		function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); shut(); } }
		close.addEventListener('click', shut);
		box.addEventListener('mousedown', function (e) { if (e.target === box) shut(); });
		document.addEventListener('keydown', onKey, true);
		document.body.appendChild(box);
		search.focus();

		function drawTabs() {
			tabs.innerHTML = '';
			sets.forEach(function (x) {
				tabs.appendChild(h('button', {
					type: 'button', role: 'tab', 'aria-selected': String(x.id === set), text: x.label,
					onclick: function () { set = x.id; store.set('twr_icon_set', set); limit = 280; drawTabs(); show(); }
				}));
			});
			if (!T.pro) {
				var locked = h('button', { type: 'button', role: 'tab', disabled: true, title: '2,800+ Font Awesome icons, including brand logos, come with Tablewright Pro', 'aria-selected': 'false' }, 'More icons ');
				locked.appendChild(proBadge(true));
				tabs.appendChild(locked);
			}
		}
		function show() {
			if (Icons.data[set]) { draw(); return; }
			grid.innerHTML = '<p class="twr-muted">Loading icons…</p>';
			loadIcons(setInfo(set).url).then(draw).catch(fail);
		}
		function fail() { grid.innerHTML = '<p class="twr-muted">This icon set could not be loaded. Check that the plugin files were uploaded completely.</p>'; }
		function draw() {
			var lib = Icons.data[set], ql = q.toLowerCase().replace(/\s+/g, '-');
			var names = Object.keys(lib.icons);
			if (ql) {
				var byName = names.filter(function (n) { return n.indexOf(ql) !== -1; });
				var byTag = lib.stroke ? names.filter(function (n) {
					return n.indexOf(ql) === -1 && (' ' + lib.icons[n][1] + ' ').indexOf(' ' + q.toLowerCase()) !== -1;
				}) : [];
				byName.sort(function (a, b) { return (a.indexOf(ql) - b.indexOf(ql)) || (a.length - b.length); });
				names = byName.concat(byTag);
			}
			grid.innerHTML = '';
			var frag = document.createDocumentFragment();
			names.slice(0, limit).forEach(function (n) {
				frag.appendChild(h('button', {
					type: 'button', class: 'twr-icon-btn', title: n, 'aria-label': n,
					html: iconSvg(set, n) + '<span>' + esc(n) + '</span>',
					onclick: function () { onPick({ set: set, name: n, svg: iconSvg(set, n) }); shut(); }
				}));
			});
			grid.appendChild(frag);
			if (!names.length) grid.appendChild(h('p', { class: 'twr-muted', text: 'No icons match "' + q + '". Try a broader word or another set.' }));
			if (names.length > limit) grid.appendChild(h('button', { type: 'button', class: 'button twr-icon-more', text: 'Show more (' + (names.length - limit) + ')', onclick: function () { limit += 280; draw(); } }));
			count.textContent = names.length + (names.length === 1 ? ' icon' : ' icons');
		}
		drawTabs();
		show();
		var st;
		search.addEventListener('input', function () { clearTimeout(st); st = setTimeout(function () { q = search.value.trim(); limit = 280; if (Icons.data[set]) draw(); }, 120); });
	}

	/* ================================================================== */
	/* Inspector                                                           */
	/* ================================================================== */

	function selLabel() {
		var s = S.sel, R = rect();
		if (s.kind === 'row') return R.top === R.bottom ? 'Row ' + (R.top + 1) : 'Rows ' + (R.top + 1) + '–' + (R.bottom + 1);
		if (s.kind === 'col') return R.left === R.right ? 'Column ' + colName(R.left) : 'Columns ' + colName(R.left) + '–' + colName(R.right);
		var n = selectedMasters().length;
		if (n === 1) { var m = masterOf(s.r1, s.c1); return 'Cell ' + colName(m[1]) + (m[0] + 1); }
		return n + ' cells (' + colName(R.left) + (R.top + 1) + ':' + colName(R.right) + (R.bottom + 1) + ')';
	}

	function renderInspector() {
		pickrs.forEach(function (p) { try { p.destroyAndRemove(); } catch (e) { /* already gone */ } });
		pickrs = [];
		closeFontPop();
		var side = els.side, prev = side.querySelector('.twr-side-body');
		var keep = prev ? prev.scrollTop : 0;
		side.innerHTML = '';
		if (S.sel.kind !== 'cells' && S.tab === 'content') S.tab = 'style';
		var tl = h('div', { class: 'twr-tabs', role: 'tablist' });
		[['content', 'Content'], ['style', 'Style'], ['table', 'Table'], ['behaviour', 'Behaviour']].forEach(function (t) {
			tl.appendChild(h('button', {
				type: 'button', role: 'tab', 'aria-selected': String(S.tab === t[0]), disabled: t[0] === 'content' && S.sel.kind !== 'cells' ? true : null, text: t[1],
				onclick: function () { S.tab = t[0]; renderInspector(); }
			}));
		});
		side.appendChild(tl);
		var body = h('div', { class: 'twr-side-body', role: 'tabpanel' });
		if (S.tab === 'content' || S.tab === 'style') body.appendChild(h('div', { class: 'twr-sel-label', text: selLabel() }));
		({ content: contentPanel, style: stylePanel, table: tablePanel, behaviour: behaviourPanel })[S.tab](body);
		side.appendChild(body);
		if (S.lastTab === S.tab) body.scrollTop = keep;
		S.lastTab = S.tab;
	}

	/* ---------- Content panel ---------- */

	function contentPanel(body) {
		var cell = activeCell(), targets = selectedMasters(), multi = targets.length > 1;
		function all(fn) { targets.forEach(fn); }
		if (multi) body.appendChild(h('p', { class: 'twr-hint', text: 'Type, link and icon changes apply to every selected cell. Text edits apply to the first cell.' }));

		var t = cell.t || 'text', ct = cellType(t);
		var typeOpts = [['text', 'Text'], ['button', 'Button'], ['image', 'Image']];
		HK.cellTypes.forEach(function (x) { if (!typeOpts.some(function (o) { return o[0] === x.id; })) typeOpts.push([x.id, x.label]); });
		var seg = segmented(t, typeOpts, function (v) {
			all(function (x) { x.t = v; });
			changed({ inspector: true });
		}, 'Cell type');
		typeOpts.forEach(function (o, i) {
			if (o[0] !== 'text' && !cellType(o[0])) {
				var b = seg.children[i];
				b.disabled = true;
				b.title = o[1] + ' cells come with Tablewright Pro';
				b.appendChild(proBadge(true));
			}
		});
		body.appendChild(h('div', { style: { padding: '0 16px' } }, field('Cell type', seg)));
		if (t !== 'text' && !ct) {
			body.appendChild(h('p', { class: 'twr-hint twr-warn', text: 'This ' + t + ' cell needs Tablewright Pro. Until Pro is active it shows as plain text, and nothing is lost.' }));
		}
		var ctx = { cell: cell, targets: targets, all: all };

		if (ct && ct.replacesText) {
			ct.panel(body, ctx);
		} else {
			var g = group(t === 'button' ? 'Button' : 'Text');
			body.appendChild(g);
			var ta = h('textarea', { rows: 3, class: 'twr-textarea', oninput: function () { cell.v = cleanHtml(esc(ta.value).replace(/\n/g, '<br>')); changed({ soft: true }); } });
			ta.value = stripTags((cell.v || '').replace(/<br\s*\/?>/gi, '\n'));
			if (/<(b|strong|i|em|u|s|a|sup|sub|small|mark|code)\b/i.test(cell.v || '')) {
				ta.readOnly = true;
				g.body.appendChild(field(t === 'button' ? 'Button label' : 'Text', ta));
				g.body.appendChild(h('p', { class: 'twr-hint', text: 'This cell has inline formatting. Double-click the cell to edit it in place so the formatting is kept.' }));
			} else {
				g.body.appendChild(field(t === 'button' ? 'Button label' : 'Text', ta));
				g.body.appendChild(h('p', { class: 'twr-hint', text: 'Tip: double-click a cell to type in place. Ctrl+B, Ctrl+I and Ctrl+U format selected words.' }));
			}
			if (ct) ct.panel(body, ctx);
		}

		var lg = group('Link', !!cell.url || t === 'button');
		body.appendChild(lg);
		lg.body.appendChild(field('URL', h('input', { type: 'url', value: cell.url || '', placeholder: 'https://', oninput: function (e) { var v = e.target.value.trim(); all(function (x) { if (v) x.url = v; else delete x.url; }); changed({ soft: true }); } })));
		lg.body.appendChild(toggle(cell.nt, function (v) { all(function (x) { if (v) x.nt = 1; else delete x.nt; }); changed(); }, 'Open in a new tab'));

		if (!(ct && ct.noIcon)) {
			var ic = cell.ic && cell.ic.svg ? cell.ic : null;
			var ig = group('Icon', !!ic);
			body.appendChild(ig);
			var setIc = function (k, v, opt) { all(function (x) { if (x.ic) x.ic[k] = v; }); changed(opt || {}); };
			ig.body.appendChild(h('div', { class: 'twr-icon-current' },
				h('span', { class: 'twr-icon-prev', html: ic ? ic.svg : '', style: ic && ic.color ? { color: ic.color } : null }),
				h('span', { class: 'twr-icon-name', text: ic ? ic.name : 'No icon' }),
				h('button', {
					type: 'button', class: 'button', text: ic ? 'Change' : 'Choose icon', onclick: function () {
						openIconModal(function (p) {
							all(function (x) { x.ic = Object.assign({ pos: 'before', size: 18, color: '' }, obj(x.ic), p); });
							changed({ inspector: true });
						});
					}
				}),
				ic ? h('button', { type: 'button', class: 'button-link twr-danger', text: 'Remove', onclick: function () { all(function (x) { delete x.ic; }); changed({ inspector: true }); } }) : null
			));
			if (ic) {
				ig.body.appendChild(field('Position', segmented(ic.pos || 'before', [['before', 'Before'], ['after', 'After'], ['above', 'Above'], ['only', 'Icon only']], function (v) { setIc('pos', v, { inspector: true }); }, 'Icon position')));
				ig.body.appendChild(field('Size', numberControl(ic.size || 18, function (v) { setIc('size', v || 18, { soft: true }); }, { min: 8, max: 160, range: true, unit: 'px' })));
				ig.body.appendChild(field('Colour', colorControl(ic.color, function (v, f) { setIc('color', v, { soft: !f }); }, { emptyLabel: 'Same as text', label: 'Icon colour' })));
				if (ic.pos === 'only') ig.body.appendChild(h('p', { class: 'twr-hint', text: 'With "Icon only", the cell text stays hidden on screen but is read by screen readers and used for search and sorting.' }));
			}
		}
	}

	/* ---------- Style panel (cells / rows / columns) ---------- */

	function styleTargets() {
		var s = S.sel, R = rect(), out = [];
		if (s.kind === 'row') for (var r = R.top; r <= R.bottom; r++) out.push(D().rows[r]);
		else if (s.kind === 'col') for (var c = R.left; c <= R.right; c++) out.push(D().cols[c]);
		else out = selectedMasters();
		return out;
	}

	function stylePanel(body) {
		var targets = styleTargets();
		var first = obj(targets[0].s);
		var tbl = D().settings;
		function setS(k, v, opt) {
			targets.forEach(function (x) {
				x.s = obj(x.s);
				if (v === '' || v === null || v === undefined) delete x.s[k]; else x.s[k] = v;
				if (x.t && !Object.keys(x.s).length) delete x.s;
			});
			changed(opt || {});
		}
		var hints = { row: 'Row styles override column styles. Cell styles override both.', col: 'Column styles apply to every cell in the column, header included. Row and cell styles override them.' };
		if (hints[S.sel.kind]) body.appendChild(h('p', { class: 'twr-hint', text: hints[S.sel.kind] }));

		var ty = group('Typography');
		body.appendChild(ty);
		ty.body.appendChild(field('Font', fontControl(first.ff, function (f) { setS('ff', f, { inspector: true }); }, { emptyLabel: 'Inherit from table' })));
		var WN = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
		var weights = [['', 'Default']].concat(Fonts.weights(first.ff || tbl.ff).map(function (w) { return [w, w + ' – ' + (WN[w] || '')]; }));
		ty.body.appendChild(h('div', { class: 'twr-two' },
			field('Size', numberControl(first.fs || '', function (v) { setS('fs', v, { soft: true }); }, { min: 8, max: 120, unit: 'px', placeholder: String(tbl.fs) })),
			field('Weight', selectControl(first.fw || '', weights, function (v) { setS('fw', v); }))
		));
		ty.body.appendChild(h('div', { class: 'twr-two' },
			field('Line height', numberControl(first.lh === undefined ? '' : first.lh, function (v) { setS('lh', v, { soft: true }); }, { min: 0.8, max: 4, step: 0.05, placeholder: String(tbl.lh) })),
			field('Letter spacing', numberControl(first.ls === undefined ? '' : first.ls, function (v) { setS('ls', v, { soft: true }); }, { min: -5, max: 20, step: 0.1, unit: 'px', placeholder: '0' }))
		));
		ty.body.appendChild(field('Style', h('div', { class: 'twr-row' },
			segmented(first.fst || '', [['italic', 'I', 'Italic', null, 1]], function (v) { setS('fst', v); }, 'Italic'),
			segmented(first.tdec || '', [['underline', 'U', 'Underline', null, 1], ['line-through', 'S', 'Strikethrough', null, 1]], function (v) { setS('tdec', v); }, 'Decoration'),
			selectControl(first.tt || '', [['', 'As typed'], ['uppercase', 'UPPERCASE'], ['lowercase', 'lowercase'], ['capitalize', 'Capitalise']], function (v) { setS('tt', v); })
		)));

		var co = group('Colour');
		body.appendChild(co);
		co.body.appendChild(h('div', { class: 'twr-two' },
			field('Text', colorControl(first.color, function (v, f) { setS('color', v, { soft: !f }); }, { label: 'Text colour', emptyLabel: 'Inherit' })),
			field('Background', colorControl(first.bg, function (v, f) { setS('bg', v, { soft: !f }); }, { label: 'Background', emptyLabel: 'Inherit' }))
		));

		var al = group('Alignment');
		body.appendChild(al);
		al.body.appendChild(field('Horizontal', segmented(first.ta || '', [['left', 'Left', 'Align left', 'alignL', 1], ['center', 'Centre', 'Align centre', 'alignC', 1], ['right', 'Right', 'Align right', 'alignR', 1], ['justify', 'Justify', 'Justify', 'alignJ', 1]], function (v) { setS('ta', v); }, 'Horizontal alignment')));
		al.body.appendChild(field('Vertical', segmented(first.va || '', [['top', 'Top', 'Align top', 'vTop', 1], ['middle', 'Middle', 'Align middle', 'vMid', 1], ['bottom', 'Bottom', 'Align bottom', 'vBot', 1]], function (v) { setS('va', v); }, 'Vertical alignment')));
		al.body.appendChild(toggle(first.ws === 'nowrap', function (v) { setS('ws', v ? 'nowrap' : ''); }, 'Keep on one line'));

		var sp = group('Padding', false);
		body.appendChild(sp);
		var link = h('input', { type: 'checkbox' });
		var same = ['pt', 'pr', 'pb', 'pl'].every(function (k) { return first[k] === first.pt; });
		link.checked = same;
		var pads = {};
		var padGrid = h('div', { class: 'twr-pad' });
		[['pt', 'Top'], ['pr', 'Right'], ['pb', 'Bottom'], ['pl', 'Left']].forEach(function (p) {
			pads[p[0]] = numberControl(first[p[0]] === undefined ? '' : first[p[0]], function (v) {
				if (link.checked) {
					['pt', 'pr', 'pb', 'pl'].forEach(function (k) { if (k !== p[0]) pads[k].querySelector('input').value = v; });
					targets.forEach(function (x) { x.s = obj(x.s); ['pt', 'pr', 'pb', 'pl'].forEach(function (k) { if (v === '') delete x.s[k]; else x.s[k] = v; }); });
					changed({ soft: true });
				} else setS(p[0], v, { soft: true });
			}, { min: 0, max: 200, unit: 'px', placeholder: String(p[0] === 'pt' || p[0] === 'pb' ? tbl.pv : tbl.ph) });
			padGrid.appendChild(field(p[1], pads[p[0]]));
		});
		sp.body.appendChild(padGrid);
		sp.body.appendChild(h('label', { class: 'twr-check' }, link, ' Same on all sides'));

		var bo = group('Border', false);
		body.appendChild(bo);
		bo.body.appendChild(h('div', { class: 'twr-two' },
			field('Colour', colorControl(first.bc, function (v, f) { setS('bc', v, { soft: !f }); }, { emptyLabel: 'Table border', label: 'Border colour' })),
			field('Width', numberControl(first.bw === undefined ? '' : first.bw, function (v) { setS('bw', v, { soft: true }); }, { min: 0, max: 20, unit: 'px', placeholder: '–' }))
		));
		bo.body.appendChild(field('Line', selectControl(first.bs || '', [['', 'Table default'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['double', 'Double'], ['none', 'None']], function (v) { setS('bs', v); })));

		if (S.sel.kind === 'col' || S.sel.kind === 'row') {
			var sz = group('Size');
			body.appendChild(sz);
			if (S.sel.kind === 'col') sz.body.appendChild(field('Column width', numberControl(targets[0].w || '', function (v) { targets.forEach(function (x) { x.w = v || 0; }); changed({ soft: true }); }, { min: 0, max: 1200, range: true, unit: 'px', placeholder: 'Auto' })));
			else sz.body.appendChild(field('Row height (minimum)', numberControl(targets[0].h || '', function (v) { targets.forEach(function (x) { x.h = v || 0; }); changed({ soft: true }); }, { min: 0, max: 600, range: true, unit: 'px', placeholder: 'Auto' })));
		}

		body.appendChild(h('button', { type: 'button', class: 'button twr-full', text: 'Clear styles from ' + selLabel().toLowerCase(), onclick: clearStyles }));
	}

	function clearStyles() {
		styleTargets().forEach(function (x) { if (x.t !== undefined) delete x.s; else x.s = {}; });
		changed({ inspector: true });
		toast('Styles cleared');
	}

	/* ---------- Table panel ---------- */

	function tablePanel(body) {
		var s = D().settings;
		function set(k, v, opt) { s[k] = v; changed(opt || {}); }

		var pg = group('Styles');
		body.appendChild(pg);
		var gallery = h('div', { class: 'twr-presets' });
		S.presets.forEach(function (p) {
			var ps = Object.assign({}, T.defaults, p.settings);
			var line = function (c) { return '1px solid ' + c; };
			var thumb = h('span', { class: 'twr-preset-thumb', style: { background: ps.bg && ps.bg !== 'transparent' ? ps.bg : '#fff', borderRadius: Math.min(ps.radius, 8) + 'px', boxShadow: ps.shadow ? '0 2px 6px rgba(0,0,0,.14)' : '', outline: ps.border_mode === 'all' || ps.border_mode === 'outer' ? line(ps.bc) : '' } },
				h('span', { style: { background: ps.h_bg && ps.h_bg !== 'transparent' ? ps.h_bg : 'transparent', borderBottom: line(ps.bc) } }, h('i', { style: { background: ps.h_color } })),
				h('span', { style: { borderBottom: ps.border_mode !== 'none' ? line(ps.bc) : '' } }, h('i', { style: { background: ps.color } })),
				h('span', { style: { background: ps.stripe ? ps.stripe_bg : 'transparent' } }, h('i', { style: { background: ps.color } }))
			);
			gallery.appendChild(h('div', { class: 'twr-preset' },
				h('button', { type: 'button', class: 'twr-preset-apply', title: 'Apply "' + p.name + '"', onclick: function () { Object.assign(s, p.settings); Fonts.useAllInData(); changed({ inspector: true }); toast('Applied ' + p.name); } }, thumb, h('span', { class: 'twr-preset-name', text: p.name })),
				!p.builtin ? h('button', {
					type: 'button', class: 'twr-preset-del', title: 'Delete style', 'aria-label': 'Delete ' + p.name, html: icon('x'), onclick: function () {
						if (!confirm('Delete the style "' + p.name + '"? Tables already using it keep their look.')) return;
						post('tablewright_preset_delete', { id: p.id }).then(function () { S.presets = S.presets.filter(function (x) { return x.id !== p.id; }); renderInspector(); });
					}
				}) : null
			));
		});
		pg.body.appendChild(gallery);
		if (HK.stylesPanel.length) HK.stylesPanel.forEach(function (fn) { fn(pg.body); });
		else pg.body.appendChild(lockedRow('Save your own styles and use them on any table'));
		pg.body.appendChild(h('p', { class: 'twr-hint', text: 'Styles change the table-wide look. Row, column and cell styles are kept.' }));

		var ty = group('Text');
		body.appendChild(ty);
		ty.body.appendChild(field('Font', fontControl(s.ff, function (f) { set('ff', f, { inspector: true }); }, { emptyLabel: "Theme's font" })));
		ty.body.appendChild(h('div', { class: 'twr-two' },
			field('Size', numberControl(s.fs, function (v) { set('fs', v || 15, { soft: true }); }, { min: 8, max: 72, unit: 'px' })),
			field('Line height', numberControl(s.lh, function (v) { set('lh', v || 1.5, { soft: true }); }, { min: 0.8, max: 4, step: 0.05 }))
		));
		ty.body.appendChild(h('div', { class: 'twr-two' },
			field('Text colour', colorControl(s.color, function (v, f) { set('color', v, { soft: !f }); }, { emptyLabel: 'Theme', label: 'Text colour' })),
			field('Background', colorControl(s.bg, function (v, f) { set('bg', v, { soft: !f }); }, { emptyLabel: 'None', label: 'Table background' }))
		));
		ty.body.appendChild(field('Align text', segmented(s.ta, [['left', 'Left', 'Left', 'alignL'], ['center', 'Centre', 'Centre', 'alignC'], ['right', 'Right', 'Right', 'alignR']], function (v) { set('ta', v); }, 'Text alignment')));
		ty.body.appendChild(field('Vertical', segmented(s.va, [['top', 'Top', 'Top', 'vTop'], ['middle', 'Middle', 'Middle', 'vMid'], ['bottom', 'Bottom', 'Bottom', 'vBot']], function (v) { set('va', v); }, 'Vertical alignment')));

		var hd = group('Header');
		body.appendChild(hd);
		hd.body.appendChild(field('Font', fontControl(s.h_ff, function (f) { set('h_ff', f, { inspector: true }); }, { emptyLabel: 'Same as table' })));
		hd.body.appendChild(h('div', { class: 'twr-two' },
			field('Text colour', colorControl(s.h_color, function (v, f) { set('h_color', v, { soft: !f }); }, { label: 'Header text' })),
			field('Background', colorControl(s.h_bg, function (v, f) { set('h_bg', v, { soft: !f }); }, { emptyLabel: 'None', label: 'Header background' }))
		));
		hd.body.appendChild(h('div', { class: 'twr-two' },
			field('Weight', selectControl(s.h_fw, Fonts.weights(s.h_ff || s.ff).map(function (w) { return [w, w]; }), function (v) { set('h_fw', v); })),
			field('Size', numberControl(s.h_fs || '', function (v) { set('h_fs', v || 0, { soft: true }); }, { min: 8, max: 72, unit: 'px', placeholder: String(s.fs) }))
		));
		hd.body.appendChild(field('Letter case', selectControl(s.h_tt, [['none', 'As typed'], ['uppercase', 'UPPERCASE'], ['capitalize', 'Capitalise'], ['lowercase', 'lowercase']], function (v) { set('h_tt', v); })));

		var rw = group('Rows');
		body.appendChild(rw);
		rw.body.appendChild(toggle(s.stripe, function (v) { set('stripe', v, { inspector: true }); }, 'Alternate row colour'));
		if (s.stripe) rw.body.appendChild(field('Alternate colour', colorControl(s.stripe_bg, function (v, f) { set('stripe_bg', v, { soft: !f }); }, { label: 'Alternate row colour' })));
		rw.body.appendChild(toggle(s.hover, function (v) { set('hover', v, { inspector: true }); }, 'Highlight row on hover'));
		if (s.hover) rw.body.appendChild(field('Hover colour', colorControl(s.hover_bg, function (v, f) { set('hover_bg', v, { soft: !f }); }, { label: 'Hover colour' })));
		rw.body.appendChild(toggle(s.first_col_bold, function (v) { set('first_col_bold', v); }, 'Bold first column'));
		if (s.footer_rows) {
			rw.body.appendChild(h('div', { class: 'twr-two' },
				field('Footer text', colorControl(s.f_color, function (v, f) { set('f_color', v, { soft: !f }); }, { label: 'Footer text' })),
				field('Footer background', colorControl(s.f_bg, function (v, f) { set('f_bg', v, { soft: !f }); }, { emptyLabel: 'None', label: 'Footer background' }))
			));
		}

		var bd = group('Borders & shape');
		body.appendChild(bd);
		bd.body.appendChild(field('Lines', segmented(s.border_mode, [['horizontal', 'Rows'], ['all', 'Grid'], ['outer', 'Outline'], ['none', 'None']], function (v) { set('border_mode', v); }, 'Border lines')));
		bd.body.appendChild(h('div', { class: 'twr-two' },
			field('Colour', colorControl(s.bc, function (v, f) { set('bc', v, { soft: !f }); }, { label: 'Border colour' })),
			field('Thickness', numberControl(s.bw, function (v) { set('bw', v === '' ? 1 : v, { soft: true }); }, { min: 0, max: 10, unit: 'px' }))
		));
		bd.body.appendChild(field('Corner radius', numberControl(s.radius, function (v) { set('radius', v || 0, { soft: true }); }, { min: 0, max: 40, range: true, unit: 'px' })));
		bd.body.appendChild(toggle(s.shadow, function (v) { set('shadow', v); }, 'Drop shadow'));

		var sp = group('Spacing & width');
		body.appendChild(sp);
		sp.body.appendChild(h('div', { class: 'twr-two' },
			field('Cell padding, top & bottom', numberControl(s.pv, function (v) { set('pv', v || 0, { soft: true }); }, { min: 0, max: 60, unit: 'px' })),
			field('Cell padding, sides', numberControl(s.ph, function (v) { set('ph', v || 0, { soft: true }); }, { min: 0, max: 60, unit: 'px' }))
		));
		sp.body.appendChild(field('Maximum width', numberControl(s.max_w || '', function (v) { set('max_w', v || 0, { soft: true }); }, { min: 0, max: 4000, unit: 'px', placeholder: 'Full width' })));
		sp.body.appendChild(field('Position on page', segmented(s.align, [['left', 'Left', 'Left', 'alignL'], ['center', 'Centre', 'Centre', 'alignC'], ['right', 'Right', 'Right', 'alignR']], function (v) { set('align', v); }, 'Table position')));

		var bt = group('Buttons', false);
		body.appendChild(bt);
		bt.body.appendChild(h('div', { class: 'twr-two' },
			field('Background', colorControl(s.btn_bg, function (v, f) { set('btn_bg', v, { soft: !f }); }, { label: 'Button background' })),
			field('Text', colorControl(s.btn_color, function (v, f) { set('btn_color', v, { soft: !f }); }, { label: 'Button text' }))
		));
		bt.body.appendChild(field('Corner radius', numberControl(s.btn_radius, function (v) { set('btn_radius', v || 0, { soft: true }); }, { min: 0, max: 99, range: true, unit: 'px' })));
	}

	/* ---------- Behaviour panel ---------- */

	function behaviourPanel(body) {
		var s = D().settings;
		function set(k, v, opt) { s[k] = v; changed(opt || {}); }

		var st = group('Structure');
		body.appendChild(st);
		st.body.appendChild(h('div', { class: 'twr-two' },
			field('Header rows', numberControl(s.header_rows, function (v) { set('header_rows', Math.max(0, Math.min(10, v || 0))); }, { min: 0, max: 10 })),
			field('Footer rows', numberControl(s.footer_rows, function (v) { set('footer_rows', Math.max(0, Math.min(10, v || 0))); }, { min: 0, max: 10 }))
		));
		st.body.appendChild(field('Caption', h('input', { type: 'text', value: s.caption, placeholder: 'Optional title shown with the table', oninput: function (e) { set('caption', e.target.value, { soft: true }); } })));
		st.body.appendChild(field('Caption position', segmented(s.caption_pos, [['top', 'Above'], ['bottom', 'Below']], function (v) { set('caption_pos', v); }, 'Caption position')));

		var it = group('Visitor tools');
		body.appendChild(it);
		it.body.appendChild(h('p', { class: 'twr-hint', text: 'These work on the live page. The editor always shows every row.' }));
		it.body.appendChild(toggle(s.sort, function (v) { set('sort', v, { inspector: true }); }, 'Sort by clicking column headings'));
		var hasRowspan = D().cells.slice(s.header_rows, nR() - s.footer_rows).some(function (row) { return row.some(function (x) { return x.rs > 1; }); });
		if (s.sort && hasRowspan) it.body.appendChild(h('p', { class: 'twr-hint twr-warn', text: 'Sorting is switched off on the page while body rows contain vertically merged cells.' }));
		if (s.sort && !s.header_rows) it.body.appendChild(h('p', { class: 'twr-hint twr-warn', text: 'Sorting needs at least one header row.' }));
		it.body.appendChild(toggle(s.search, function (v) { set('search', v, { inspector: true }); }, 'Search box'));
		if (s.search) it.body.appendChild(field('Search placeholder', h('input', { type: 'text', value: s.search_ph, oninput: function (e) { set('search_ph', e.target.value, { soft: true }); } })));
		if (HK.behaviourPanel.length) HK.behaviourPanel.forEach(function (fn) { fn(it.body); });
		else {
			it.body.appendChild(lockedRow('Split long tables into pages'));
			it.body.appendChild(lockedRow('Keep the header visible while scrolling'));
		}

		var rs = group('Phones & tablets', true, 'screens');
		body.appendChild(rs);
		rs.body.appendChild(h('p', { class: 'twr-hint', text: 'Desktop always shows the full table. Choose how it adapts on smaller screens, then check it with the tablet and phone buttons in the toolbar.' }));

		rs.body.appendChild(h('h4', { class: 'twr-subhead', text: 'Phones' }));
		rs.body.appendChild(layoutPicker(s.resp, false, function (v) { set('resp', v, { inspector: true }); }, 'Phone layout'));
		rs.body.appendChild(field('Phone layout applies up to', numberControl(s.bp || '', function (v) { set('bp', v || 0, { soft: true }); }, { min: 240, max: 2000, unit: 'px', placeholder: T.breakpoint + ' (site setting)' })));
		if (HK.layoutOptions[s.resp]) HK.layoutOptions[s.resp](rs.body, 'phone');

		rs.body.appendChild(h('h4', { class: 'twr-subhead', text: 'Tablets' }));
		if (HK.tabletPanel) HK.tabletPanel(rs.body);
		else rs.body.appendChild(lockedRow('A separate layout for tablets'));
	}

	var LAYOUT_HELP = {
		'': 'Tablets show the full desktop table.',
		scroll: 'The table keeps its columns; visitors swipe sideways.',
		stack: 'Each row becomes a card with the column names as labels.',
		none: 'Columns shrink and text wraps to fit the screen.',
		accordion: 'Each row collapses to one title; tap it to see the rest.',
		compare: 'The first column stays; tabs switch which other column shows beside it.',
		hide: 'Columns you choose are hidden; a + button on each row reveals them.',
		pin: 'Swipe sideways while the first column stays in place.'
	};
	function layoutPicker(value, allowSame, onChange, label) {
		var lays = T.layouts || {};
		var list = h('div', { class: 'twr-layouts', role: 'radiogroup', 'aria-label': label });
		var ids = (allowSame ? [''] : []).concat(Object.keys(lays));
		ids.forEach(function (id) {
			var locked = id && lays[id][1];
			var on = String(value || '') === id;
			var b = h('button', {
				type: 'button', role: 'radio', class: 'twr-layout' + (on ? ' is-on' : ''), 'aria-checked': String(on), disabled: locked ? true : null,
				onclick: function () { onChange(id); }
			}, h('span', { class: 'twr-layout-name' }, id ? lays[id][0] : 'Same as desktop', locked ? proBadge(true) : null), h('span', { class: 'twr-layout-help', text: LAYOUT_HELP[id] || '' }));
			list.appendChild(b);
		});
		return list;
	}

	/* ================================================================== */
	/* Save, CSV, templates                                                */
	/* ================================================================== */

	var saving = false;
	function save() {
		if (saving) return;
		commitEdit();
		pushHistory();
		saving = true;
		els.save.disabled = true;
		els.save.textContent = 'Saving…';
		post('tablewright_save', { id: T.id, title: S.title, data: JSON.stringify(S.data) }).then(function (j) {
			if (j.success) { markDirty(false); toast('Table saved'); }
			else toast(j.data || 'Could not save. Your changes are still here, so try again.', true);
		}).catch(function () {
			toast('Could not reach the server. Your changes are still here, so try again.', true);
		}).then(function () {
			saving = false;
			els.save.disabled = false;
			els.save.textContent = 'Save';
		});
	}

	/* ---------- Paste data ---------- */

	function detectDelimiter(text) {
		var line = text.split(/\r?\n/).filter(function (l) { return l.trim(); })[0] || '';
		var counts = { '\t': 0, ',': 0, ';': 0 }, q = false;
		for (var i = 0; i < line.length; i++) {
			var ch = line[i];
			if (ch === '"') q = !q;
			else if (!q && counts[ch] !== undefined) counts[ch]++;
		}
		if (counts['\t']) return '\t';
		return counts[';'] > counts[','] ? ';' : ',';
	}

	function parseDelimited(text, delim) {
		var rows = [], row = [], val = '', q = false, atStart = true;
		for (var i = 0; i < text.length; i++) {
			var ch = text[i];
			if (q) {
				if (ch === '"' && text[i + 1] === '"') { val += '"'; i++; }
				else if (ch === '"') q = false;
				else val += ch;
			} else if (ch === '"' && atStart) { q = true; atStart = false; }
			else if (ch === delim) { row.push(val); val = ''; atStart = true; }
			else if (ch === '\n' || ch === '\r') {
				if (ch === '\r' && text[i + 1] === '\n') i++;
				row.push(val); rows.push(row); row = []; val = ''; atStart = true;
			} else { val += ch; atStart = false; }
		}
		if (val !== '' || row.length) { row.push(val); rows.push(row); }
		rows = rows.filter(function (r) { return r.some(function (x) { return x.trim() !== ''; }); });
		return rows.slice(0, 2000).map(function (r) { return r.slice(0, 60); });
	}

	function valueToHtml(v) { return esc(String(v).trim()).replace(/\r?\n/g, '<br>'); }

	/* Replace keeps table, column and cell styles by position; Add appends rows styled like the last body row. */
	function applyPaste(rows, mode, firstIsHeader) {
		var d = D(), s = d.settings;
		var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
		if (mode === 'append') {
			if (firstIsHeader) rows = rows.slice(1);
			if (!rows.length) return 0;
			while (nC() < width) insertCol(nC());
			var at = nR() - Math.min(s.footer_rows, nR() - s.header_rows);
			var tpl = at - 1 >= s.header_rows ? at - 1 : -1;
			rows.forEach(function (r, i) {
				insertRow(at + i);
				D().cells[at + i].forEach(function (cell, c) {
					var src = tpl >= 0 ? D().cells[tpl][c] : null;
					if (src && !src.m) {
						if (src.s) cell.s = clone(src.s);
						if (src.t && src.t !== 'image') cell.t = src.t;
						if (src.b) cell.b = clone(src.b);
					}
					cell.v = valueToHtml(r[c] || '');
				});
				if (tpl >= 0) D().rows[at + i].s = clone(D().rows[tpl].s);
			});
			return rows.length;
		}
		var old = d.cells;
		d.cells = rows.map(function (r, ri) {
			var out = [];
			for (var c = 0; c < width; c++) {
				var prev = old[ri] && old[ri][c] && !old[ri][c].m ? old[ri][c] : null;
				var cell = { t: 'text', v: valueToHtml(r[c] || '') };
				if (prev) {
					if (prev.s) cell.s = clone(prev.s);
					if (prev.t && prev.t !== 'image') cell.t = prev.t;
					if (prev.b) cell.b = clone(prev.b);
				}
				out.push(cell);
			}
			return out;
		});
		d.rows = d.cells.map(function (r, i) { return d.rows[i] || { s: {}, h: 0 }; });
		d.cols = d.cells[0].map(function (c, i) { return d.cols[i] || { s: {}, w: 0 }; });
		s.header_rows = firstIsHeader ? Math.max(1, Math.min(s.header_rows || 1, d.cells.length)) : 0;
		s.footer_rows = Math.min(s.footer_rows, Math.max(0, d.cells.length - s.header_rows));
		normalize();
		S.sel = { kind: 'cells', r1: 0, c1: 0, r2: 0, c2: 0 };
		return rows.length;
	}

	function openPasteDialog(text, sourceName) {
		var mode = 'replace', firstIsHeader = D().settings.header_rows > 0, rows = [];
		var ta = h('textarea', { class: 'twr-paste-input', rows: 9, spellcheck: 'false', placeholder: 'Copy cells in Excel or Google Sheets and paste them here, or paste CSV text.' });
		ta.value = text || '';
		var status = h('p', { class: 'twr-paste-status', 'aria-live': 'polite' });
		var preview = h('div', { class: 'twr-paste-preview' });
		var headLabel = h('span');
		var headBox = h('input', { type: 'checkbox', checked: firstIsHeader ? true : null, onchange: function () { firstIsHeader = headBox.checked; update(); } });
		var modeSeg = segmented(mode, [['replace', 'Replace table contents'], ['append', 'Add rows to the end']], function (v) { mode = v; update(); }, 'Paste mode');
		var apply = h('button', { type: 'button', class: 'button button-primary', text: 'Replace contents' });
		var close = h('button', { type: 'button', class: 'twr-modal-x', 'aria-label': 'Close', html: icon('x') });
		var note = h('p', { class: 'twr-hint twr-paste-note' });
		var opener = document.activeElement;
		var box = h('div', { class: 'twr-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paste data' },
			h('div', { class: 'twr-modal-card twr-paste' },
				h('div', { class: 'twr-modal-head' }, h('h2', { text: sourceName ? 'Import ' + sourceName : 'Paste data' }), close),
				h('div', { class: 'twr-paste-body' },
					ta, status,
					h('div', { class: 'twr-paste-opts' }, modeSeg, h('label', { class: 'twr-check' }, headBox, headLabel)),
					note,
					preview
				),
				h('div', { class: 'twr-modal-foot' }, h('span'), h('div', { class: 'twr-row' }, h('button', { type: 'button', class: 'button', text: 'Cancel', onclick: shut }), apply))
			)
		);
		function shut() { box.remove(); document.removeEventListener('keydown', onKey, true); if (opener && opener.focus) opener.focus(); }
		function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); shut(); } }
		close.addEventListener('click', shut);
		document.addEventListener('keydown', onKey, true);

		function update() {
			var raw = ta.value.replace(/^﻿/, '');
			var delim = detectDelimiter(raw);
			rows = raw.trim() ? parseDelimited(raw, delim) : [];
			var width = rows.length ? Math.max.apply(null, rows.map(function (r) { return r.length; })) : 0;
			var dname = { '\t': 'tab-separated (Excel or Sheets)', ',': 'comma-separated', ';': 'semicolon-separated' }[delim];
			status.textContent = rows.length ? rows.length + (rows.length === 1 ? ' row' : ' rows') + ' × ' + width + (width === 1 ? ' column' : ' columns') + ', ' + dname : 'Nothing pasted yet.';
			headLabel.textContent = mode === 'replace' ? ' First row is the heading row' : ' First row is headings, skip it';
			var dataRows = mode === 'append' && firstIsHeader ? rows.length - 1 : rows.length;
			note.textContent = mode === 'replace'
				? 'Styles stay where they are: table, column and cell styles are kept by position. Merged cells are unmerged.'
				: 'New rows go before any footer rows and copy the style of the last row.' + (width > nC() ? ' Extra columns will be added.' : '');
			apply.textContent = mode === 'replace' ? 'Replace contents' : 'Add ' + Math.max(0, dataRows) + (dataRows === 1 ? ' row' : ' rows');
			apply.disabled = dataRows < 1;
			preview.innerHTML = '';
			if (rows.length) {
				var tbl = h('table');
				rows.slice(0, 6).forEach(function (r, i) {
					var tr = h('tr', { class: i === 0 && firstIsHeader ? 'is-head' : (i === 0 && mode === 'append' ? '' : '') });
					for (var c = 0; c < Math.min(width, 8); c++) tr.appendChild(h(i === 0 && firstIsHeader ? 'th' : 'td', { text: (r[c] || '').trim() }));
					tbl.appendChild(tr);
				});
				preview.appendChild(tbl);
				if (rows.length > 6 || width > 8) preview.appendChild(h('p', { class: 'twr-muted', text: 'Showing the first ' + Math.min(6, rows.length) + ' rows and ' + Math.min(8, width) + ' columns.' }));
			}
		}
		var t;
		ta.addEventListener('input', function () { clearTimeout(t); t = setTimeout(update, 150); });
		apply.addEventListener('click', function () {
			if (!rows.length) return;
			commitEdit();
			var n = applyPaste(rows, mode, firstIsHeader);
			Fonts.useAllInData();
			changed({ inspector: true });
			shut();
			toast((mode === 'replace' ? 'Table replaced with ' : 'Added ') + n + (n === 1 ? ' row' : ' rows') + '. Undo is available.');
		});
		document.body.appendChild(box);
		update();
		ta.focus();
	}

	function importCsv(e) {
		var file = e.target.files[0];
		e.target.value = '';
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () { openPasteDialog(String(reader.result), file.name); };
		reader.readAsText(file);
	}

	function exportCsv() {
		var lines = D().cells.map(function (row) {
			return row.map(function (x) {
				var v = x.m ? '' : stripTags((x.v || '').replace(/<br\s*\/?>/gi, '\n'));
				return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
			}).join(',');
		});
		var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
		var a = h('a', { href: URL.createObjectURL(blob), download: ((S.title || 'table').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'table') + '.csv' });
		document.body.appendChild(a);
		a.click();
		setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
	}

	/* ================================================================== */
	/* Boot                                                                */
	/* ================================================================== */

	function renderAll() { renderCanvas(); renderInspector(); }

	/* Public editor API for add-ons. */
	var api = {
		T: T, S: S, D: D, nR: nR, nC: nC, hooks: HK,
		h: h, esc: esc, obj: obj, clone: clone, stripTags: stripTags, colName: colName, post: post, toast: toast, store: store,
		icon: icon, proBadge: proBadge, field: field, group: group, numberControl: numberControl, selectControl: selectControl,
		segmented: segmented, toggle: toggle, colorControl: colorControl, fontControl: fontControl, layoutPicker: layoutPicker,
		changed: changed, renderInspector: renderInspector, renderCanvas: renderCanvas,
		textWithIcon: textWithIcon, iconHtml: iconHtml, cellHtml: cellHtml, selectedMasters: selectedMasters, activeCell: activeCell,
		columnLabels: function () {
			var s = D().settings, out = [];
			for (var c = 0; c < nC(); c++) {
				var label = '';
				if (s.header_rows) { var m = masterOf(Math.min(s.header_rows, nR()) - 1, c); label = stripTags(D().cells[m[0]][m[1]].v); }
				out.push(label || 'Column ' + colName(c));
			}
			return out;
		}
	};

	function boot() {
		X.ext.forEach(function (fn) { try { fn(api); } catch (e) { if (window.console) console.error('Tablewright add-on failed to load', e); } });
		X.api = api;
		buildShell();
		bindKeys();
		renderAll();
		Fonts.load().then(function () { Fonts.useAllInData(); renderAll(); });
		if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { requestAnimationFrame(placeHandles); });
	}
	/* Wait for add-on scripts printed after this one. */
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
	else setTimeout(boot, 0);
})();
