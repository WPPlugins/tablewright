=== Tablewright ===
Contributors: quicklaunchstudio
Tags: table, responsive table, table builder, pricing table, comparison table
Requires at least: 6.0
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.4.2
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Build beautiful, responsive tables with a visual editor: paste from Excel or Google Sheets, style any cell, and look great on phones.

== Description ==

**Tablewright** is a visual table builder for WordPress. Paste your data from Excel, Google Sheets or a CSV file, then style the whole table, a row, a column or a single cell, the way you would in a spreadsheet. Your tables look right on every screen: on phones, rows can scroll, stack as labelled cards or squeeze to fit.

Use it for pricing tables, comparison tables, opening hours, timetables, specifications, price lists and any data you want to show clearly.

= A spreadsheet-style editor =

* Click, shift-click or drag to select cells; type to edit in place.
* Paste straight from Excel, Google Sheets or CSV, preview it, then replace the table or add rows to the end. Styles are kept.
* Merged cells (colspan and rowspan), undo and redo, CSV import and export.
* Keyboard shortcuts you already know: Enter, Tab, arrows, Ctrl+Z, Ctrl+S.

= Style every layer =

* Style layers: table → column → row → cell. Each layer only overrides what you change.
* Full colour picker with opacity, hex/RGB/HSL input, recent colours and table palette swatches.
* Google Fonts picker with live previews by category, plus system fonts. Fonts are hosted on your own site by default, so visitors never contact Google.
* Icon library with search (Lucide). Icons are inline SVG, so only the icons you use reach the page.
* Three built-in styles and an opening-hours template to start from.

= Responsive by design =

* Phone layouts: scroll sideways, stack rows as labelled cards, or squeeze to fit. Merged cells are repeated into each card so nothing goes missing.
* Live tablet and phone previews right in the editor.
* Sorting and search for your visitors.

= Works everywhere =

* A native **Tablewright table** block for the block editor.
* A shortcode, `[tablewright id="12"]`, for Elementor, Divi, Beaver Builder, the classic editor and any theme.
* Fast and light: only the CSS and icons a table needs reach the page.

= Tablewright Pro =

