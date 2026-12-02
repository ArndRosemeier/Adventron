# First-time-player playtest: Adventron v0.179 dev, commit 565ccbb (2026-12-02)

1600x900, WebGPU on Arnd's PC, muted, seed `adventron`. Five separate new games, about 14.5 min in the world (a 74 s, b 158 s, c 277 s, d 220 s, e 141 s). Played with real key presses by a fixed script, which has limits:

- A route finder stood in for eyes. "STUCK" lines in the raw logs are mostly the script running into stalls, trees, beds, walls and fences, not proof of collision bugs.
- Run e started at `?hour=19` to see the evening; the others are the default start (about 08:06).
- Not done: I never got inside the smithy or onto the bridge (c20 is in front of it); combat, the portal stone, trading, music and sound, and the people choice on the title were not tried.
- The PC may have been shared with other work, so frame times are indicative. File names like `c20-on-bridge` are what the script was aiming for, not always what is shown.

Only a selection of shots is committed; all are in `C:\Projekte\AdventronQA\shots\npe`.

## Verdict

The title sells an epic. The world behind it is alive and often good to look at, but gives a newcomer nothing to do. In 14.5 minutes nobody gave me a task, a direction, a rumour, an offer to trade or a reason to leave the market. I asked 5 people about help, trouble or lost things, 9 asks in all: 8 were "don't know" in some form and 1 was "Ask Tamsin. She knows." XP stayed 0/100, health 66/66, nothing was found. I would expect a curious player to stop within 5-10 minutes.

## Worst problems, in order

1. **No hook.** No arrival scene, no goal, nobody comes up. In the first 30 s on the market nobody spoke to me (a09-a11); it was all neighbours' talk. Over all runs perhaps four remarks were meant for a stranger: "Another one passing through.", "Looking for someone? I'll fetch them." (twice), "Another traveller. Poor thing looks tired." None leads anywhere.
2. **Talk is a dead end.** The first six options were identical for all 6 people talked to, then "Where might I find <name>?" for people I had never heard of. Asked about the weather, a woman standing in it says "I wish I could tell you. I've not heard." The one "where" answer was "Eadric's house, I think...", with no direction. "Is anyone looking for help?" is the line that should start the game; it failed all 3 times.
3. **Typing is worse.** The box invites it ("Say something (Enter)"). "Where is the inn?" -> "I don't follow." "I need work" -> "Again?" "What town is this?" -> "I don't follow." To the man at the inn's fire, "A room for the night, please" -> "What?" (b10-b12, b26). 4 of 4 failed.
4. **Controls are taught nowhere.** Nothing on screen says T talks, or names M, I, K, G or the mouse. The list is only in Escape > Settings (d23), where "Fly (free camera, debug: ?fly or the debug menu)" is shown as a player key. Clicking about and G at a stall did nothing and said nothing (b04, b05).
5. **J (Journal) is dead.** It is in the key list but opens nothing (a17); I found no code in `src/app` that opens one.
6. **Nothing in the market can be used.** Seven or so stalls, no keeper behind any I saw, goods are plain coloured boxes (a08, b03). 14 copper and nothing seen to spend it on.
7. **The talk camera fails.** With the smith it sat inside his house for the whole talk: five shots of a wall, neither person in view (c08-c12). In the very first talk my hero is a black blob at the bottom edge (a12-a15). Passers-by walk through the view (a21, b07, e11). At the inn's fire the ordinary camera was cut by big tan shapes, apparently the chimney piece (b27).
8. **The map cannot be read.** Labels overprint round market and harbour; the inn's, the one a newcomer looks for, is illegible (a16). Zoomed out it is one red smear (d22). No town name, nothing marked worth doing.
9. **The inn is empty and nearly black at 9 am** (b19-b21, b27): windows are flat grey panels that seem to give no light, the hero glares white, one person inside, the innkeeper out.
10. **Lines repeat, and some make no sense.** "Good, thanks. Hands busy, head clear.", "Busy, which is how I like it.", "The house and me get on, mostly.", "And you? You look pale." come round constantly, word for word from different people. "Have you heard about the old days?", "There's always Aveline.", "The house has been fighting me." do not land. Every 8:06 start opens with the same first lines.
11. **The load starts only when New game is clicked**, see below.

