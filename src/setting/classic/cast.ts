/**
 * How the classic land's ordinary people are made (plan 3c): everyone in every settlement who is not one of the
 * start town's hand-made people (inhabitants.ts) is made from the house they live in, the settlement's trades and
 * the seed (src/people/cast.ts), to the same standard: a name, a household, a trade, a nature, kin and neighbours,
 * their own hours and a voice with their trade's words. The words are written here, in the world's own terms: nothing
 * in them speaks of anything outside it.
 */
import type { CastDef, TradeDef } from '../contract';

/** A craft kept in a workshop: shop hours, an apprentice when the house has room. */
const craft = (title: string, tag: string, t: Omit<TradeDef, 'title' | 'tags' | 'day'>): TradeDef => ({ title, tags: [tag], day: 'craft', helper: 'apprentice', ...t });

const trades: Record<string, TradeDef> = {
  smith: {
    title: 'the smith', at: 'the anvil', tags: ['smith', 'strong'], day: 'smith', helper: 'apprentice', lean: { conscientiousness: 0.65 },
    topics: [{ name: 'the forge', why: ['Iron is honest if you\'re honest with it.', 'Every plough in the parish passed my anvil.'] }],
    sayings: ['Strike while it glows.', 'Soft iron, soft edge.', 'Sparks don\'t ask leave.'],
    says: { greetStranger: ['Need something mended? Shoes for the horse?', 'Mind the sparks, stranger.'], working: ['Again. Harder.', 'Into the water. Hiss.'], musing: ['Coal\'s getting dear.', 'Ploughshares by the dozen come spring.'] },
  },
  innkeeper: {
    title: 'the innkeeper', at: 'the taps', buys: [{ from: 'cooper', goods: 'casks' }, { from: 'baker', goods: 'bread' }], tags: ['innkeeper'], day: 'alewife', helper: 'potboy', lean: { extraversion: 0.65, agreeableness: 0.6 },
    topics: [{ name: 'the alehouse', why: ['Everyone comes through my door sooner or later.', 'A full room is a good day; a quiet one is a worry.'] }],
    sayings: ['First one\'s for the house.', 'Ale\'s brewed, troubles shared.', 'No blades at my tables.'],
    says: { greetStranger: ['Come in, sit down, there\'s ale and a fire.', 'A new face! Thirsty, I hope?'], working: ['Mugs, mugs, more mugs.', 'Who\'s for another?'], musing: ['The new barrel\'s a good one.', 'They all talk more after the second mug.'] },
  },
  keeper: {
    title: 'the temple keeper', at: 'the temple', buys: [{ from: 'chandler', goods: 'candles' }], tags: ['priest'], day: 'keeper', helper: 'acolyte', lean: { agreeableness: 0.7, neuroticism: 0.35 },
    topics: [{ name: 'the temple', why: ['The lamps must never all go out.', 'Everyone kneels here once, if only at the end.'] }],
    sayings: ['Light on your threshold.', 'The old stones keep their counsel.', 'Peace, and patience.'],
    says: { greetStranger: ['Welcome, wanderer. Rest here if you need it.', 'The temple is open to all who come in peace.'], working: ['Light for the living, light for the gone...'], musing: ['Candles, always more candles.', 'Every name on that wall was somebody\'s.'] },
  },
  reeve: {
    title: 'the headman', at: 'the hall', tags: ['reeve'], day: 'reeve', lean: { conscientiousness: 0.65, extraversion: 0.6 },
    topics: [{ name: 'the village\'s business', why: ['Dues, boundaries, quarrels over hedges. It never ends.', 'Someone has to speak for us all.'] }],
    sayings: ['We\'ll settle it at the moot.', 'Fair\'s fair.', 'One thing at a time.'],
    says: { greetStranger: ['Welcome. Keep the peace and you\'re welcome here.', 'A visitor. What brings you to us?'], working: ['Next, then. What\'s the matter?'], musing: ['The boundary stones need walking.', 'Everyone wants a judgement. Nobody likes one.'] },
  },
  harbourmaster: {
    title: 'the harbourmaster', at: 'the quay', tags: ['reeve', 'sailor'], day: 'reeve', helper: 'clerk', lean: { conscientiousness: 0.7 },
    topics: [{ name: 'the harbour', why: ['Every ship\'s my business till she\'s out past the point.'] }],
    sayings: ['Tide waits for none.', 'Fast and fair.', 'Log it, or it never happened.'],
    says: { greetStranger: ['Off a ship? Mind the ropes.', 'You\'re standing on my quay, stranger.'], working: ['Make that line fast!'], musing: ['There\'s weather coming off the sea.'] },
  },
  baker: {
    title: 'the baker', at: 'the oven', buys: [{ from: 'miller', goods: 'flour' }], tags: ['baker'], day: 'baker', helper: 'apprentice', lean: { agreeableness: 0.6 },
    topics: [{ name: 'bread', why: ['Folk forgive a great deal for warm bread.', 'I\'m up when the owls are.'] }],
    sayings: ['Fresh from the oven.', 'Dough waits for no one.', 'Flour in everything.'],
    says: { greetStranger: ['Hungry? Fresh loaves.', 'Bread, traveller? Still warm.'], working: ['Knead and fold, knead and fold.', 'Mind, it\'s hot!'], musing: ['Rye or wheat, this winter?'] },
  },
  miller: {
    title: 'the miller', at: 'the mill', buys: [{ from: 'farmer', goods: 'grain' }], tags: ['miller', 'strong'], day: 'craft', helper: 'hand', lean: { conscientiousness: 0.6, agreeableness: 0.4 },
    topics: [{ name: 'the mill', why: ['The wheel turns, the stones grind, and the land eats.', 'Mind the water: too little, no flour; too much, no mill.'] }],
    sayings: ['All grist to the mill.', 'An honest measure.', 'The wheel turns.'],
    says: { greetStranger: ['Grain to grind? Leave it at the door.'], working: ['Steady, steady...'], musing: ['A mill\'s only as good as its water.'] },
  },
  carter: {
    title: 'the carter', at: 'the cart', buys: [{ from: 'smith', goods: 'shoes for the horse' }], tags: ['carter', 'strong'], day: 'carter', lean: { extraversion: 0.6 },
    topics: [{ name: 'the roads', why: ['I know every rut between here and the hills.'] }],
    sayings: ['Half a day by cart.', 'Easy, easy.', 'Mud\'s the carter\'s curse.'],
    says: { greetStranger: ['Going my way? There\'s room on the cart.'], working: ['Walk on.'], musing: ['Every road\'s longer with a cart behind you.'] },
  },
  farmer: {
    title: 'the farmer', at: 'the field', buys: [{ from: 'smith', goods: 'plough irons' }], tags: ['farmer'], day: 'farmer', helper: 'hand', lean: { conscientiousness: 0.6, openness: 0.4 },
    topics: [{ name: 'the fields', why: ['Bad harvest, hungry winter. Simple as that.', 'My people have worked this ground for ever.'] }, { name: 'the beasts', why: ['A good ox is worth more than a fine house.'] }],
    sayings: ['Land doesn\'t wait.', 'Sow in hope.', 'Rain when it\'s wanted.', 'Muck is money.'],
    says: { greetStranger: ['Keep to the edges, the crop\'s in.', 'Lost? The road\'s that way.'], working: ['Hup! Hup!', 'Come on, you stubborn beast.'], musing: ['Need rain by week\'s end.', 'Crows know when you\'ve turned your back.'] },
  },
  porter: {
    title: 'the porter', at: 'the quay', tags: ['porter', 'strong'], day: 'labourer', lean: { openness: 0.35 },
    topics: [{ name: 'the quay', why: ['Every barrel that comes off a ship, I\'ve carried.'] }],
    sayings: ['Lift with the legs.', 'One more and that\'s the lot.', 'Heavy is heavy.'],
    says: { greetStranger: ['Mind your toes, coming through!'], working: ['Hup!', 'Who packs these things?'], musing: ['Every ship that comes in, my back knows it.'] },
  },
  fisher: {
    title: 'the fisher', at: 'the nets', buys: [{ from: 'cooper', goods: 'barrels' }], tags: ['fisher'], day: 'fisher', lean: { openness: 0.4 },
    topics: [{ name: 'the sea', why: ['She feeds us and she drowns us. You learn her moods.'] }],
    sayings: ['She gives, she takes.', 'Never whistle on the water.', 'Mind the tide.', 'Fair catch.'],
    says: { greetStranger: ['Fresh fish! Caught this morning.', 'Come in on a boat? No? Well.'], working: ['Pull... and pull.', 'This blessed knot.'], musing: ['Gulls inland. Bad weather.', 'The herring come when they please.'] },
  },
  herbalist: {
    title: 'the herbwife', at: 'the drying racks', tags: ['herbalist'], day: 'herbalist', sex: 'woman', helper: 'girl', lean: { openness: 0.65 },
    topics: [{ name: 'herbs', why: ['The cure grows near the sickness, always.', 'I\'ve set bones, birthed babes and closed eyes.'] }],
    sayings: ['There\'s a leaf for that.', 'Steep it, don\'t boil it.', 'Bitter heals.'],
    says: { greetStranger: ['You\'re pale. Something for it?', 'Salves, draughts, poultices. What ails you?'], working: ['A pinch, no more.'], musing: ['Feverfew for the head, comfrey for the bones.'] },
  },
  weaver: craft('the weaver', 'weaver', {
    at: 'the loom', buys: [{ from: 'herder', goods: 'wool' }],
    topics: [{ name: 'the loom', why: ['Warp and weft. Clack and clack. All day.'] }],
    sayings: ['Warp and weft.', 'A loose thread unravels all.', 'Tight weave, warm winter.'],
    says: { greetStranger: ['Cloth? Wool or linen, good weave.'], working: ['Over, under, over...'], musing: ['Good wool\'s worth what it costs.'] },
  }),
  cobbler: craft('the cobbler', 'cobbler', {
    at: 'the last', buys: [{ from: 'tanner', goods: 'leather' }],
    topics: [{ name: 'shoes', why: ['You can tell all about a body by their soles.'] }],
    sayings: ['Mind your soles.', 'Every foot\'s different.', 'Stitch in time.'],
    says: { greetStranger: ['Your boots have walked far. Want them mended?'], working: ['Tap, tap, tap.'], musing: ['Good leather\'s hard to come by.'] },
  }),
  carpenter: craft('the carpenter', 'carpenter', {
    at: 'the bench', buys: [{ from: 'woodcutter', goods: 'timber' }],
    topics: [{ name: 'timber', why: ['Good oak outlives us all.'] }],
    sayings: ['Measure twice, cut once.', 'Follow the grain.', 'Square and true.'],
    says: { greetStranger: ['Need something built?'], working: ['Plane, and plane again.'], musing: ['Measure twice. I always say it.'] },
  }),
  cooper: craft('the cooper', 'cooper', {
    at: 'the staves', buys: [{ from: 'woodcutter', goods: 'oak' }],
    topics: [{ name: 'barrels', why: ['A good barrel holds twenty years. Ale, herring, salt, all of it.'] }],
    sayings: ['Tight as a barrel.', 'Hoop by hoop.', 'Staves don\'t lie.'],
    says: { greetStranger: ['Barrels, casks, tubs. What do you need?'], working: ['Tighter... tighter.'], musing: ['Good oak\'s worth the wait.'] },
  }),
  potter: craft('the potter', 'potter', {
    at: 'the wheel',
    topics: [{ name: 'clay', why: ['Mud in the hands, a jug on the shelf.'] }],
    sayings: ['Clay remembers.', 'Fire tells the truth.', 'Centre it first.'],
    says: { greetStranger: ['Pots, jugs, bowls. Mind the shelf.'], working: ['Round and round.'], musing: ['A kiln has moods, like anyone.'] },
  }),
  tailor: craft('the tailor', 'tailor', {
    at: 'the cutting table', buys: [{ from: 'weaver', goods: 'cloth' }],
    topics: [{ name: 'cloth and cut', why: ['A good coat makes a man walk taller.'] }],
    sayings: ['Cut to fit.', 'A stitch saves nine.', 'Cloth makes the man.'],
    says: { greetStranger: ['That cloak needs a hem. Let me see.'], working: ['In, out. In, out.'], musing: ['Blue sells. It always has.'] },
  }),
  chandler: craft('the chandler', 'chandler', {
    at: 'the dipping vat', buys: [{ from: 'butcher', goods: 'tallow' }],
    topics: [{ name: 'candles and lamps', why: ['Without me the nights are long.'] }],
    sayings: ['Burn bright, burn short.', 'Tallow\'s tallow.', 'Light costs coin.'],
    says: { greetStranger: ['Candles? Rushlights, tallow, good wax.'], working: ['Dip... and lift.'], musing: ['Wax for the temple, always wax.'] },
  }),
  butcher: craft('the butcher', 'butcher', {
    at: 'the block', buys: [{ from: 'herder', goods: 'beasts' }],
    lean: { agreeableness: 0.4 },
    topics: [{ name: 'meat', why: ['Every cut has its use, and every beast its day.'] }],
    sayings: ['Waste nothing.', 'Sharp knife, clean cut.', 'Fresh today.'],
    says: { greetStranger: ['Mutton? Pork? Fresh today.'], working: ['Chop.'], musing: ['Whatever the price, they blame the butcher.'] },
  }),
  tanner: craft('the tanner', 'tanner', {
    at: 'the pits', buys: [{ from: 'butcher', goods: 'hides' }],
    topics: [{ name: 'hides', why: ['Stinks, they say. Wear boots, don\'t they?'] }],
    sayings: ['You get used to the smell.', 'Slow cure, strong hide.'],
    says: { greetStranger: ['Don\'t mind the smell.'], working: ['Scrape, scrape.'], musing: ['Tanning wants patience, and oak bark.'] },
  }),
  dyer: craft('the dyer', 'dyer', {
    at: 'the vats', buys: [{ from: 'weaver', goods: 'cloth' }],
    topics: [{ name: 'colours', why: ['Woad for blue, madder for red, weld for yellow. My hands are all three.'] }],
    sayings: ['Blue hands, honest hands.', 'Colour sets slow.'],
    says: { greetStranger: ['Mind the vats. The blue won\'t wash off.'], working: ['Stir, and dip, and lift.'], musing: ['Good red never comes cheap.'] },
  }),
  glazier: craft('the glazier', 'glazier', {
    at: 'the kiln',
    topics: [{ name: 'glass', why: ['Light through glass is a little wonder every time.'] }],
    sayings: ['Clear as glass.', 'Hot hands, cold heart.'],
    says: { greetStranger: ['Careful near the panes.'], working: ['Steady... steady.'], musing: ['Good sand is hard to find.'] },
  }),
  fletcher: craft('the fletcher', 'fletcher', {
    at: 'the bench', buys: [{ from: 'hunter', goods: 'feathers' }],
    topics: [{ name: 'arrows', why: ['A straight shaft flies true; a crooked one finds your friend.'] }],
    sayings: ['Straight and true.', 'Feather and point.'],
    says: { greetStranger: ['Arrows? Hunting or war?'], working: ['Trim the vane...'], musing: ['A good quill\'s half the work.'] },
  }),
  bowyer: craft('the bowyer', 'bowyer', {
    at: 'the bench', buys: [{ from: 'woodcutter', goods: 'yew staves' }],
    topics: [{ name: 'bows', why: ['Yew bends and doesn\'t break. Be like yew.'] }],
    sayings: ['Bend, don\'t break.', 'Yew\'s the only wood.'],
    says: { greetStranger: ['Need a bow? Try this one.'], working: ['Shave... flex... shave.'], musing: ['This stave\'s been seasoning three years.'] },
  }),
  armourer: craft('the armourer', 'armourer', {
    at: 'the anvil', buys: [{ from: 'smith', goods: 'iron' }],
    lean: { conscientiousness: 0.7 },
    topics: [{ name: 'armour', why: ['Rings and plates. Every one I\'ve made has kept a man alive. Some.'] }],
    sayings: ['Ring by ring.', 'Better hot iron than cold steel.'],
    says: { greetStranger: ['Let me see that mail. Hm. It\'s seen use.'], working: ['Rivet. Next ring.'], musing: ['Bows get bought when folk are worried.'] },
  }),
  jeweller: craft('the jeweller', 'jeweller', {
    at: 'the bench',
    lean: { conscientiousness: 0.7, openness: 0.6 },
    topics: [{ name: 'fine work', why: ['Small things, done perfectly.'] }],
    sayings: ['All that glitters...', 'Small and perfect.'],
    says: { greetStranger: ['Looking, or buying? Both are welcome.'], working: ['Gently... there.'], musing: ['Silver remembers every hand it passed through.'] },
  }),
  bookbinder: craft('the bookbinder', 'bookbinder', {
    at: 'the press', buys: [{ from: 'tanner', goods: 'leather' }],
    lean: { openness: 0.7, extraversion: 0.35 },
    topics: [{ name: 'books', why: ['Every book I bind, I read first. Don\'t tell.'] }],
    sayings: ['Bound to last.', 'Every page matters.'],
    says: { greetStranger: ['Mind the glue. Something to bind?'], working: ['Fold, stitch, press.'], musing: ['Good vellum is hard to come by.'] },
  }),
  labourer: {
    title: 'the labourer', at: 'the day\'s work', tags: ['porter', 'strong'], day: 'labourer', sex: 'man', lean: { openness: 0.4 },
    topics: [{ name: 'work', why: ['I go where there\'s a day\'s pay.'] }],
    sayings: ['A day\'s work for a day\'s pay.', 'Backs are cheap.', 'Can\'t complain. Won\'t help.'],
    says: { greetStranger: ['Know anyone hiring?'], working: ['Hup.', 'Nearly there.'], musing: ['My back\'s older than I am.'] },
  },
  washer: {
    title: 'the washerwoman', at: 'the washing', tags: ['washer', 'servant'], day: 'washer', sex: 'woman', lean: { extraversion: 0.6 },
    topics: [{ name: 'the washing', why: ['Everyone\'s linen passes through my hands. Everyone\'s.'] }],
    sayings: ['Scrub it and see.', 'Linen tells all.', 'Hot water, hard soap.'],
    says: { greetStranger: ['Shirts wanting washing, traveller?'], working: ['Scrub, scrub.'], musing: ['That stain\'ll never come out.'] },
  },
  watchman: {
    title: 'the watchman', at: 'the watch', tags: ['guard', 'strong'], day: 'watch', lean: { conscientiousness: 0.65 },
    topics: [{ name: 'the watch', why: ['Someone stays awake so you can sleep.'] }],
    sayings: ['Move along.', 'All\'s well. For now.', 'Eyes open.'],
    says: { greetStranger: ['You there. Business in town?'], working: ['All quiet.'], musing: ['Quiet streets make for a quiet watch.'] },
  },
  elder: {
    title: 'the old one', at: 'the house', tags: ['elder'], day: 'elder', lean: { openness: 0.4 },
    topics: [{ name: 'the old days', why: ['I remember when the road was a cart track.', 'Winters were winters, then.'] }],
    sayings: ['In my day...', 'Mark me.', 'I\'ve seen it before.'],
    says: { greetStranger: ['Eh? Who are you, then?'], musing: ['Things were different, once.'] },
  },
  scribe: {
    title: 'the scribe', at: 'the desk', tags: ['scribe'], day: 'scribe', lean: { openness: 0.7, extraversion: 0.4 },
    topics: [{ name: 'letters', why: ['A written thing outlives the one who wrote it.'] }],
    sayings: ['Strictly speaking...', 'Put it in writing.', 'Ink is cheaper than memory.'],
    says: { greetStranger: ['A letter to write? A will?'], working: ['Hm, a blot.'], musing: ['Nobody reads any more.'] },
  },
  fiddler: {
    title: 'the fiddler', at: 'the fiddle', tags: ['minstrel'], day: 'carouser', lean: { extraversion: 0.75, conscientiousness: 0.3 },
    topics: [{ name: 'tunes', why: ['A good tune is the only thing that\'s never too old.'] }],
    sayings: ['There\'s a song in that.', 'Tomorrow, I swear it.', 'Strike up!'],
    says: { greetStranger: ['A stranger! You\'ll be in my next song.'], working: ['Tra-la, tra-la.'], musing: ['That tune won\'t leave my head.'] },
  },
  woodcutter: {
    title: 'the woodcutter', at: 'the woods', tags: ['woodcutter', 'strong'], day: 'herder', sex: 'man', lean: { extraversion: 0.35 },
    topics: [{ name: 'the woods', why: ['The woods are quiet, mostly. Mostly.'] }],
    sayings: ['Trees remember.', 'Sharp axe, short day.', 'Timber!'],
    says: { greetStranger: ['Keep off the felling side.'], working: ['Thock. Thock.'], musing: ['The old wood keeps its own counsel.'] },
  },
  hunter: {
    title: 'the hunter', at: 'the snares', tags: ['hunter'], day: 'herder', lean: { openness: 0.55, agreeableness: 0.4 },
    topics: [{ name: 'the hunt', why: ['Everything that walks writes its name in the mud.'] }],
    sayings: ['Tracks don\'t lie.', 'Downwind, always.', 'Quiet feet.'],
    says: { greetStranger: ['You walk loud. Everything for a mile heard you.'], working: ['Shh.'], musing: ['Wolves keep to the hills, mostly.'] },
  },
  herder: {
    title: 'the shepherd', at: 'the flock', tags: ['shepherd'], day: 'herder', lean: { extraversion: 0.4 },
    topics: [{ name: 'the flock', why: ['Every one has a face, if you look.'] }],
    sayings: ['Come by, come by.', 'Lovely up on the hill.', 'The flock knows.'],
    says: { greetStranger: ['Mind the sheep, they\'re skittish.'], working: ['Come by! Away!'], musing: ['Lambing means long nights.'] },
  },
  servant: {
    title: 'the servant', at: 'the big house', tags: ['servant'], day: 'household', lean: { agreeableness: 0.6 },
    topics: [{ name: 'the big house', why: ['You see how the better sort live. Not so different, mostly.'] }],
    sayings: ['Yes, mistress.', 'Not my place to say.', 'Run, fetch, carry.'],
    says: { greetStranger: ['Can I help you? Are you expected?'], working: ['Sweep, sweep.'], musing: ['Guests mean work. Always.'] },
  },
  /** Not a trade: those who keep the house while others work (a wife, a grown son at home): the house's words. */
  household: {
    title: 'the household', at: 'the house', tags: [], day: 'household',
    topics: [{ name: 'the house', why: ['A house runs on someone minding it. That\'s me.'] }, { name: 'the family', why: ['They all come to me with their troubles.'] }],
    sayings: ['Shoes off at the door!', 'A clean hearth, a calm house.', 'Idle hands, empty pot.', 'Never a moment\'s peace.'],
    says: { greetStranger: ['Looking for someone? I\'ll fetch them.'], working: ['Sweep, dust, mend...', 'Where does all this mud come from?'], musing: ['A roof always wants something.', 'You can\'t have too much salt.'] },
  },
  sailor: {
    title: 'the sailor', at: 'the ropes', tags: ['sailor', 'porter'], day: 'labourer', sex: 'man', lean: { openness: 0.65, extraversion: 0.6 },
    topics: [{ name: 'the sea', why: ['I\'ve seen ports you\'d not believe.'] }],
    sayings: ['Ever sailed the green sea?', 'Bigger than a barn, it was.', 'Fair wind.'],
    says: { greetStranger: ['Ahoy! Got a tale for me?'], working: ['Heave!'], musing: ['You can smell a ship before you see it.'] },
  },
};

