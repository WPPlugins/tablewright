/* Tablewright front-end: sorting and search, plus a small extension API.
 *
 * Add-ons call Tablewright.extend(fn). fn(ctx) runs once per table with:
 *   ctx.wrap, ctx.table, ctx.tbody, ctx.cfg
 *   ctx.rows()            – body rows after sort + search (before slicing)
 *   ctx.redraw()          – re-render the body
 *   ctx.slice.push(fn)    – fn(rows) => rows actually shown (e.g. pagination)
 *   ctx.afterDraw.push(fn)– fn(shownRows) after the body is rebuilt
 *   ctx.media(name)       – 'phone' | 'tablet' | 'desktop' for the current width
 */
(function () {
	'use strict';

	var extensions = [];
	var contexts = [];

	function textOf(el) {
		return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '';
	}

	function sortKey(v) {
		var n = v.replace(/[£$€¥₹,\s%]/g, '').replace(/\/(mo|yr|month|year)$/i, '');
		if (n !== '' && !isNaN(n)) return { n: parseFloat(n) };
		var t = /^(\d{1,2}):(\d{2})/.exec(v);
		if (t) return { n: parseInt(t[1], 10) * 60 + parseInt(t[2], 10) };
		return { s: v.toLowerCase() };
	}

	function init(wrap) {
		var cfg;
		try { cfg = JSON.parse(wrap.getAttribute('data-twr') || '{}'); } catch (e) { return; }
		var table = wrap.querySelector('.twr-table');
		var tbody = table && table.tBodies[0];
		if (!tbody) return;

		var all = Array.prototype.slice.call(tbody.rows);
		var view = all.slice();
		var query = '';
		var i18n = cfg.i18n || {};
		var ncols = table.querySelectorAll('col').length || 1;
		var lay = cfg.lay || { bp: 640, bpt: 1024 };

		var empty = document.createElement('tr');
		empty.className = 'twr-empty';
		var emptyTd = document.createElement('td');
		emptyTd.colSpan = ncols;
		emptyTd.textContent = i18n.none || 'No matching rows';
		empty.appendChild(emptyTd);

		var ctx = {
			wrap: wrap, table: table, tbody: tbody, cfg: cfg,
			slice: [], afterDraw: [],
			rows: function () { return view; },
			redraw: draw,
			media: function () {
				var w = window.innerWidth;
				if (w <= lay.bp) return 'phone';
				if (w <= lay.bpt) return 'tablet';
				return 'desktop';
			},
			/* The layout active right now ('' on desktop). */
			layout: function () {
				var m = ctx.media();
				return m === 'phone' ? lay.p : (m === 'tablet' ? lay.t : '');
			}
		};

		function draw() {
			var shown = view;
			ctx.slice.forEach(function (fn) { shown = fn(shown) || shown; });
			var frag = document.createDocumentFragment();
			shown.forEach(function (tr, i) {
				tr.classList.toggle('twr-alt', i % 2 === 1);
				frag.appendChild(tr);
			});
			while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
			if (!shown.length) frag.appendChild(empty);
			tbody.appendChild(frag);
			ctx.afterDraw.forEach(function (fn) { fn(shown); });
		}

		function filter() {
			var q = query.toLowerCase();
			view = all.filter(function (tr) { return !q || textOf(tr).toLowerCase().indexOf(q) !== -1; });
		}

		if (cfg.search) {
			var tools = document.createElement('div');
			tools.className = 'twr-tools';
			var input = document.createElement('input');
			input.type = 'search';
			input.className = 'twr-search';
			input.placeholder = cfg.ph || '';
			input.setAttribute('aria-label', i18n.search || 'Search table');
			var t;
			input.addEventListener('input', function () {
				clearTimeout(t);
				t = setTimeout(function () {
					query = input.value.trim();
					filter();
					wrap.dispatchEvent(new CustomEvent('tablewright:filter'));
					draw();
				}, 120);
			});
			tools.appendChild(input);
			wrap.insertBefore(tools, wrap.firstChild);
		}

		if (cfg.sort) {
			var heads = table.querySelectorAll('th[data-sort]');
			Array.prototype.forEach.call(heads, function (th) {
				th.tabIndex = 0;
				th.setAttribute('aria-sort', 'none');
				function run() {
					var col = th.getAttribute('data-col');
					var dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
					Array.prototype.forEach.call(heads, function (h) { h.setAttribute('aria-sort', 'none'); });
					th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
					var keyed = all.map(function (tr, i) {
						return { tr: tr, i: i, k: sortKey(textOf(tr.querySelector('[data-col="' + col + '"]:not(.twr-dup)'))) };
					});
					keyed.sort(function (a, b) {
						var x = a.k, y = b.k, r;
						if (x.n !== undefined && y.n !== undefined) r = x.n - y.n;
						else if (x.n !== undefined) r = -1;
						else if (y.n !== undefined) r = 1;
						else r = (x.s || '').localeCompare(y.s || '', undefined, { numeric: true });
						return r * dir || a.i - b.i;
					});
					all = keyed.map(function (o) { return o.tr; });
					filter();
					draw();
				}
				th.addEventListener('click', run);
				th.addEventListener('keydown', function (e) {
					if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); }
				});
			});
		}

		contexts.push(ctx);
		extensions.forEach(function (fn) { fn(ctx); });
		draw();
	}

	function boot() {
		Array.prototype.forEach.call(document.querySelectorAll('.twr-wrap[data-twr]'), function (w) {
			if (w.__twr) return;
			w.__twr = 1;
			init(w);
		});
	}

	window.Tablewright = {
		init: boot,
		extend: function (fn) {
			extensions.push(fn);
			// Tables that already booted get the extension too.
			contexts.forEach(function (ctx) { fn(ctx); ctx.redraw(); });
		}
	};

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
	else boot();
})();
