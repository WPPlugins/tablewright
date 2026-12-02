/* Tablewright block: pick a table, preview it server-side. */
(function (wp) {
	if (!wp || !wp.blocks) return;
	var el = wp.element.createElement;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var C = wp.components;
	var BE = wp.blockEditor;
	var SSR = wp.serverSideRender;
	var urls = window.TABLEWRIGHT_BLOCK || { editUrl: '', newUrl: '' };

	wp.blocks.registerBlockType('tablewright/table', {
		apiVersion: 2,
		title: 'Tablewright table',
		description: 'Insert a table made in Tablewright.',
		icon: 'editor-table',
		category: 'widgets',
		keywords: ['table', 'pricing', 'timetable', 'comparison'],
		attributes: { id: { type: 'number', default: 0 } },
		edit: function (props) {
			var blockProps = BE.useBlockProps();
			var st = useState(null), tables = st[0], setTables = st[1];
			useEffect(function () {
				wp.apiFetch({ path: '/wp/v2/tablewright-tables?per_page=100&_fields=id,title&context=edit' })
					.then(function (rows) { setTables(rows); })
					.catch(function () { setTables([]); });
			}, []);
			var options = [{ label: tables ? 'Choose a table…' : 'Loading tables…', value: 0 }].concat((tables || []).map(function (t) {
				return { label: (t.title && (t.title.raw || t.title.rendered)) || ('Table #' + t.id), value: t.id };
			}));
			var picker = el(C.SelectControl, {
				label: 'Table', value: props.attributes.id, options: options,
				onChange: function (v) { props.setAttributes({ id: parseInt(v, 10) || 0 }); }
			});
			var link = props.attributes.id
				? el(C.ExternalLink, { href: urls.editUrl + props.attributes.id }, 'Edit this table')
				: el(C.ExternalLink, { href: urls.newUrl }, 'Create a new table');
			return el('div', blockProps,
				el(BE.InspectorControls, null, el(C.PanelBody, { title: 'Table' }, picker, link)),
				props.attributes.id
					? el(SSR, { block: 'tablewright/table', attributes: props.attributes })
					: el(C.Placeholder, { icon: 'editor-table', label: 'Tablewright table', instructions: 'Choose a table to show here.' }, picker, el('div', { style: { width: '100%', marginTop: '8px' } }, link))
			);
		},
		save: function () { return null; }
	});
})(window.wp);
