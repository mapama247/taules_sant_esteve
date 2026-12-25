# Taules Sant Esteve

A drag-and-drop planner for arranging lunch tables in the living room, for big family meals of 20–30 people.

**Live site:** https://mapama247.github.io/taules_sant_esteve/

## How to use it

- Drag a table from **Add elements** into the room, or click one to drop it in the first free spot.
- On a first visit the room already holds the TV cabinet (a 120 × 60 cm piece of furniture) against the right wall, above the fireplace. It's ordinary furniture: move it, resize it, or delete it if it has been taken out. The starting layout is `DEFAULT_LAYOUT` at the top of `app.js`.
- **Taula plegable ikea** is the default table (its size and seats are set under *Mides dels elements*). **Taula personalitzada** is a table with its own length × width and seats per long and short side, typed in before adding it; changing the default table size doesn't affect it.
- **Custom furniture** (dark grey) is for anything else that takes up floor space, like a sideboard or a plant. Type its width × length (60 × 60 cm by default), then add it the same way. It has no seats, may stand against a wall, and blocks any chair that would end up where it is. Double-click a piece in the room to change its size; it stays centred where it is.
- Drag tables to move them; they follow the mouse freely, to the centimetre. Group pushes tables together with no gaps.
- Rotate by 90° with R, a double-click or the Rotate button. To turn to any angle, drag the round handle above the selection (1° steps, pulled onto multiples of 15°; Shift for 15° steps only). Tilted elements are checked for overlaps, walls, the walkway and doors like straight ones; group tilted tables to push them together.
- Select several tables with Ctrl- or Shift-click, by dragging a box on the empty floor, or with Ctrl+A. Dragging any selected table moves the whole group, and rotate, duplicate, delete and the arrow keys apply to all of them.
- **Group** (Ctrl+G) pushes the selected tables together so they touch, with no gaps, and joins them into one unit: clicking any of them selects the whole group, so it moves, rotates, duplicates and deletes like a single big table. **Ungroup** (Ctrl+Shift+G) splits it again. A faint dashed outline shows each group.
- **R** or double-click rotates a table, **Del** deletes it, the arrow keys nudge it (hold Shift for 10 cm). You can also drag a table out of the room to delete it.
- The counter in the top-right corner shows how many people fit.

## Seat counting

- A table seats 3 people on each long side and 1 on each short side (both can be changed in the settings).
- A seat is lost when another table covers at least half of it. Two tables joined on the long side seat 10, not 16.
- The walkway margin is the band along the walls that must stay free for walking. While it is shown, tables and chairs must stay out of it: a chair that reaches into it turns red and isn't counted. Untick "Walkway margin" to ignore it; then a seat is lost only when there is less than one chair depth to the wall. Likewise, while "Door clearance" is ticked, a chair that would block a doorway is lost.
- To remove a single chair, double-click it and press Delete (button or key). It stays removed when the table is moved, rotated, duplicated or shared. While the table is selected, removed chairs show as dashed outlines; double-click one to bring the chair back.
- Chair colours: blue chairs count. Orange chairs are back-to-back with another table's chairs and have too little room between them, but they still count. Red chairs don't count, because they are too close to a wall or another table, reach into the walkway margin, or block a door.
- A table with a problem (overlapping another table, in the walkway margin, or blocking a door) gets a red dashed outline and a "!" badge. Hover over it to see what's wrong.

## Settings

Table size, seats per side, walkway margin, chair depth and door clearance can be changed in the side panel. The room itself is fixed: its measurements are the defaults at the top of `app.js`. They are stored in the browser with the current layout. Layouts can be saved by name, or shared with a link that contains the whole setup.

## Keeping layouts for next year

**Desa** saves a layout in this browser only. To keep one for good, and for everyone, click **⬇ Exportar** and add the downloaded `.json` file to the [`layouts/`](layouts/) folder of this repo. Every file there appears in the **Desades…** list under "Al repositori (per a tothom)". On GitHub Pages the site finds the files through the GitHub API (so the repo must be public); locally it reads the folder listing of the dev server. See [`layouts/README.md`](layouts/README.md).

The room's default dimensions were measured in the room: 410 × 695 cm, with a 70 cm deep fireplace and shelf block along the right wall that starts 370 cm from the top wall (135 cm below the right door). The door and window positions are set in `DOORS` and `WINDOWS` at the top of `app.js`. Tick "Wall measurements" to see them as measured chains along the left and right walls (door widths, window widths, the fireplace, and the gaps between them). Each door's yellow zone is the quarter circle its leaf sweeps when it opens. Untick "Door clearance" when the doors will stay shut or fully open for the day: the zones are then ignored and chairs in them count again (blue).

## Hosting

This is a static site with no build step (`index.html`, `style.css`, `app.js`). To publish it, enable GitHub Pages under **Settings → Pages**, choosing **Deploy from a branch**, branch `main`, folder `/ (root)`.

To run it locally:

```bash
python3 -m http.server 8765
```
