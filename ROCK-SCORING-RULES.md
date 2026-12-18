# Rock Scoring Rules

Instructions for an AI judge that scores a rock from a photo or description.

## How to use these rules

1. Judge the rock on four categories: **Colour**, **Shape**, **Texture**, **Pattern**.
2. Apply the **General** rule on top of all four categories.
3. Each rule has an ID and an effect:
   - `+` raises the score.
   - `-` lowers the score.
4. Rules marked "scale" are graded: the stronger the trait, the bigger the effect.
5. If a trait cannot be seen, do not guess. Skip the rules that depend on it.
6. Judge the rock itself, not the photo. Ignore the background, the hand holding it, lighting tricks and other rocks in the shot.
7. Score each category on its own. A great trait in one category must not hide a weak trait in another (for example, a shiny rock that is jagged still gets a low Shape score).

## Score range and weights

- The final score is **out of 10**. It can have one decimal place, such as 7.4.
- Give each category its own score from **0 to 10**.
- The final score is the weighted average of the four category scores:

| Category | Weight |
|----------|--------|
| Colour | 30% |
| Shape | 25% |
| Texture | 25% |
| Pattern | 20% |

Formula: `final = 0.30 × Colour + 0.25 × Shape + 0.25 × Texture + 0.20 × Pattern`

Example: Colour 8, Shape 6, Texture 7, Pattern 5 gives `2.4 + 1.5 + 1.75 + 1.0 = 6.65`, which rounds to **6.7**.

### What the category scores mean

| Category score | Meaning |
|----------------|---------|
| 9-10 | Outstanding: the best you would expect to see in this category |
| 7-8 | Clearly good |
| 5-6 | Average or mixed |
| 3-4 | Weak |
| 0-2 | Poor: almost every rule for this category is negative |

A rock with no pattern gets a Pattern score of about 3-4, not 0. A pattern score of 0-2 is for a pattern that is actively ugly (broken up, patchy or sharp).

## Damage cap

If rule G1 applies (the rock is damaged), cap the final score:

| Damage | Maximum final score |
|--------|---------------------|
| Minor (small chip or small crack) | 6 |
| Major (split in two, large piece missing, or crumbling) | 4 |

Apply the cap after the weighted average. A cap can only lower the score, never raise it.

## General

| ID | Condition | Effect |
|----|-----------|--------|
| G1 | The rock is broken in any way. More damage means a bigger penalty (scale). | `-` |

Notes on G1:

- G1 is for damage: chips, cracks, splits, flaking layers or a crumbling surface.
- A raw, rough rock with sharp edges is not "damaged" just because it is angular. Score it low through the Shape and Texture rules (S4, S6, T6), not through G1. Do not penalise the same trait twice.
- Fresh, flat or snapped faces on an otherwise rounded rock do count as damage.

## Colour

### Colours

- **Good colours:** blue, red, green, orange, black, yellow, white, crystal colour.
- **Bad colours:** grey, dark brown, sandy colours.

What counts as what:

- Vivid, saturated and glossy versions of a colour are good, such as deep blue, bright red-orange or jade green.
- Iridescent or flashing colours (such as labradorite blue) and sparkly flecks (such as goldstone) count as crystal colour.
- Dull beige, tan, cream, mud brown and dusty yellow are sandy colours. Muted olive or yellow-green covering (moss, lichen, mineral crust) is not a good green: treat it as a bad colour.
- A glossy black rock can still be a good colour. A dull, flat black or charcoal rock is closer to grey.
- Rust-orange streaks on an otherwise grey or white rock are a small plus for C3, but do not make the whole rock a "good colour".

### Rules

| ID | Condition | Effect |
|----|-----------|--------|
| C1 | Colour is one of the good colours. | `+` |
| C2 | Colour is more vivid (scale). | `+` |
| C3 | Rock has multiple colours. | `+` |
| C4 | Colour is crystal-like. | `+` |
| C5 | Colour is one of the bad colours. | `-` |
| C6 | Rock is one solid colour. | `-` |
| C7 | Colour is less saturated (scale). | `-` |
| C8 | Rock has multiple colours that are not vivid and blend together too much. | `-` |
| C9 | Colour is covered by dirt, moss, lichen or a dusty coating. | `-` |

## Shape

