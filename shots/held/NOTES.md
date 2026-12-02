# Raids and captives: GPU check, 2 December 2026

Muted (SHOT_SOUND unset), SHOT_GPU=1, headless Chromium at 1600x900, seed `adventron`, 9:00, fair. Machine: Arnd's PC. No game code or tools edited.

**Which build.** held.mjs and the opening watch ran on 9460bcc (v0.183). At 19:23 another session working in the same folder checked out f49b07d and rebuilt, so near.mjs and typed.mjs ran on f49b07d (v0.185; not rebuilt by me). `src/app/peopleNear.ts` and `src/people/society.ts` are the same in both; talk code (voices.ts, talks.ts) changed in between. The last part of the opening run (talk5) fell right at the switch, and the page had loaded v0.183 before it.

## Verdict

1. **BUG (game): the freed person vanishes in front of the hero.** Seen with both Col and Hild. Asked to come after the guards were down, they thank the hero, and then they are gone from the picture; nobody walks home (near0-e, near1-e: 30 s later, only the hero and the bodies; state right after freeing: not drawn, and `societyNow` has become farm:1 / farm:2). Likely cause from reading `peopleNear.ts` (not proven by a fix): a far town is kept awake only by `heldNear`; freeing empties `holding`, so `update` puts the town to sleep and hides its people at once. held.mjs's own "going home" step would not show it here, as it never got that far.
2. **held.mjs FAILED, and the cause is the script, not the freeing.** It puts the hero 6 m away, but T reaches 4 m (`TALK_NEAR`), so no talk opened and `Digit1` was used as the Strike (shot 3: "Your strike hit the bandit"). At 2.5 m (near.mjs) plea, "not yet" and freeing all worked for both captives.
3. **The held are shown, with name, not in a tent or rock:** Col and Hild stand on open, leaf-covered forest ground. But no tent, fire or palisade is in any of the frames, so it reads as a meadow and not a camp. Frames do not show every direction; I did not check whether the camp lies elsewhere. The stance does not change between shots 4 and 5, 20 s apart, and looks like a wide-legged walk pose; nothing (ropes, sitting) says captive.
4. **A name hides behind fighters:** in held shots 1-3 "Col" is not shown while bandits stand there; a BANDIT tag is drawn above Col's head. After they fall, "Col" is there (4, 5).
5. **The town does come up to the hero.** Zelda asked at 3 s ("Hild is held by bandits..."), Aldith at 125 s, and stood by the hero 2 m off at 150 s. Both about Hild. Nobody spoke of Col aloud in four minutes, though Sorrel, Brand, Ivo and Bertram have the aim to go after Col. The rest is ordinary small talk, the mood is not desperate.
6. **Asked, five of five said only "There are bandits out in the fields west of town."** "Has anyone been taken?" was never offered as a choice: `topics()` in talks.ts (v0.183) has no such entry. Typed (v0.185, two people) it was not understood; "Who took Col?" / "Where is Hild held?" got "I don't know". So the only lead is whoever walks up. I did not talk to Zelda or Aldith themselves, whose talk may offer more.
7. **Wording:** "Please, I beg you. bandits have taken Hild. Will you help me bring them home?" starts a sentence lower-case. "The nets has been kind to me lately" (ordinary talk, not raids). "Please, get me away from these bandits!" fine.
8. **Talking in a fight:** bandits go on hitting while the plea is open. The log stays on Fight, so the plea is seen only in the bubble, and the one choice and the text box lie over the health panel (near0-b, near1-b). The hero is mostly hidden by the close camera.
9. A **second captive at the first camp:** Ermengard (of farm:1) stands 3.8 m from Col, with activity `held`. The debug step laid 3 low per camp.
10. No page errors in held.mjs, the opening run or near.mjs. (typed.mjs and near.mjs caught page errors only, not console errors.)

Not tested: winning the fight by play, the repay coin, the walk home, raids by night.

## Shots, held/

- 1-at-the-camp: two bandits attack the hero (45/66), Col behind them by their tags, name missing; Ermengard to the left. Forest floor, no camp seen.
- 2-plea: no talk opened (6 m off), fight goes on (37/66).
- 3-not-yet: Digit1 became Strike. Red edge of being hurt.
- 4-freed: bandits dead (debug), "You have no target.", Col named and standing, still held.
- 5-going-home: same as 4; Col has not moved.

