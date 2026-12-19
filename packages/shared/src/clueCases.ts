/**
 * "Connect the Clues" mystery cases (team game at the Game House tables).
 *
 * Every case has one consistent solution. Each has 6 key cards (dealt first, round-robin, so
 * every player of a team of up to 6 holds at least one) and 4 extra cards: misleading but
 * explainable clues and alibis. No single card names the culprit: the team has to put cards
 * from different hands together.
 */

export type EvidenceKind = "witness" | "photo" | "log" | "message" | "map" | "object";

export const EVIDENCE_KIND_LABEL: Record<EvidenceKind, string> = {
  witness: "Witness statement",
  photo: "Photograph",
  log: "Activity log",
  message: "Message",
  map: "Map",
  object: "Suspicious object",
};

export interface EvidenceCard {
  /** Unique within the case, e.g. "E4". */
  id: string;
  title: string;
  kind: EvidenceKind;
  /** Emoji illustration. */
  icon: string;
  text: string;
}

export interface CaseEvidence extends EvidenceCard {
  /** Needed for the solution (shown highlighted in the reveal). */
  key: boolean;
  /** How it fits the solution (shown in the reveal). */
  explain: string;
}

export interface CaseSuspect {
  id: string;
  name: string;
  role: string;
  icon: string;
  bio: string;
}

export interface MysteryCase {
  id: string;
  title: string;
  icon: string;
  /** One-line teaser for the case picker. */
  tagline: string;
  /** What everyone reads at the start. */
  intro: string;
  suspects: CaseSuspect[];
  motives: { id: string; text: string }[];
  solution: { suspect: string; motive: string };
  evidence: CaseEvidence[];
  /** Level 1: which cards to compare; 2: a key contradiction or link; 3: a big deduction. */
  hints: [string, string, string];
  /** The reveal, in order. */
  timeline: { time: string; text: string }[];
}