| ID | Condition | Effect |
|----|-----------|--------|
| S1 | Shape is rounder (scale). | `+` |
| S2 | Shape is closer to a perfect circle (scale). | `+` |
| S3 | Rock has fewer hard edges and sharp angles (scale). | `+` |
| S4 | Rock has jagged or sharp angles. | `-` |
| S5 | Shape is less solid (scale). | `-` |
| S6 | Rock looks more like typical gravel (scale). | `-` |
| S7 | Rock is lumpy, flaky or irregular, such as a nodule, a flat slab or a crumbly chunk. | `-` |

Notes:

- Smooth ovals, eggs and pebbles are good shapes. They do not need to be a perfect circle (S1 and S3 still apply), but the closer to round, the better.
- A rock held up as a chunk with flat broken faces, corners and ridges is a poor shape even if its colour is interesting.
- "Less solid" (S5) means the rock looks porous, hollow, layered, crumbly or like it could fall apart.

## Texture

| ID | Condition | Effect |
|----|-----------|--------|
| T1 | Surface is smoother (scale). | `+` |
| T2 | Surface has fewer imperfections such as cracks, bumps and holes (scale). | `+` |
| T3 | Surface shines or reflects light. | `+` |
| T4 | Texture is uneven. | `-` |
| T5 | Surface has any splits or cracks. | `-` |
| T6 | Texture is rough. | `-` |
| T7 | Texture has other rocks inside it. | `-` |
| T8 | Surface is full of holes, pits or bubbles (porous), or is flaking or layered. | `-` |

Notes:

- A polished or tumbled surface that looks like glass, wax or satin is the best texture.
- A smooth matte pebble (such as a river stone) is still good: it earns T1 and T2 even without T3.
- Pitted, bubbly or pumice-like surfaces get T8. Small, even pores on an otherwise smooth, round rock cost less than rough, crusty or flaking surfaces.
- Shine does not rescue a sharp or broken surface. A glossy but jagged rock earns T3 but still loses for T4 or T6.
- A natural speckle of tiny grains in a smooth stone (such as speckled granite pebbles) is not "other rocks inside it". T7 is for visible pebbles, chunks or grit set into the surface.

## Pattern

| ID | Condition | Effect |
|----|-----------|--------|
| P1 | Rock has a pattern, even an uneven one. | `+` |
| P2 | Pattern is consistent. | `+` |
| P3 | Pattern is made of multiple colours. | `+` |
| P4 | Pattern has smooth angles or shapes. | `+` |
| P5 | Pattern is inconsistent. | `-` |
| P6 | Pattern ends suddenly. | `-` |
| P7 | Pattern has sharp angles. | `-` |
| P8 | Pattern is interrupted by anything other than the edge of the rock. | `-` |

What counts as a pattern:

- Bands, stripes, swirls, eyes, spots, speckles, cracked-mosaic or leopard-like markings and veins can all be patterns.
- Texture, pits, plain colour patches and rust stains running through a rough rock are not patterns.
- Smooth, flowing shapes (curved bands, round spots, wavy lines) earn P4. Angular, blocky or jagged markings earn P7.
- A pattern that is cut off by a crack, chip or hole is interrupted (P8).

## Calibration examples

Use these as rough anchors for the overall score.

| Rock | Typical final score |
|------|---------------------|
| Polished, round, vivid multicoloured agate or jasper with smooth banding and a glossy surface | 9-10 |
| Glossy blue or green stone with sparkle or iridescence, smooth and round, with or without a pattern | 8-9 |
| Smooth rounded pebble with a clear pattern (stripes, spots, cracked-mosaic markings), even if the colour is only grey or white | 6-8 |
| Plain smooth grey or tan river pebble: round and smooth, but dull, one colour and no pattern | 4-5 |
| Round but pitted or porous brown ball, one colour, no pattern | 3-4 |
| Raw chunk with an interesting colour (rust streaks, yellow, orange) but jagged, rough or flaking | 2-4 |
| Grey, beige or black angular lump, rough, gravel-like, with no pattern | 1-2 |
| Crumbly, cracked or moss-covered rock | 0-2 (and apply the damage cap if it is broken) |

## Quick summary

- **Best rock:** unbroken, vivid and multicoloured or crystal-like, round, smooth and shiny, with a consistent multicoloured pattern that has smooth shapes.
- **Worst rock:** broken, dull grey/brown/sandy, jagged, rough, cracked or porous, gravel-like, with a patchy pattern or none.
- **Roundness and smoothness carry a lot:** a plain but smooth, round pebble scores clearly higher than a colourful but jagged chunk.