/**
 * Lines about one's own work (P8), `[work]` where it is done ("the loom", "the day's work"): each person draws a few,
 * and no two in a settlement say the same while there are others left. How the work is, never a happening.
 */
const work: CastDef['work'] = {
  wellGood: [
    '[Work] has been kind to me lately.', 'Well enough. [Work] keeps me out of mischief.', 'Can\'t complain. [Work] goes as it should.',
    'Good, thanks. Hands busy, head clear.', 'Well. There\'s always [work], and that\'s a comfort.', '[Work] and me get on, mostly.',
    'Well, and glad of honest work.', 'Busy, which is how I like it.', 'Not bad. [Work] pays its way.',
  ],
  wellLow: [
    '[Work] has been fighting me.', 'Weary. [Work] takes more out of me every year.', 'Tired to the bone, if you must know.',
    'Could be better. [Work] never ends.', 'Middling. I\'ve had my fill of [work].', 'Stiff in every joint.', 'Worn thin, truth be told.',
  ],
  farewell: [
    'Back to [work], then.', '[Work] won\'t wait. Mind how you go.', 'I\'d best get back to [work].', 'Off you go, and I\'ll to [work].',
    'Well, [work] calls.', 'Go careful.', 'Look in again some time.', 'Take care of yourself.', 'Till the next time.',
  ],
  busy: ['Not now, [work] needs me.', 'Can it wait? [Work] won\'t do itself.', 'Later, I\'m up to my elbows.', 'Hands full, sorry.', 'Give me a moment, will you?'],
  greet: [
    'Well met, {them}.', '{them}! Keeping well?', 'There you are, {them}.', 'Hello, {them}.', '{them}. How goes it?', 'Ah, {them}. All well?',
    'Hello there, {them}.', '{them}! Good to see you.', 'Hm. {them}.',
  ],
};

