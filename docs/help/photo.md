# Photo panel

The Photo panel changes the picture that the text art reads. Changes here redraw the text art, unless you locked it in the Text art panel.

## Crop and turn

- **Crop**: choose the Crop tool (C), or click **Crop on the canvas** here. Drag the corners and sides; drag inside the box to move it. Pick a shape: Free, Original, 1:1, 4:5, 3:2, 2:3, 16:9 or 9:16. Enter, a double-click or **Apply crop** applies it. **Reset crop** brings back the whole photo.
- **⟲ Left** and **⟳ Right** turn the photo by a quarter. **Flip ↔** and **Flip ↕** mirror it.
- **Artboard tool** (Shift C, or **Image → Artboard tool**): drag the edges of the artboard out to add space, or in to trim it, like Crop but past the picture. Drag inside to move the box, and hold Shift to keep its shape. The bar on top has shapes (Square, 4:5, 3:2, 16:9, 9:16, A4 and A3), the **Width** and **Height** the exports come out at, a link that keeps their proportion, and what a typed size does: **Add or trim space** around the middle, or **Scale the art**, which makes the whole artwork bigger or smaller. **New space** is clear, white or the paper color. **Fit to picture** sets the box to what shows of the picture. **Apply** (or Enter) makes the change; the letters keep their size, only the space changes. Undo takes it back.
- **Fit artboard to picture** (Image menu) trims the artboard to what shows of the picture, so added space goes away. **Fit picture to artboard** makes the selected picture, or the largest one placed on the artboard, as large as fits inside it; **Fill artboard with picture** makes it cover the artboard. On the Photo layer the picture also fills a clear border from Canvas size under it, and text art covers that area too. Where the picture leaves that border again, after **Fit picture to artboard**, a move or a delete, the border is clear again. One undo takes back the whole step.
- **Canvas size…** adds or removes space around the photo, with an anchor to choose which side grows. Exports come out at the size you type, and the artboard **Width** in the Output panel follows it. SungFluence keeps the photo at up to 3000 px inside, for speed. A picture you open after that asks first: **Place on this artboard** puts it on the Photo layer, fitted inside the artboard, so text art uses it; **Fill artboard with picture** then makes it cover the whole artboard. **Open as a new picture** starts again with that picture at its own size. The same question comes up on a blank artboard.

All of these can be undone.

## Tones for text art

When you open a new photo, SungFluence sets its tones for text art. It looks at the photo's own numbers and picks:

- a **Black point** and a **White point**, so the photo uses the whole range from dark to light,
- **Midtones**, which lift a dark photo or deepen a pale one, so the detail sits in the middle tones where letters show it best,
- a little **Clarity** and **Sharpen** for a soft photo, and a little more color for a dull one.

A bright photo with good detail is left almost as it is. The settings show in the Adjust section, so you can see and change them. **Reset every effect on the photo** gives you the plain photo back, and **Auto tone** sets the tones again.

To open new photos plain, turn off **Set the tones of new photos for text art** in Settings. Projects always open with the settings they were saved with.

## Adjust

**Auto tone** comes first. It sets the black point, white point, midtones, clarity and sharpening from the photo, and leaves your other settings alone. While its values are in place the button reads **Auto tone: on**; click it again to turn it off.

Below it are **Brightness**, **Contrast**, **Color strength**, **Warmth** and **Tint**. **More** holds the rest:

- **Midtones**: above 1 makes the middle tones lighter, below 1 darker.
- **Black point** and **White point**: raise the black point to make dark grays black; lower the white point to make light grays white.
- **Grayscale** and **Invert**.
- **Detail**: sharpen, smooth and clarity. **Clarity** raises the contrast between nearby areas, about the size of a letter, so flat areas keep their shapes in text art. Sharpening grows with the size of the picture, so an export looks like the preview.
- **Color and tone**: hue, shadows, highlights, sepia and vignette.
- **Effects**: grain, posterize, a black and white cut, and pixelate.

A closed section says **(on)** when you changed something in it. The values Auto tone set do not count. The **Reset** next to the Adjust heading puts all of these back at once.

## Remove background

Removed areas get no letters, which makes a clean cutout. They stay clear in transparent files.

1. **Remove background** guesses the background from the edges of the photo.
2. For more control, open **Select by hand, tolerance, edge** under the two buttons. **Background tolerance** sets how far Remove background reaches. Select an area with the **Wand**, **Lasso** or **Brush**, then click **Remove**, **Keep only** or **Restore**. The fold opens by itself while one of these tools is in use or something is selected, and its name says (on) once you change a setting in it.
3. **Edge softness**, in the same fold, feathers the edge. **Bring everything back** undoes all removal.

**Show removed areas as** chooses how removed parts look while you work: a checkerboard or a color. Exports never include it. On a paper background removed parts always show the checkerboard. With a transparent background they are clear in the file too, so they look like the other clear areas: with Black or White chosen under **View > Show transparency as**, they show plain black or white, and the first choice is named Black or White to match.

### See-through PNG files

