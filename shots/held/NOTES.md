# Raids and captives: GPU check, round 2, 2 December 2026

Muted, SHOT_GPU=1, 1600x900, seed `adventron`, 9:00, fair. Fresh clone, commit 16af2d8 (v0.187), packs and build from it. No game code or tools edited. Round 1's notes are in commit c13dd2a. Shots 1-5 of held/ are retaken; those not delivered here are round 1's on the branch.

## Verdict

1. **held.mjs: ok.** Plea, "not yet", free, and drawn 20 s on. No page errors in held.mjs or in my probe.
2. **The vanishing is fixed.** Col and Hild both walk off. Tracked for 35 s each (about every 0.7 s): never undrawn, no jump, about 1.3 m/s nearly all the time (a short start at 1.8-2.0 m/s, 1.0-1.8 on slopes), 46 m away by the end, on the ground height throughout as far as y changes smoothly. The legs stride in the pictures (free0-2s, free0-6s, free0-12s, free1-6s), so it is no frozen glide; stills cannot rule out slight foot sliding.
   - Col says "I'll run home" in the held.mjs run and walks.
   - In 5-going-home nobody is to be seen: Col is behind or out of the camera's view 20 s on. The check only tests that they are drawn, not in view.
   - At the moment of freeing the person turns and sets off straight through or close by the hero (Col from 2.5 m off; Hild overlaps the hero's outline in free1-2s).
   - Odd: during the walk my probe reads their activity as `sleep` at about 9 o'clock (`people.get(id).now(s.time).activity`). I could not tell if this is the probe's reading or a wrong doing; worth a look.
3. **Not readable as a camp.** Looked at from the captive's spot in four directions, for both: only forest floor, trees, bushes and the dead. No tent, fire, fence or post. The four views are about 25 m deep at most; a camp may lie out of sight. The captive stands free, upright, hands loose, nothing holding them. Col's legs-wide pose is unchanged across the shots taken seconds apart; Hild's too.
4. **The talk now offers "Has anyone been taken?"** to all three asked. Euphemia: "Bandits took Col." (then "How do you know?" is offered). Harlan and Fenella do not know and send the hero on: "Malkin would know ... at Malkin's house", "Osric could. At this hour, Osric will be at the hall." Sensible, though none says where the taken are, and Euphemia does not mention Hild. "Malkin'll be at Malkin's house" is clumsy for "at home".
   - "Any trouble about?": all three word for word "There are bandits out in the fields west of town."
5. The sentence starts are right now in the lines heard ("Are you... Are you here to help?"); the askHelp line of round 1 was not heard again, so not rechecked.
6. **Still as in round 1:** bandits hit on during the plea and the log stays on Fight; choice and text box cover part of the health panel; the bandits' bodies are in front of the one who talks; BANDIT tags float far above. The choice list has at most ten keys: the tenth and later have no number ("Where might I find Juliana?", "How do you know?").
7. The key strip on top wraps to a second line and lies over the compass in held.mjs shots (1-5), and over its top edge in the others.
8. Ermengard (farm:1) is still held beside Col, and stays when Col is freed.
9. Talk view, town: Harlan and Wren, Fenella and Euphemia stand within each other's space (town1-taken, town3); Euphemia has their back to the hero while answering, at the stall (town2).

Not tested: winning the fight by play, the repay coin, arriving home, night raids. The guards were laid low by the debug step, and the hero was put next to the townspeople by debug teleport.

## Shots delivered

held/2-plea, 4-freed (Col walking off as they thank), 5-going-home (out of view); held2/r2-camp0-0, r2-camp1-180 (no camp), r2-free0-6s, r2-free1-6s (walking off), r2-town2-taken.

## held.mjs console
```
held at the start: [{"who":"col","x":-842.01,"z":8204.26,"name":"Col","by":"bandit"},{"who":"town:start/50/0","x":-601.39,"z":8030.97,"name":"Hild","by":"bandit"}]
shots\held\1-at-the-camp.jpg
Col drawn there: true
shots\held\2-plea.jpg
shots\held\3-not-yet.jpg
shots\held\4-freed.jpg
Col free: true
shots\held\5-going-home.jpg
Col drawn on the way home: true
chat: ["You: Good day.","Col: Are you... Are you here to help? Please.","You: Come with me. I'll get you out of here.","Col: They're still there... They'll see.","You: Come with me. I'll get you out of here.","Col: I... Thank you. I'll run home."]
held: ok
```
## Probe (r2.mjs) log
```
TALK Harlan ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone been taken?","6.Has anyone lost anything?","7.How has the weather been?","8.Where might I find Walter?","9.Where might I find Matilda?","Where might I find Juliana?","0.Farewell."]
shot r2-town1-taken
after ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Walter?","8.Where might I find Matilda?","9.Where might I find Juliana?","0.Farewell."]
shot r2-town1-trouble
after ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Walter?","7.Where might I find Matilda?","8.Where might I find Juliana?","9.How do you know?","0.Farewell."]
["You: Good day.","Harlan: You're welcome here, friend. Mind the cobbles.","You: Has anyone been taken?","Harlan: I couldn't say myself, but Malkin would know, if anyone does. Malkin'll be at Malkin's house, this time of day.","You: Any trouble about? Foes, beasts?","Harlan: There are bandits out in the fields west of town."]
TALK Euphemia ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone been taken?","6.Has anyone lost anything?","7.How has the weather been?","8.Where might I find Winifred?","9.Where might I find Saer?","Where might I find Aelfwyn?","0.Farewell."]
shot r2-town2-taken
after ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Winifred?","8.Where might I find Saer?","9.Where might I find Aelfwyn?","How do you know?","0.Farewell."]
shot r2-town2-trouble
after ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Winifred?","7.Where might I find Saer?","8.Where might I find Aelfwyn?","9.How do you know?","0.Farewell."]
["You: Good day.","Euphemia: Eh? Who are you, then?","You: Has anyone been taken?","Euphemia: Bandits took Col.","You: Any trouble about? Foes, beasts?","Euphemia: There are bandits out in the fields west of town."]
TALK Fenella ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone been taken?","6.Has anyone lost anything?","7.How has the weather been?","8.Where might I find Gawain?","9.Where might I find Cordelia?","Where might I find Nella?","0.Farewell."]
shot r2-town3-taken
after ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Gawain?","8.Where might I find Cordelia?","9.Where might I find Nella?","0.Farewell."]
shot r2-town3-trouble
after ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Gawain?","7.Where might I find Cordelia?","8.Where might I find Nella?","9.How do you know?","0.Farewell."]
["You: Good day.","Fenella: Welcome. Take your time.","You: Has anyone been taken?","Fenella: I couldn't tell you, but Osric could. At this hour, Osric will be at the hall.","You: Any trouble about? Foes, beasts?","Fenella: There are bandits out in the fields west of town."]
Col laid 3
shot r2-camp0-90
shot r2-camp0-180
shot r2-camp0-270
shot r2-camp0-0
talking col ["1.Come with me. I'll get you out of here."]
0.0 from captive spot 0.0 m, y 35.9, - m/s sleep false town:start
0.7 from captive spot 0.2 m, y 35.9, 0.29 m/s sleep false town:start
1.4 from captive spot 1.5 m, y 35.8, 1.85 m/s sleep false town:start
2.1 from captive spot 2.9 m, y 35.6, 2.01 m/s sleep false town:start
shot r2-free0-2s
2.9 from captive spot 3.9 m, y 35.6, 1.30 m/s sleep false town:start
3.6 from captive spot 4.8 m, y 35.6, 1.24 m/s sleep false town:start
4.3 from captive spot 5.8 m, y 35.6, 1.33 m/s sleep false town:start
5.0 from captive spot 6.7 m, y 35.6, 1.32 m/s sleep false town:start
5.8 from captive spot 7.6 m, y 35.5, 1.31 m/s sleep false town:start
6.5 from captive spot 8.6 m, y 35.5, 1.31 m/s sleep false town:start
shot r2-free0-6s
7.2 from captive spot 9.6 m, y 35.6, 1.32 m/s sleep false town:start
7.9 from captive spot 10.5 m, y 35.6, 1.31 m/s sleep false town:start
8.7 from captive spot 11.4 m, y 35.6, 1.32 m/s sleep false town:start
9.4 from captive spot 12.3 m, y 35.7, 1.17 m/s sleep false town:start
10.1 from captive spot 13.2 m, y 35.8, 1.29 m/s sleep false town:start
10.8 from captive spot 14.2 m, y 35.8, 1.44 m/s sleep false town:start
11.5 from captive spot 15.2 m, y 35.9, 1.34 m/s sleep false town:start
12.2 from captive spot 16.1 m, y 35.9, 1.27 m/s sleep false town:start
shot r2-free0-12s
13.1 from captive spot 17.2 m, y 35.9, 1.35 m/s sleep false town:start
13.8 from captive spot 18.1 m, y 35.9, 1.29 m/s sleep false town:start
14.5 from captive spot 19.1 m, y 36.0, 1.31 m/s sleep false town:start
15.2 from captive spot 20.1 m, y 36.1, 1.34 m/s sleep false town:start
15.9 from captive spot 21.0 m, y 36.1, 1.29 m/s sleep false town:start
16.7 from captive spot 21.9 m, y 36.0, 1.31 m/s sleep false town:start
17.4 from captive spot 22.9 m, y 36.1, 1.33 m/s sleep false town:start
18.1 from captive spot 23.8 m, y 36.1, 1.29 m/s sleep false town:start
18.8 from captive spot 24.7 m, y 36.1, 1.28 m/s sleep false town:start
19.5 from captive spot 25.7 m, y 36.1, 1.34 m/s sleep false town:start
20.2 from captive spot 26.6 m, y 36.2, 1.33 m/s sleep false town:start
shot r2-free0-20s
21.0 from captive spot 27.6 m, y 36.3, 1.28 m/s sleep false town:start
21.7 from captive spot 28.6 m, y 36.4, 1.36 m/s sleep false town:start
22.5 from captive spot 29.5 m, y 36.4, 1.30 m/s sleep false town:start
23.2 from captive spot 30.5 m, y 36.5, 1.28 m/s sleep false town:start
23.9 from captive spot 31.2 m, y 36.7, 1.11 m/s sleep false town:start
24.6 from captive spot 32.0 m, y 36.9, 1.07 m/s sleep false town:start
25.3 from captive spot 32.7 m, y 37.2, 1.06 m/s sleep false town:start
26.0 from captive spot 33.5 m, y 37.5, 1.07 m/s sleep false town:start
26.7 from captive spot 34.4 m, y 37.8, 1.27 m/s sleep false town:start
27.5 from captive spot 35.5 m, y 38.0, 1.47 m/s sleep false town:start
28.2 from captive spot 36.8 m, y 38.1, 1.79 m/s sleep false town:start
28.9 from captive spot 38.0 m, y 38.2, 1.70 m/s sleep false town:start
29.7 from captive spot 39.1 m, y 38.2, 1.41 m/s sleep false town:start
30.4 from captive spot 40.0 m, y 38.3, 1.23 m/s sleep false town:start
shot r2-free0-30s
31.3 from captive spot 41.1 m, y 38.4, 1.28 m/s sleep false town:start
32.0 from captive spot 42.1 m, y 38.4, 1.34 m/s sleep false town:start
32.7 from captive spot 43.0 m, y 38.4, 1.30 m/s sleep false town:start
33.5 from captive spot 44.0 m, y 38.3, 1.32 m/s sleep false town:start
34.2 from captive spot 44.9 m, y 38.4, 1.31 m/s sleep false town:start
34.9 from captive spot 45.8 m, y 38.6, 1.29 m/s sleep false town:start
35.6 from captive spot 46.8 m, y 38.6, 1.31 m/s sleep false town:start
["You: Good day.","Col: Are you... Are you here to help? Please.","You: Come with me. I'll get you out of here.","Col: Thank you... Thank you. I'll go home now."]
Hild laid 3
shot r2-camp1-90
shot r2-camp1-180
shot r2-camp1-270
shot r2-camp1-0
talking town:start/50/0 ["1.Come with me. I'll get you out of here."]
0.0 from captive spot 0.0 m, y 47.6, - m/s sleep false town:start
0.7 from captive spot 0.2 m, y 47.6, 0.27 m/s sleep false town:start
1.4 from captive spot 1.5 m, y 47.4, 1.83 m/s sleep false town:start
2.1 from captive spot 2.3 m, y 47.3, 1.21 m/s sleep false town:start
shot r2-free1-2s
2.9 from captive spot 2.8 m, y 47.3, 0.69 m/s sleep false town:start
3.6 from captive spot 3.8 m, y 47.3, 1.39 m/s sleep false town:start
4.4 from captive spot 5.0 m, y 47.2, 1.66 m/s sleep false town:start
5.1 from captive spot 6.2 m, y 46.9, 1.52 m/s sleep false town:start
5.8 from captive spot 7.3 m, y 46.7, 1.63 m/s sleep false town:start
6.6 from captive spot 8.6 m, y 46.6, 1.74 m/s sleep false town:start
shot r2-free1-6s
7.4 from captive spot 9.8 m, y 46.6, 1.42 m/s sleep false town:start
8.1 from captive spot 10.7 m, y 46.6, 1.29 m/s sleep false town:start
8.8 from captive spot 11.6 m, y 46.6, 1.26 m/s sleep false town:start
9.5 from captive spot 12.5 m, y 46.6, 1.29 m/s sleep false town:start
10.3 from captive spot 13.5 m, y 46.5, 1.30 m/s sleep false town:start
11.0 from captive spot 14.4 m, y 46.4, 1.30 m/s sleep false town:start
11.7 from captive spot 15.3 m, y 46.3, 1.32 m/s sleep false town:start
12.4 from captive spot 16.2 m, y 46.2, 1.28 m/s sleep false town:start
shot r2-free1-12s
13.2 from captive spot 17.3 m, y 46.3, 1.31 m/s sleep false town:start
13.9 from captive spot 18.2 m, y 46.2, 1.32 m/s sleep false town:start
14.6 from captive spot 19.1 m, y 46.2, 1.26 m/s sleep false town:start
15.3 from captive spot 20.0 m, y 46.1, 1.33 m/s sleep false town:start
16.0 from captive spot 21.0 m, y 46.2, 1.28 m/s sleep false town:start
16.8 from captive spot 21.9 m, y 46.2, 1.30 m/s sleep false town:start
17.5 from captive spot 22.8 m, y 46.2, 1.32 m/s sleep false town:start
18.2 from captive spot 23.8 m, y 46.2, 1.28 m/s sleep false town:start
18.9 from captive spot 24.7 m, y 46.1, 1.30 m/s sleep false town:start
19.6 from captive spot 25.6 m, y 46.2, 1.28 m/s sleep false town:start
20.3 from captive spot 26.6 m, y 46.3, 1.31 m/s sleep false town:start
shot r2-free1-20s
21.2 from captive spot 27.7 m, y 46.4, 1.31 m/s sleep false town:start
21.9 from captive spot 28.6 m, y 46.5, 1.30 m/s sleep false town:start
22.6 from captive spot 29.5 m, y 46.5, 1.32 m/s sleep false town:start
23.3 from captive spot 30.4 m, y 46.6, 1.27 m/s sleep false town:start
24.0 from captive spot 31.4 m, y 46.7, 1.31 m/s sleep false town:start
24.8 from captive spot 32.3 m, y 46.7, 1.29 m/s sleep false town:start
25.5 from captive spot 33.2 m, y 46.6, 1.31 m/s sleep false town:start
26.2 from captive spot 34.2 m, y 46.6, 1.31 m/s sleep false town:start
26.9 from captive spot 35.1 m, y 46.5, 1.31 m/s sleep false town:start
27.6 from captive spot 36.0 m, y 46.5, 1.29 m/s sleep false town:start
28.3 from captive spot 37.0 m, y 46.5, 1.32 m/s sleep false town:start
29.1 from captive spot 37.9 m, y 46.4, 1.28 m/s sleep false town:start
29.8 from captive spot 38.8 m, y 46.3, 1.31 m/s sleep false town:start
30.5 from captive spot 39.7 m, y 46.3, 1.30 m/s sleep false town:start
shot r2-free1-30s
31.3 from captive spot 40.7 m, y 46.1, 1.30 m/s sleep false town:start
32.0 from captive spot 41.7 m, y 45.9, 1.31 m/s sleep false town:start
32.7 from captive spot 42.6 m, y 45.8, 1.29 m/s sleep false town:start
33.4 from captive spot 43.5 m, y 45.6, 1.32 m/s sleep false town:start
34.1 from captive spot 44.4 m, y 45.5, 1.26 m/s sleep false town:start
34.8 from captive spot 45.4 m, y 45.5, 1.32 m/s sleep false town:start
35.6 from captive spot 46.4 m, y 45.5, 1.33 m/s sleep false town:start
["You: Good day.","Hild: Oh, thank the Wardens, someone came! Please, get me away from these bandits!","You: Come with me. I'll get you out of here.","Hild: Free! Oh, thank you. I'm going home, they'll be sick with worry."]
```
