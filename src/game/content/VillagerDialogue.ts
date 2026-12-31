export type DialogueMood =
  | 'greeting'
  | 'daily'
  | 'weather'
  | 'gift'
  | 'quest'
  | 'farewell'
  | 'arc';

export interface DialogueLine {
  id: string;
  mood: DialogueMood;
  minFriendship?: number;
  text: string;
}

export interface VillagerDialogue {
  id: string;
  name: string;
  role: string;
  culture: string;
  lines: DialogueLine[];
}

export const VILLAGER_DIALOGUE: VillagerDialogue[] = [
  {
    id: 'aoi',
    name: 'Aoi',
    role: 'shrine maiden/gardener',
    culture: 'Surali',
    lines: [
      { id: 'aoi-greet-1', mood: 'greeting', text: 'Good morning. The dew is still on the petals; come sit a while.' },
      { id: 'aoi-greet-2', mood: 'greeting', text: 'Welcome back. I was just pruning the marigolds by the gate.' },
      { id: 'aoi-greet-3', mood: 'greeting', minFriendship: 10, text: 'You came early today. I saved you a sprig of jasmine.' },
      { id: 'aoi-greet-4', mood: 'greeting', minFriendship: 25, text: 'Ah, there you are. The garden feels warmer when you visit.' },

      { id: 'aoi-daily-1', mood: 'daily', text: 'I water the beds before the sun climbs too high.' },
      { id: 'aoi-daily-2', mood: 'daily', text: 'These flowers came from seeds my grandmother kept in a tin.' },
      { id: 'aoi-daily-3', mood: 'daily', minFriendship: 10, text: 'Some days I talk to the marigolds. They are good listeners.' },
      { id: 'aoi-daily-4', mood: 'daily', text: 'The river sounds different when the wind moves through the reeds.' },
      { id: 'aoi-daily-5', mood: 'daily', minFriendship: 25, text: 'I am slowly clearing a path to the old stone lantern by the pond.' },

      { id: 'aoi-weather-1', mood: 'weather', text: 'Rain makes the soil smell like green tea and wet stone.' },
      { id: 'aoi-weather-2', mood: 'weather', text: 'On hot afternoons I rest under the banyan with a cup of water.' },
      { id: 'aoi-weather-3', mood: 'weather', minFriendship: 10, text: 'The monsoon clouds look like cotton hung on the hills.' },
      { id: 'aoi-weather-4', mood: 'weather', minFriendship: 25, text: 'When the wind turns, the garden bells ring one after another.' },

      { id: 'aoi-gift-1', mood: 'gift', text: 'A flower for the garden is a flower for me. Thank you.' },
      { id: 'aoi-gift-2', mood: 'gift', text: 'You remembered. I will plant this where the morning light falls.' },
      { id: 'aoi-gift-3', mood: 'gift', minFriendship: 10, text: 'Gifts like this make the beds feel less lonely.' },
      { id: 'aoi-gift-4', mood: 'gift', minFriendship: 25, text: 'I will press this and keep it between the pages of my notebook.' },

      { id: 'aoi-quest-1', mood: 'quest', text: 'Could you bring me a handful of river clay? The beds need richer soil.' },
      { id: 'aoi-quest-2', mood: 'quest', minFriendship: 10, text: 'The old well by the shrine is choked with leaves. Could you clear it?' },
      { id: 'aoi-quest-3', mood: 'quest', minFriendship: 25, text: 'I want to move the white lilies closer to the path. Would you help?' },
      { id: 'aoi-quest-4', mood: 'quest', minFriendship: 45, text: 'Let us plant a row of night-blooming jasmine along the fence, you and I.' },

      { id: 'aoi-farewell-1', mood: 'farewell', text: 'Go gently. The path home is kind at this hour.' },
      { id: 'aoi-farewell-2', mood: 'farewell', text: 'Come again when the fireflies are out.' },
      { id: 'aoi-farewell-3', mood: 'farewell', minFriendship: 10, text: 'I will leave the gate unlatched for you.' },
      { id: 'aoi-farewell-4', mood: 'farewell', minFriendship: 25, text: 'Until tomorrow, friend.' },

      { id: 'aoi-arc-1', mood: 'arc', minFriendship: 10, text: 'The jasmine hedge is finally taking root. I planted it the day we first spoke.' },
      { id: 'aoi-arc-2', mood: 'arc', minFriendship: 10, text: 'I found an old trowel buried near the pond. It must have been a gardener\'s before me.' },
      { id: 'aoi-arc-3', mood: 'arc', minFriendship: 25, text: 'The garden feels like mine now, not just my grandmother\'s. Thank you for walking it with me.' },
      { id: 'aoi-arc-4', mood: 'arc', minFriendship: 25, text: 'I am thinking of opening the gate to the village children on festival mornings.' },
      { id: 'aoi-arc-5', mood: 'arc', minFriendship: 45, text: 'You are the first person I have let help with the white lilies. That means more than I can say.' },
      { id: 'aoi-arc-6', mood: 'arc', minFriendship: 45, text: 'When the jasmine blooms fully, I want you to be the first to smell it.' },
    ],
  },
  {
    id: 'hiroshi',
    name: 'Hiroshi',
    role: 'elder/bridge-keeper',
    culture: 'Arvale',
    lines: [
      { id: 'hiroshi-greet-1', mood: 'greeting', text: 'Ah, traveler. The bridge is steady today; come rest your feet.' },
      { id: 'hiroshi-greet-2', mood: 'greeting', text: 'Sit. The river does not hurry, and neither should we.' },
      { id: 'hiroshi-greet-3', mood: 'greeting', minFriendship: 10, text: 'I saved a seat on the bench for you.' },
      { id: 'hiroshi-greet-4', mood: 'greeting', minFriendship: 25, text: 'Good to see you, old friend. The kettle is warm.' },

      { id: 'hiroshi-daily-1', mood: 'daily', text: 'I check the bridge planks each morning before the dew dries.' },
      { id: 'hiroshi-daily-2', mood: 'daily', text: 'Tea tastes better when drunk beside running water.' },
      { id: 'hiroshi-daily-3', mood: 'daily', text: 'The river remembers every season, if you listen.' },
      { id: 'hiroshi-daily-4', mood: 'daily', minFriendship: 10, text: 'I keep a tally of the fish that pass under the bridge.' },
      { id: 'hiroshi-daily-5', mood: 'daily', minFriendship: 25, text: 'My father built this bridge with his own hands, plank by plank.' },

      { id: 'hiroshi-weather-1', mood: 'weather', text: 'Rain on the planks is its own kind of music.' },
      { id: 'hiroshi-weather-2', mood: 'weather', text: 'In the dry season the river shows its bones.' },
      { id: 'hiroshi-weather-3', mood: 'weather', minFriendship: 10, text: 'Fog makes the bridge feel like it ends in the sky.' },
      { id: 'hiroshi-weather-4', mood: 'weather', minFriendship: 25, text: 'Storms come fast here, but the bridge has held for sixty years.' },

      { id: 'hiroshi-gift-1', mood: 'gift', text: 'Tea leaves are always welcome on this bench.' },
      { id: 'hiroshi-gift-2', mood: 'gift', text: 'A small gift, like a cup of tea, warms the whole afternoon.' },
      { id: 'hiroshi-gift-3', mood: 'gift', minFriendship: 10, text: 'You bring me the good kind. I can tell by the smell.' },
      { id: 'hiroshi-gift-4', mood: 'gift', minFriendship: 25, text: 'I will save this for the evening cup, when the bridge is quiet.' },

      { id: 'hiroshi-quest-1', mood: 'quest', text: 'The north rail is loose. Could you fetch a plank and a nail?' },
      { id: 'hiroshi-quest-2', mood: 'quest', minFriendship: 10, text: 'The bridge lamp needs oil before dusk.' },
      { id: 'hiroshi-quest-3', mood: 'quest', minFriendship: 25, text: 'Help me sweep the leaves from the planks before the festival.' },
      { id: 'hiroshi-quest-4', mood: 'quest', minFriendship: 45, text: 'Walk the bridge with me at dawn; I want to show you where the river bends.' },

      { id: 'hiroshi-farewell-1', mood: 'farewell', text: 'Go well. The bridge will be here when you return.' },
      { id: 'hiroshi-farewell-2', mood: 'farewell', text: 'Walk slowly; the stones know your step.' },
      { id: 'hiroshi-farewell-3', mood: 'farewell', minFriendship: 10, text: 'I will keep the lamp lit for you.' },
      { id: 'hiroshi-farewell-4', mood: 'farewell', minFriendship: 25, text: 'Until we meet again, friend.' },

      { id: 'hiroshi-arc-1', mood: 'arc', minFriendship: 10, text: 'I remember when the bridge was just two logs and a dare.' },
      { id: 'hiroshi-arc-2', mood: 'arc', minFriendship: 10, text: 'The river has moved since my father\'s time, but the bridge stays.' },
      { id: 'hiroshi-arc-3', mood: 'arc', minFriendship: 25, text: 'I used to think the bridge was mine to keep. Now I think it keeps us.' },
      { id: 'hiroshi-arc-4', mood: 'arc', minFriendship: 25, text: 'There is a carving on the far post; my grandfather made it. I have never shown anyone.' },
      { id: 'hiroshi-arc-5', mood: 'arc', minFriendship: 45, text: 'I am teaching the children to read the river\'s moods. It is the only lesson that matters.' },
      { id: 'hiroshi-arc-6', mood: 'arc', minFriendship: 45, text: 'When I am gone, I hope you walk this bridge and remember the tea we shared.' },
    ],
  },
  {
    id: 'devan',
    name: 'Devan',
    role: 'farmer',
    culture: 'Surali/Laterite terraces',
    lines: [
      { id: 'devan-greet-1', mood: 'greeting', text: 'Morning. The terraces are drinking the light today.' },
      { id: 'devan-greet-2', mood: 'greeting', text: 'You are up early. The paddy likes company at dawn.' },
      { id: 'devan-greet-3', mood: 'greeting', minFriendship: 10, text: 'I kept a handful of roasted rice for you.' },
      { id: 'devan-greet-4', mood: 'greeting', minFriendship: 25, text: 'Good to see you, friend. The field feels bigger when you walk it.' },

      { id: 'devan-daily-1', mood: 'daily', text: 'I check the water channels before breakfast.' },
      { id: 'devan-daily-2', mood: 'daily', text: 'Rice is patient. It teaches you to be patient too.' },
      { id: 'devan-daily-3', mood: 'daily', text: 'The laterite keeps the soil warm after the sun goes down.' },
      { id: 'devan-daily-4', mood: 'daily', minFriendship: 10, text: 'I am trying a new spacing for the seedlings this season.' },
      { id: 'devan-daily-5', mood: 'daily', minFriendship: 25, text: 'My grandfather said the terraces remember every hand that tends them.' },

      { id: 'devan-weather-1', mood: 'weather', text: 'Rain fills the paddies like small mirrors.' },
      { id: 'devan-weather-2', mood: 'weather', text: 'Hot days make the rice lean; cool nights make it sweet.' },
      { id: 'devan-weather-3', mood: 'weather', minFriendship: 10, text: 'The wind tells me when to open the sluice gates.' },
      { id: 'devan-weather-4', mood: 'weather', minFriendship: 25, text: 'A dry spell now would hurt, but the sky looks kind today.' },

      { id: 'devan-gift-1', mood: 'gift', text: 'Seed or tea, a gift from the field is a gift from the heart.' },
      { id: 'devan-gift-2', mood: 'gift', text: 'I will plant this where the water runs sweet.' },
      { id: 'devan-gift-3', mood: 'gift', minFriendship: 10, text: 'You bring things that grow. That is the best kind of gift.' },
      { id: 'devan-gift-4', mood: 'gift', minFriendship: 25, text: 'I will save these seeds for the best bed.' },

      { id: 'devan-quest-1', mood: 'quest', text: 'Could you clear the weeds from the lower terrace?' },
      { id: 'devan-quest-2', mood: 'quest', minFriendship: 10, text: 'The sluice gate is stuck. A strong hand could free it.' },
      { id: 'devan-quest-3', mood: 'quest', minFriendship: 25, text: 'Help me carry seedlings to the top terrace before noon.' },
      { id: 'devan-quest-4', mood: 'quest', minFriendship: 45, text: 'Let us mend the terrace wall together; the monsoon will test it.' },

      { id: 'devan-farewell-1', mood: 'farewell', text: 'Go on. The field will be here at sunset.' },
      { id: 'devan-farewell-2', mood: 'farewell', text: 'Rest well. Tomorrow the rice will still be growing.' },
      { id: 'devan-farewell-3', mood: 'farewell', minFriendship: 10, text: 'Take a cup of rice water for the road.' },
      { id: 'devan-farewell-4', mood: 'farewell', minFriendship: 25, text: 'Until the next harvest, friend.' },

      { id: 'devan-arc-1', mood: 'arc', minFriendship: 10, text: 'The first seedlings I planted with you are taller than my hand now.' },
      { id: 'devan-arc-2', mood: 'arc', minFriendship: 10, text: 'I found an old seed packet in my father\'s box. The rice in it still sprouts.' },
      { id: 'devan-arc-3', mood: 'arc', minFriendship: 25, text: 'The terraces feel less like work and more like a conversation these days.' },
      { id: 'devan-arc-4', mood: 'arc', minFriendship: 25, text: 'I used to farm alone. Now I look up and expect to see you on the bank.' },
      { id: 'devan-arc-5', mood: 'arc', minFriendship: 45, text: 'When the harvest comes, I want you to cut the first sheaf with me.' },
      { id: 'devan-arc-6', mood: 'arc', minFriendship: 45, text: 'This land will feed my children\'s children. I am glad you walked it with me.' },
    ],
  },
];

export function getDialogue(
  villagerId: string,
  mood: DialogueMood,
  friendship: number,
  rng: () => number = Math.random,
): DialogueLine | null {
  const villager = VILLAGER_DIALOGUE.find((v) => v.id === villagerId);
  if (!villager) return null;

  const eligible = villager.lines.filter(
    (line) => line.mood === mood && friendship >= (line.minFriendship ?? 0),
  );

  let pool = eligible;
  if (pool.length === 0) {
    pool = villager.lines.filter(
      (line) => line.mood === 'daily' && friendship >= (line.minFriendship ?? 0),
    );
  }

  if (pool.length === 0) return null;

  const value = rng();
  const index = Math.min(pool.length - 1, Math.floor(value * pool.length));
  return pool[index] ?? null;
}