Everything above is free and stays free. [Tablewright Pro](https://webacetechs.in/products/tablewright/) is a separate add-on that adds:

* More phone layouts: accordion, compare columns, hide columns and a pinned first column.
* Separate tablet layouts.
* Button and image cells, and Font Awesome icons.
* Pagination and a sticky header for long tables.
* Four extra styles and two extra templates, and saving your own styles and templates.

[See Pro plans and prices](https://webacetechs.in/products/tablewright/#pricing)

= Privacy =

By default (Settings → Google Fonts loading → "Host fonts on this site") the
fonts a table needs are downloaded into uploads/tablewright/fonts once, so
visitors' browsers never contact Google. This is the recommended setting for UK
and EU sites. Anonymous usage stats are off unless you switch them on.

== External services ==

Tablewright works on your own server. It connects to these outside services,
and only for the reasons below.

**Google Fonts** (Google LLC), only when a table uses a Google font:

* "Host fonts on this site" (the default): your server downloads the font's
  CSS and font files from fonts.googleapis.com and fonts.gstatic.com once and
  keeps them in uploads/tablewright/fonts. Only the font names and weights are
  sent.
* "Load from Google": each visitor's browser loads the fonts from Google, which
  receives the visitor's IP address and browser details.
* In the table editor (wp-admin only) the font picker loads font previews from
  Google so you can see each font; your browser's IP address reaches Google.

Google Fonts [terms](https://developers.google.com/fonts/terms) and
[privacy policy](https://policies.google.com/privacy).

**Quick Launch Studio anonymous stats** (off unless you switch it on). When you
answer yes to "Help improve Tablewright?", or tick Settings → Privacy → "Share
anonymous stats", Tablewright sends one request a day to
https://quicklaunchstudio.in/api/stats/v1/tablewright with a random number made
on your site, the plugin version, your WordPress and PHP versions (major.minor),
whether Pro is active and whether the plugin was installed in the last 30 days.
It never sends your site's address, name, email or content; the server keeps the
number only as a code that changes every day and reads which country the request
came from without keeping your IP address. Switching it off deletes the random
number. Quick Launch Studio [terms](https://quicklaunchstudio.in/terms/) and
[privacy policy](https://quicklaunchstudio.in/privacy/).

**MailerLite newsletter** (only if you subscribe). Tablewright → More tools has
a newsletter form. Only when an administrator types an email address, ticks the
consent box and clicks Subscribe does the plugin send that email address to
MailerLite (MailerLite Limited), which runs our newsletter list, at
https://assets.mailerlite.com/. Nothing is sent when the page is opened; its
product list is part of the plugin. MailerLite
[terms](https://www.mailerlite.com/legal/terms-of-service) and
[privacy policy](https://www.mailerlite.com/legal/privacy-policy).

== Installation ==

= Install =

1. In your WordPress dashboard go to **Plugins → Add New Plugin** and search for "Tablewright".
2. Click **Install Now**, then **Activate**.
3. Open **Tablewright** in the admin menu.

Or download the zip, go to **Plugins → Add New Plugin → Upload Plugin**, choose the file and click **Install Now**.

= Make your first table =

1. Go to **Tablewright → Add new**. Pick a size or a template, or paste data from a spreadsheet.
2. Edit in the visual editor and click **Save** (Ctrl+S).
3. Add it to a page: insert the **Tablewright table** block, or copy the shortcode from the editor's top bar, for example `[tablewright id="12"]`, into any page builder or the classic editor.

Optional shortcode attribute: `class="my-class"` adds CSS classes to the wrapper.

= Editor shortcuts =

* Type or Enter/F2: edit the selected cell. Enter saves and moves down, Tab moves right, Esc cancels.
* Shift+Enter: line break inside a cell.
* Arrow keys: move the selection. Shift-click: extend it.
* Delete: clear the selected cells' text.
* Ctrl+Z / Ctrl+Shift+Z: undo / redo. Ctrl+S: save.
* Click the A, B, C… or 1, 2, 3… handles to select whole columns or rows.

= Add Tablewright Pro =

1. Buy a plan on the [Tablewright Pro page](https://webacetechs.in/products/tablewright/#pricing) and download the Pro zip from your order email or account.
2. Keep the free plugin installed and active, then upload and activate the Pro zip under **Plugins → Add New Plugin → Upload Plugin**.
3. Open **Tablewright → Licence** and type the order number and email from your receipt.

== Frequently Asked Questions ==

= Can I import my existing spreadsheet? =

Yes. Copy the cells in Excel or Google Sheets and paste them into **Add new** or the editor's Paste data box, or import a CSV file.

= Does it work with Elementor, Divi or Beaver Builder? =

Yes. Tablewright works anywhere a shortcode works, and as a native block in the block editor.

= Will my tables work on phones? =

Yes. Choose per table whether rows scroll sideways, stack as labelled cards or squeeze to fit, and check each one in the editor's live phone and tablet previews.

= Do Google Fonts slow my site down or affect GDPR? =

By default the fonts a table uses are downloaded once and served from your own site, so visitors never contact Google. You can switch to loading them from Google under **Tablewright → Settings**.

= Can visitors sort and search a table? =

Yes. Switch on sorting and search in the table's settings.

= Is the free version limited? =

No. Everything in the free plugin works without a trial or a paywall, with as many tables as you like (each up to 2,000 rows and 60 columns, the same as Pro). Pro adds extra layouts, cell types and styles.

= Where do I buy Pro, and what happens when the licence ends? =

On the [Tablewright Pro page](https://webacetechs.in/products/tablewright/#pricing). Pro keeps working and your tables stay as they are when the licence ends; you only stop getting new versions and support until you renew.

== Screenshots ==

1. The visual editor: select cells and style the table, a row, a column or a single cell.
2. A styled pricing table on the front end.
3. Live phone preview with rows stacked as labelled cards.
4. Paste data straight from Excel or Google Sheets, with a preview.
5. Start a new table from a size, a template or pasted data.
6. All your tables, with their shortcodes.

== Credits ==

* Lucide icons, ISC licence: assets/data/LICENSE-lucide.txt
* Pickr colour picker, MIT licence: assets/vendor/pickr/LICENSE.txt
* Google Fonts metadata from google-font-metadata.

== Changelog ==

= 1.4.2 =
* Security: the table editor only opens a table you are allowed to edit. Before, anyone who could write posts could load another user's table into the editor by its id.
* Security: stored table data is cleaned again every time it is read, and table styles are escaped as they are printed (colours, sizes, fonts and keywords are each checked), so a table's CSS can only ever hold safe values.

= 1.4.1 =
* The plugin's author is now shown as Quick Launch Studio. No other changes.

= 1.4.0 =
* Every name Tablewright keeps in your database now starts with "tablewright" (it was "twr"), so it can never clash with another plugin. Your tables, settings, saved styles and templates move over by themselves the first time the site loads after the update.
* Hosted Google Fonts now live in uploads/tablewright/fonts (moved from uploads/tablewright-fonts). Downloads are size-limited, only font files are accepted, and a font or stylesheet is only saved once it was written completely.
* Table styles are added the WordPress way (wp_add_inline_style) instead of inline style tags.
* Tablewright Pro needs version 1.4.0 with this version.

= 1.3.7 =
* More tools: Quick Launch Migrate is now on WordPress.org, so its card offers "Install free" (Plugins → Add New) instead of linking to our site.

= 1.3.6 =
* More tools: Smart Vault Migrate is now listed as Quick Launch Migrate, linking to quicklaunchstudio.in/quick-launch-migrate.

= 1.3.5 =
* New Tablewright → More tools page, for administrators only: our other plugins (with links to their pages), our website services, and an optional newsletter signup. Nothing is loaded from outside when it opens, and nothing in Tablewright changes or is locked.

= 1.3.4 =
* Fixed a PHP 8.1+ "deprecated" notice (strip_tags() given null) on the table editor screen, which had no page title.

= 1.3.3 =
* The Upgrade to Pro screen explains how to install Pro after buying (download, upload, licence), with an Upload Pro button.

= 1.3.2 =
* Full readme with installation steps, FAQ, screenshots and the Tablewright Pro plans.

= 1.3.1 =
* Plugin name is "Tablewright" (WordPress.org takes the address from it).
* "Get Pro" buttons now open the Tablewright Pro page (they had no address).

= 1.3.0 =
* Ready for WordPress.org: updates now come from WordPress.org. Tablewright Pro 1.3.0 updates itself.
* New tables host their Google Fonts on your site by default, so visitors never contact Google.
* Anonymous stats, off until you say yes (Settings → Privacy).
* New "External services" section in this readme.

= 1.2.0 =
* Updates now come from Quick Launch Studio (Dashboard → Updates, as usual).
* Delivers Tablewright Pro updates for sites with an active Pro licence.

= 1.1.0 =
* Paste data box for Excel, Google Sheets and CSV, with preview, replace or append.
* New table screen: start a table straight from pasted data, sized to fit.
* Size picker locks on click.
* Live tablet and phone previews in the editor.
* Card layout repeats merged cells into each card and hides empty cells.
* Add-on API for Tablewright Pro.

= 1.0.0 =
* First release.

== Upgrade Notice ==

= 1.4.2 =
Security update: tighter access checks in the table editor and safer table styles. No changes to your tables.

= 1.4.0 =
Renames Tablewright's internal names; your tables move over by themselves. If you use Tablewright Pro, update it to 1.4.0 too.

= 1.3.4 =
Removes a PHP notice on the table editor. No changes to your tables.

= 1.3.3 =
Clearer steps for adding Tablewright Pro after buying.

= 1.3.2 =
Readme update. No changes to your tables.

= 1.3.1 =
Fixes the "Get Pro" buttons.

= 1.3.0 =
Updates now come from WordPress.org. Update Tablewright Pro to 1.3.0 at the same time.