## Loading

| run | a | b | c | d | e |
|---|---|---|---|---|---|
| click New game -> world ready (s) | 16.7 | 17.8 | 17.9 | 17.3 | 19.0 |
| time spent on the title before that (s) | 14 | 8 | 8 | 9 | 9 |
| longest freeze (ms) | 2382 | 2491 | 2496 | 2419 | 3711 |

- In every run the "Finding the start" step was logged right at the click (8.3 s, 9.0 s, 13.8 s), however long the title had been up. So time spent reading the title seems to be wasted: only code and ground textures load then.
- The click takes about 2.5 s to answer (the page is busy), and each run had one freeze of 2.4-3.7 s and one of 0.8-1.0 s, so the tunnel flight visibly stops.
- Tunnel: handsome (a05, a06), but 17 s with no story, hint or controls. Captions are developer words ("Dressing the hero", "Preparing shaders"). At ready the tunnel still covers the screen (a07).

Frame times in the world: median 16.7-17 ms everywhere. p99 ms / frames over 100 ms: standing at the start 94 / 17 in 30 s; market 83 / 21 in 50 s; to the smithy 58 / 23; evening 55 / 23; first talks and windows 28 / 1; inn 20 / 0; smithy 17 / 0. Single hitches of 945 ms and 654 ms (run d, out of town) and 700 ms (c). Stutter is worst in exactly the first minute. (Taking a screenshot costs a frame or so itself.)

Page errors: none in any run. Two warnings on every start: PCFSoftShadowMap has been removed; Draw with an index count of 0.

## What works

- The title picture, and the town crier: the best writing seen.
- The town: streets, gardens, washing lines, hens, farms and fields (c16, c25, c28, d06). People look alive: at the well, at benches, stooping in the field (c29), above all the smith hammering (c05-c07).
- Names over heads, bubbles and chat are clear. Trades show: Smith, Herbwife, Innkeeper. Pack (a18) and abilities (a19) are readable and handsome.
- "Stew's on the fire. Sit." and a cat on the inn's hearth (b29).

## Shot by shot

