# Taules Sant Esteve

A drag-and-drop planner for arranging lunch tables in the living room, for big family meals of 20–30 people.

**Live site:** https://mapama247.github.io/taules_sant_esteve/

## How to use it

- Drag a card from **Afegir taules** or **Afegir mobles** into the room, or click one to drop it in the first free spot.
- The house's own tables and furniture are ready to add, with no measuring: **Taula plegable** (180 × 74, 8 places), **Taula menjador** (160 × 78.5, 8 places), **Taula cuina** (120 × 80, 6 places), **Taula terrassa** extended (230 × 100, 10 places), and **Sofà** (215 × 95), **Taula centre** (93 × 93), **Tocadiscos** (75 × 37.5), **TV** (120 × 60) and **Bufet** (160 × 45). Their name is drawn on the plan (a table's as «T. menjador»). Changing one's size with **Ajustar** drops the name (changing only a table's seats keeps it). They're listed in `PRESETS` at the top of `app.js`.
- On a first visit the room already holds the usual furniture: the TV (120 × 60 cm) against the right wall, above the fireplace, the Bufet (160 × 45 cm) along the top wall, and the Tocadiscos (75 × 37.5 cm) in the top right corner. **Buidar** puts them back in place. They're ordinary furniture: move, resize or delete them if they have been taken out. The starting layout is `DEFAULT_LAYOUT` at the top of `app.js`.
- **Taula plegable** is the default table (180 × 74 cm unless changed under «Ajustar mides»; always 3 seats per long side and 1 per short side). **Taula rectangular** is a table with its own length × width and seats per long and short side, typed in before adding it; changing the default table size doesn't affect it.
- **Taula rodona** is a round table: type how many people sit at it (12 by default) and how many cm of edge each one gets (60 by default). Its circumference is people × cm, so the diameter is that divided by π (6 people × 60 cm ≈ Ø 115 cm), shown on the table in the plan. The chairs stand evenly around it, facing the centre, and turn red when they touch something, like any other chair.
- On phones the cards sit two per row.
- **Moble rectangular** (dark grey custom furniture) is for anything else that takes up floor space, like a sideboard or a plant. Type its width × length (60 × 60 cm by default), then add it the same way. In any card's size boxes, Enter adds the element right away. It has no seats, may stand against a wall, and blocks any chair that would end up where it is. Double-click a piece in the room to change its size; it stays centred where it is.
- Drag tables to move them; they follow the mouse freely, to the centimetre. Group pushes tables together with no gaps.
- Rotate by 90° with R, a double-click or the **Girar** button. On a touch screen a double tap turns any element, furniture included. To turn to any angle, drag the round handle above the selection (1° steps, pulled onto multiples of 15°; Shift for 15° steps only). Tilted elements are checked for overlaps, walls, the walkway and doors like straight ones; group tilted tables to push them together.
- Select several tables with Ctrl- or Shift-click, by dragging a box on the empty floor, or with Ctrl+A. Dragging any selected table moves the whole group, and rotate, duplicate, delete and the arrow keys apply to all of them.
- **Group** (Ctrl+G) pushes the selected tables together so they touch, with no gaps, and joins them into one unit: clicking any of them selects the whole group, so it moves, rotates, duplicates and deletes like a single big table. **Ungroup** (Ctrl+Shift+G) splits it again. A faint dashed outline shows each group.
- **Ajustar** changes the size of the selected element (with a group selected, the one last clicked); double-clicking furniture does the same with a mouse, and on a touch screen a long press opens it: hold a finger still on any element for half a second (the phone buzzes), then lift it. On phones the size box always shows centred at the top of the screen, clear of the keyboard. Furniture: width × length. Rectangular table: width × length and seats per long × short side. Round table: people × cm per person. IKEA table: changing it turns that one table into a rectangular table. The whole edit is one undo step.
- **Ctrl+D** duplicates the selection (there is no button for it).
- **R** or double-click rotates a table, **Del** deletes it, the arrow keys nudge it (hold Shift for 10 cm). You can also drag a table out of the room to delete it.
- On a phone or tablet, pinch the plan with two fingers to zoom in (up to 5×) and move both fingers to pan. Zooming out stops at the whole room.
- The counter in the top-right corner shows how many people fit.

## Seat counting

- A table seats 3 people on each long side and 1 on each short side.
- Where another table or piece of furniture is pushed right against a side, that side's chairs disappear: two tables joined on the long side seat 10, not 16.
- Every chair drawn counts. A chair turns **red** when its square touches something: a wall, the walkway margin (while shown), a door swing (while shown: the left door by default, the right one only when ticked, since it usually stays wide open), another table, a piece of furniture or another table's chair. Otherwise it's **blue**. Whether a red chair really has room is left to your eye.
- To remove a single chair, double-click it and press Delete (button or key). It stays removed when the table is moved, rotated, duplicated or shared. While the table is selected, removed chairs show as dashed outlines; double-click one to bring the chair back.
- Tables are only marked (red dashed outline) when they overlap another element or stand outside the room. Hover over one to see what's wrong.

## Settings

The walkway margin (hidden each time the page opens; tick «Marge de pas» to show it) and the drawn chair size can be changed in the side panel; so can the IKEA table's length and width (180 × 74 cm by default; its seats stay 3 + 1 per side) (`DEFAULTS` in `app.js`). The room itself is fixed: its measurements are the defaults at the top of `app.js`. They are stored in the browser with the current layout. Layouts can be saved by name, or shared with a link that contains the whole setup.

## Keeping layouts for next year

Layouts in the repo's [`layouts/`](layouts/) folder appear in the **Desades…** list under "Al repositori", for everyone on every device. There are two ways to put one there:

- **Desa, connected to GitHub.** Click "connecta amb GitHub" under the buttons and paste a GitHub token. From then on, **Desa** commits the layout straight to `layouts/<name>.json` (saving again under the same name updates it). The token is kept only in that browser; "desconnecta" forgets it. To make one: GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token, with *Repository access: Only select repositories* → this repo, and *Permissions → Contents: Read and write*.
- **Exportar** downloads the layout as a `.json` file to upload into `layouts/` by hand.
- **PDF** opens the browser's print window: pick «Desa com a PDF». The page holds only the plan, as large as an A4 sheet allows, with no title, counter or browser header and footer. The layout's name, if typed, becomes the file name.

Without a connection, **Desa** saves only in the current browser. The site finds the files through the GitHub API, so the repo must be public. New layouts are listed straight away in the browser that saved them, and for everyone else once GitHub Pages has redeployed (a minute or two).

## Hosting

This is a static site with no build step (`index.html`, `style.css`, `app.js`). To publish it, enable GitHub Pages under **Settings → Pages**, choosing **Deploy from a branch**, branch `main`, folder `/ (root)`.

To run it locally:

```bash
python3 -m http.server 8765
```