/**
 * What one says of those one is tied to (P8): filled when they are made, from the tie itself (contract `TieWords`),
 * [he] [him] [his] by the other's sex. Who they are to them and what they think of them, never a happening.
 */
const ties: NonNullable<CastDef['ties']> = {
  kin: {
    why: [
      '[Name] keeps me right, mostly.', 'I\'d do anything for [Name]. Don\'t tell [him] I said so.', '[Name] and I don\'t always see eye to eye. Family.',
      'My [kin] has more sense than the rest of us put together.', '[Name] worries about me, and I about [him]. That\'s family.',
      'You\'ll not find a better [kin] than [Name].', '[Name] knows me better than I know myself.', '[Name] has a temper, but a good heart.',
    ],
    says: { musing: ['[Name] will be wondering where I\'ve got to.', 'Must remember to tell [Name].', 'What would [Name] say? I know what [he]\'d say.'] },
  },
  kinAway: {
    why: [
      'My [kin] [Name] married into [title]\'s house. I miss the noise.', '[Name] went to [title]\'s house when [he] wed. Not far, but still.',
      'My [kin] [Name] is with [title]\'s family now. We see each other when the work allows.',
    ],
    says: { musing: ['I should look in on [Name] at [title]\'s.', 'Wonder how [Name] does, over at [title]\'s.'] },
  },
  friend: {
    why: [
      '[Name] and I go back a long way.', 'If I were in trouble, it\'s [Name] I\'d go to.', '[Name]? Best of friends. Since we were small.',
      '[Name] and I share a mug now and then. Good company.', 'You want an honest word, ask [Name]. Never lied to me yet.',
    ],
    says: { farewell: ['If you see [Name], say I asked after [him].'], musing: ['I owe [Name] a mug. Or [he] owes me. One of us.'] },
  },
  rival: {
    why: [
      'Don\'t get me started on [Name].', '[Name] and I have never got on. Never will.', '[Name] thinks the world owes [him] a living.',
      'Ask anyone but [Name]. That one\'s all mouth.', '[Name], [title]? Hmph. Say no more.',
    ],
    says: { musing: ['[Name] had best keep out of my way.'] },
  },
  neighbour: {
    why: [
      '[Name] next door hears everything through the wall.', '[Name] next door is decent enough. Keeps to [himself].',
      'We share a wall with [Name], and most of our news.', '[Name] next door borrows more than [he] lends.',
    ],
  },
  supplier: {
    why: [
      'I get my [goods] from [Name], [title]. Fair measure.', 'Good [goods] is half the work. [Name] knows it.',
      'Without [Name]\'s [goods] I\'d be sitting idle.', '[Name] drives a hard bargain over [goods]. Worth it, mind.',
    ],
  },
  customer: {
    why: ['[Name] has had [goods] from me for years. Pays fair.', '[Name], [title], knows good [goods] when [he] sees it.'],
  },
  sweetheart: {
    why: [
      '[Name]? What about [Name]? Nothing. Nobody said anything.', 'Never you mind about [Name].', 'I might have walked [Name] home once. Or twice. Is that a crime?',
    ],
    says: { musing: ['Wonder what [Name] is doing.'] },
  },
};