- **a01 gate**: black, small name, "Press any key". Clear, plain.
- **a02, a03 title**: glowing line, then picture and logo (6 s); the menu is still sliding in.
- **a04 menu** (11 s): handsome, slow to arrive. "Walk with the dwarves" at the right: a race choice, another start, the same as New game? Nothing says. The dwarf is a tall-legged bald man in red shoes, seen from behind; does not read as a dwarf.
- **a05, a06 tunnel, a07 ready**: see Loading.
- **a08 first view**: market, hero's back, two stalls with coloured boxes, a blank white gable glaring in the middle. Washed out and hazy; clears over 20-30 s (a11). No idea who I am, where, or why. HUD has "100 xp to level 2", ten sockets, "v0.179 dev · seed adventron" and a large gold "What's new" button that never leaves.
- **a09-a11 standing 30 s**: people pass far off; the chat fills with small talk whose speakers are mostly not in view. Nobody comes.
- **a12-a15 Malkin**: I walked up to one woman and T opened a talk with another (T takes the nearest; nothing shows who that is). She asks "Eh? Who are you, then?" and no option answers it. 10 options that renumber after every pick; "10. Farewell" has no key (only 1-9 work).
- **a16 map, a17 journal**: see 8 and 5.
- **a18 pack**: clear. Four dials (Aim, Defence, Stealth, Speech) unexplained. **a19 abilities**: clear; "Ability points: 1" with nothing on the page to spend it on (only a tooltip speaks of trainers).
- **a20-a23 Seren**: well framed. The well shows roof shingles on its top face. Skirts are cut into hard petals. a21: Howell stands in the picture between us.
- **a24 G (search)**: nothing happens, nothing is said.
- **b01-b05**: same washed-out start; mid-distance trees are smooth green blobs (b02); an awning fills the top third (b03-b05); clicks and G do nothing.
- **b06-b09 Marian**: "I don't know." "I couldn't say." **b10-b12 typed**: see 3.
- **b13-b15 to the harbour**: bare sand yards, very large flat stone blocks, square cabbages. **b16, b17 harbour**: huge empty plaza, a crane, piers, no ship seen, one figure far off.
- **b18 inn door**: black open doorway, no sign; nothing says this is the inn. **b19-b21**: see 9.
- **b22-b26 Corwin**: hero overlaps him. Stew is offered but no option takes it. **b27** broken view; **b28** behind a settle; **b29** mouse drag works and shows the room.
- **c01, c02 street north**: pleasant, people at work; Howell and the hero almost walk into each other. **c03-c07 smithy**: lively. The way to the door is tight between forge and wall and I did not get in. **c08-c12**: a wall. "Not my business to know." twice, "Couldn't say."; nothing about buying or mending.
- **c13-c18 back through town**: c16, the crowd at the well, is the best view. c15 a blank tan door panel; c17 a stall post in front of the hero.
- **c19**: bare sand and one huge trunk. **c20**: a low dark bridge over a stream on a beach; empty forest beyond. **c21-c24**: empty shore and house backs.
- **c25-c29 farms**: the prettiest walk; nothing to find or do.
- **d01-d03 north edge**, **d04-d06 meadow, paddock**: fine. **d07-d11 cows**: look good; I found no gate and could not cross the fence; they ignore me.
- **d12 Tab then 1**: "There is nothing here to fight." Good clear message, the only one of its kind. **d13 X**: the hero sits, legs lost in the grass.
- **d14-d21 autorun**: stopped dead at a house corner, then at a birch, until turned away. No foe, traveller or sight to walk towards; cliffs with a repeated blotch pattern all round.
- **d22 map out, d23 Escape**: see 8 and 4.
- **e01-e05 dusk**: already night-blue at 19:06. Names float on a stall awning that hides their owners' heads (e01, e02, e04). No street lamps lit in view; some windows glow.
- **e06-e10 19:30-19:50**: blank blue gable, empty road. The torch in the off hand "burns whenever the dark comes"; no flame or light to be seen on the hero.
- **e11-e13 Swain**: framed well, but he is near black, and Jocosa walks between us (e11).

## What was said, by run

Seconds since the page opened. CHAT is the chat window; PICK what I chose; CHOICES the options left; bubbles said the same lines.

### Run a

