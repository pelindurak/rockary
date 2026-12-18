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

## Damage cap

If rule G1 applies (the rock is broken in any way), cap the final score:

| Damage | Maximum final score |
|--------|---------------------|
| Minor (small chip or small crack) | 6 |
| Major (split in two, large piece missing, or crumbling) | 4 |

Apply the cap after the weighted average. A cap can only lower the score, never raise it.

## General

| ID | Condition | Effect |
|----|-----------|--------|
| G1 | The rock is broken in any way. More damage means a bigger penalty (scale). | `-` |

## Colour

### Colours

- **Good colours:** blue, red, green, orange, black, yellow, white, crystal colour.
- **Bad colours:** grey, dark brown, sandy colours.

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

## Shape

| ID | Condition | Effect |
|----|-----------|--------|
| S1 | Shape is rounder (scale). | `+` |
| S2 | Shape is closer to a perfect circle (scale). | `+` |
| S3 | Rock has fewer hard edges and sharp angles (scale). | `+` |
| S4 | Rock has jagged or sharp angles. | `-` |
| S5 | Shape is less solid (scale). | `-` |
| S6 | Rock looks more like typical gravel (scale). | `-` |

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

## Quick summary

- **Best rock:** unbroken, vivid and multicoloured or crystal-like, round, smooth and shiny, with a consistent multicoloured pattern that has smooth shapes.
- **Worst rock:** broken, dull grey/brown/sandy, jagged, rough or cracked, gravel-like, with a patchy pattern or none.
