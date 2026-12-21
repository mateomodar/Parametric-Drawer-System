# MakerWorld listing

## Before you upload

- **Print first.** MakerWorld needs real photos of the printed model: a cover photo and at least three from different angles. Print the connector test and at least part of a drawer.
- **Test in the Parametric Model Maker.** Open MakerWorld > MakerLab > Parametric Model Maker, open `drawer_organizer.scad`, try a few layouts and the connector test, and check that the 3MF downloads. Look at the assembly view: notes such as "Red boxes are larger than your printer" appear there in red.
- **AI label.** The model code was written with an AI assistant. MakerWorld asks for the "AIGC" label on models that are "primarily or entirely AI-generated". Read the current rule and set the "AI-Generated Content" field under Model Information accordingly.
- **Links.** MakerWorld's community guidelines restrict links to outside websites. The description below has none, and the model works without the web designer. Check the current guidelines before adding a link to your GitHub page.

## Upload steps

1. MakerWorld > **Upload**. Add the photos, then under raw model files upload `drawer_organizer.scad` (only this one).
2. Wait until the **Customize** button is offered for the model, then open it once and generate a model to check it.
3. Optional: add a print profile from Bambu Studio for the default layout, with photos of that print.
4. Category: *Household* > *Organization* or similar. License: as you like (the code is MIT on GitHub).
5. Fill in the title, description and tags below, then publish.

## Title

Parametric Drawer Organizer with Connectors – any drawer size, L-shapes, slanted walls

## Description

A drawer organizer that fits your drawer to the millimetre. Click **Customize**, enter the inside size of your drawer and pick a layout, or draw your own.

**What you can set**
- Drawer width, depth and box height
- Layout: ready-made layouts, an even grid, or your own drawing with letters (boxes of any size, L-shapes with a small box in the corner, gaps)
- Wall thickness 1–5 mm, corner radius, wall angle 0–15°
- Connectors that clip the boxes together where their corners meet, level with the rim or on top
- Your printer size: parts are sorted onto plates that fit it

**How to use it**
1. Measure the inside of your drawer. Leave a few millimetres above the boxes so it still closes.
2. Under *Start here*, choose **Connector test** and print it first: four small corners and one connector, about 5 g. If the clip is too tight, raise *Play of the clips*; if it is too loose, lower it.
3. Switch back to **Whole drawer**, set your drawer and layout, and download the 3MF.

**Draw with letters**
Each row field is one row of boxes, from the back of the drawer to the front. The same letter means the same box; a dot leaves an empty space. Example:

```
row_1 = AAB
row_2 = ACB
```

A is an L-shape, C is a small box in its corner, B is a long box on the right. *Column widths* and *Row depths* take mm (100,50,*) or ratios (2,1,1).

**Printing**
- No supports needed. Boxes stand on their floor, connectors print upside down.
- Connectors are on plates of their own, so they can be in another color.
- Boxes with the same size but different connector seats are separate parts: keep them apart.
- If a box is larger than your printer, it turns red in the preview. Add a column or row there.
- After changing wall, corner radius, wall angle or gap, print new connectors.

**Tips**
- PLA or PETG, 0.2 mm layers. With 1–1.2 mm walls, check that your slicer prints them as two lines.
- Boxes that are larger than your printer cannot be exported. MakerWorld then shows an error. Split them.

## Tags

drawer organizer, drawer insert, parametric, customizable, organizer, storage, bins, connectors, gridfinity alternative, desk organizer, openscad