## Shots, held2/

- open-000: start at the market, nobody drawn yet within 1 s.
- open-030: Wren, Juliana at the stall; Zelda's tag just left of the hero, body not visible in the frame (hidden behind the hero or lost). 060 Malkin; 090 nobody near in view; 120 Aelfwyn at the stall.
- open-150: Aldith beside the hero, come to ask. 180 Dervla; 210 Wenna, Brand, Aldo; 240 Brand, Ivo, Tamsin's tag on the awning.
- Tags of people behind awnings are drawn on top of the cloth (150, 210, 240).
- talk1..5 (Muriel, Osyth, Jennet, Yseult, Malcolm): choice list complete, speech legible. In talk3/4 Jennet and Osyth stand inside one another for a moment. Asked persons turn to the hero; the hero was put near them by a debug teleport (nobody in T range on the start spot at 242 s).
- near0-a/b/c (Col), near1-a/b/c (Hild): plea and "not yet" at 2.5 m, guards attacking, "Get them, lads!".
- near0-d / near1-d: freed and thanking; near0-e / near1-e: gone.
- near0-f,g / near1-f,g: from 14 m: the held person beyond the hero, partly covered by the hero; bandits came at once, laid low by the debug step.
- typed2, typed3: the typed questions.

Scripts: held2/open.mjs, near.mjs, typed.mjs (untracked on this PC, only notes and shots delivered).

