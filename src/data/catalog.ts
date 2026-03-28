// ─────────────────────────────────────────────────────────────────────
// MOCK DATA — ported from OutdoorApp.jsx
// ─────────────────────────────────────────────────────────────────────

export interface Activity {
  id: string;
  label: string;
  emoji: string;
  category?: string;
}

export const ACTIVITY_CATEGORIES = [
  'Sports', 'Fitness', 'Outdoors', 'Social', 'Creative', 'Food & Drink',
  'Wellness', 'Tech', 'Culture', 'Games', 'Water', 'Combat', 'Winter',
  'Dance', 'Music', 'Extreme', 'Other',
] as const;

export const ACTIVITIES: Activity[] = [
  // ─── Sports ───
  { id: "football",      label: "Football",       emoji: "⚽",  category: "Sports" },
  { id: "cricket",       label: "Cricket",        emoji: "🏏",  category: "Sports" },
  { id: "basketball",    label: "Basketball",     emoji: "🏀",  category: "Sports" },
  { id: "tennis",        label: "Tennis",         emoji: "🎾",  category: "Sports" },
  { id: "badminton",     label: "Badminton",      emoji: "🏸",  category: "Sports" },
  { id: "table-tennis",  label: "Table Tennis",   emoji: "🏓",  category: "Sports" },
  { id: "volleyball",    label: "Volleyball",     emoji: "🏐",  category: "Sports" },
  { id: "baseball",      label: "Baseball",       emoji: "⚾",  category: "Sports" },
  { id: "hockey",        label: "Hockey",         emoji: "🏒",  category: "Sports" },
  { id: "rugby",         label: "Rugby",          emoji: "🏉",  category: "Sports" },
  { id: "golf",          label: "Golf",           emoji: "⛳",  category: "Sports" },
  { id: "squash",        label: "Squash",         emoji: "🎾",  category: "Sports" },
  { id: "lacrosse",      label: "Lacrosse",       emoji: "🥍",  category: "Sports" },
  { id: "handball",      label: "Handball",       emoji: "🤾",  category: "Sports" },
  { id: "frisbee",       label: "Frisbee",        emoji: "🥏",  category: "Sports" },
  { id: "polo",          label: "Polo",           emoji: "🐎",  category: "Sports" },
  { id: "archery",       label: "Archery",        emoji: "🏹",  category: "Sports" },
  { id: "fencing",       label: "Fencing",        emoji: "🤺",  category: "Sports" },
  { id: "bowling",       label: "Bowling",        emoji: "🎳",  category: "Sports" },
  { id: "billiards",     label: "Billiards",      emoji: "🎱",  category: "Sports" },
  { id: "darts",         label: "Darts",          emoji: "🎯",  category: "Sports" },
  { id: "pickleball",    label: "Pickleball",     emoji: "🏓",  category: "Sports" },
  { id: "kabaddi",       label: "Kabaddi",        emoji: "🤼",  category: "Sports" },
  { id: "kho-kho",       label: "Kho Kho",        emoji: "🏃",  category: "Sports" },

  // ─── Fitness ───
  { id: "running",       label: "Running",        emoji: "🏃",  category: "Fitness" },
  { id: "cycling",       label: "Cycling",        emoji: "🚴",  category: "Fitness" },
  { id: "yoga",          label: "Yoga",           emoji: "🧘",  category: "Fitness" },
  { id: "gym",           label: "Gym",            emoji: "🏋️",  category: "Fitness" },
  { id: "crossfit",      label: "CrossFit",       emoji: "💪",  category: "Fitness" },
  { id: "pilates",       label: "Pilates",        emoji: "🤸",  category: "Fitness" },
  { id: "hiit",          label: "HIIT",           emoji: "🔥",  category: "Fitness" },
  { id: "stretching",    label: "Stretching",     emoji: "🧘",  category: "Fitness" },
  { id: "calisthenics",  label: "Calisthenics",   emoji: "🤸",  category: "Fitness" },
  { id: "jump-rope",     label: "Jump Rope",      emoji: "⏭️",  category: "Fitness" },
  { id: "powerlifting",  label: "Powerlifting",   emoji: "🏋️",  category: "Fitness" },
  { id: "marathon",      label: "Marathon",       emoji: "🏅",  category: "Fitness" },
  { id: "spinning",      label: "Spinning",       emoji: "🚲",  category: "Fitness" },
  { id: "aerobics",      label: "Aerobics",       emoji: "💃",  category: "Fitness" },
  { id: "functional",    label: "Functional Training", emoji: "🏋️", category: "Fitness" },
  { id: "trail-running", label: "Trail Running",  emoji: "🌲",  category: "Fitness" },
  { id: "obstacle-race", label: "Obstacle Race",  emoji: "🏁",  category: "Fitness" },

  // ─── Outdoors ───
  { id: "trekking",      label: "Trekking",       emoji: "🥾",  category: "Outdoors" },
  { id: "hiking",        label: "Hiking",         emoji: "⛰️",  category: "Outdoors" },
  { id: "camping",       label: "Camping",        emoji: "⛺",  category: "Outdoors" },
  { id: "rock-climbing", label: "Rock Climbing",  emoji: "🧗",  category: "Outdoors" },
  { id: "bouldering",    label: "Bouldering",     emoji: "🪨",  category: "Outdoors" },
  { id: "bird-watching", label: "Bird Watching",  emoji: "🐦",  category: "Outdoors" },
  { id: "fishing",       label: "Fishing",        emoji: "🎣",  category: "Outdoors" },
  { id: "gardening",     label: "Gardening",      emoji: "🌱",  category: "Outdoors" },
  { id: "stargazing",    label: "Stargazing",     emoji: "🌌",  category: "Outdoors" },
  { id: "horseback",     label: "Horse Riding",   emoji: "🐴",  category: "Outdoors" },
  { id: "nature-walks",  label: "Nature Walks",   emoji: "🌿",  category: "Outdoors" },
  { id: "geocaching",    label: "Geocaching",     emoji: "🗺️",  category: "Outdoors" },
  { id: "mountain-bike", label: "Mountain Biking",emoji: "🚵",  category: "Outdoors" },
  { id: "orienteering",  label: "Orienteering",   emoji: "🧭",  category: "Outdoors" },
  { id: "caving",        label: "Caving",         emoji: "🕳️",  category: "Outdoors" },
  { id: "foraging",      label: "Foraging",       emoji: "🍄",  category: "Outdoors" },
  { id: "off-roading",   label: "Off-roading",    emoji: "🚙",  category: "Outdoors" },

  // ─── Social ───
  { id: "coffee",        label: "Coffee",         emoji: "☕",  category: "Social" },
  { id: "dining",        label: "Dining",         emoji: "🍽️",  category: "Social" },
  { id: "drinks",        label: "Drinks",         emoji: "🍻",  category: "Social" },
  { id: "movies",        label: "Movies",         emoji: "🍿",  category: "Social" },
  { id: "study",         label: "Co-work",        emoji: "💻",  category: "Social" },
  { id: "book-club",     label: "Book Club",      emoji: "📚",  category: "Social" },
  { id: "language",      label: "Language Exchange",emoji: "🗣️", category: "Social" },
  { id: "volunteering",  label: "Volunteering",   emoji: "🤝",  category: "Social" },
  { id: "networking",    label: "Networking",      emoji: "🤝",  category: "Social" },
  { id: "meetup",        label: "Meetup",         emoji: "👋",  category: "Social" },
  { id: "potluck",       label: "Potluck",        emoji: "🍲",  category: "Social" },
  { id: "picnic",        label: "Picnic",         emoji: "🧺",  category: "Social" },
  { id: "brunch",        label: "Brunch",         emoji: "🥞",  category: "Social" },
  { id: "bbq",           label: "BBQ",            emoji: "🔥",  category: "Social" },
  { id: "karaoke",       label: "Karaoke",        emoji: "🎤",  category: "Social" },
  { id: "trivia",        label: "Trivia Night",   emoji: "🧠",  category: "Social" },
  { id: "wine-tasting",  label: "Wine Tasting",   emoji: "🍷",  category: "Social" },
  { id: "pub-crawl",     label: "Pub Crawl",      emoji: "🍺",  category: "Social" },
  { id: "comedy-show",   label: "Comedy Show",    emoji: "😂",  category: "Social" },
  { id: "open-mic",      label: "Open Mic",       emoji: "🎙️",  category: "Social" },

  // ─── Creative ───
  { id: "painting",      label: "Painting",       emoji: "🎨",  category: "Creative" },
  { id: "sketching",     label: "Sketching",      emoji: "✏️",  category: "Creative" },
  { id: "pottery",       label: "Pottery",        emoji: "🏺",  category: "Creative" },
  { id: "photography",   label: "Photography",    emoji: "📸",  category: "Creative" },
  { id: "writing",       label: "Writing",        emoji: "✍️",  category: "Creative" },
  { id: "calligraphy",   label: "Calligraphy",    emoji: "🖊️",  category: "Creative" },
  { id: "woodworking",   label: "Woodworking",    emoji: "🪓",  category: "Creative" },
  { id: "knitting",      label: "Knitting",       emoji: "🧶",  category: "Creative" },
  { id: "origami",       label: "Origami",        emoji: "🦢",  category: "Creative" },
  { id: "candle-making", label: "Candle Making",  emoji: "🕯️",  category: "Creative" },
  { id: "jewelry",       label: "Jewelry Making", emoji: "💎",  category: "Creative" },
  { id: "film-making",   label: "Film Making",    emoji: "🎬",  category: "Creative" },
  { id: "digital-art",   label: "Digital Art",    emoji: "🖥️",  category: "Creative" },
  { id: "graffiti",      label: "Street Art",     emoji: "🎨",  category: "Creative" },
  { id: "sculpting",     label: "Sculpting",      emoji: "🗿",  category: "Creative" },
  { id: "embroidery",    label: "Embroidery",     emoji: "🧵",  category: "Creative" },

  // ─── Food & Drink ───
  { id: "cooking",       label: "Cooking",        emoji: "👨‍🍳", category: "Food & Drink" },
  { id: "baking",        label: "Baking",         emoji: "🧁",  category: "Food & Drink" },
  { id: "mixology",      label: "Mixology",       emoji: "🍹",  category: "Food & Drink" },
  { id: "food-tour",     label: "Food Tour",      emoji: "🍜",  category: "Food & Drink" },
  { id: "tea-ceremony",  label: "Tea Ceremony",   emoji: "🍵",  category: "Food & Drink" },
  { id: "cheese",        label: "Cheese Tasting", emoji: "🧀",  category: "Food & Drink" },
  { id: "street-food",   label: "Street Food",    emoji: "🌮",  category: "Food & Drink" },
  { id: "sushi-making",  label: "Sushi Making",   emoji: "🍣",  category: "Food & Drink" },
  { id: "fermenting",    label: "Fermenting",     emoji: "🫙",  category: "Food & Drink" },
  { id: "coffee-brew",   label: "Coffee Brewing", emoji: "☕",  category: "Food & Drink" },

  // ─── Wellness ───
  { id: "meditation",    label: "Meditation",     emoji: "🧘",  category: "Wellness" },
  { id: "breathwork",    label: "Breathwork",     emoji: "🌬️",  category: "Wellness" },
  { id: "spa",           label: "Spa Day",        emoji: "💆",  category: "Wellness" },
  { id: "sound-bath",    label: "Sound Bath",     emoji: "🔔",  category: "Wellness" },
  { id: "journaling",    label: "Journaling",     emoji: "📓",  category: "Wellness" },
  { id: "cold-plunge",   label: "Cold Plunge",    emoji: "🧊",  category: "Wellness" },
  { id: "sauna",         label: "Sauna",          emoji: "🔥",  category: "Wellness" },
  { id: "tai-chi",       label: "Tai Chi",        emoji: "☯️",  category: "Wellness" },
  { id: "qigong",        label: "Qigong",         emoji: "🌊",  category: "Wellness" },
  { id: "reiki",         label: "Reiki",          emoji: "✨",  category: "Wellness" },
  { id: "acupressure",   label: "Acupressure",    emoji: "👐",  category: "Wellness" },
  { id: "forest-bath",   label: "Forest Bathing", emoji: "🌳",  category: "Wellness" },

  // ─── Tech ───
  { id: "coding",        label: "Coding",         emoji: "💻",  category: "Tech" },
  { id: "hackathon",     label: "Hackathon",      emoji: "👩‍💻", category: "Tech" },
  { id: "robotics",      label: "Robotics",       emoji: "🤖",  category: "Tech" },
  { id: "3d-printing",   label: "3D Printing",    emoji: "🖨️",  category: "Tech" },
  { id: "drone-flying",  label: "Drone Flying",   emoji: "🚁",  category: "Tech" },
  { id: "vr-gaming",     label: "VR Gaming",      emoji: "🥽",  category: "Tech" },
  { id: "ai-workshop",   label: "AI Workshop",    emoji: "🧠",  category: "Tech" },
  { id: "electronics",   label: "Electronics",    emoji: "🔌",  category: "Tech" },
  { id: "app-dev",       label: "App Dev",        emoji: "📱",  category: "Tech" },
  { id: "data-viz",      label: "Data Viz",       emoji: "📊",  category: "Tech" },

  // ─── Culture ───
  { id: "museum",        label: "Museum",         emoji: "🏛️",  category: "Culture" },
  { id: "theatre",       label: "Theatre",        emoji: "🎭",  category: "Culture" },
  { id: "gallery",       label: "Art Gallery",    emoji: "🖼️",  category: "Culture" },
  { id: "concert",       label: "Concert",        emoji: "🎵",  category: "Culture" },
  { id: "festival",      label: "Festival",       emoji: "🎪",  category: "Culture" },
  { id: "heritage-walk", label: "Heritage Walk",  emoji: "🏰",  category: "Culture" },
  { id: "poetry",        label: "Poetry",         emoji: "📝",  category: "Culture" },
  { id: "film-club",     label: "Film Club",      emoji: "🎞️",  category: "Culture" },
  { id: "storytelling",  label: "Storytelling",   emoji: "📖",  category: "Culture" },
  { id: "stand-up",      label: "Stand-up",       emoji: "🎤",  category: "Culture" },
  { id: "opera",         label: "Opera",          emoji: "🎶",  category: "Culture" },
  { id: "puppet-show",   label: "Puppet Show",    emoji: "🧸",  category: "Culture" },

  // ─── Games ───
  { id: "games",         label: "Board Games",    emoji: "🎲",  category: "Games" },
  { id: "chess",         label: "Chess",          emoji: "♟️",  category: "Games" },
  { id: "poker",         label: "Poker",          emoji: "🃏",  category: "Games" },
  { id: "esports",       label: "Esports",        emoji: "🎮",  category: "Games" },
  { id: "escape-room",   label: "Escape Room",    emoji: "🔐",  category: "Games" },
  { id: "laser-tag",     label: "Laser Tag",      emoji: "🔫",  category: "Games" },
  { id: "paintball",     label: "Paintball",      emoji: "🎨",  category: "Games" },
  { id: "puzzle",        label: "Puzzle Night",   emoji: "🧩",  category: "Games" },
  { id: "carrom",        label: "Carrom",         emoji: "⚪",  category: "Games" },
  { id: "dungeons",      label: "D&D / RPG",      emoji: "🐉",  category: "Games" },
  { id: "scrabble",      label: "Scrabble",       emoji: "🔤",  category: "Games" },
  { id: "mahjong",       label: "Mahjong",        emoji: "🀄",  category: "Games" },

  // ─── Water ───
  { id: "swimming",      label: "Swimming",       emoji: "🏊",  category: "Water" },
  { id: "surfing",       label: "Surfing",        emoji: "🏄",  category: "Water" },
  { id: "kayaking",      label: "Kayaking",       emoji: "🛶",  category: "Water" },
  { id: "sailing",       label: "Sailing",        emoji: "⛵",  category: "Water" },
  { id: "scuba",         label: "Scuba Diving",   emoji: "🤿",  category: "Water" },
  { id: "snorkeling",    label: "Snorkeling",     emoji: "🐠",  category: "Water" },
  { id: "paddleboard",   label: "Paddleboard",    emoji: "🏄",  category: "Water" },
  { id: "water-polo",    label: "Water Polo",     emoji: "🤽",  category: "Water" },
  { id: "jet-ski",       label: "Jet Ski",        emoji: "🚤",  category: "Water" },
  { id: "rafting",       label: "Rafting",        emoji: "🚣",  category: "Water" },
  { id: "canoeing",      label: "Canoeing",       emoji: "🛶",  category: "Water" },
  { id: "wakeboard",     label: "Wakeboarding",   emoji: "🏄",  category: "Water" },

  // ─── Combat & Martial Arts ───
  { id: "boxing",        label: "Boxing",         emoji: "🥊",  category: "Combat" },
  { id: "mma",           label: "MMA",            emoji: "🥋",  category: "Combat" },
  { id: "karate",        label: "Karate",         emoji: "🥋",  category: "Combat" },
  { id: "judo",          label: "Judo",           emoji: "🥋",  category: "Combat" },
  { id: "taekwondo",     label: "Taekwondo",      emoji: "🦶",  category: "Combat" },
  { id: "kickboxing",    label: "Kickboxing",     emoji: "🥊",  category: "Combat" },
  { id: "wrestling",     label: "Wrestling",      emoji: "🤼",  category: "Combat" },
  { id: "muay-thai",     label: "Muay Thai",      emoji: "🥊",  category: "Combat" },
  { id: "krav-maga",     label: "Krav Maga",      emoji: "💥",  category: "Combat" },
  { id: "capoeira",      label: "Capoeira",       emoji: "🤸",  category: "Combat" },

  // ─── Winter ───
  { id: "skiing",        label: "Skiing",         emoji: "⛷️",  category: "Winter" },
  { id: "snowboarding",  label: "Snowboarding",   emoji: "🏂",  category: "Winter" },
  { id: "ice-skating",   label: "Ice Skating",    emoji: "⛸️",  category: "Winter" },
  { id: "sledging",      label: "Sledging",       emoji: "🛷",  category: "Winter" },
  { id: "curling",       label: "Curling",        emoji: "🥌",  category: "Winter" },
  { id: "snowshoeing",   label: "Snowshoeing",    emoji: "❄️",  category: "Winter" },

  // ─── Dance ───
  { id: "salsa",         label: "Salsa",          emoji: "💃",  category: "Dance" },
  { id: "hip-hop",       label: "Hip Hop",        emoji: "🕺",  category: "Dance" },
  { id: "contemporary",  label: "Contemporary",   emoji: "🩰",  category: "Dance" },
  { id: "bollywood",     label: "Bollywood",      emoji: "🎬",  category: "Dance" },
  { id: "swing",         label: "Swing",          emoji: "🎷",  category: "Dance" },
  { id: "tango",         label: "Tango",          emoji: "🌹",  category: "Dance" },
  { id: "zumba",         label: "Zumba",          emoji: "🎶",  category: "Dance" },
  { id: "ballet",        label: "Ballet",         emoji: "🩰",  category: "Dance" },
  { id: "folk-dance",    label: "Folk Dance",     emoji: "👗",  category: "Dance" },
  { id: "breakdance",    label: "Breakdance",     emoji: "🤸",  category: "Dance" },

  // ─── Music ───
  { id: "guitar",        label: "Guitar",         emoji: "🎸",  category: "Music" },
  { id: "piano",         label: "Piano",          emoji: "🎹",  category: "Music" },
  { id: "drums",         label: "Drums",          emoji: "🥁",  category: "Music" },
  { id: "singing",       label: "Singing",        emoji: "🎤",  category: "Music" },
  { id: "jam-session",   label: "Jam Session",    emoji: "🎵",  category: "Music" },
  { id: "dj-mixing",     label: "DJ / Mixing",    emoji: "🎧",  category: "Music" },
  { id: "flute",         label: "Flute",          emoji: "🪈",  category: "Music" },
  { id: "violin",        label: "Violin",         emoji: "🎻",  category: "Music" },
  { id: "ukulele",       label: "Ukulele",        emoji: "🎸",  category: "Music" },
  { id: "beatboxing",    label: "Beatboxing",     emoji: "🎤",  category: "Music" },

  // ─── Extreme ───
  { id: "skydiving",     label: "Skydiving",      emoji: "🪂",  category: "Extreme" },
  { id: "bungee",        label: "Bungee Jump",    emoji: "🤸",  category: "Extreme" },
  { id: "paragliding",   label: "Paragliding",    emoji: "🪂",  category: "Extreme" },
  { id: "skateboarding", label: "Skateboarding",  emoji: "🛹",  category: "Extreme" },
  { id: "bmx",           label: "BMX",            emoji: "🚲",  category: "Extreme" },
  { id: "parkour",       label: "Parkour",        emoji: "🏃",  category: "Extreme" },
  { id: "zip-lining",    label: "Zip Lining",     emoji: "🌉",  category: "Extreme" },
  { id: "rappelling",    label: "Rappelling",     emoji: "🧗",  category: "Extreme" },
  { id: "wingsuit",      label: "Wingsuit",       emoji: "🦅",  category: "Extreme" },
  { id: "cliff-diving",  label: "Cliff Diving",   emoji: "🏊",  category: "Extreme" },
];

