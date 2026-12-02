/* Tablewright "New table" screen: size picker, paste data, templates. */
(function () {
	'use strict';
	var T = window.TABLEWRIGHT_NEW || {};
	var form = document.getElementById('twr-new-form');
	if (!form) return;

	/* ---------- Size picker (click to lock) ---------- */
	var picker = document.getElementById('twr-size-picker'), label = document.getElementById('twr-size-label');
	var R = form.elements.rows, C = form.elements.cols, max = 10, cur = [4, 4], locked = false;
	for (var r = 1; r <= max; r++) {
		for (var c = 1; c <= max; c++) {
			var b = document.createElement('button');
			b.type = 'button';
			b.dataset.r = r;
			b.dataset.c = c;
			b.setAttribute('aria-label', r + ' rows by ' + c + ' columns');
			picker.appendChild(b);
		}
	}
	function paint(rr, cc) {
		picker.querySelectorAll('button').forEach(function (b) {
			var on = +b.dataset.r <= rr && +b.dataset.c <= cc;
			b.classList.toggle('on', on);
			b.classList.toggle('is-locked', on && locked);
			b.setAttribute('aria-pressed', String(locked && +b.dataset.r === cur[0] && +b.dataset.c === cur[1]));
		});
		label.textContent = rr + ' rows × ' + cc + ' columns';
		var hint = document.createElement('span');
		hint.className = 'twr-size-hint';
		hint.textContent = locked ? ' · locked. Click the grid again to change it.' : ' · click to lock this size';
		label.appendChild(hint);
		label.classList.toggle('is-locked', locked);
	}
	picker.addEventListener('mouseover', function (e) { if (!locked && e.target.dataset.r) paint(+e.target.dataset.r, +e.target.dataset.c); });
	picker.addEventListener('mouseleave', function () { paint(cur[0], cur[1]); });
	picker.addEventListener('click', function (e) {
		if (!e.target.dataset.r) return;
		if (locked) { locked = false; paint(+e.target.dataset.r, +e.target.dataset.c); return; }
		cur = [+e.target.dataset.r, +e.target.dataset.c];
		R.value = cur[0];
		C.value = cur[1];
		locked = true;
		paint(cur[0], cur[1]);
	});
	paint(4, 4);

	/* ---------- Paste data ---------- */
	var MAX_ROWS = 2000, MAX_COLS = 60;
	var ta = document.getElementById('twr-new-paste');
	var status = document.getElementById('twr-new-paste-status');
	var preview = document.getElementById('twr-new-paste-preview');
	var headBox = document.getElementById('twr-new-paste-head');
	var pasteBtn = document.getElementById('twr-new-paste-go');
	var parsed = null;

	function detect(text) {
		var line = text.split('\n')[0] || '';
		var count = function (ch) { return line.split(ch).length - 1; };
		var tabs = count('\t'), semis = count(';'), commas = count(',');
		if (tabs && tabs >= semis && tabs >= commas) return ['\t', 'tab-separated (Excel or Sheets)'];
		if (semis > commas) return [';', 'semicolon-separated CSV'];
		if (commas) return [',', 'comma-separated CSV'];
		return ['\t', 'one column'];
	}

	/* Quote-aware: handles "a, b", "line\nbreak" and "" as used by Excel and CSV. */
	function parse(text, delim) {
		var rows = [], row = [], val = '', q = false;
		for (var i = 0; i < text.length; i++) {
			var ch = text[i];
			if (q) {
				if (ch === '"' && text[i + 1] === '"') { val += '"'; i++; }
				else if (ch === '"') q = false;
				else val += ch;
			} else if (ch === '"' && val === '') q = true;
			else if (ch === delim) { row.push(val); val = ''; }
			else if (ch === '\n' || ch === '\r') {
				if (ch === '\r' && text[i + 1] === '\n') i++;
				row.push(val); rows.push(row); row = []; val = '';
			} else val += ch;
		}
		if (val !== '' || row.length) { row.push(val); rows.push(row); }
		return rows
			.map(function (r) { return r.map(function (v) { return v.trim(); }); })
			.filter(function (r) { return r.some(function (v) { return v !== ''; }); });
	}

	function cellEl(tag, text) {
		var el = document.createElement(tag);
		el.textContent = text;
		return el;
	}

	function update() {
		var text = (ta.value || '').replace(/^﻿/, '');
		preview.innerHTML = '';
		parsed = null;
		if (!text.trim()) {
			status.textContent = 'Copy cells in Excel or Google Sheets, then paste them here.';
			pasteBtn.disabled = true;
			return;
		}
		var d = detect(text), rows = parse(text, d[0]);
		if (!rows.length) {
			status.textContent = 'No rows found in what you pasted.';
			pasteBtn.disabled = true;
			return;
		}
		var cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
		var cut = rows.length > MAX_ROWS || cols > MAX_COLS;
		rows = rows.slice(0, MAX_ROWS);
		cols = Math.min(cols, MAX_COLS);
		rows = rows.map(function (r) { var out = r.slice(0, cols); while (out.length < cols) out.push(''); return out; });
		parsed = rows;

		status.textContent = rows.length + (rows.length === 1 ? ' row' : ' rows') + ' × ' + cols + (cols === 1 ? ' column' : ' columns') + ', ' + d[1] +
			(cut ? '. Only the first ' + MAX_ROWS + ' rows and ' + MAX_COLS + ' columns are used.' : '.');

		var table = document.createElement('table'), head = headBox.checked;
		rows.slice(0, 6).forEach(function (r, i) {
			var tr = document.createElement('tr');
			r.forEach(function (v) { tr.appendChild(cellEl(head && i === 0 ? 'th' : 'td', v)); });
			table.appendChild(tr);
		});
		preview.appendChild(table);
		if (rows.length > 6) preview.appendChild(cellEl('p', '… and ' + (rows.length - 6) + ' more rows.'));
		pasteBtn.disabled = false;
		pasteBtn.textContent = 'Create table from ' + rows.length + (rows.length === 1 ? ' row' : ' rows');
	}

	if (ta) {
		var t;
		ta.addEventListener('input', function () { clearTimeout(t); t = setTimeout(update, 120); });
		headBox.addEventListener('change', update);
		update();
	}

	/* ---------- Create ---------- */
	form.addEventListener('submit', function (e) {
		e.preventDefault();
		var sub = e.submitter, fd = new FormData();
		fd.append('action', 'tablewright_create');
		fd.append('_ajax_nonce', T.nonce);
		fd.append('title', form.elements.title.value || '');
		fd.append('rows', R.value);
		fd.append('cols', C.value);
		var tpl = sub ? sub.value : '';
		if (tpl === '__paste') {
			if (!parsed) { ta.focus(); return; }
			fd.append('paste', JSON.stringify(parsed));
			fd.append('paste_head', headBox.checked ? '1' : '0');
			tpl = '';
		}
		fd.append('tpl', tpl);
		if (sub) sub.disabled = true;
		fetch(T.ajax, { method: 'POST', body: fd, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (j) {
				if (j.success) location.href = j.data.url;
				else { window.alert(j.data || 'Could not create the table.'); if (sub) sub.disabled = false; }
			})
			.catch(function () { window.alert('Could not reach the server. Try again.'); if (sub) sub.disabled = false; });
	});

	document.querySelectorAll('.twr-tpl-del').forEach(function (b) {
		b.addEventListener('click', function () {
			if (!window.confirm('Delete this template? Tables made from it are not affected.')) return;
			var fd = new FormData();
			fd.append('action', 'tablewright_template_delete');
			fd.append('_ajax_nonce', T.nonce);
			fd.append('id', b.dataset.id);
			fetch(T.ajax, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function () { b.closest('.twr-tpl').remove(); });
		});
	});
})();