## held.mjs console (full)
```
held at the start: [{"who":"col","x":-842.01,"z":8204.26,"name":"Col","by":"bandit"},{"who":"town:start/50/0","x":-601.39,"z":8030.97,"name":"Hild","by":"bandit"}]
shots\held\1-at-the-camp.jpg
Col drawn there: true
shots\held\2-plea.jpg
shots\held\3-not-yet.jpg
shots\held\4-freed.jpg
Col free: false
shots\held\5-going-home.jpg
chat: []
held: FAILED
```
## Opening: console, chat log
```
[1s] shot open-000
[1s] {"hour":9.018497999999934,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Ida","activity":"ask","aim":"stand_by:bertram/col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Wilmot","activity":"ask","aim":"stand_by:town:start/64/1/town:start/50/0","drawn":null},{"name":"Zelda","activity":"ask_hero","aim":"","drawn":null},{"name":"Brand","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"arm","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[]}
[3s] CHAT Zelda: Hild is held by bandits. I'd be grateful for your help.
[8s] CHAT Tamsin: Busy, love. Busy is good.
[11s] CHAT Agna: Jory should marry that washerwoman's girl. Good strong arms.
[17s] CHAT Tamsin: Right you are, love.
[19s] CHAT Harlan: Looking for someone? I'll fetch them.
[20s] CHAT Agna: There's Jory marrying. Somebody has to.
[25s] CHAT Tamsin: What keeps you at it?
[26s] CHAT Zelda: A heavy day. That's all.
[27s] CHAT Beorn: Hello.
[29s] CHAT Beorn: Not bad. The big house pays its way.
[30s] shot open-030
[30s] {"hour":9.210677333332873,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Ida","activity":"ask","aim":"stand_by:bertram/col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":2.8},{"name":"Wilmot","activity":"ask","aim":"stand_by:town:start/64/1/town:start/50/0","drawn":null},{"name":"Brand","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"arm","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Zelda","d":2.2,"act":"chores"},{"name":"Wren","d":2.8,"act":"arm"},{"name":"Juliana","d":4.2,"act":"chores"},{"name":"Harlan","d":4.6,"act":"chores"},{"name":"Maud","d":4.7,"act":"chores"},{"name":"Joan","d":7.8,"act":"chores"}]}
[31s] CHAT Joan: Up, all of you! Morning's wasting!
[33s] CHAT Agna: There's the old days. Somebody has to.
[35s] CHAT Joan: Ah. All well?
[37s] CHAT Joan: Well. There's always the house, and that's a comfort.
[37s] CHAT Harlan: Good to see you.
[39s] CHAT Harlan: Not bad. The house pays its way.
[42s] CHAT Harlan: What is it you love about it?
[45s] CHAT Agna: When I was a girl the winters were proper and folk were honest.
[52s] CHAT Harlan: That's true, that is.
[54s] CHAT Juliana: Come here, let me look at you.
[59s] CHAT Agna: Bones creak like the cart. And you? Don't say fine.
[60s] shot open-060
[60s] {"hour":9.410460666665672,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":40.1},{"name":"Wilmot","activity":"ask","aim":"stand_by:town:start/64/1/town:start/50/0","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"arm","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Harlan","d":4.9,"act":"chores"},{"name":"Zelda","d":6.3,"act":"chores"},{"name":"Malkin","d":8.5,"act":"chores"},{"name":"Juliana","d":9,"act":"chores"},{"name":"Agna","d":9.9,"act":"chores"},{"name":"Tamsin","d":10.8,"act":"chores"}]}
[65s] CHAT Juliana: Good, thanks. Hands busy, head clear.
[76s] CHAT Agna: You're thin.
[79s] CHAT Fenella: Can't complain. The house goes as it should. How do you fare?
[84s] CHAT Agna: Some days aren't worth the candle.
[84s] CHAT Fenella: Hello there, Tamsin.
[88s] CHAT Tamsin: Full house last night. Can't complain. And you, love? Eating?
[90s] shot open-090
[90s] {"hour":9.610577999998528,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"arm","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Agna","d":10.2,"act":"chores"},{"name":"Tamsin","d":10.8,"act":"chores"},{"name":"Fenella","d":11.7,"act":"chores"},{"name":"Seren","d":13.6,"act":"chores"},{"name":"Juliana","d":16.5,"act":"chores"},{"name":"Aldith","d":26.8,"act":"chores"}]}
[92s] CHAT Fenella: Content enough.
[96s] CHAT Tamsin: Carters are late this week.
[99s] CHAT Fenella: Wisely said.
[102s] CHAT Tamsin: I've been thinking about news again.
[105s] CHAT Fenella: What keeps you at it?
[111s] CHAT Seren: Good morning, all!
[114s] CHAT Dowsabel: Tamsin! Look who it is!
[117s] CHAT Tamsin: Can't complain, and wouldn't if I could. And you? Keeping well?
[120s] shot open-120
[120s] {"hour":9.810696666664715,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":59.1},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Aelfwyn","d":3.1,"act":"chores"},{"name":"Seren","d":6.6,"act":"market"},{"name":"Dowsabel","d":7.8,"act":"chores"},{"name":"Aldith","d":8.3,"act":"chores"},{"name":"Tamsin","d":10.8,"act":"chores"},{"name":"Fenella","d":11.7,"act":"chores"}]}
[121s] CHAT Dowsabel: Well, and glad of honest work.
[124s] CHAT Tamsin: The cider's turning. Corwin swears it isn't.
[125s] CHAT Aldith: Please, I beg you. bandits have taken Hild. Will you help me bring them home?
[128s] CHAT Dowsabel: Just so!
[130s] CHAT Tamsin: Have I told you about the inn?
[132s] CHAT Dowsabel: Go on, what's so good about it?
[134s] CHAT Tamsin: There's a face I'm glad of.
[137s] CHAT Aelfwyn: The house has been kind to me lately. And you? You look pale.
[141s] CHAT Tamsin: Very well, and better for the company.
[145s] CHAT Aelfwyn: I do worry about Malkin.
[147s] CHAT Tamsin: What is it you love about it?
[149s] CHAT Dervla: Ah, Tamsin. All well with you?
[150s] shot open-150
[150s] {"hour":10.01128866666425,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":21.1},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Aldith","activity":"ask_hero","aim":"","drawn":2},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":null},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Aldith","d":2,"act":"ask_hero"},{"name":"Seren","d":6.6,"act":"market"},{"name":"Aelfwyn","d":7.3,"act":"chores"},{"name":"Petronel","d":9.1,"act":"chores"},{"name":"Dervla","d":10.6,"act":"chores"},{"name":"Tamsin","d":10.8,"act":"chores"}]}
[152s] CHAT Tamsin: Well, thank you. The day's been kind. How about yourself?
[158s] CHAT Dervla: Well, thank you. A good day's work behind me.
[163s] CHAT Tamsin: Wipe your boots.
[163s] CHAT Petronel: Hm. Tamsin.
[165s] CHAT Tamsin: Better for seeing a friendly face. And you, love? Eating?
[170s] CHAT Petronel: Still standing. I'll call that good.
[174s] CHAT Tamsin: I hear everything, sooner or later.
[176s] CHAT Aldo: Hello, Tamsin!
[178s] CHAT Seren: Things were different, once.
[178s] CHAT Tamsin: Busy, love. Busy is good. And you, love? Eating?
[181s] shot open-180
[181s] {"hour":10.213113999997468,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":5.3},{"name":"Bertram","activity":"arm","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":51.1},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Sorrel","d":5.3,"act":"ask"},{"name":"Seren","d":6.6,"act":"market"},{"name":"Petronel","d":9.3,"act":"chores"},{"name":"Osyth","d":10.4,"act":"chores"},{"name":"Wenna","d":10.6,"act":"chores"},{"name":"Tamsin","d":10.8,"act":"chores"}]}
[182s] CHAT Aldo: Good! Busy!
[184s] CHAT Tamsin: Coin on the bar, love.
[186s] CHAT Aldo: Yes! Exactly!
[189s] CHAT Tamsin: I've been thinking about news again.
[191s] CHAT Tamsin: Hello! Good to see you.
[194s] CHAT Wenna: Grand, thank you! And you? How are you keeping?
[196s] CHAT Tamsin: There you are. Keeping well?
[199s] CHAT Osyth: Could be better. The house never ends. And you? Don't say fine.
[205s] CHAT Tamsin: Full house last night. Can't complain.
[209s] CHAT Osyth: What would Muriel say? I know what she'd say.
[210s] shot open-210
[210s] {"hour":10.41191599999744,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":42.5},{"name":"Bertram","activity":"arm","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":15.1},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Wenna","d":2.5,"act":"chores"},{"name":"Dulcie","d":6.1,"act":"market"},{"name":"Seren","d":6.6,"act":"market"},{"name":"Marian","d":7.8,"act":"chores"},{"name":"Aldo","d":8,"act":"eat"},{"name":"Fergus","d":8.8,"act":"chores"}]}
[213s] CHAT Tamsin: You're right there.
[215s] CHAT Osyth: There's the wilds. Somebody has to.
[215s] CHAT Seren: How goes it?
[218s] CHAT Muriel: The house has been fighting me. And you? You look pale.
[222s] CHAT Seren: Good, thanks. Hands busy, head clear.
[226s] CHAT Muriel: I owe Dowsabel a mug. Or she owes me. One of us.
[229s] CHAT Seren: I know just what you mean.
[231s] CHAT Brand: Lost, are you? Ask anyone, we don't bite.
[232s] CHAT Muriel: Have you heard about Dowsabel?
[235s] CHAT Seren: What keeps you at it?
[238s] CHAT Dulcie: The nets has been kind to me lately. And you?
[240s] shot open-240
[240s] {"hour":10.612227999997444,"hero":[150.48856461727976,8515.586997658942],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":46.1},{"name":"Bertram","activity":"arm","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":10.8},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Ida","d":5.6,"act":"chores"},{"name":"Dulcie","d":6.1,"act":"market"},{"name":"Seren","d":6.6,"act":"market"},{"name":"Muriel","d":7.7,"act":"market"},{"name":"Osyth","d":8.9,"act":"chores"},{"name":"Fergus","d":9,"act":"chores"}]}
[242s] T at the start spot: nobody in talk range
[242s] DEBUG teleport beside Ida was 5.8 m away
[245s] TALKING WITH Muriel town:start/29/2
[246s] CHAT Dulcie: I've been minding the old days, as ever.
[246s] CHAT Ida: Hello! New here?
[246s] CHAT Osyth: Well. A stranger. Mind the mud.
[246s] CHAT You: Good day.
[246s] CHAT Muriel: Eh? Who are you, then?
[246s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Eadric?","8.Where might I find Marian?","9.Where might I find Osyth?","10.Farewell."]
[246s] shot talk1-0
[246s] PICK 3.Any trouble about? Foes, beasts?
[250s] CHAT You: Any trouble about? Foes, beasts?
[250s] CHAT Muriel: There are bandits out in the fields west of town.
[250s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Eadric?","7.Where might I find Marian?","8.Where might I find Osyth?","9.How do you know?","10.Farewell."]
[250s] shot talk1-trouble
[250s] no 'taken' choice; offered ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Eadric?","7.Where might I find Marian?","8.Where might I find Osyth?","9.How do you know?","10.Farewell."]
[251s] CHAT You: Farewell.
[251s] CHAT Muriel: Back to the house, then.
[251s] CHAT Seren: Another traveller. Poor thing looks tired.
[251s] CHAT Muriel: Oh! You gave me a start.
[251s] CHAT Tilda: Linnet! Hello.
[251s] DEBUG teleport beside Dulcie was 1.7 m away
[254s] same person again
[255s] DEBUG teleport beside Osyth was 2.0 m away
[257s] TALKING WITH Osyth town:start/29/3
[259s] CHAT You: Good day.
[259s] CHAT Muriel: Is everything all right?
[259s] CHAT You: Farewell.
[259s] CHAT Muriel: If you see Dowsabel, say I asked after her.
[259s] CHAT Dulcie: Good day.
[259s] CHAT You: Good day.
[259s] CHAT Osyth: Hm. Stranger.
[259s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Eadric?","8.Where might I find Marian?","9.Where might I find Muriel?","10.Farewell."]
[259s] shot talk2-0
[259s] PICK 3.Any trouble about? Foes, beasts?
[262s] CHAT You: Any trouble about? Foes, beasts?
[262s] CHAT Osyth: There are bandits out in the fields west of town.
[262s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Eadric?","7.Where might I find Marian?","8.Where might I find Muriel?","9.How do you know?","10.Farewell."]
[262s] shot talk2-trouble
[263s] no 'taken' choice; offered ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Eadric?","7.Where might I find Marian?","8.Where might I find Muriel?","9.How do you know?","10.Farewell."]
[264s] CHAT You: Farewell.
[264s] CHAT Osyth: Take care of yourself.
[264s] CHAT Osyth: Still alive, then.
[264s] CHAT Jennet: I owe Wenonah a mug. Or she owes me. One of us.
[264s] CHAT Rosamund: Oh. Good day.
[264s] DEBUG teleport beside Jennet was 1.9 m away
[266s] TALKING WITH Jennet town:start/34/3
[268s] CHAT You: Good day.
[268s] CHAT Jennet: Good day, traveller. Peace to you.
[268s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Saer?","8.Where might I find Aelfwyn?","9.Where might I find Oswin?","10.Farewell."]
[268s] shot talk3-0
[268s] PICK 3.Any trouble about? Foes, beasts?
[271s] CHAT You: Any trouble about? Foes, beasts?
[271s] CHAT Jennet: There are bandits out in the fields west of town.
[271s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Saer?","7.Where might I find Aelfwyn?","8.Where might I find Oswin?","9.How do you know?","10.Farewell."]
[272s] shot talk3-trouble
[272s] no 'taken' choice; offered ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Saer?","7.Where might I find Aelfwyn?","8.Where might I find Oswin?","9.How do you know?","10.Farewell."]
[273s] CHAT You: Farewell.
[273s] CHAT Jennet: If you see Wenonah, say I asked after her.
[273s] CHAT Jennet: There you are.
[273s] CHAT Yseult: Ah, Rosamund. All well?
[273s] DEBUG teleport beside Yseult was 1.0 m away
[275s] TALKING WITH Yseult town:start/16/4
[277s] CHAT You: Good day.
[277s] CHAT Yseult: Welcome, traveller. You look like you've come a way.
[277s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Bennet?","8.Where might I find Wilmot?","9.Where might I find Anwen?","10.Farewell."]
[277s] shot talk4-0
[277s] PICK 3.Any trouble about? Foes, beasts?
[281s] CHAT You: Any trouble about? Foes, beasts?
[281s] CHAT Yseult: There are bandits out in the fields west of town.
[281s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Bennet?","7.Where might I find Wilmot?","8.Where might I find Anwen?","9.How do you know?","10.Farewell."]
[281s] shot talk4-trouble
[281s] no 'taken' choice; offered ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Bennet?","7.Where might I find Wilmot?","8.Where might I find Anwen?","9.How do you know?","10.Farewell."]
[282s] CHAT You: Farewell.
[282s] CHAT Yseult: If you see Aveline, say I asked after her.
[282s] CHAT Yseult: Ah. All well?
[282s] CHAT Dulcie: Well met.
[282s] DEBUG teleport beside Malcolm was 5.6 m away
[285s] TALKING WITH Malcolm town:start/40/2
[286s] CHAT Muriel: Worried, if I'm honest. I always am. And you? You look pale.
[286s] CHAT You: Good day.
[286s] CHAT Malcolm: Hello there. If you need anything, just ask.
[286s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Any trouble about? Foes, beasts?","4.Is anyone looking for help?","5.Has anyone lost anything?","6.How has the weather been?","7.Where might I find Ludo?","8.Where might I find Beatrix?","9.Where might I find Yorick?","10.Farewell."]
[286s] shot talk5-0
[287s] PICK 3.Any trouble about? Foes, beasts?
[290s] CHAT You: Any trouble about? Foes, beasts?
[290s] CHAT Malcolm: There are bandits out in the fields west of town.
[290s] CHOICES ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Ludo?","7.Where might I find Beatrix?","8.Where might I find Yorick?","9.How do you know?","10.Farewell."]
[291s] shot talk5-trouble
[291s] no 'taken' choice; offered ["1.How are you keeping?","2.What keeps you busy?","3.Is anyone looking for help?","4.Has anyone lost anything?","5.How has the weather been?","6.Where might I find Ludo?","7.Where might I find Beatrix?","8.Where might I find Yorick?","9.How do you know?","10.Farewell."]
[292s] CHAT You: Farewell.
[292s] CHAT Malcolm: I'd best get back to the house.
[292s] {"hour":10.954475333330896,"hero":[156.44701464068157,8525.98737937797],"held":[{"name":"Col","by":"bandit","x":-842.01,"z":8204.26},{"name":"Hild","by":"bandit","x":-601.39,"z":8030.97}],"asking":[{"name":"Sorrel","activity":"ask","aim":"go_after:col","drawn":34.6},{"name":"Bertram","activity":"arm","aim":"go_after:col","drawn":null},{"name":"Wren","activity":"arm","aim":"stand_by:sorrel/col","drawn":null},{"name":"Ivo","activity":"ask","aim":"go_after:col","drawn":50.5},{"name":"Branwen","activity":"ask","aim":"stand_by:town:start/45/0/col","drawn":null}],"near":[{"name":"Malcolm","d":2.1,"act":"greet"},{"name":"Yseult","d":3.2,"act":"chores"},{"name":"Muriel","d":6.4,"act":"market"},{"name":"Osyth","d":6.7,"act":"chores"},{"name":"Dulcie","d":6.8,"act":"market"},{"name":"Seren","d":7.4,"act":"market"}]}
```
## near.mjs (second run; the first stopped on an error in my probe, read of a person after they had vanished)
```
held [{"who":"col","x":-842.01,"z":8204.26,"name":"Col","c":[155.08,8525.36],"def":null},{"who":"town:start/50/0","x":-601.39,"z":8030.97,"name":"Hild","c":[155.08,8525.36],"def":null}]
Col state {"captive":true,"drawn":[-842.0168264202549,8204.275825834693],"inSociety":true,"town":"town:start","activity":"held","hero":[-839.63,8205.03],"camps":[],"near":[{"name":"Col","d":0,"act":"held","captive":true}]}
shot near0-a
talking with col choices ["1.Come with me. I'll get you out of here."] chat ["You: Good day.","Col: Please... please get me out of here."]
shot near0-b-plea
asked; chat ["You: Good day.","Col: Please... please get me out of here.","You: Come with me. I'll get you out of here.","Col: They're still there... they'll see."] ["1.Come with me. I'll get you out of here."]
shot near0-c-notyet
laid low 3
asked; chat ["You: Good day.","Col: Please... please get me out of here.","You: Come with me. I'll get you out of here.","Col: They're still there... they'll see.","You: Come with me. I'll get you out of here.","Col: Thank you... thank you. I'll go home now."] []
shot near0-d-freed
state {"captive":null,"drawn":null,"inSociety":false,"town":"farm:1","activity":null,"hero":[-839.63,8205.03],"camps":[],"near":[{"name":"Ermengard","d":3.8,"act":"held","captive":true}]}
t+ 10 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:1","activity":null,"hero":[-839.63,8205.03],"camps":[],"near":[{"name":"Ermengard","d":3.8,"act":"held","captive":true}]}
t+ 20 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:1","activity":null,"hero":[-839.63,8205.03],"camps":[],"near":[{"name":"Ermengard","d":3.8,"act":"held","captive":true}]}
t+ 30 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:1","activity":null,"hero":[-839.63,8205.03],"camps":[],"near":[{"name":"Ermengard","d":3.8,"act":"held","captive":true}]}
shot near0-e-home
chat ["You: Good day.","Col: Please... please get me out of here.","You: Come with me. I'll get you out of here.","Col: They're still there... they'll see.","You: Come with me. I'll get you out of here.","Col: Thank you... thank you. I'll go home now."]
shot near0-f-wide
shot near0-g-wide8s
wide state {"captive":true,"drawn":[-842.0200982511458,8204.257844454038],"inSociety":true,"town":"town:start","activity":"held","hero":[-848.4,8191.8],"camps":[],"near":[{"name":"Col","d":0,"act":"held","captive":true}]}
Hild state {"captive":true,"drawn":[-601.3921555496156,8030.980476704712],"inSociety":true,"town":"town:start","activity":"held","hero":[-599.3,8032.34],"camps":[],"near":[{"name":"Hild","d":0,"act":"held","captive":true}]}
shot near1-a
talking with town:start/50/0 choices ["1.Come with me. I'll get you out of here."] chat ["You: Good day.","Hild: Oh, thank the Wardens, someone came! Please, get me away from these bandits!"]
shot near1-b-plea
asked; chat ["You: Good day.","Hild: Oh, thank the Wardens, someone came! Please, get me away from these bandits!","You: Come with me. I'll get you out of here.","Hild: They're still about! Please, be careful."] ["1.Come with me. I'll get you out of here."]
shot near1-c-notyet
laid low 3
asked; chat ["You: Good day.","Hild: Oh, thank the Wardens, someone came! Please, get me away from these bandits!","You: Come with me. I'll get you out of here.","Hild: They're still about! Please, be careful.","You: Come with me. I'll get you out of here.","Hild: Bless you, bless you! I'll make my way home. Come and see us, won't you?"] []
shot near1-d-freed
state {"captive":null,"drawn":null,"inSociety":false,"town":"farm:2","activity":null,"hero":[-599.3,8032.34],"camps":[],"near":[]}
t+ 10 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:2","activity":null,"hero":[-599.3,8032.34],"camps":[],"near":[]}
t+ 20 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:2","activity":null,"hero":[-599.3,8032.34],"camps":[],"near":[]}
t+ 30 s {"captive":null,"drawn":null,"inSociety":false,"town":"farm:2","activity":null,"hero":[-599.3,8032.34],"camps":[],"near":[]}
shot near1-e-home
chat ["You: Good day.","Hild: Oh, thank the Wardens, someone came! Please, get me away from these bandits!","You: Come with me. I'll get you out of here.","Hild: They're still about! Please, be careful.","You: Come with me. I'll get you out of here.","Hild: Bless you, bless you! I'll make my way home. Come and see us, won't you?"]
shot near1-f-wide
shot near1-g-wide8s
wide state {"captive":true,"drawn":[-601.4022656630278,8030.967462996901],"inSociety":true,"town":"town:start","activity":"held","hero":[-604.26,8017.27],"camps":[],"near":[{"name":"Hild","d":0,"act":"held","captive":true}]}
```
## typed.mjs (first two tries opened no talk)
```
with null
with null
with town:start/35/1
[
 "Tamsin: A new face. Hm.",
 "You: Good day.",
 "Ottilie: Hello there. If you need anything, just ask.",
 "You: Has anyone been taken?",
 "Ottilie: Say that again, love? I'm not sure I follow.",
 "You: Who took Col?",
 "Ottilie: That I don't know, I'm sorry.",
 "You: Where is Hild held?",
 "Ottilie: I wish I could tell you. I've not heard."
]
with town:start/38/0
[
 "Joan: Well. There's always the house, and that's a comfort.",
 "You: Good day.",
 "Malkin: Eh? Who are you, then?",
 "You: Has anyone been taken?",
 "Malkin: Sorry? I didn't catch that.",
 "You: Who took Col?",
 "Malkin: Nobody tells me anything.",
 "You: Where is Hild held?",
 "Malkin: I don't know. Should I?"
]
```
