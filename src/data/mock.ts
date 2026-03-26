// ─────────────────────────────────────────────────────────────────────
// MOCK DATA — ported from OutdoorApp.jsx
// ─────────────────────────────────────────────────────────────────────

export interface Activity {
  id: string;
  label: string;
  emoji: string;
}

export const ACTIVITIES: Activity[] = [
  { id: "coffee",     label: "Coffee",     emoji: "☕" },
  { id: "dining",     label: "Dining",     emoji: "🍽️" },
  { id: "movies",     label: "Movies",     emoji: "🍿" },
  { id: "drinks",     label: "Drinks",     emoji: "🍻" },
  { id: "games",      label: "Games",      emoji: "🎲" },
  { id: "study",      label: "Co-work",    emoji: "💻" },
  { id: "running",    label: "Running",    emoji: "🏃" },
  { id: "cycling",    label: "Cycling",    emoji: "🚴" },
  { id: "football",   label: "Football",   emoji: "⚽" },
  { id: "tennis",     label: "Tennis",     emoji: "🎾" },
  { id: "trekking",   label: "Trekking",   emoji: "🥾" },
  { id: "yoga",       label: "Yoga",       emoji: "🧘" },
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

export interface Person {
  id: number;
  name: string;
  age: number;
  activities: string[];
  distance: number;
  bio: string;
  avatar: string;
  verified: boolean;
  skill: string;
  points: number;
  sessions: number;
  lat?: number;
  lng?: number;
}

export const PEOPLE: Person[] = [
  { id: 1, name: "Arjun Mehta",    age: 28, activities: ["running","cycling","trekking"], distance: 1.2, bio: "Marathon runner. Weekend trekker. Always hunting for trail partners.",  avatar: "AM", verified: true,  skill: "advanced",     points: 420, sessions: 38 },
  { id: 2, name: "Priya Nair",     age: 25, activities: ["yoga","running","swimming"],    distance: 2.4, bio: "Morning yoga, evening runs. Making fitness social.",                   avatar: "PN", verified: true,  skill: "intermediate", points: 210, sessions: 21 },
  { id: 3, name: "Rohit Das",      age: 31, activities: ["football","cricket"],           distance: 0.8, bio: "5-a-side every Sunday. Need three reliable players.",                  avatar: "RD", verified: false, skill: "intermediate", points: 175, sessions: 17 },
  { id: 4, name: "Sneha Kulkarni", age: 27, activities: ["chess","badminton"],            distance: 3.1, bio: "Chess club founder. Beginner-friendly sessions every Saturday.",        avatar: "SK", verified: true,  skill: "elite",        points: 820, sessions: 74 },
  { id: 5, name: "Vikram Rao",     age: 33, activities: ["cycling","trekking"],           distance: 4.7, bio: "Long-distance cyclist. Monthly trail rides around Pune.",              avatar: "VR", verified: false, skill: "advanced",     points: 390, sessions: 31 },
  { id: 6, name: "Ananya Sharma",  age: 24, activities: ["badminton","tennis"],           distance: 1.9, bio: "Intermediate player. Looking for a doubles partner.",                  avatar: "AS", verified: true,  skill: "explorer",     points: 85,  sessions: 8  },
  { id: 7, name: "Kabir Singh",    age: 29, activities: ["running", "basketball"],        distance: 2.1, bio: "Hoops on weekdays. Long runs on Sundays. Let's clock some miles.",       avatar: "KS", verified: true,  skill: "explorer",     points: 150, sessions: 12 },
  { id: 8, name: "Meera Patel",    age: 26, activities: ["yoga", "swimming"],             distance: 3.5, bio: "Looking for morning swim partners. Hatha yoga enthusiast.",          avatar: "MP", verified: true,  skill: "advanced",     points: 320, sessions: 28 },
  { id: 9, name: "Siddharth Rao",  age: 32, activities: ["cycling"],                      distance: 6.2, bio: "100km rides are my meditation. If you can keep a 30km/h pace, join me.", avatar: "SR", verified: false, skill: "elite",        points: 540, sessions: 45 },
  { id: 10, name: "Aisha Khan",    age: 23, activities: ["tennis", "badminton"],          distance: 1.5, bio: "Just moved to the city. Need people to hit racquets with!",            avatar: "AK", verified: true,  skill: "newcomer",     points: 40,  sessions: 3 },
  { id: 11, name: "Rahul Verma",   age: 38, activities: ["tennis", "swimming"],           distance: 4.2, bio: "Veteran tennis player. Looking for high-intensity weekend rallies.",   avatar: "RV", verified: true,  skill: "elite",        points: 620, sessions: 54 },
  { id: 12, name: "Isha Kapoor",   age: 22, activities: ["frisbee", "running"],           distance: 1.1, bio: "Ultimate frisbee enthusiast! Let's toss some plastic.",              avatar: "IK", verified: true,  skill: "newcomer",     points: 90,  sessions: 5 },
  { id: 13, name: "Devansh Singh", age: 30, activities: ["cricket", "basketball"],        distance: 5.5, bio: "Opening batsman. Ready for any weekend turf tournaments.",           avatar: "DS", verified: false, skill: "advanced",     points: 240, sessions: 19 },
  { id: 14, name: "Neha Joshi",    age: 26, activities: ["yoga", "trekking"],             distance: 2.9, bio: "Mountains and meditation. Always planning the next Sahyadri trek.",  avatar: "NJ", verified: true,  skill: "intermediate", points: 310, sessions: 22 },
  { id: 15, name: "Suresh Pillai", age: 41, activities: ["cycling", "chess"],             distance: 8.0, bio: "Slow rides and fast mates. Enjoying the balanced life.",             avatar: "SP", verified: true,  skill: "explorer",     points: 400, sessions: 33 },
  { id: 16, name: "Riya Desai",    age: 25, activities: ["badminton"],                    distance: 1.8, bio: "Just playing for fun and fitness. Doubles preferred.",               avatar: "RD", verified: false, skill: "newcomer",     points: 30,  sessions: 2 },
  { id: 17, name: "Kunal Bhatia",  age: 34, activities: ["football"],                     distance: 6.7, bio: "Center back. Aggressive defender. Let's keep a clean sheet.",        avatar: "KB", verified: true,  skill: "advanced",     points: 410, sessions: 38 },
  { id: 18, name: "Tara Menon",    age: 28, activities: ["swimming", "cycling"],          distance: 3.3, bio: "Triathlete in training. Need accountability partners.",               avatar: "TM", verified: true,  skill: "elite",        points: 750, sessions: 61 },
];

export interface Group {
  id: number;
  name: string;
  activity: string;
  members: number;
  nextMeet: string;
  distance: number;
  open: boolean;
  host: string;
  coHost: string | null;
  consentRequired: boolean;
  outingDetails: string;
  customFields: string[];
}

export const GROUPS: Group[] = [
  { id: 1, name: "Pune Sunday Joggers",  activity: "running",  members: 34, nextMeet: "Sun · 6:00 AM · Race Course",      distance: 1.2, open: true,  host: "Arjun Mehta",    coHost: "Priya Nair",    consentRequired: true,  outingDetails: "Please arrive 10 minutes early. Bring your own hydration and running gear. Route will be shared on the group chat the night before.", customFields: ["Emergency Contact"] },
  { id: 2, name: "Koregaon Chess Club",  activity: "chess",    members: 12, nextMeet: "Sat · 10:00 AM · Café Blue",       distance: 2.8, open: true,  host: "Sneha Kulkarni", coHost: null,            consentRequired: false, outingDetails: "Casual sessions. All skill levels welcome. Boards and clocks provided.", customFields: [] },
  { id: 3, name: "Aundh FC – 5-a-side",  activity: "football", members: 18, nextMeet: "Sun · 7:30 AM · Aundh Ground",     distance: 3.4, open: false, host: "Rohit Das",      coHost: "Vikram Rao",    consentRequired: true,  outingDetails: "Bring shin guards and cleats. No metal studs allowed on the turf. ₹100 per person for ground booking.", customFields: ["Position Preferred"] },
  { id: 4, name: "Viman Nagar Cyclists",  activity: "cycling",  members: 27, nextMeet: "Sat · 5:45 AM · Viman Nagar Jct", distance: 5.1, open: true,  host: "Vikram Rao",     coHost: "Arjun Mehta",   consentRequired: true,  outingDetails: "Helmet mandatory. Minimum fitness: ability to sustain 25 km/h average. Carry puncture repair kit.", customFields: ["Bike Type", "Emergency Contact"] },
  { id: 5, name: "Trail Trekkers Pune",   activity: "trekking", members: 41, nextMeet: "Sun · 5:30 AM · Sinhagad Base",   distance: 8.2, open: true,  host: "Arjun Mehta",    coHost: "Ananya Sharma", consentRequired: true,  outingDetails: "Moderate difficulty. Wear ankle-support shoes. Carry 2L water minimum. We start on time — no waiting.", customFields: ["Emergency Contact", "Medical Conditions"] },
  { id: 6, name: "Kalyani Nagar Hoops",  activity: "basketball", members: 22, nextMeet: "Tue · 6:30 PM · KLN Court",     distance: 4.0, open: true,  host: "Kabir Singh",    coHost: null,            consentRequired: false, outingDetails: "Friendly 3v3 and 5v5 pickups. Bring your own ball if you have one.", customFields: [] },
  { id: 7, name: "Morning Flow Yoga",    activity: "yoga",       members: 45, nextMeet: "Wed · 6:00 AM · Osho Park",     distance: 1.8, open: true,  host: "Meera Patel",    coHost: "Priya Nair",    consentRequired: true,  outingDetails: "60 minute Hatha flow. BYO Mat. Silence required during the session.", customFields: ["Experience Level"] },
  { id: 8, name: "Deccan Smashers",      activity: "badminton",  members: 15, nextMeet: "Thu · 7:00 PM · Deccan Gym",    distance: 5.5, open: false, host: "Aisha Khan",     coHost: "Ananya Sharma", consentRequired: true,  outingDetails: "Court booked for 2 hours. Splitting the ₹800 fee equally among attendees.", customFields: ["Need Racquet?"] },
  { id: 9, name: "Kothrud Tennis Vets",  activity: "tennis",     members: 14, nextMeet: "Sun · 7:00 AM · Kothrud Club",  distance: 6.2, open: false, host: "Rahul Verma",    coHost: null,            consentRequired: true,  outingDetails: "Advanced players only. Please bring new cans of Slazenger balls.", customFields: ["NTRP Rating"] },
  { id: 10, name: "Baner Frisbee Turf",  activity: "frisbee",    members: 31, nextMeet: "Sat · 5:00 PM · Baner Ground",  distance: 3.1, open: true,  host: "Isha Kapoor",    coHost: "Priya Nair",    consentRequired: true,  outingDetails: "Casual pickup games! Cleats recommended but not mandatory. Bring water.", customFields: [] },
  { id: 11, name: "Wakad Super Kings",   activity: "cricket",    members: 24, nextMeet: "Sun · 8:00 AM · Wakad Turf",    distance: 7.4, open: true,  host: "Devansh Singh",  coHost: "Rohit Das",     consentRequired: false, outingDetails: "Leather ball net practice. Pitch fee ₹200. Kit sharing available.", customFields: ["Batting/Bowling type"] },
  { id: 12, name: "Sahyadri Explorers",  activity: "trekking",   members: 89, nextMeet: "Sat · 4:30 AM · Swargate ST",   distance: 4.5, open: true,  host: "Neha Joshi",     coHost: "Arjun Mehta",   consentRequired: true,  outingDetails: "Rajmachi night trek. Bus leaves at 5 AM sharp. Medical declaration required.", customFields: ["Emergency Contact", "Allergies"] },
  { id: 13, name: "FC Road Strikers",    activity: "football",   members: 42, nextMeet: "Tue · 8:00 PM · FC Turf",       distance: 2.1, open: true,  host: "Kunal Bhatia",   coHost: null,            consentRequired: false, outingDetails: "Fast-paced 7v7. Be there on time, teams selected randomly.", customFields: [] },
];

export interface Post {
  id: number;
  user: string;
  avatar: string;
  activity: string;
  time: string;
  text: string;
  likes: number;
  comments: number;
  location?: string;
  mediaUrl?: string;
  mediaKind?: 'image' | 'video';
  outingId?: number;
  geoTagged?: boolean;
  likedByUser?: boolean;
}

export const MOCK_POSTS: Post[] = [
  { id: 1, user: "Arjun Mehta",    avatar: "AM", activity: "running",  time: "2h ago",    text: "18 km along the riverfront this morning. The sunrise was worth every stride. Anyone up for a long run this Sunday?", likes: 24, comments: 5, location: "Koregaon Park, Pune", mediaKind: 'image', mediaUrl: "https://picsum.photos/seed/outing-feed-1/1200/900", outingId: 5, likedByUser: false },
  { id: 2, user: "Sneha Kulkarni", avatar: "SK", activity: "chess",    time: "5h ago",    text: "Koregaon Chess Club wrapped up a brilliant session — twelve players, three hours, zero phones. Come join us next week.", likes: 18, comments: 8, location: "Café Blue", likedByUser: false },
  { id: 3, user: "Rohit Das",      avatar: "RD", activity: "football", time: "Yesterday", text: "Aundh FC needs a goalkeeper for Sunday's 5-a-side. 7:30 AM sharp. Message me if you're available.", likes: 11, comments: 14, location: "Aundh Ground", outingId: 3, likedByUser: false },
  { id: 4, user: "Vikram Rao",     avatar: "VR", activity: "cycling",  time: "2 days ago",text: "80 km Mulshi loop complete. The climb is unforgiving; the descent is everything. Six slots open next fortnight.", likes: 37, comments: 9, location: "Mulshi Dam", mediaKind: 'video', mediaUrl: "https://samplelib.com/lib/preview/mp4/sample-5s.mp4", likedByUser: false },
  { id: 5, user: "Rahul Verma",    avatar: "RV", activity: "tennis",   time: "4h ago",    text: "Just re-strung my racquets at 55lbs. Ready for the ladder match this weekend. Who wants to rally?", likes: 45, comments: 12, location: "Kothrud Club", mediaKind: 'image', mediaUrl: "https://picsum.photos/seed/outing-feed-5/1200/900", likedByUser: false },
  { id: 6, user: "Isha Kapoor",    avatar: "IK", activity: "frisbee",  time: "6h ago",    text: "We had 20 people show up for the ultimate pickup game! The community here in Baner is growing so fast.", likes: 89, comments: 22, location: "Baner Ground", mediaKind: 'video', mediaUrl: "https://samplelib.com/lib/preview/mp4/sample-10s.mp4", outingId: 10, likedByUser: false },
  { id: 7, user: "Devansh Singh",  avatar: "DS", activity: "cricket",  time: "12h ago",   text: "Looking for a genuine fast bowler to join our squad for the upcoming corporate tournament. DM if interested.", likes: 34, comments: 15, location: "Wakad Turf", likedByUser: false },
  { id: 8, user: "Neha Joshi",     avatar: "NJ", activity: "trekking", time: "1 day ago", text: "The views from Torna fort yesterday were breathtaking. So proud of the 40 trekkers who made it to the top!", likes: 112, comments: 38, location: "Torna Fort", mediaKind: 'image', mediaUrl: "https://picsum.photos/seed/outing-feed-8/1200/900", likedByUser: false },
  { id: 9, user: "Suresh Pillai",  avatar: "SP", activity: "chess",    time: "2 days ago",text: "Finally broke the 1800 ELO barrier on Chess.com! Years of slow grinds paying off.", likes: 67, comments: 19, location: "Koregaon Park", likedByUser: false },
  { id: 10, user: "Kunal Bhatia",  avatar: "KB", activity: "football", time: "3 days ago",text: "Clean sheet on Tuesday! The defense was absolute rock solid. Let's keep the momentum.", likes: 52, comments: 7, location: "FC Turf", outingId: 16, likedByUser: false },
];

// Date utilities
const today   = new Date();
const pad     = (n: number) => String(n).padStart(2, "0");
export const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export interface EventItem {
  id: number;
  title: string;
  activity: string;
  group: string;
  groupId: number;
  date: string;
  time: string;
  location: string;
  attendees: number;
  max: number;
  lat?: number;
  lng?: number;
}

export const EVENTS: EventItem[] = [
  { id: 1, title: "Sunday Morning Run", activity: "running",  group: "Pune Sunday Joggers",  groupId: 1, date: fmt(addDays(today, (7 - today.getDay()) % 7 || 7)),   time: "06:00", location: "Pune Race Course",    attendees: 18, max: 30 },
  { id: 2, title: "Chess Saturday",     activity: "chess",    group: "Koregaon Chess Club",  groupId: 2, date: fmt(addDays(today, (6 - today.getDay() + 7) % 7 || 7)), time: "10:00", location: "Café Blue, Koregaon", attendees: 8,  max: 12 },
  { id: 3, title: "5-a-side Football",  activity: "football", group: "Aundh FC",             groupId: 3, date: fmt(addDays(today, (7 - today.getDay()) % 7 || 7)),   time: "07:30", location: "Aundh Ground",        attendees: 9,  max: 10 },
  { id: 4, title: "Mulshi Ride",        activity: "cycling",  group: "Viman Nagar Cyclists", groupId: 4, date: fmt(addDays(today, 1)),                                time: "05:45", location: "Viman Nagar Jct",    attendees: 14, max: 20 },
  { id: 5, title: "Sinhagad Trek",      activity: "trekking", group: "Trail Trekkers Pune",  groupId: 5, date: fmt(addDays(today, 2)),                                time: "05:30", location: "Sinhagad Fort Base",  attendees: 22, max: 40 },
  { id: 6, title: "Badminton Morning",  activity: "badminton",group: "Local Courts",          groupId: 1, date: fmt(addDays(today, 3)),                                time: "07:00", location: "Shivajinagar Courts", attendees: 4,  max: 8  },
  { id: 7, title: "Tuesday Night Hoops",activity: "basketball", group: "Kalyani Nagar Hoops", groupId: 6, date: fmt(addDays(today, 4)),                               time: "18:30", location: "KLN Court",           attendees: 12, max: 15 },
  { id: 8, title: "Sunrise Alignment Flow",activity:"yoga",       group: "Morning Flow Yoga",    groupId: 7, date: fmt(addDays(today, 5)),                               time: "06:00", location: "Osho Park, Koregaon", attendees: 28, max: 40 },
  { id: 9, title: "Doubles Tournament Prep",activity:"badminton",  group: "Deccan Smashers",      groupId: 8, date: fmt(addDays(today, 6)),                               time: "19:00", location: "Deccan Gymkhana",     attendees: 4,  max: 6 },
  { id: 10, title: "100km Century Ride", activity: "cycling",    group: "Viman Nagar Cyclists", groupId: 4, date: fmt(addDays(today, 8)),                                time: "05:00", location: "Viman Nagar Jct",    attendees: 8,  max: 12 },
  { id: 11, title: "Singles Ladder Match",activity: "tennis",     group: "Kothrud Tennis Vets",  groupId: 9, date: fmt(addDays(today, 2)),                               time: "07:00", location: "Kothrud Club Courts", attendees: 2,  max: 4 },
  { id: 12, title: "Ultimate Pickup Game",activity: "frisbee",    group: "Baner Frisbee Turf",   groupId: 10,date: fmt(addDays(today, 3)),                               time: "17:00", location: "Baner Ground",        attendees: 14, max: 20 },
  { id: 13, title: "Fast Bowler Trials",  activity: "cricket",    group: "Wakad Super Kings",    groupId: 11,date: fmt(addDays(today, 4)),                               time: "08:00", location: "Wakad Turf Nets",     attendees: 11, max: 15 },
  { id: 14, title: "Rajmachi Night Trek", activity: "trekking",   group: "Sahyadri Explorers",   groupId: 12,date: fmt(addDays(today, 7)),                               time: "04:30", location: "Swargate ST Depot",   attendees: 42, max: 50 },
  { id: 15, title: "Evening Recovery Swim",activity:"swimming",   group: "Local Courts",         groupId: 1, date: fmt(addDays(today, 1)),                               time: "18:00", location: "Balewadi Stadium",    attendees: 6,  max: 10 },
  { id: 16, title: "7v7 Turf Wars",       activity: "football",   group: "FC Road Strikers",     groupId: 13,date: fmt(addDays(today, 2)),                               time: "20:00", location: "FC Turf, Deccan",     attendees: 12, max: 14 },
  { id: 17, title: "Ironman Swim Prep",   activity: "swimming",   group: "Open Pool Swimmers",   groupId: 1, date: fmt(addDays(today, 5)),                               time: "05:30", location: "Tilak Tank",          attendees: 8,  max: 12 },
  { id: 18, title: "Chess Blitz Night",   activity: "chess",      group: "Koregaon Chess Club",  groupId: 2, date: fmt(addDays(today, 3)),                               time: "19:30", location: "Café Blue, Koregaon", attendees: 10, max: 16 },
  { id: 19, title: "Pashan Lake Run",     activity: "running",    group: "Pune Sunday Joggers",  groupId: 1, date: fmt(addDays(today, 6)),                               time: "06:15", location: "Pashan Lake Sub",     attendees: 25, max: 35 },
  { id: 20, title: "Casual Badminton",    activity: "badminton",  group: "Deccan Smashers",      groupId: 8, date: fmt(addDays(today, 1)),                               time: "08:00", location: "Deccan Gymkhana",     attendees: 2,  max: 4 },
];

export interface VerifyOption {
  id: string;
  label: string;
  icon: string;
  cat: "gov" | "soc";
}

export const VERIFY: VerifyOption[] = [
  { id: "aadhaar",   label: "Aadhaar Card",    icon: "🪪", cat: "gov" },
  { id: "pan",       label: "PAN Card",        icon: "📋", cat: "gov" },
  { id: "passport",  label: "Passport",        icon: "📘", cat: "gov" },
  { id: "dl",        label: "Driving Licence", icon: "🚗", cat: "gov" },
  { id: "linkedin",  label: "LinkedIn",        icon: "💼", cat: "soc" },
  { id: "google",    label: "Google Account",  icon: "🔵", cat: "soc" },
  { id: "instagram", label: "Instagram",       icon: "📸", cat: "soc" },
  { id: "github",    label: "GitHub",          icon: "💻", cat: "soc" },
];

export const DAY_NAMES   = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
export const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export const SUGGESTIONS = [
  "Running partners", "Chess club", "Sunday football", "Trekking crew",
  "Cycling group", "Yoga morning", "Badminton doubles", "Advanced players",
  "Beginners welcome", "Weekend warriors",
];

// Map Geolocation Patching
const seedRnd = (s: number) => { let x = Math.sin(s) * 10000; return x - Math.floor(x); };
PEOPLE.forEach(p => {
  p.lat = 18.45 + Math.abs(seedRnd(p.id)) * 0.15;
  p.lng = 73.75 + Math.abs(seedRnd(p.id + 100)) * 0.20;
});
EVENTS.forEach(e => {
  e.lat = 18.45 + Math.abs(seedRnd(e.id + 50)) * 0.15;
  e.lng = 73.75 + Math.abs(seedRnd(e.id + 150)) * 0.20;
});
