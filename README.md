# Drawer organizer designer

Design a 3D printable organizer for any drawer: mixed box sizes, split boxes, L-shapes with a small box in the corner, slanted walls, and connectors that clip the boxes together where their corners meet. Two ways to use it, with the same layout text in both:

- **Web designer** (`index.html`): plan editor, live 3D preview, 3MF and STL download. Everything runs in the browser.
- **MakerWorld / OpenSCAD model** (`makerworld/`): the same boxes as a customizable model.

## Web designer

Run it locally with `npx serve .` and open the address it prints. Opening the file directly does not work, because browsers block modules from `file://`.

To put it online: push this folder to GitHub, then Settings > Pages > Deploy from a branch > `main`, folder `/ (root)`. There is no build step. three.js is loaded from jsDelivr.

| To do this | Do that |
|---|---|
| Add a box to one row or column | Click the + beside that row or below that column |
| Add a whole row or column | Add row, Add column |
| Split a box | Click it, then click a number at Side by side or Front to back. Another number right after changes the split, 1 undoes it |
| L-shape with a small box in the corner | Click the box, then one of the four corner buttons |
| Draw a box | Drag over the plan |
| Join boxes | Click one, Join with…, click the next (or Shift-click) |
| Move a grid line | Drag the round handles |
| Exact column or row size | Click its number |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |

3MF: one file per print plate, as a ZIP if there are several. STL: a ZIP with one file per different box; the name says how often to print it.

## Connectors

A connector goes to every point where the rounded corners of two or more boxes meet (red dots on the plan):

- **4 corners**, where four boxes meet
- **2 corners and a wall**, where two corners meet the side of a third box
- **2 corners at the drawer edge**

Each one fills the space between the rounded corners at the top and reaches over the walls with clips inside the boxes. Its shape is computed from the corner radius, wall thickness, wall angle and gap, so **print new connectors after changing any of these**.

*Level with the rim* cuts a 1.6 mm deep seat into the box rims, so the top is flat. *On top of the rim* leaves the boxes plain. Push connectors in from above. If they are too tight or loose, change the clip play. They print upside down, without supports.

With a wall angle the boxes get narrower towards the floor. The rim keeps its size. The clips follow the slant; the filling stays straight, because it has to slide in from above.

## MakerWorld model

- `drawer_organizer.scad`: for MakerWorld. Fills up to 24 plates. MakerWorld offers only 3MF for multi-plate scripts.
- `drawer_organizer_stl.scad`: for STL and desktop OpenSCAD.

Both are generated: edit the files in `makerworld/parts/` and run `sh makerworld/build.sh`.

### Layout text

```
map     = "AAB/ACB"      same letter = same box, / = next row (back to front), . = empty
columns = "100,50,*"     mm or ratios; * takes what is left; empty = all equal
rows    = "1,2"
```

Here A is an L-shape with the small box C in its corner. Plain numbers are scaled to fill the drawer; with a `*` they are exact mm. There are 62 letters and digits, so at most 62 boxes.

## Tests

`npm install && npm test` makes 400 random layouts, checks that every mesh is closed and that connectors do not cut into the boxes.

## License

MIT. `vendor/` holds [manifold-3d](https://github.com/elalish/manifold) 4.0.0, Apache-2.0 (see `vendor/manifold.LICENSE`).