```
  38.1 CHAT: Muriel: Good, thanks. Hands busy, head clear.
  41.1 CHAT: Marian: You can't have too much salt.
  44.2 CHAT: Muriel: Good to see you.
  46.6 CHAT: Malkin: Busy, which is how I like it. And you? You look pale.
  53.2 CHAT: Muriel: Morning already? I've so much to do.
  55.0 CHAT: Zelda: There you are.
  57.4 CHAT: Zelda: Busy, which is how I like it.
  61.0 CHAT: Malkin: Have you heard about the old days?
  64.1 CHAT: Euphemia: Hm.
  65.9 CHAT: Zelda: Busy, which is how I like it. How do you fare?
  67.1 CHAT: You: Good day.
  67.1 CHAT: Malkin: Eh? Who are you, then?
  68.0 TALK: talk1 choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Jocelin?","8.Where might I find Matilda?","9.Where might I find Juliana?","10.Farewell."]
  68.2 PICK: 1.How are you keeping?
  68.3 CHAT: You: How are you keeping?
  68.3 CHAT: Malkin: Busy, which is how I like it. And you? You look pale.
  71.7 CHOICES: ["1.What keeps you busy?","2.Any trouble about? Foes, beasts?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Jocelin?","7.Where might I find Matilda?","8.Where might I find Juliana?","9.Farewell."]
  71.8 PICK: 2.Any trouble about? Foes, beasts?
  71.9 CHAT: You: Any trouble about? Foes, beasts?
  71.9 CHAT: Malkin: Nobody tells me anything.
  75.3 CHOICES: ["1.What keeps you busy?","2.Is anyone looking for help?","3.Has anyone lost anything?","4.How has the weather been?","5.Where might I find Jocelin?","6.Where might I find Matilda?","7.Where might I find Juliana?","8.Farewell."]
  75.4 PICK: 1.What keeps you busy?
  75.5 CHAT: You: What keeps you busy?
  75.5 CHAT: Malkin: I do worry about the old days. Winters were winters, then.
  78.9 CHOICES: ["1.Is anyone looking for help?","2.Has anyone lost anything?","3.How has the weather been?","4.Where might I find Jocelin?","5.Where might I find Matilda?","6.Where might I find Juliana?","7.Farewell."]
  79.1 CHAT: You: Farewell.
  79.1 CHAT: Malkin: Back to the house, then.
  79.1 CHAT: Malkin: Ah. All well?
  79.1 CHAT: Tilda: Linnet! Hello.
  81.6 CHAT: Linnet: A bolt finished. Paid for. And you? You look pale.
  87.6 CHAT: Tilda: Lovely, thank you.
  89.4 CHAT: You: Good day.
  89.4 CHAT: Seren: Eh? Who are you, then?
  90.8 TALK: talk2 choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Gregor?","8.Where might I find Tace?","9.Where might I find Urien?","10.Farewell."]
  90.9 PICK: 3.Any trouble about? Foes, beasts?
  91.2 CHAT: You: Any trouble about? Foes, beasts?
  91.2 CHAT: Seren: That I don't know, I'm sorry.
  94.4 CHOICES: ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Gregor?","7.Where might I find Tace?","8.Where might I find Urien?","9.Farewell."]
  94.6 PICK: 1.How are you keeping?
  94.9 CHAT: You: How are you keeping?
  94.9 CHAT: Seren: Good, thanks. Hands busy, head clear. And you? Keeping well?
  98.1 CHOICES: ["1.What keeps you busy?","2.Is anyone looking for help?","3.Has anyone lost anything?","4.How has the weather been?","5.Where might I find Gregor?","6.Where might I find Tace?","7.Where might I find Urien?","8.Farewell."]
  98.3 PICK: 4.How has the weather been?
  98.5 CHAT: You: How has the weather been?
  98.5 CHAT: Seren: I wish I could tell you. I've not heard.
 101.9 CHOICES: ["1.What keeps you busy?","2.Is anyone looking for help?","3.Has anyone lost anything?","4.Where might I find Gregor?","5.Where might I find Tace?","6.Where might I find Urien?","7.Farewell."]
 102.1 CHAT: You: Farewell.
 102.1 CHAT: Seren: If you see Bertram, say I asked after him.
 102.1 CHAT: Seren: How goes it?
 102.1 CHAT: Esme: Good to see you.
names seen: Gilbert, Malkin, Euphemia, Seren, Cordelia, Esme, Zelda, Howell, Hilary
```

### Run b