export const MYSTERY_CASES: MysteryCase[] = [
  {
    id: "missing-penguin",
    title: "The Missing Hello World Penguin",
    icon: "🐧",
    tagline: "Pip the plush mascot vanished from the front desk an hour before the welcome party.",
    intro:
      "Pip, the giant plush Hello World penguin, sat on the front desk all day. At 19:30, when the welcome party was about to start, Pip was gone. No ransom note, just a few red threads on the desk. Who took Pip, and why?",
    suspects: [
      { id: "maya", name: "Maya", role: "Designer", icon: "🎨", bio: "Loves crafts, always has glitter on her sleeves." },
      { id: "leo", name: "Leo", role: "Intern", icon: "🎒", bio: "New this week. Has said Pip is the cutest thing in the office." },
      { id: "grace", name: "Grace", role: "Event manager", icon: "📋", bio: "Planned the party to the minute." },
      { id: "sam", name: "Sam", role: "Security guard", icon: "🔦", bio: "Walks the building every 30 minutes." },
    ],
    motives: [
      { id: "costume", text: "To make Pip a surprise party costume" },
      { id: "souvenir", text: "To keep Pip as a souvenir" },
      { id: "prank", text: "To play a prank on the team" },
      { id: "clean", text: "To wash Pip before the party" },
    ],
    solution: { suspect: "maya", motive: "costume" },
    evidence: [
      { id: "E1", key: true, kind: "log", icon: "🚪", title: "Front desk door log", text: "18:42 — door opened with badge M-07. No other badge used between 18:00 and 19:30.", explain: "Only badge M-07 opened the desk door while Pip disappeared." },
      { id: "E2", key: true, kind: "object", icon: "🪪", title: "Staff badge list", text: "G-01 Grace · L-02 Leo · S-05 Sam · M-07 Maya", explain: "M-07 is Maya's badge." },
      { id: "E3", key: true, kind: "photo", icon: "📷", title: "Desk camera stills", text: "18:40 — Pip on the desk. 18:50 — the desk is empty, a few red felt threads left behind.", explain: "Pip left between 18:40 and 18:50, leaving red felt threads." },
      { id: "E4", key: true, kind: "object", icon: "🧾", title: "Receipt in the studio bin", text: "Craft shop, 17:30: red felt ×2, white fluff, one tiny bell. Found in Studio B's bin.", explain: "Red felt, white fluff and a bell: the makings of a Santa outfit — bought before Pip vanished." },
      { id: "E5", key: true, kind: "witness", icon: "🧹", title: "Cleaner's statement", text: "“Around 19:00 I heard a sewing machine buzzing in Studio B. The door was locked.”", explain: "Someone was sewing in Studio B right after Pip disappeared." },
      { id: "E6", key: true, kind: "message", icon: "💬", title: "Team chat, 19:05", text: "Maya: “Please don't go into Studio B tonight, it's a surprise 🤫🎄”", explain: "Maya was hiding a surprise in the room with the sewing machine." },
      { id: "E7", key: false, kind: "message", icon: "💬", title: "Team chat, 12:10", text: "Leo: “I'd love to take that penguin home one day 😍”", explain: "Just a wish — Leo was at the cafeteria the whole time (E8)." },
      { id: "E8", key: false, kind: "log", icon: "🍕", title: "Cafeteria till", text: "Leo paid at 18:36 (pizza) and at 19:12 (dessert). Table service, seat 14.", explain: "Leo's alibi: he was eating while Pip disappeared." },
      { id: "E9", key: false, kind: "witness", icon: "🔦", title: "Security guard's statement", text: "Sam: “At 18:45 I saw someone carry a big tote bag past the desk. Couldn't see a face.”", explain: "Misleading but true: that was Maya carrying Pip to Studio B in her tote." },
      { id: "E10", key: false, kind: "log", icon: "📅", title: "Grace's calendar", text: "18:30–19:30 — video call with sponsors (screen shared the whole time).", explain: "Grace's alibi." },
    ],
    hints: [
      "Compare the front desk door log (E1) with the staff badge list (E2).",
      "The red threads in the camera stills (E3) match something on a receipt (E4).",
      "Felt, fluff and a bell, a sewing machine, and a secret room: nobody stole Pip — someone was dressing Pip up for the party.",
    ],
    timeline: [
      { time: "17:30", text: "Maya buys red felt, white fluff and a tiny bell." },
      { time: "18:40", text: "Pip is still on the front desk." },
      { time: "18:42", text: "Maya's badge (M-07) opens the front desk door." },
      { time: "18:45", text: "Sam sees a big tote bag go past — Pip is inside." },
      { time: "19:00", text: "A sewing machine buzzes in Studio B." },
      { time: "19:05", text: "Maya asks everyone to keep out of Studio B: Pip is getting a Santa outfit for the party!" },
    ],
  },
  {
    id: "deleted-project",
    title: "Who Deleted the Group Project?",
    icon: "🗂️",
    tagline: "The night before the deadline, the Final_Project folder vanished from the team drive.",
    intro:
      "At 23:58, the night before the deadline, the Final_Project folder disappeared from the team's shared drive. Panic in the group chat! Who deleted it — and was it on purpose?",
    suspects: [
      { id: "alex", name: "Alex", role: "Team lead", icon: "🧭", bio: "Stressed about the deadline all week." },
      { id: "bella", name: "Bella", role: "Data analyst", icon: "📊", bio: "Argued about the chart colours yesterday." },
      { id: "chen", name: "Chen", role: "Designer", icon: "✏️", bio: "Made all the slides." },
      { id: "dina", name: "Dina", role: "New member", icon: "🌱", bio: "Joined the team last week; very tidy." },
    ],
    motives: [
      { id: "cleanup", text: "Cleaning up what looked like duplicate folders" },
      { id: "sabotage", text: "Sabotaging the team" },
      { id: "hide", text: "Hiding a copied report" },
      { id: "space", text: "Freeing space for games" },
    ],
    solution: { suspect: "dina", motive: "cleanup" },
    evidence: [
      { id: "E1", key: true, kind: "log", icon: "🗄️", title: "Drive activity log", text: "23:58 — “Final_Project” moved to trash from device Laptop-D7.", explain: "The folder was deleted from Laptop-D7." },
      { id: "E2", key: true, kind: "object", icon: "💻", title: "IT device list", text: "Laptop-A2 Alex · Laptop-B4 Bella · Laptop-C1 Chen · Laptop-D7 Dina", explain: "Laptop-D7 is Dina's." },
      { id: "E3", key: true, kind: "message", icon: "💬", title: "Dina's status, 23:40", text: "“My drive is full of copies of everything 😩 Tidying up before bed 🧹”", explain: "Dina was cleaning up copies just before the folder vanished." },
      { id: "E4", key: true, kind: "photo", icon: "🖥️", title: "Screenshot of a cluttered drive", text: "Folders: “Final_Project”, “Final_Project (copy)”, “Final_Project_FINAL”, “Final_Project_FINAL2”. Taken 23:45.", explain: "With four look-alike folders, the real one looked like just another duplicate." },
      { id: "E5", key: true, kind: "log", icon: "🕰️", title: "Folder history", text: "“Final_Project (copy)” was last edited on Monday. “Final_Project” was edited tonight at 22:10.", explain: "The folder that survived was an old copy; the deleted one was the real, newest project." },
      { id: "E6", key: true, kind: "object", icon: "🗑️", title: "Drive trash bin", text: "“Final_Project” is in the trash and can be restored for 30 days. Nothing was permanently erased.", explain: "A saboteur would erase it for good; it was only tidied into the trash — and can be restored!" },
      { id: "E7", key: false, kind: "message", icon: "💬", title: "Team chat, 18:00", text: "Alex: “If this project fails because someone deletes something, I'll lose it! 😤”", explain: "Just deadline stress. Alex was asleep at 23:58 (E8)." },
      { id: "E8", key: false, kind: "log", icon: "⌚", title: "Alex's smartwatch", text: "Sleep tracking: asleep 23:10 – 06:50.", explain: "Alex's alibi." },
      { id: "E9", key: false, kind: "message", icon: "💬", title: "Bella and Chen, yesterday", text: "Bella: “Those chart colours are a crime.” Chen: “Fine, change them then!” 🙄", explain: "A small argument, sorted out the same day — and neither of them used Laptop-D7." },
      { id: "E10", key: false, kind: "object", icon: "🔧", title: "Repair shop ticket", text: "Laptop-C1 (Chen) — screen repair. In the shop since Tuesday.", explain: "Chen's laptop couldn't have been used." },
    ],
    hints: [
      "Compare the drive activity log (E1) with the IT device list (E2).",
      "Look at the folder names in the screenshot (E4) and at what the owner of that laptop was doing at 23:40 (E3).",
      "The folder went to the trash, not erased forever, and the 'copy' was older than the original: someone thought they were deleting a duplicate.",
    ],
    timeline: [
      { time: "Monday", text: "An old copy, “Final_Project (copy)”, is saved and forgotten." },
      { time: "22:10", text: "The team makes its last edits to the real “Final_Project”." },
      { time: "23:40", text: "Dina's drive is full, so she starts tidying up copies." },
      { time: "23:45", text: "Her drive shows four look-alike project folders." },
      { time: "23:58", text: "Dina trashes “Final_Project” from Laptop-D7, thinking it is a duplicate." },
      { time: "Next day", text: "The folder is still in the trash — one click restores it. Deadline saved!" },
    ],
  },
  {
    id: "broken-robot",
    title: "The Mystery of the Broken Robot",
    icon: "🤖",
    tagline: "Bolt the demo robot was found with a broken arm just before the science fair opened.",
    intro:
      "Bolt, the science booth's gift-wrapping robot, was supposed to star in the 10:30 demo. At 10:15 Bolt was found with a drooping, broken arm. Accident or sabotage?",
    suspects: [
      { id: "ivy", name: "Prof. Ivy", role: "Bolt's builder", icon: "👩‍🔬", bio: "Built Bolt over two years." },
      { id: "kai", name: "Kai", role: "Student volunteer", icon: "🦺", bio: "Big ideas, bigger enthusiasm." },
      { id: "rosa", name: "Rosa", role: "Rival booth owner", icon: "🏆", bio: "Her robot competes in the same contest." },
      { id: "toby", name: "Toby", role: "Young visitor", icon: "🧒", bio: "Touches everything. Everything." },
    ],
    motives: [
      { id: "trick", text: "Overloaded Bolt while testing a secret new trick" },
      { id: "sabotage", text: "Sabotaged a rival's robot" },
      { id: "take", text: "Tried to take Bolt home" },
      { id: "revenge", text: "Revenge for a bad grade" },
    ],
    solution: { suspect: "kai", motive: "trick" },
    evidence: [
      { id: "E1", key: true, kind: "log", icon: "📟", title: "Bolt's error log", text: "10:02 — ARM OVERLOAD. Load 9.5 kg (safe maximum 3 kg). Arm motor shut down.", explain: "The arm broke lifting something far too heavy — not from being hit." },
      { id: "E2", key: true, kind: "photo", icon: "🎁", title: "Photo of the booth floor", text: "A huge gift box next to Bolt. Tag: “9.5 kg — for Bolt's big show!”", explain: "The 9.5 kg in the error log is this giant present." },
      { id: "E3", key: true, kind: "message", icon: "💬", title: "Volunteer chat, 09:30", text: "“Wait till you see Bolt lift the giant present 😎 Prof doesn't know yet!” — sent from the volunteer phone", explain: "A volunteer planned a secret heavy-lifting trick." },
      { id: "E4", key: true, kind: "log", icon: "📝", title: "Booth sign-in sheet", text: "09:50 Kai (in). Nobody else signed in between 09:30 and 10:15.", explain: "Kai was the only one at the booth at 10:02." },
      { id: "E5", key: true, kind: "witness", icon: "🧒", title: "Toby's statement", text: "“I heard a CRUNCH, then someone in a green vest ran to get tape!”", explain: "Whoever was at Bolt when it broke wore a green vest." },
      { id: "E6", key: true, kind: "map", icon: "🗺️", title: "Fair map and dress code", text: "Volunteers wear green vests; staff wear blue. The tape box is at the help desk, 30 m from the booth.", explain: "Green vest = a student volunteer, like Kai." },
      { id: "E7", key: false, kind: "message", icon: "📣", title: "Rosa's post, 08:00", text: "“Our robot is going to CRUSH the competition today! 💪”", explain: "Contest talk — Rosa was live-streaming from her own booth (E8)." },
      { id: "E8", key: false, kind: "log", icon: "🎥", title: "Livestream record", text: "Rosa's booth stream: live 09:00 – 10:30, Rosa on camera the whole time.", explain: "Rosa's alibi." },
      { id: "E9", key: false, kind: "object", icon: "🍬", title: "Sticky fingerprints", text: "Candy-sticky fingerprints on Bolt's head, small hands. Cleaning note: “head was spotless at 10:10”.", explain: "Toby touched Bolt after 10:10 — after it broke at 10:02." },
      { id: "E10", key: false, kind: "object", icon: "☕", title: "Coffee receipt", text: "Campus café, far side: Prof. Ivy, 09:55, one oat latte. Café is a 15-minute walk away.", explain: "Prof. Ivy's alibi." },
    ],
    hints: [
      "Compare Bolt's error log (E1) with the photo of the booth floor (E2).",
      "Toby saw a vest colour (E5); the fair map says who wears it (E6). Check who signed in (E4).",
      "Nobody attacked Bolt: the arm was overloaded by a 9.5 kg present that someone wanted Bolt to lift as a surprise.",
    ],
    timeline: [
      { time: "09:30", text: "A volunteer plans a secret trick: Bolt lifting a giant present." },
      { time: "09:50", text: "Kai signs in at the booth." },
      { time: "09:55", text: "Prof. Ivy buys coffee on the far side of campus." },
      { time: "10:02", text: "Bolt tries to lift the 9.5 kg present — ARM OVERLOAD, crunch!" },
      { time: "10:03", text: "Kai, in a green vest, runs for tape. Toby hears the crunch." },
      { time: "10:15", text: "Bolt is found with a broken arm (and later, Toby's sticky fingerprints)." },
    ],
  },
  {
    id: "hackathon-trophy",
    title: "The Disappearing Hackathon Trophy",
    icon: "🏆",
    tagline: "The Golden Snowflake trophy vanished from the stage minutes after the prize-giving.",
    intro:
      "At 20:05 the Golden Snowflake trophy shone on the stage. By 20:12 it was gone. The organisers are worried — who walked off with the hackathon's biggest prize?",
    suspects: [
      { id: "nora", name: "Nora", role: "Organiser", icon: "🎤", bio: "Hosted the prize-giving." },
      { id: "omar", name: "Omar", role: "Winning team captain", icon: "🥇", bio: "Captain of team “Byte Me”." },
      { id: "pia", name: "Pia", role: "Photographer", icon: "📸", bio: "Carries a big camera bag everywhere." },
      { id: "quinn", name: "Quinn", role: "Caretaker", icon: "🧽", bio: "Cleans the hall after every event." },
    ],
    motives: [
      { id: "celebrate", text: "To show it at the team's celebration" },
      { id: "sell", text: "To sell it online" },
      { id: "hide", text: "To hide it from the other teams" },
      { id: "polish", text: "To get it polished" },
    ],
    solution: { suspect: "omar", motive: "celebrate" },
    evidence: [
      { id: "E1", key: true, kind: "photo", icon: "📷", title: "Stage camera", text: "20:05 — trophy on the podium. 20:12 — podium empty.", explain: "The trophy left the stage between 20:05 and 20:12." },
      { id: "E2", key: true, kind: "log", icon: "🚪", title: "Side door log", text: "20:10 — side door opened with a team badge of “Byte Me”.", explain: "Someone from Byte Me left through the side door right then." },
      { id: "E3", key: true, kind: "log", icon: "🚌", title: "Shuttle bus list", text: "19:30 shuttle: Lin (Byte Me), Ravi (Byte Me), and 12 others.", explain: "Byte Me's other two members had already left — only Omar remained." },
      { id: "E4", key: true, kind: "message", icon: "💬", title: "Message to Nora, 20:08", text: "Omar: “Can I borrow the trophy for our team photo at the café? Will bring it back tomorrow! 🙏”", explain: "Omar asked first…" },
      { id: "E5", key: true, kind: "object", icon: "🔋", title: "Nora's phone", text: "Battery died at 19:55; switched back on at 21:40. One unread message waiting.", explain: "…but Nora's phone was dead, so she never saw the request." },
      { id: "E6", key: true, kind: "photo", icon: "☕", title: "Café photo post, 20:30", text: "“Team dinner with a very shiny guest of honour ✨” — a gold snowflake shape behind three mugs of cocoa.", explain: "The trophy was at the team's celebration." },
      { id: "E7", key: false, kind: "witness", icon: "👀", title: "Guest's statement", text: "“Pia rushed out at 20:11 with a huge camera bag!”", explain: "True, but she was rushing to the press room to upload photos (E8)." },
      { id: "E8", key: false, kind: "log", icon: "⬆️", title: "Press room upload log", text: "Pia's laptop: uploading photos 20:12 – 20:40, press room.", explain: "Pia's alibi." },
      { id: "E9", key: false, kind: "log", icon: "🧹", title: "Caretaker's checklist", text: "Quinn: bins emptied 20:00; stage cleaned 20:20 — “stage empty”.", explain: "Quinn reached the stage after the trophy was already gone." },
      { id: "E10", key: false, kind: "photo", icon: "🛒", title: "Online listing", text: "“Golden Snowflake trophy for sale!” — posted 7 days ago by the gift shop.", explain: "A toy replica, posted a week before the event." },
    ],
    hints: [
      "Compare the side door log (E2) with the shuttle bus list (E3).",
      "Omar's message (E4) was sent at 20:08 — check what Nora's phone was doing then (E5).",
      "The trophy wasn't stolen: it was borrowed without permission arriving, for a celebration (look at E6).",
    ],
    timeline: [
      { time: "19:30", text: "Lin and Ravi of Byte Me take the shuttle bus home." },
      { time: "19:55", text: "Nora's phone battery dies." },
      { time: "20:05", text: "The trophy is on the podium." },
      { time: "20:08", text: "Omar asks Nora by message if he can borrow it — she never sees it." },
      { time: "20:10", text: "Omar leaves through the side door with the trophy." },
      { time: "20:30", text: "The trophy is the guest of honour at Byte Me's café dinner." },
    ],
  },
  {
    id: "last-pizza",
    title: "Who Ate the Last Slice of Pizza?",
    icon: "🍕",
    tagline: "The last slice — clearly reserved for Ella — vanished during the office party.",
    intro:
      "One slice of pineapple pizza was left, with a note on the box: “RESERVED for Ella”. At 15:30 Ella came back to an empty box. Who ate it?",
    suspects: [
      { id: "ben", name: "Ben", role: "Developer", icon: "⌨️", bio: "Jokes about food all day." },
      { id: "carla", name: "Carla", role: "HR", icon: "🗂️", bio: "Organised the party." },
      { id: "dev", name: "Dev", role: "Intern", icon: "🎧", bio: "Always hungry, loves pineapple." },
      { id: "biscuit", name: "Biscuit", role: "Office dog", icon: "🐶", bio: "A very good boy. Usually." },
    ],
    motives: [
      { id: "free", text: "Thought it was free because the note had fallen off" },
      { id: "revenge", text: "Revenge on Ella" },
      { id: "dare", text: "Did it for a dare" },
      { id: "hungry", text: "Couldn't resist it, note or not" },
    ],
    solution: { suspect: "dev", motive: "free" },
    evidence: [
      { id: "E1", key: true, kind: "photo", icon: "📷", title: "Break room photo, 15:00", text: "One slice in the box. A sticky note on the lid: “RESERVED for Ella”.", explain: "At 15:00 the slice was clearly reserved." },
      { id: "E2", key: true, kind: "log", icon: "🌬️", title: "Air conditioning log", text: "15:10 — break room fan switched to STRONG.", explain: "A strong gust right after 15:00…" },
      { id: "E3", key: true, kind: "photo", icon: "📷", title: "Break room photo, 15:20", text: "The box is open and empty. A yellow sticky note lies on the floor under the table.", explain: "…blew the note off the box: the slice looked unreserved." },
      { id: "E4", key: true, kind: "log", icon: "🚪", title: "Break room door log", text: "Between 15:10 and 15:20 only one badge entered: the intern badge, at 15:16.", explain: "Only the intern went in while the slice disappeared." },
      { id: "E5", key: true, kind: "message", icon: "💬", title: "Team chat, 15:17", text: "Dev: “Free pizza still left?! Lucky day 🍍🍕”", explain: "Dev found the slice with no note — and thought it was free." },
      { id: "E6", key: true, kind: "witness", icon: "🗣️", title: "Carla's statement", text: "“Only two people here like pineapple pizza: Ella and our intern.”", explain: "The slice was pineapple — Dev's favourite." },
      { id: "E7", key: false, kind: "message", icon: "💬", title: "Team chat, 14:50", text: "Ben: “I'd eat that last slice in a heartbeat 😏”", explain: "A joke — Ben can't stand pineapple (E6) and never entered the break room." },
      { id: "E8", key: false, kind: "photo", icon: "🐶", title: "Biscuit's nose", text: "Biscuit with tomato sauce on his nose, photo taken 14:35.", explain: "That was a plate he licked at 14:35, before the slice went missing." },
      { id: "E9", key: false, kind: "log", icon: "🦮", title: "Dog walk log", text: "Biscuit out on his walk 15:00 – 15:40 with the dog walker.", explain: "Biscuit's alibi." },
      { id: "E10", key: false, kind: "log", icon: "📅", title: "Carla's calendar", text: "15:00 – 15:45 — interview in room 3B.", explain: "Carla's alibi." },
    ],
    hints: [
      "Compare the two break room photos (E1 and E3) — what moved?",
      "Something happened at 15:10 (E2) that explains the note on the floor. Who went in after that (E4)?",
      "The person who ate it never saw the note: they thought the slice was free. Who loves pineapple?",
    ],
    timeline: [
      { time: "14:35", text: "Biscuit licks a plate of tomato sauce (not the slice!)." },
      { time: "15:00", text: "The last slice waits, “RESERVED for Ella”. Biscuit leaves for his walk." },
      { time: "15:10", text: "The fan switches to strong and blows the note under the table." },
      { time: "15:16", text: "Dev walks in and finds an unlabelled slice of pineapple pizza." },
      { time: "15:17", text: "Dev: “Free pizza still left?! Lucky day!”" },
      { time: "15:30", text: "Ella finds an empty box. (Dev owes her a whole pizza.)" },
    ],
  },
  {
    id: "future-message",
    title: "The Secret Message from the Future",
    icon: "🔮",
    tagline: "A note from “Future You” appeared on the team whiteboard overnight.",
    intro:
      "This morning the team found a note on the whiteboard: “Greetings from 2045! Don't forget the snow globes! — Future You”. Time travel… or someone in the office?",
    suspects: [
      { id: "hana", name: "Hana", role: "Event planner", icon: "🗓️", bio: "Organises everything, forgets nothing (mostly)." },
      { id: "ivan", name: "Ivan", role: "Engineer", icon: "🛠️", bio: "Huge sci-fi fan." },
      { id: "jules", name: "Jules", role: "Marketing", icon: "📣", bio: "Loves a good mystery campaign." },
      { id: "kemi", name: "Kemi", role: "Facilities", icon: "🔑", bio: "First one in every morning." },
    ],
    motives: [
      { id: "reminder", text: "A playful reminder about an important task" },
      { id: "scare", text: "To scare the team" },
      { id: "advert", text: "To advertise a time-travel film" },
      { id: "test", text: "To test a new marker" },
    ],
    solution: { suspect: "hana", motive: "reminder" },
    evidence: [
      { id: "E1", key: true, kind: "photo", icon: "📷", title: "Photo of the note", text: "Written in purple glitter marker. The letters lean to the left, like a left-handed writer's.", explain: "Purple glitter marker, left-handed writing." },
      { id: "E2", key: true, kind: "log", icon: "🖍️", title: "Supply cupboard log", text: "Monday: the only purple glitter marker signed out to Hana.", explain: "Hana had the purple glitter marker." },
      { id: "E3", key: true, kind: "object", icon: "✍️", title: "Team fun-facts sheet", text: "Left-handed: Hana, Jules. Everyone else is right-handed.", explain: "Hana is left-handed." },
      { id: "E4", key: true, kind: "witness", icon: "🔑", title: "Kemi's statement", text: "“I wiped the board clean at 07:00, went for coffee, and found the note when I got back at 08:00.”", explain: "The note was written between 07:00 and 08:00." },
      { id: "E5", key: true, kind: "log", icon: "🚪", title: "Building entry log", text: "Before 08:00: Kemi 06:55, Hana 07:10. Later: Jules 08:30, Ivan 09:00.", explain: "Of the left-handed people, only Hana was in the building before 08:00." },
      { id: "E6", key: true, kind: "object", icon: "📌", title: "Team to-do board", text: "“Order the snow globes (event gifts) — Hana — due Friday ❌ not done”", explain: "The snow globes were Hana's own task: the note was a fun reminder to herself and the team." },
      { id: "E7", key: false, kind: "message", icon: "💬", title: "Ivan's post", text: "“Time travel is REAL and I can prove it 🚀” — posted at 22:00 last night.", explain: "Ivan's usual sci-fi fun; he arrived at 09:00 (E5)." },
      { id: "E8", key: false, kind: "object", icon: "🎬", title: "Film poster", text: "“SNOW 2045 — coming next winter!” pinned in the lobby.", explain: "A coincidence: the film is a year away and has nothing to do with the note." },
      { id: "E9", key: false, kind: "object", icon: "☕", title: "Coffee shop receipt", text: "Kemi, 07:05, two hot chocolates. Coffee shop is across the square.", explain: "Kemi was out between 07:00 and 08:00 — and she's right-handed." },
      { id: "E10", key: false, kind: "message", icon: "💬", title: "Jules's message, 08:10", text: "“Bus is late again 😩 in around 08:30”", explain: "Jules is left-handed but arrived after the note was found." },
    ],
    hints: [
      "Compare the photo of the note (E1) with the supply cupboard log (E2) and the fun-facts sheet (E3).",
      "Kemi's statement (E4) gives a time window; check who was in the building then (E5).",
      "The writer wasn't from the future, just someone with an unfinished task that mentions snow globes (E6).",
    ],
    timeline: [
      { time: "Monday", text: "Hana signs out the purple glitter marker." },
      { time: "06:55", text: "Kemi arrives and opens up." },
      { time: "07:00", text: "Kemi wipes the whiteboard and goes for hot chocolate." },
      { time: "07:10", text: "Hana arrives and, left-handed, writes a note from “Future You”." },
      { time: "08:00", text: "Kemi finds the note. Jules and Ivan arrive later." },
      { time: "Friday", text: "Thanks to the reminder, the snow globes get ordered on time!" },
    ],
  },
];

export const getCase = (id: string): MysteryCase | undefined => MYSTERY_CASES.find((c) => c.id === id);

/** Public part of a card (no `key` / `explain`). */
export const publicCard = (e: CaseEvidence): EvidenceCard => ({ id: e.id, title: e.title, kind: e.kind, icon: e.icon, text: e.text });
