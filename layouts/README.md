# Layouts

Table layouts kept for future years. Every `.json` file in this folder shows up
in the planner's **Desades…** list, under "Al repositori (per a tothom)", for
everyone and on every device.

## Adding a layout

The easy way: in the planner, click "connecta amb GitHub" once (see the main README for the token), then **Desa** commits layouts here by itself.

By hand:

1. In the planner, give the layout a name (for example "Nadal 2026") and click
   **⬇ Exportar**. The browser downloads a file such as `nadal-2026.json`.
2. Put that file in this folder: on github.com, open `layouts/`, then
   **Add file → Upload files**, and commit.
3. After GitHub Pages redeploys (a minute or two), the layout is in the list.

To remove one, delete its file here. To rename one, edit its `"name"` field.

The file holds the tables and the element sizes and display options. The room
itself isn't stored, as it is fixed.