```
  33.3 CHAT: Muriel: Good, thanks. Hands busy, head clear.
  36.9 CHAT: Marian: I owe Rook a mug. Or he owes me. One of us.
  40.0 CHAT: Tilda: Hello, Linnet.
  42.4 CHAT: Linnet: A bolt finished. Paid for. And you? You look pale.
  48.4 CHAT: Tilda: Lovely, thank you.
  49.0 CHAT: Muriel: Morning already? I've so much to do.
  50.8 CHAT: Linnet: Have you heard about my Tilda?
  52.0 CHAT: You: Good day.
  52.1 CHAT: Marian: Looking for someone? I'll fetch them.
  53.1 TALK: market-help choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Eadric?","8.Where might I find Muriel?","9.Where might I find Osyth?","10.Farewell."]
  53.2 PICK: 4.Is anyone looking for help?
  53.3 CHAT: You: Is anyone looking for help?
  53.3 CHAT: Marian: I don't know.
  56.8 CHOICES: ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Eadric?","7.Where might I find Muriel?","8.Where might I find Osyth?","9.Farewell."]
  56.9 PICK: 4.Has anyone lost anything?
  57.5 CHAT: You: Has anyone lost anything?
  57.5 CHAT: Marian: I couldn't say.
  60.5 CHOICES: ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.How has the weather been?","5.Where might I find Eadric?","6.Where might I find Muriel?","7.Where might I find Osyth?","8.Farewell."]
  60.6 PICK: 5.Where might I find Eadric?
  61.1 CHAT: You: Where might I find Eadric?
  61.1 CHAT: Marian: Eadric's house, I think...
  64.2 CHOICES: ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.How has the weather been?","5.Where might I find Muriel?","6.Where might I find Osyth?","7.Farewell."]
  64.8 CHAT: You: Farewell.
  64.8 CHAT: Marian: The house won't wait. Mind how you go.
  64.8 CHAT: Marian: Well met.
  64.8 CHAT: Seren: How goes it?
  66.6 CHAT: Zelda: Busy, which is how I like it. And you?
  67.2 CHAT: You: Good day.
  67.2 CHAT: Marian: Well met.
  67.2 CHAT: You: Where is the inn?
  67.2 CHAT: Marian: I don't follow.
  70.3 TYPED: Where is the inn?
  71.5 CHAT: You: I need work
  71.5 CHAT: Marian: Again?
  74.7 TYPED: I need work
  76.3 CHAT: You: What town is this?
  76.3 CHAT: Marian: I don't follow.
  79.3 TYPED: What town is this?
  79.9 CHAT: You: Farewell.
  79.9 CHAT: Marian: If you see Rook, say I asked after him.
  79.9 CHAT: Esme: Middling. I've had my fill of the house. And you? Don't say fine.
  81.7 CHAT: Zelda: There you are.
  84.8 CHAT: Zelda: Busy, which is how I like it.
  86.6 CHAT: Euphemia: Hm.
  91.4 CHAT: Wilmot: Ah, Agathe. All well?
  93.3 CHAT: Wilmot: Ah, Yseult. All well?
  96.3 CHAT: Yseult: The house has been kind to me lately. And you? Keeping well?
 101.7 CHAT: Wilmot: The house has been fighting me.
 105.4 CHAT: Yseult: I've been thinking about the road again.
 109.0 CHAT: Wilmot: Why on earth that?
 112.0 CHAT: Yseult: Strangers come by it, and news, and trouble.
 116.2 CHAT: Wilmot: Fair enough.
 162.3 CHAT: You: Good day.
 162.3 CHAT: Corwin: Stew's on the fire. Sit.
 163.4 TALK: inn-talk choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Tamsin?","8.Where might I find Aldo?","9.Farewell."]
 163.5 PICK: 2.What keeps you busy?
 163.5 CHAT: You: What keeps you busy?
 163.5 CHAT: Corwin: There's the stew. Somebody has to. Mutton, barley, what the garden gives. Same pot forty years.
 167.0 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Tamsin?","7.Where might I find Aldo?","8.Farewell."]
 167.1 PICK: 3.Is anyone looking for help?
 167.1 CHAT: You: Is anyone looking for help?
 167.1 CHAT: Corwin: Don't know. Don't ask me.
 170.6 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.Has anyone lost anything?","4.How has the weather been?","5.Where might I find Tamsin?","6.Where might I find Aldo?","7.Farewell."]
 170.7 PICK: 3.Has anyone lost anything?
 170.8 CHAT: You: Has anyone lost anything?
 170.8 CHAT: Corwin: Ask Tamsin. She knows.
 174.2 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.How has the weather been?","4.Where might I find Tamsin?","5.Where might I find Aldo?","6.Farewell."]
 174.4 CHAT: You: Farewell.
 174.4 CHAT: Corwin: Go on, then.
 174.4 CHAT: Corwin: Mm.
 177.4 CHAT: You: Good day.
 177.4 CHAT: Corwin: Hm.
 177.4 CHAT: You: A room for the night, please
 177.4 CHAT: Corwin: What?
 180.4 TYPED: A room for the night, please
 181.1 CHAT: You: Farewell.
names seen: Gilbert, Nicodem, Zelda, Malkin, Osyth, Muriel, Marian, Seren, Tilda, Cordelia, Esme, Howell, Euphemia, Linnet, Agathe / Herbwife, Yseult, Wilmot, Aldo, Corwin
```

### Run c

