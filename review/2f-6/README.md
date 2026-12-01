# 2f bodies, sixth GPU check (main @ 519fcac)

RTX 5070, ANGLE D3D11, Chromium headless on the real GPU, 1600x900, scale 1, seed `adventron`. Numbers from a per-frame bone log.

| # | Point | Result |
|---|---|---|
| 1 | Hammer and tongs lie on the anvil before the first strike; taken up and laid down by hand | **Pass.** Both lie on the anvil face as he walks up (tools-pickup/ 1.6 s), he reaches and takes them (2.4-2.7 s), and lays them back (tools-laydown/ 17.1-17.8 s). No floating or vanishing. Minor: at 17.1 s the tongs' handles hang down through the side of the anvil for a moment while being laid down. |
| 2 | Getting out of bed with no slide | **Pass, one blip.** No planted-foot slide from 64 to 69.8 s (was 0.64 m/s for 0.5 s). One single frame at 69.90 s where the right foot moves 5 cm (3.0 m/s) as the first step begins. No jump, no second sit. |
| 3 | Wenna mends seated at the table | **Pass.** Plain game, hour 9, rain: "Wenna: chores · mend", seated at the table for the whole 100 s, hands at the table (game-mend-rain/). With fair weather she kneels in the garden first, then goes in and mends. |
| 4 | Slide when sitting down on a stool, and kneeling | **Sitting: still a slide.** Brannoc onto the stool at the table: up to 1.15 m/s for about 0.07 s, then 0.36 m/s for 0.05 s. Brannoc at noon in the game: 1.0-1.7 m/s for about 0.3 s. Wenna sitting to mend: 0.6-1.2 m/s for about 0.8 s. **Kneeling: small.** At most 0.54 m/s, 37 of about 5,000 frames over 0.15 m/s; getting up from it one frame at 0.54 m/s. |
| 5a | Strike | **Pass.** 31 blows, about 1.0 s each; elbow 35 deg at impact; hammer never nearer than 22 cm to the head bone (62 cm from the skull at the top). |
| 5b | Turns | **Pass.** Forge 0.00 m/s; anvil approach 0.21 m/s (2 frames); later at the anvil 0.46 m/s (5 of 1,023 frames). |
| 5c | Meals | **Pass.** Seated on the stool with hands on the table (stool/); in the game Brannoc and Wenna both eat seated at the table at noon (game-noon/). |
| 5d | Rain under roofs | **Pass.** Rain only outside the windows in the mending run (hour 9, rain). |
| 5e | No jumps | **Fail (new find), vertical.** Within the smithy no root or pelvis jump over 5 cm. But in the plain game the body jumps up or down at a house door: Wenna coming in from the garden rose 1.49 m in a single frame (y 12.46 -> 13.95 at 50.3 s); Brannoc going to the noon meal went 13.38 -> 13.64 -> 12.97 -> 13.95 within 0.3 s (25.1-25.4 s). The horizontal position did not jump. |

Frame time (plain game, no frame cap): median 9.9-10.0 ms, 95th percentile 27 ms, worst 40-58 ms. Console: no errors, only the shadow-map warning.

Folders: tools-pickup/, tools-laydown/, stool/, bed-exit/ are `?bodies&fly&title=0`; game-mend-rain/ (`&hour=9&weather=rain`, following Wenna), game-kneel/ (`&hour=9&weather=fair`, Wenna), game-noon/ (`&hour=11.9`, Brannoc) are the plain game `?gl&hud`. sheets/ has contact sheets.