The see-through parts of a PNG count as removed when the photo opens. Underneath they read as white paper, never as black. So **Bring everything back** gives a white background, and half see-through edges and shadows blend with white. **Compare** and the **Original** button show the photo on white too.

## Reshape

**Reshape: liquify, bulge and twirl** is one folded section. The **Reset** in its heading puts the photo back in shape, Liquify included.

**Bulge or pinch** and **Twirl** bend the photo around a point. **Center, across**, **Center, down** and **Size** set where and how far.

### Liquify

The **Liquify** tool (Y, or **Liquify by hand** under Reshape) bends the photo with a brush. Choose what the brush does in the bar above the canvas:

- **Push**: drag to move the photo along with the brush.
- **Bloat**: makes the area under the brush bigger. Hold the mouse still to keep growing it.
- **Pucker**: makes it smaller.
- **Twirl right** and **Twirl left**: turn it around the brush.
- **Smooth**: evens out what earlier strokes did, so kinks and ripples relax while the shape stays.
- **Restore**: brushes the photo back to how it was. Hold Alt for Restore with any mode.

**Freeze** paints over parts you want to keep still, such as the eyes of a face. They show in red while the Liquify tool is on, and no later stroke moves them, Restore and Smooth included. **Thaw** paints the red away again, and **Thaw all** (shown once something is frozen) frees every part. With Freeze, Alt thaws; with Thaw, Alt freezes.

**Size** is the brush size on screen, and **Strength** how much each touch changes. With a pen, a light touch changes less than a firm one; **Pen pressure** shows in the bar once you use a pen, to turn this off. **Mesh** shows a light grid that bends with the photo, so you can see what moved. On a narrow window these last choices sit under **More** in the bar.

Every stroke is one step to undo. **Reset liquify** removes all of them. Liquify is saved in projects, the strokes turn and flip with the photo, and text art follows the changed photo.

## Draw on the photo

**Text**, **Rectangle**, **Ellipse** and **Image…** add an object that becomes part of the photo, so the text art draws it too. Use this to put a name into a portrait made of letters. **Image…** fits the picture inside the artboard. A picture placed where the photo was removed, such as the clear border from Canvas size, brings that area back, so it shows and text art uses it. When you move, shrink or delete the picture, a clear border it no longer covers is clear again. The new object is selected and its settings open at the top of the Photo panel. If the photo is hidden, Photo view turns on so you can see it. Clicking an object on the photo with the Select tool (V) also opens the Photo panel, and new shapes and text then go on the photo too. **Put on**, in the bar above the picture while you draw, shows where they go. Shapes on the Vector layer float above instead; see [Vector panel](vector.md).

## Layer blending

**Layer blending**, folded at the end of the panel, holds the Photo layer's **Opacity**, **Blend** mode, and **Move up** and **Move down** in the stack. The heading shows the opacity and blend when they are changed.

## Picture layers

A Picture layer holds pictures you place, apart from the photo. Use one to lay a second picture over the photo with its own opacity and blend mode. Add one with **+ Add layer → Picture…** in the layer stack, or **Layer → New layer → Picture layer…**. To copy the photo itself onto one, use **Duplicate as picture** in the **...** menu of the Photo layer row: the photo as it looks now, with its edits, crop and removed areas, becomes a picture on a new layer just above it.

A Picture layer is cut off at the edge of the artboard, like the photo. Text art reads the main photo, unless you point it at a Picture layer with **Shape from** or **Colors from** (see [Double exposure](text-art.md#double-exposure)). The edits in this panel (Adjust, Remove background, Reshape) apply to the main photo only. In a Picture layer's panel, **Adjust colors and crop on the main Photo layer** takes you there.

Click a Picture layer in the stack and the Photo panel shows its own short panel:

- What is on the layer. Click one to select it, then drag it with the Select tool (V). With a picture selected, its settings show instead: size, angle, opacity, **On layer**, order and flips. Clicking a picture on the canvas with the Select tool also opens its layer.
- **Fit to artboard** and **Fill the artboard** for the selected picture, or the largest one on the layer. **Add a picture…** places another one on this layer.
- **Layer blending**: the layer's opacity, blend mode and place in the stack.

Picture layers are saved in the project, with their pictures, and come out in the PNG, JPG and SVG of the visible layers and in the PDFs.

To hide part of the photo or of a Picture layer without cutting it, give the layer a mask: see [Layer masks](workspace.md#layer-masks). **Remove** cuts the photo itself, and text art reads the photo without the removed parts; a mask never changes what text art reads.

## Put the photo back

**Reset every effect on the photo**, at the bottom of the panel, puts every adjustment, effect, silhouette and reshape back as it was, Liquify included. The crop and any areas you removed are kept. Adjust and Reshape also have their own **Reset**. All of them can be undone.

## Silhouette

The silhouette is set in the Text art panel, under the **Shape** of Word cloud and Calligram. See [Text art: the silhouette](text-art.md#the-silhouette). It changes the photo itself, so **Reset every effect on the photo** turns it off too.