```
  33.9 CHAT: Muriel: Good, thanks. Hands busy, head clear.
  45.4 CHAT: Isabeau: Hm. Herne.
  47.2 CHAT: Herne: Can't complain. The cutting table goes as it should. And you? Don't say fine.
  53.2 CHAT: Isabeau: Not bad. The cutting table pays its way.
  56.8 CHAT: Herne: There's cloth and cut. Somebody has to.
  61.1 CHAT: Isabeau: But is it safe?
  62.9 CHAT: Herne: A good coat makes a man walk taller.
 114.5 CHAT: You: Good day.
 114.5 CHAT: Brannoc: Looking for the smith? You found him.
 115.5 TALK: smith-talk choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Wenna?","8.Farewell."]
 115.6 PICK: 2.What keeps you busy?
 115.7 CHAT: You: What keeps you busy?
 115.7 CHAT: Brannoc: I've been minding the forge, as ever. Iron does what you ask, if you ask it right.
 119.1 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Wenna?","7.Farewell."]
 119.1 PICK: 3.Is anyone looking for help?
 119.3 CHAT: You: Is anyone looking for help?
 119.3 CHAT: Brannoc: Not my business to know.
 122.7 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.Has anyone lost anything?","4.How has the weather been?","5.Where might I find Wenna?","6.Farewell."]
 122.7 PICK: 3.Has anyone lost anything?
 123.0 CHAT: You: Has anyone lost anything?
 123.0 CHAT: Brannoc: Couldn't say.
 126.2 CHOICES: ["1.How are you keeping?","2.Any trouble about? Foes, beasts?","3.How has the weather been?","4.Where might I find Wenna?","5.Farewell."]
 126.3 PICK: 2.Any trouble about? Foes, beasts?
 126.6 CHAT: You: Any trouble about? Foes, beasts?
 126.6 CHAT: Brannoc: Not my business to know.
 129.8 CHOICES: ["1.How are you keeping?","2.How has the weather been?","3.Where might I find Wenna?","4.Farewell."]
 130.3 CHAT: You: Farewell.
 130.3 CHAT: Brannoc: Go careful.
 130.3 CHAT: Brannoc: Aye.
 150.3 CHAT: Oswin: Aelfwyn. How goes it?
 152.7 CHAT: Aelfwyn: The house has been kind to me lately. And you? You look pale.
 156.9 CHAT: Oswin: Good, thanks. Hands busy, head clear.
 160.6 CHAT: Aelfwyn: There you are, Jennet.
 163.0 CHAT: Jennet: The house and me get on, mostly. And you?
 169.0 CHAT: Esme: Good to see you.
 172.1 CHAT: Nella: Well. There's always the house, and that's a comfort. You?
 173.9 CHAT: Esme: Ottilie! Good to see you.
 178.1 CHAT: Ottilie: Good, thanks. Hands busy, head clear. How about yourself?
 182.3 CHAT: Esme: Middling. I've had my fill of the house.
 187.2 CHAT: Ottilie: You can't have too much salt.
 190.2 CHAT: Esme: Aye.
 192.6 CHAT: Ottilie: Have I told you about Elfreda?
 195.7 CHAT: Esme: Why on earth that?
 198.7 CHAT: Tilda: Hello, Linnet.
 201.1 CHAT: Linnet: A bolt finished. Paid for. And you? You look pale.
 207.2 CHAT: Tilda: Lovely, thank you.
 240.6 CHAT: Bram: Mm. Cade.
 243.0 CHAT: Cade: Never better, mate! You? Seen anything good out there?
 247.8 CHAT: Morwen: Hello, love!
 249.6 CHAT: Ewan: Full nets. She was kind today. And you? Keeping well?
 254.5 CHAT: Morwen: Very well, and better for the company.
 264.2 CHAT: Ansel: Lanfrid. How goes it?
 267.2 CHAT: Lanfrid: Could be better. The field never ends. And you? You look pale.
 271.4 CHAT: Ansel: The field has been kind to me lately.
names seen: Gilbert, Zelda, Euphemia, Elfreda, Winifred, Howell, Hilary, Rufus, Herne, Isabeau, Wace, Brannoc / Smith, Malcolm, Tamsin / Innkeeper, Ottilie, Beorn, Alys, Linnet, Tilda, Seren, Agathe / Herbwife, Wilmot, Ida, Joan, Lanfrid, Ansel, Bertram
```