export interface SkillLevel {
  id: string;
  label: string;
  min: number;
}

export const SKILL_LEVELS: SkillLevel[] = [
  { id: "newcomer",     label: "Newcomer",     min: 0    },
  { id: "explorer",     label: "Explorer",     min: 50   },
  { id: "intermediate", label: "Intermediate", min: 150  },
  { id: "advanced",     label: "Advanced",     min: 350  },
  { id: "elite",        label: "Elite",        min: 700  },
  { id: "legend",       label: "Legend",       min: 1200 },
];

export const skillInfo = (id: string) =>
  SKILL_LEVELS.find((s) => s.id === id) || SKILL_LEVELS[0];

export interface PointRule {
  event: string;
  pts: number;
  icon: string;
}

export const POINT_RULES: PointRule[] = [
  { event: "Session attended",  pts: 10, icon: "📅" },
  { event: "Club mention",      pts: 20, icon: "🏟️" },
  { event: "Rated by club",     pts: 15, icon: "⭐" },
  { event: "Vouched by member", pts: 25, icon: "🤝" },
  { event: "3-session streak",  pts: 30, icon: "🔥" },
  { event: "Group organiser",   pts: 40, icon: "👑" },
  { event: "First session",     pts: 50, icon: "🎉" },
];

const pad = (n: number) => String(n).padStart(2, '0');
export const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export const DAY_NAMES = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
export const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
