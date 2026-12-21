# Parametric Drawer System

**Open the designer: https://mateomodar.github.io/Parametric-Drawer-System/**

Design a 3D printable organizer that fits your drawer exactly. Draw the boxes on a plan, see the result in 3D and download the files for your printer. It runs in the browser, with nothing to install and no account.

![The designer: plan of the drawer on the left, 3D preview on the right](docs/images/overview.png)

- Any mix of box sizes, including L-shapes with a small box in the corner
- Connectors that clip the boxes together where their corners meet
- Adjustable height, wall thickness (1 to 5 mm), corner radius and wall angle (0 to 15°)
- Download as 3MF, sorted onto print plates, or as STL
- The same boxes as a customizable OpenSCAD model for MakerWorld

**Contents:** [Quick start](#quick-start) · [Plan the boxes](#plan-the-boxes) · [Settings](#settings) · [Connectors](#connectors) · [Download and print](#download-and-print) · [MakerWorld](#makerworld-and-openscad) · [Development](#development)

## Quick start

1. Measure the inside of your drawer and open the [designer](https://mateomodar.github.io/Parametric-Drawer-System/).
2. Enter **Inside width**, **Inside depth** and the box **Height**. Leave some room above the boxes so the drawer still closes.
3. Choose a layout under **Start from**, or build your own on the plan.
4. Enter the size of your **Print bed**. Boxes that are too large get a red outline.
5. Click **Download 3MF** and open the file in your slicer.

Print two small neighbouring boxes and one connector first, to check the fit on your printer.

Your last layout is remembered in your browser. Nothing is uploaded.

## Plan the boxes

The plan shows the drawer from above, with the front at the bottom.

| To do this | Do that |
|---|---|
| Add a box to one row or column | Click the **+** beside that row or below that column |
| Add a whole row or column | Click **Add row** or **Add column** |
| Split a box into equal parts | Click it, then a number at **Side by side** or **Front to back** |
| Make an L-shape | Click a box, then one of the four corner buttons |
| Draw a new box | Drag over the plan |
| Join boxes | Click one, then **Join with…**, then its neighbour (or Shift-click the neighbour) |
| Move an edge | Drag the round handles at the top and left |
| Set an exact column or row size | Click its number |
| Remove a box | Click it, then **Remove** (or press Delete) |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |

### Split a box

Click a box and choose a number from 2 to 6. The new boxes stay highlighted, so you can click another number to change the split, or **1** to go back to one box.

![One large box split into three boxes side by side](docs/images/split.png)

### Make an L-shape

Click a box, then the corner where the small box should go. The rest becomes an L. Drag the handles to change the size of the corner box.

![A small box in one corner, the rest of the large box is an L](docs/images/l-shape.png)

## Settings

![All settings: drawer, boxes, connectors, details and printer](docs/images/settings.png)

| Setting | What it does |
|---|---|
| Inside width, Inside depth | Inside size of the drawer |
| Play in the drawer | Total space left between the organizer and the drawer |
| Build as | **Loose boxes** print one by one. **One-piece tray** is a single part, has no connectors and must fit on the print bed |
| Height, Wall thickness | Size of the boxes and their walls |
| Corner radius | Rounding of the corners. Limited by the shortest side of a box |
| Wall angle | 0° is upright. With more, boxes get narrower towards the floor; the rim keeps its size |
| Connector type | **Level with the rim**, **On top of the rim** or **None** |
| Clip depth, Clip play | How far the clips reach down, and the total play around the wall (half on each side) |
| Snap bead | How far the bead on the clips clicks into the groove in the wall. 0 turns the snap off |
| Floor, Floor rounding | Floor thickness, and the curve between floor and wall |
| Gap between boxes | Space between neighbouring boxes at the rim. 0 (default): they touch. Raise it slightly if your printer prints boxes a little too large |
| Print bed | Used for the size warning and to sort parts onto plates |

If a value does not fit the smallest box, the designer uses the largest one that does and tells you.

## Connectors

![Connectors lifted above the boxes](docs/images/connectors.png)

Red dots on the plan show where connectors go: wherever the rounded corners of two or more boxes meet. **Lift connectors** shows them above the boxes, as in the picture. There are three usual kinds:

- **4 corners**, where four boxes meet
- **2 corners and a wall**, where two corners meet the side of a third box
- **2 corners at the drawer edge**

Each one fills the space between the rounded corners at the top and reaches over the walls with clips inside the boxes. A small bead near the clip tips clicks into a groove in the box wall.

With a wall angle, both sides of the connector's slot follow the slant, so the slot fits the wall from top to bottom. Its total play is the clip play. Because of the slant, the filling spreads the boxes slightly while you push the connector in, and they move back when it is fully in.

- **Fitting:** push them in from above until they click. Too tight: raise the clip play or lower the snap bead. Too loose: lower the clip play.
- **Level with the rim** cuts a 1.6 mm deep seat into the box rims, so the top is flat. **On top of the rim** leaves the boxes plain.
- **They only fit the settings they were made with.** After changing the corner radius, wall thickness, wall angle or gap, print new ones.
- **Left out:** where the next corner is too close, there is no room for a connector. The designer says how many are missing.

## Download and print

![The print list and the design code for MakerWorld](docs/images/export.png)

- **3MF:** one file per print plate. If there are several plates, you get a ZIP, so unzip it first. Connectors have a plate of their own, so you can print them in another color.
- **STL:** a ZIP with one file per different part. The file name says how often to print it.
- **Box numbers:** every box has its number on the plan, in the parts list and in the file names, and it is engraved 0.2 mm deep in its underside. Boxes with the same number are the same part and can go in any place with that number. Both downloads also hold `layout.png`, a picture of the plan with the numbers and sizes.
- **Save settings** downloads a small file (`drawer-organizer-settings.json`) with all settings and the layout, but no 3D data. **Open settings** loads it again, on any computer.
- **Rim variants** are boxes of the same size with a connector against one of their straight sides. Keep them apart when printing. All other boxes of the same size are the same part, because every outside corner gets a seat and a groove, whether a connector goes there or not.

Parts are already turned the right way round: boxes stand on their floor and connectors lie upside down. They are made to print without supports.

## MakerWorld and OpenSCAD

The folder `makerworld/` holds the same organizer as an OpenSCAD model, for MakerWorld's Parametric Model Maker:

- `drawer_organizer.scad` is the file to upload. It sorts the parts onto up to 24 plates and exports 3MF.
- `drawer_organizer_stl.scad` is for STL files and for OpenSCAD on your computer.

On MakerWorld there are three ways to set up a drawer, from easy to flexible:

1. **Pick a layout** and enter the drawer size. The layout is stretched to fit.
2. **Draw with letters:** one field per row, from the back to the front of the drawer. The same letter means the same box; a dot leaves a gap.

   ```
   row_1 = "AAB"      A is an L-shape with the small box C in its corner
   row_2 = "ACB"      B is a long box on the right
   column_widths = "100,50,*"    mm, * takes the rest; or ratios like 2,1,1; empty = all equal
   ```

3. **Design code:** design the drawer in this web designer, click **Copy** next to *Design code* and paste it into the *Design code* field on MakerWorld. It carries every setting except printer and colors.

Choose **Connector test** under *Make* to print four small corners and one connector before the whole drawer.

See `makerworld/LISTING.md` for the upload steps and a ready description.

## Development

There is no build step. To run it on your computer:

```
git clone https://github.com/mateomodar/Parametric-Drawer-System.git
cd Parametric-Drawer-System
npx serve .
```

Then open the address it prints. Opening `index.html` directly does not work, because browsers block modules from `file://`.

| File | Contents |
|---|---|
| `src/layout.js` | The grid, all edits, presets and the text format |
| `src/geometry.js` | Boxes, connectors and sorting onto plates |
| `src/export.js` | STL, 3MF and ZIP files |
| `src/app.js`, `src/view.js` | Interface and 3D preview |
| `makerworld/parts/` | Source of the two OpenSCAD files; run `sh makerworld/build.sh` after editing |

`npm install && npm test` makes 400 random layouts and checks that every part is a closed mesh. On a sample of them it also checks that connectors do not cut into the boxes.

To update the website, push to `main`. GitHub Pages does the rest.

## License

[MIT](LICENSE). The designer uses [three.js](https://threejs.org) (MIT, loaded from jsDelivr) and [manifold-3d](https://github.com/elalish/manifold) 4.0.0 (Apache-2.0, in `vendor/`, see [its license](vendor/manifold.LICENSE)).