export const cast: CastDef = {
  names: {
    man: [
      'Aelfric', 'Alden', 'Alwin', 'Ambrose', 'Ansel', 'Arlen', 'Arnulf', 'Baldric', 'Barnaby', 'Bartholomew', 'Beorn', 'Benedict', 'Bowen', 'Brand',
      'Brice', 'Cedric', 'Clement', 'Conrad', 'Cormac', 'Cuthbert', 'Cyril', 'Dain', 'Denholm', 'Derwin', 'Drogo', 'Duncan', 'Eadric', 'Eamon',
      'Egbert', 'Elric', 'Emmet', 'Erland', 'Everard', 'Fabian', 'Farrell', 'Fergus', 'Florian', 'Gareth', 'Gerald', 'Gilbert', 'Godric', 'Godwin',
      'Gregor', 'Griffin', 'Guy', 'Harold', 'Harlan', 'Herne', 'Hilary', 'Howell', 'Humphrey', 'Ivo', 'Jasper', 'Jocelin', 'Kenrick', 'Lambert',
      'Lanfrid', 'Lowell', 'Ludo', 'Madoc', 'Malcolm', 'Matthias', 'Merrick', 'Milo', 'Morgan', 'Neville', 'Nicodem', 'Norris', 'Orrin', 'Osborn',
      'Oswald', 'Oswin', 'Owain', 'Percival', 'Quentin', 'Ralf', 'Randal', 'Reinald', 'Robin', 'Roland', 'Rook', 'Rufus', 'Saer', 'Seward', 'Sigurd',
      'Simon', 'Stigand', 'Swain', 'Theobald', 'Thorne', 'Tristan', 'Ulric', 'Urien', 'Viggo', 'Wace', 'Walter', 'Warin', 'Wendel', 'Wilfred',
      'Wolfram', 'Wystan', 'Yorick', 'Alaric', 'Bennet', 'Caradoc', 'Dunmore', 'Ector', 'Faramund', 'Gawain', 'Hamo', 'Ingram', 'Joss', 'Kester',
    ],
    woman: [
      'Adela', 'Aelfwyn', 'Agnes', 'Alys', 'Amabel', 'Anwen', 'Ardith', 'Aveline', 'Beatrix', 'Berenice', 'Blythe', 'Branwen', 'Brienne', 'Cecily',
      'Clemence', 'Constance', 'Cordelia', 'Dervla', 'Dowsabel', 'Eda', 'Edith', 'Eira', 'Elaine', 'Eleanor', 'Ellyn', 'Emmeline', 'Enid', 'Ermengard',
      'Esme', 'Ethel', 'Euphemia', 'Fenella', 'Freya', 'Gisela', 'Godiva', 'Grizel', 'Guinevere', 'Gytha', 'Hawise', 'Heledd', 'Helewise', 'Hild',
      'Ingrid', 'Isabeau', 'Joan', 'Jocosa', 'Juliana', 'Katherine', 'Kenna', 'Lettice', 'Lowri', 'Lucetta', 'Mabel', 'Madlen', 'Malkin', 'Margery',
      'Marian', 'Matilda', 'Meriel', 'Mildred', 'Muriel', 'Nesta', 'Nest', 'Odette', 'Olwen', 'Orabel', 'Petronel', 'Philippa', 'Primrose', 'Quenild',
      'Ragnild', 'Rhiannon', 'Rohese', 'Rosalind', 'Sabine', 'Saffron', 'Seren', 'Sibyl', 'Sigrid', 'Swanhild', 'Tace', 'Tamsy', 'Tegan', 'Theda',
      'Ursula', 'Wilmot', 'Winifred', 'Wynne', 'Yseult', 'Zelda', 'Aldith', 'Bettrys', 'Cristin', 'Dulcie', 'Elfreda', 'Fritha', 'Gwendolen', 'Hester',
      'Idony', 'Jennet', 'Lark', 'Maudlin', 'Nella', 'Osyth', 'Rowena', 'Sunniva', 'Thomasin', 'Wenonah', 'Yvette', 'Ebba', 'Goda', 'Ottilie',
    ],
  },
  trades,
  overHead: { trades: ['smith', 'innkeeper', 'merchant', 'priest', 'reeve', 'herbalist', 'guard'], adventurer: 'Adventurer' },
  buildings: {
    smithy: 'smith', inn: 'innkeeper', temple: 'keeper', 'hall:reeve': 'reeve', 'hall:harbourmaster': 'harbourmaster', bakery: 'baker', mill: 'miller',
    'stable:carter': 'carter', farmhouse: 'farmer', 'workshop:warehouse': 'porter', 'workshop:fisher': 'fisher', 'workshop:herbalist': 'herbalist',
    'workshop:weaver': 'weaver', 'workshop:cobbler': 'cobbler', 'workshop:carpenter': 'carpenter', 'workshop:cooper': 'cooper', 'workshop:potter': 'potter',
    'workshop:tailor': 'tailor', 'workshop:chandler': 'chandler', 'workshop:butcher': 'butcher', 'workshop:tanner': 'tanner', 'workshop:dyer': 'dyer',
    'workshop:glazier': 'glazier', 'workshop:fletcher': 'fletcher', 'workshop:bowyer': 'bowyer', 'workshop:armourer': 'armourer',
    'workshop:jeweller': 'jeweller', 'workshop:bookbinder': 'bookbinder',
  },
  homes: {
    // (Most of a town lives by its fields, as a village does: out to their strips at first light, home at dusk.)
    town: [['farmer', 6], ['labourer', 2], ['washer', 1], ['watchman', 1], ['elder', 2], ['servant', 1.5], ['scribe', 0.3], ['fiddler', 0.3], ['woodcutter', 0.5], ['hunter', 0.4], ['herder', 0.5]],
    village: [['farmer', 4], ['herder', 2], ['woodcutter', 1], ['hunter', 0.7], ['elder', 1.5], ['labourer', 1], ['washer', 0.5], ['fiddler', 0.15]],
    hamlet: [['farmer', 4], ['herder', 2], ['woodcutter', 1], ['elder', 1], ['hunter', 0.5]],
    harbour: [['fisher', 3], ['sailor', 1.5], ['porter', 1]],
  },
  sayings: [
    'Well, there it is.', 'Can\'t be helped.', 'No use crying over it.', 'Early bird gets the worm.', 'Many hands, light work.', 'Waste not, want not.',
    'Slow and steady.', 'It\'ll all come out in the wash.', 'Better late than never.', 'Make hay while the sun shines.', 'Least said, soonest mended.',
    'Every cloud, they say.', 'You reap what you sow.', 'Still waters run deep.', 'Mind your own garden.', 'There\'s always tomorrow.',
    'One thing after another.', 'Hard work never killed anyone. Nearly, though.', 'Bless my boots.', 'Fancy that.', 'Well, I\'ll be.', 'There\'s a thing.',
    'Mark my words.', 'Mind how you go.', 'Wonders never cease.', 'Takes all sorts.', 'Not in my lifetime.', 'Sooner the better.', 'Fair\'s fair.',
    'All in good time.', 'Neither here nor there.', 'Easy come, easy go.', 'Too many cooks.', 'A penny saved.', 'Out of the frying pan.',
    'Keep your head down.', 'Never a dull moment.', 'Small mercies.', 'That\'s the way of it.', 'If wishes were horses.', 'Bread and salt.',
    'Count your blessings.', 'Cut your coat to fit your cloth.', 'Don\'t borrow trouble.', 'The pot calls the kettle black.', 'Patience, patience.',
    'Old habits, old habits.', 'It\'s an ill wind.', 'No smoke without fire.', 'Strike while it\'s hot.', 'Mind the gap in the hedge.', 'Ask me no more.',
    'What\'s done is done.', 'There\'s no knowing.', 'Rain before seven, fine by eleven.', 'Red sky at night.', 'Sow in the dust, reap in the rain.',
    'A fool and his coin.', 'Hungry dogs eat dirty puddings.', 'Many a slip.', 'All the more reason.', 'The well runs dry for all.', 'Up and doing.',
    'Better safe.', 'Close enough for the parish.', 'Good as gold.', 'Tough as old boots.', 'Right as rain.', 'Dull as ditchwater.', 'Fit as a fiddle.',
    'Sound as a bell.', 'Deaf as a post.', 'Sharp as a tack.', 'Quiet as a mouse.', 'Busy as a bee.', 'Cold as the grave.', 'Snug as you like.',
  ],
  oaths: {
    forms: ['By {by}!', 'By {by}, no!', 'Oh, {by}!', 'Saints and {by}!'],
    by: [
      'the hearth', 'the harvest', 'the old stones', 'the deep', 'the long road', 'my mother\'s bones', 'the river', 'the first frost', 'the lamps',
      'the green hills', 'the plough', 'the anvil', 'the bells', 'the north wind', 'the barley', 'the moon', 'the morning star', 'the well',
      'the gods\' own beard', 'the old oak', 'the salt', 'the loom', 'my grandfather\'s boots', 'the high pass', 'the market cross', 'the thatch',
      'the warm loaf', 'the last light', 'the wheel', 'the honey jar', 'the cold sea', 'the threshold', 'the black ram', 'the ford',
    ],
  },
  manner: {
    tone: {
      warm: ['warm and welcoming', 'kindly, a little motherly', 'gentle and encouraging', 'easy-going and friendly', 'soft-spoken and kind'],
      merry: ['cheerful and loud', 'jolly, laughs often', 'bubbly and quick to joke', 'bright and chatty', 'teasing and fond'],
      brash: ['bold and boastful', 'blunt and pushy', 'swaggering, likes to be heard', 'quick-tempered and loud', 'cocky and sure of everything'],
      gruff: ['gruff and short', 'sour and grudging', 'curt, does not suffer fools', 'grumbling and suspicious', 'stony, gives nothing away'],
      shy: ['shy and halting', 'quiet, eyes down', 'nervous with strangers', 'hesitant, often trails off', 'timid and over-polite'],
      calm: ['calm and measured', 'steady, thinks before speaking', 'placid and plain', 'unhurried and dry', 'level-headed and practical'],
      fretful: ['anxious, sees trouble everywhere', 'fretful and fussy', 'worried, asks after everyone\'s health', 'jumpy and quick to fear', 'gloomy, expects the worst'],
    },
    habit: [
      'speaks of everything through the trade', 'repeats the last word said to them', 'answers a question with a question', 'drifts into old stories',
      'counts on fingers while talking', 'uses the weather for every mood', 'calls people by pet names', 'names people by their parents',
      'swears mild oaths constantly', 'quotes the temple litany', 'speaks in proverbs', 'never says a name twice', 'mutters to themself',
      'talks about food', 'compares things to animals', 'exaggerates every number', 'keeps it to three words where they can', 'apologises too often',
      'laughs at the wrong moments', 'interrupts', 'trails off mid-thought', 'speaks of the dead as if present',
    ],
    quirk: [
      'clears their throat first', 'says "aye" for yes', 'says "mind" a great deal', 'whistles between sentences', 'hums when thinking', 'sniffs when doubtful',
      'clicks their tongue', 'calls everyone "friend"', 'calls the young "pup"', 'says "well, now" to start', 'ends questions with "eh?"', 'says "truly" too often',
      'lowers their voice for gossip', 'never quite finishes a "goodbye"', 'swears by their grandmother', 'sighs before answering', 'taps the nose for secrets',
      'calls strangers "traveller"', 'says "bless" for surprise', 'rolls their r\'s', 'drops the ends of words', 'speaks very slowly to strangers',
    ],
  },
  topics: [
    { name: 'family', why: ['Kin is all you have when the harvest fails.'] },
    { name: 'the weather', why: ['It decides everything, and nobody can decide it.'] },
    { name: 'the old days', why: ['Things were different before. Not better, maybe. Different.'] },
    { name: 'the neighbours', why: ['You live cheek by jowl, you know everything.'] },
    { name: 'the road', why: ['Strangers come by it, and news, and trouble.'] },
    { name: 'the temple', why: ['A quiet place, when the house is too loud.'] },
    { name: 'the market', why: ['Everyone passes through. You hear all sorts.'] },
    { name: 'the wilds', why: ['There\'s things out past the fields nobody talks about.'] },
  ],
  work,
  ties,
};