### Run d

```
  35.1 CHAT: Euphemia: Another one passing through.
  38.7 CHAT: Elfreda: Looking for someone? I'll fetch them.
  45.4 CHAT: Isabeau: Hm. Herne.
  47.1 CHAT: Herne: Can't complain. The cutting table goes as it should. And you? Don't say fine.
  53.8 CHAT: Isabeau: Not bad. The cutting table pays its way.
  58.0 CHAT: Herne: There's cloth and cut. Somebody has to.
names seen: Gilbert, Zelda, Euphemia, Elfreda, Winifred, Howell, Hilary, Rufus, Wace
```

### Run e

```
  33.8 CHAT: Harlan: Not bad. The house pays its way.
  36.8 CHAT: Jasper: You can't have too much salt.
  39.9 CHAT: Harlan: Just what I'd have said.
  42.3 CHAT: Jasper: Have I told you about family? I love it!
  45.9 CHAT: Harlan: What keeps you at it?
  48.3 CHAT: Lettice: Keeping well?
  50.8 CHAT: Harlan: Not bad. The house pays its way. And you? Keeping well?
  52.6 CHAT: Ambrose: Home before dark. Must be home before dark.
  53.2 CHAT: Ambrose: The house and me get on, mostly. And you? You look pale.
  57.4 CHAT: Ambrose: I owe Faramund a mug. Or he owes me. One of us.
  58.7 CHAT: Hild: The big house and me get on, mostly. How about yourself?
  64.1 CHAT: Swain: The house and me get on, mostly.
  67.7 CHAT: Hild: Have I told you about the big house?
  67.7 CHAT: Constance: Looking for someone? I'll fetch them.
  71.4 CHAT: Hild: You see how the better sort live. Not so different, mostly.
  76.8 CHAT: Swain: Wisely said.
  79.3 CHAT: Swain: The house and me get on, mostly. How do you fare?
  84.1 CHAT: Lettice: Well. There's always the big house, and that's a comfort.
  89.0 CHAT: Swain: There's always Aveline.
  92.0 CHAT: Lettice: What is it you love about it?
  93.8 CHAT: Hild: Ah, Lettice. All well?
 100.5 CHAT: Garrick: Nearly done for the day.
 159.1 CHAT: You: Good day.
 159.1 CHAT: Swain: Looking for someone? I'll fetch them.
 160.1 TALK: night-talk choices ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Harold?","8.Where might I find Blythe?","9.Where might I find Elric?","10.Farewell."]
 160.2 PICK: 1.How are you keeping?
 160.4 CHAT: You: How are you keeping?
 160.4 CHAT: Swain: The house and me get on, mostly. And you?
 163.8 CHOICES: ["1.What keeps you busy?","2.Any trouble about? Foes, beasts?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Harold?","7.Where might I find Blythe?","8.Where might I find Elric?","9.Farewell."]
 163.9 PICK: 1.What keeps you busy?
 164.0 CHAT: You: What keeps you busy?
 164.0 CHAT: Swain: I've been minding the house, as ever. A house runs on someone minding it. That's me.
 167.4 CHOICES: ["1.Any trouble about? Foes, beasts?","2.Is anyone looking for help?","3.Has anyone lost anything?","4.How has the weather been?","5.Where might I find Harold?","6.Where might I find Blythe?","7.Where might I find Elric?","8.Farewell."]
 167.7 CHAT: You: Farewell.
 167.7 CHAT: Swain: If you see Aveline, say I asked after her.
 167.7 CHAT: Harlan: Another traveller. Poor thing looks tired.
 167.7 CHAT: Swain: Good to see you.
names seen: Oswin, Walter, Anwen, Bram, Dulcie, Brand, Berenice, Howell, Gawain, Ragnild, Primrose, Constance, Jasper, Hugh, Saer, Hamo, Wenna, Wace, Norris, Wystan, Euphemia, Theobald, Stigand, Herne, Elaine, Gerald, Winifred, Jocosa, Swain
```
